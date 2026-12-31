"""Tests for what keeps a small server quick.  Run:  python manage.py test hub

Covers: the express lane (who may use it, one question for many visitors, answers that grow old, pictures, blocked
addresses, page views saved in batches), the threaded request handler, the shared Redis client, and the number of database
queries while somebody chooses a time.
"""
import asyncio
import ipaddress
import json
import time
from datetime import timedelta
from unittest import mock

from channels.db import database_sync_to_async
from django.core.cache import cache
from django.test import SimpleTestCase, TransactionTestCase, override_settings
from django.utils import timezone

from hub import express
from hub.models import ActivityLog, GameDurationPrice, ViewStat, Visitor, VisitStat
from hub.services import recent
from hub.tests import TEST_SETTINGS, Base

SITE = "https://dqd.test"
LANE = dict(CORS_ALLOWED_ORIGINS=[SITE], FIREWALL_ENABLED=True, FIREWALL_RATE_PER_MIN=5, FILE_LRU_MB=8,
            USE_X_FORWARDED_FOR=True, SECURE_SSL_REDIRECT=True)
PICTURE = "/api/files/0b9d6f0e-7a51-4a3c-9d0e-0c1d2e3f4a5b"


def scope(path="/api/site", ip="198.51.100.7", method="GET", query=b"", **headers):
    head = {"host": "api.dqd.test", "origin": SITE, "x-forwarded-proto": "https", "x-forwarded-for": ip, "user-agent": "Mozilla/5.0", **headers}
    return {"type": "http", "method": method, "path": path, "raw_path": path.encode(), "query_string": query, "client": ("10.0.0.2", 1),
            "headers": [(k.replace("_", "-").encode(), v.encode()) for k, v in head.items() if v is not None], "http_version": "1.1",
            "server": ("127.0.0.1", 8000), "scheme": "http", "asgi": {"version": "3.0"}}


async def ask(app, *args, **kw):
    """One request: (status, headers, body)."""
    out = {"body": b""}
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            await asyncio.Future()
        sent = True
        return {"type": "http.request", "body": kw.pop("body", b""), "more_body": False}

    async def send(message):
        if message["type"] == "http.response.start":
            out.update(status=message["status"], headers={k.lower(): v for k, v in message["headers"]})
        else:
            out["body"] += message.get("body", b"")

    await app(scope(*args, **{k: v for k, v in kw.items() if k != "body"}), receive, send)
    return out["status"], out["headers"], out["body"]


class FakeDjango:
    """Stands in for Django: counts the questions and answers with their number."""

    def __init__(self, status=200, delay=0.0, headers=()):
        self.asked, self.status, self.delay, self.headers = [], status, delay, list(headers)

    async def __call__(self, scope, receive, send):
        await receive()
        self.asked.append(scope)
        number = len(self.asked)
        await asyncio.sleep(self.delay)
        await send({"type": "http.response.start", "status": self.status,
                    "headers": [(b"ETag", b'"v%d"' % number), (b"Content-Length", b"1"), (b"Vary", b"origin"), *self.headers]})
        await send({"type": "http.response.body", "body": b"%d" % number})


@override_settings(**LANE)
class ExpressLaneTests(SimpleTestCase):
    def lane(self, app=None, blocked=()):
        lane = express.ExpressLane(app or FakeDjango())
        lane.blocked, lane.rules_at = [ipaddress.ip_network(b) for b in blocked], express.time.monotonic()  # rules were just read
        return lane

    async def test_one_question_serves_everybody(self):
        lane = self.lane(FakeDjango(delay=0.02))
        answers = await asyncio.gather(*[ask(lane, ip=f"198.51.100.{i}") for i in range(20)])
        self.assertEqual({(s, b) for s, _h, b in answers}, {(200, b"1")})
        self.assertEqual((await ask(lane))[2], b"1")
        self.assertEqual(len(lane.app.asked), 1)

    async def test_browser_that_has_it_gets_304(self):
        lane = self.lane()
        _s, head, _b = await ask(lane, if_none_match='"old"')
        self.assertEqual((head[b"etag"], head[b"content-length"]), (b'"v1"', b"1"))
        status, _h, body = await ask(lane, if_none_match='"v1"')
        self.assertEqual((status, body), (304, b""))
        self.assertNotIn(b"if-none-match", dict(lane.app.asked[0]["headers"]))  # Django was asked for the whole answer

    async def test_stale_answer_is_sent_at_once_and_renewed_behind_the_scenes(self):
        lane = self.lane()
        ttl, grace = express.PAGES["/api/site"]
        await ask(lane)
        (kept,) = lane.pages.values()
        kept.at -= ttl + 1
        self.assertEqual((await ask(lane))[2], b"1")   # a little old: nobody waits
        await asyncio.sleep(0.01)
        self.assertEqual((await ask(lane))[2], b"2")   # renewed meanwhile
        (kept,) = lane.pages.values()
        kept.at -= ttl + grace + 1
        self.assertEqual((await ask(lane))[2], b"3")   # too old: wait for a new one

    async def test_who_takes_the_normal_road(self):
        lane = self.lane(blocked=["203.0.113.0/24"])
        for kw in (dict(authorization="Bearer x"), dict(query=b"preview=onam"), dict(method="POST"), dict(method="HEAD"),
                   dict(origin="https://evil.example"), dict(x_forwarded_proto="http"), dict(user_agent="sqlmap/1.8"),
                   dict(ip="203.0.113.9"), dict(path="/api/slots"), dict(path="/api/admin/games"), dict(path="/api/files/../site")):
            before = len(lane.app.asked)
            await ask(lane, **kw)
            await ask(lane, **kw)
            self.assertEqual(len(lane.app.asked), before + 2, kw)
        self.assertEqual(lane.pages, {})

    async def test_fake_forwarded_address_does_not_hide_a_blocked_one(self):
        lane = self.lane(blocked=["203.0.113.9"])
        await ask(lane, ip="8.8.8.8, 203.0.113.9")     # the last address is the one our own proxy saw
        self.assertEqual(lane.pages, {})

    async def test_errors_are_not_kept_and_not_shared(self):
        lane = self.lane(FakeDjango(status=429, delay=0.02))
        await asyncio.gather(ask(lane, ip="198.51.100.1"), ask(lane, ip="198.51.100.2"))
        self.assertEqual(len(lane.app.asked), 2)       # the second visitor got an answer of their own
        self.assertEqual(lane.pages, {})
        lane = self.lane(FakeDjango(headers=[(b"Set-Cookie", b"a=b")]))
        await ask(lane)
        self.assertEqual(lane.pages, {})

    async def test_flood_goes_back_to_the_firewall(self):
        lane = self.lane()
        for _ in range(5 * express.CHEAPER):
            await ask(lane, ip="198.51.100.9")
        self.assertEqual(len(lane.app.asked), 1)
        await ask(lane, ip="198.51.100.9")
        self.assertEqual(len(lane.app.asked), 2)       # Django counts from here on, warns and bans
        await ask(lane, ip="198.51.100.10")
        self.assertEqual(len(lane.app.asked), 2)       # others are not affected

    async def test_unknown_or_old_rules_mean_the_normal_road(self):
        lane = self.lane()
        with mock.patch.object(express.firewall, "load_rules", side_effect=OSError("cache and database are down")):
            lane.rules_at = float("-inf")
            await ask(lane)
            await asyncio.sleep(0.02)
            await ask(lane)
        self.assertEqual((len(lane.app.asked), lane.pages), (2, {}))

    async def test_pictures_stay_until_there_is_no_room(self):
        lane = self.lane()
        await ask(lane, path=PICTURE)
        (kept,) = [v[1] for v in lane.pictures._d.values()]
        kept.at -= 86400
        self.assertEqual((await ask(lane, path=PICTURE))[2], b"1")
        await ask(lane, path=PICTURE + "/thumb")
        self.assertEqual(len(lane.app.asked), 2)
        await ask(lane, path=PICTURE + "/medium", if_none_match='"x"')
        self.assertEqual(len(lane.pictures._d), 2)     # "still the same?" is answered by Django without loading the picture
        lane.pictures.max_bytes = 100
        await ask(lane, path=PICTURE + "/large")
        self.assertEqual(len(lane.pictures._d), 2)

    async def test_health_answers_even_when_django_is_stuck(self):
        lane = self.lane()
        plain = dict(path="/api/health", origin=None, x_forwarded_proto=None, x_forwarded_for=None, user_agent=None, host="localhost")
        self.assertEqual((await ask(lane, **plain))[0], 200)
        lane.app.delay = 60
        (kept,) = lane.pages.values()
        kept.at -= 3600
        self.assertEqual((await asyncio.wait_for(ask(lane, **plain), 1))[0], 200)

    async def test_visitor_who_leaves_does_not_spoil_it_for_the_others(self):
        lane = self.lane(FakeDjango(delay=0.05))
        gone = asyncio.create_task(ask(lane))
        await asyncio.sleep(0.01)
        waiting = asyncio.create_task(ask(lane, ip="198.51.100.8"))
        await asyncio.sleep(0.01)
        gone.cancel()
        self.assertEqual((await waiting)[2], b"1")
        self.assertEqual(len(lane.app.asked), 1)

    async def test_page_views_are_answered_at_once_and_saved_together(self):
        lane = self.lane()
        view = dict(path=express.VISIT, method="POST", content_type="text/plain;charset=UTF-8")
        with mock.patch.object(express, "COLLECT", 0.05), mock.patch.object(express.visits, "save_collected") as save:
            for i in range(3):
                body = json.dumps({"visitor_id": f"v-{i}", "last_path": "/book", "role": "admin", "language": "a\x00b\ud83d"}).encode()
                status, head, answer = await ask(lane, body=body, content_length=str(len(body)), **view)
                self.assertEqual((status, answer, head[b"access-control-allow-origin"]), (200, b'{"ok":true}', SITE.encode()))
            body = json.dumps({"kind": "game", "id": "g-1", "visitor_id": "v-1"}).encode()
            await ask(lane, body=body, content_length=str(len(body)), **{**view, "path": express.OPENED})
            save.assert_not_called()
            await asyncio.sleep(0.15)
        self.assertEqual(lane.app.asked, [])
        (views, opened), _kw = save.call_args
        save.assert_called_once()
        self.assertEqual([v[2]["visitor_id"] for v in views], ["v-0", "v-1", "v-2"])
        self.assertEqual(views[0], ("198.51.100.7", "Mozilla/5.0", {"visitor_id": "v-0", "last_path": "/book", "language": "ab"}, None))
        self.assertEqual(opened, [("game", "g-1", "v-1")])

    async def test_page_views_that_django_or_nobody_should_count(self):
        lane = self.lane(blocked=["203.0.113.9"])
        good = b'{"visitor_id": "v"}'
        for kw in (dict(body=good, authorization="Bearer x"), dict(body=good, origin="https://evil.example"), dict(body=good, ip="203.0.113.9"),
                   dict(body=b"[1]"), dict(body=b"{oops"), dict(body=b"{}" + b" " * 5000)):
            before = len(lane.app.asked)
            await ask(lane, path=express.VISIT, method="POST", content_length=str(len(kw["body"])), **kw)
            self.assertEqual(len(lane.app.asked), before + 1, kw)
        self.assertEqual(lane.collected, [])
        lane.counters_per_min = 5                      # THROTTLE_TRACK
        with mock.patch.object(lane, "_save_collected", mock.AsyncMock()):
            for _ in range(lane.counters_per_min + 10):
                status, _h, _b = await ask(lane, path=express.VISIT, method="POST", content_length=str(len(good)), body=good)
        self.assertEqual((status, len(lane.collected)), (200, 5))


@override_settings(**{**TEST_SETTINGS, **LANE, "SECURE_SSL_REDIRECT": False, "ALLOWED_HOSTS": ["api.dqd.test"], "FIREWALL_RATE_PER_MIN": 300})
class HandlerTests(TransactionTestCase):
    """The real Django behind the express lane, as in production."""
    serialized_rollback = True

    async def test_site_and_live_through_the_lane(self):
        from config.handler import ThreadedHandler

        cache.clear()
        django = ThreadedHandler()
        lane = express.ExpressLane(django)
        for path in ("/api/health", "/api/site", "/api/site", "/api/live", "/api/season", "/api/catalog/game"):
            status, head, body = await ask(lane, path=path)
            self.assertEqual(status, 200, body[:200])
            self.assertEqual(head[b"access-control-allow-origin"], SITE.encode())
            self.assertIn(b"content-security-policy", head)
            json.loads(body)
            await asyncio.sleep(0.02)
        self.assertIn(("/api/site", SITE.encode(), b"api.dqd.test"), lane.pages)
        self.assertEqual((await ask(lane, path="/api/nothing-here"))[0], 404)
        self.assertLessEqual(len(django._idle), 2)     # one thread after the other, not one per request

    async def test_page_views_reach_the_database(self):
        lane = express.ExpressLane(FakeDjango())
        lane.rules_at = time.monotonic()
        body = [json.dumps({"visitor_id": vid, "last_path": path, "referrer": "https://www.google.com/"}).encode()
                for vid, path in (("v-2", "/book"), ("v-1", "/"), ("v-2", "/games"), ("", "/"))]
        with mock.patch.object(express, "COLLECT", 0.05):
            for b in body:
                await ask(lane, path=express.VISIT, method="POST", body=b, content_length=str(len(b)))
            await asyncio.gather(*lane.tasks)
        await database_sync_to_async(self.check_views)()

    def check_views(self):
        self.assertEqual(list(Visitor.objects.order_by("visitor_id").values_list("visitor_id", "page_views", "first_path", "last_path", "ip")),
                         [("v-1", 1, "/", "/", "198.51.100.7"), ("v-2", 2, "/book", "/games", "198.51.100.7")])
        day = VisitStat.objects.get()
        self.assertEqual((day.views, day.visitors, day.new_visitors), (3, 2, 2))
        self.assertEqual(dict(ViewStat.objects.values_list("key", "views")), {"/": 1, "/book": 1, "/games": 1})
        self.assertEqual(ActivityLog.objects.filter(action="page_view", actor_label="Visitor").count(), 4)
        # One view the database refuses doesn't cost the others.
        with self.assertLogs("hub", "ERROR"):
            express.visits.save_collected([("not an address", "", {"visitor_id": "v-3"}, None), ("198.51.100.8", "", {"visitor_id": "v-4"}, None)], [])
        self.assertEqual(list(Visitor.objects.filter(visitor_id__in=["v-3", "v-4"]).values_list("visitor_id", flat=True)), ["v-4"])

    async def test_only_as_many_requests_at_once_as_connections(self):
        from config.handler import ThreadedHandler

        django = ThreadedHandler()
        django._turns, busy, most = asyncio.Semaphore(2), 0, 0
        answer = django.get_response

        def slow(request):
            nonlocal busy, most
            busy += 1
            most = max(most, busy)
            time.sleep(0.02)
            busy -= 1
            return answer(request)

        django._respond = express.database_sync_to_async(slow, thread_sensitive=True)
        answers = await asyncio.gather(*[ask(django, path="/api/health", ip=f"198.51.100.{i}") for i in range(12)])
        self.assertEqual(({s for s, _h, _b in answers}, most), ({200}, 2))
        self.assertLessEqual(len(django._idle), django.KEEP)


class SharedRedisTests(SimpleTestCase):
    def test_every_cache_object_uses_the_same_connections(self):
        from config.cache import SharedRedisCache

        params = {"OPTIONS": {"socket_timeout": 2}}
        one, two = SharedRedisCache("redis://nowhere:6379/9", params), SharedRedisCache("redis://nowhere:6379/9", params)
        self.assertIs(one._cache.get_client(), two._cache.get_client(write=True))
        self.assertIsNot(one._cache.get_client(), SharedRedisCache("redis://nowhere:6379/8", params)._cache.get_client())


class BookingCostTests(Base):
    """Choosing a time asks the server again with every tap: keep an eye on the number of queries."""

    def test_free_times_and_price(self):
        slots = f"/api/slots?kind=game&id={self.game.uid}&date={self.day}&hours=1&players=2"
        self.client.get(slots)
        with self.assertNumQueries(8):
            self.assertTrue(self.client.get(slots).json()["slots"])
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "16:00", "hours": 1, "players": 2}
        with self.assertNumQueries(8):
            self.assertEqual(self.post("/api/quote", body).json()["total"], 200)

    @override_settings(QUESTION_MEMORY=5)
    def test_next_taps_only_look_at_the_bookings(self):
        recent._kept.clear()
        self.addCleanup(recent._kept.clear)
        slots = f"/api/slots?kind=game&id={self.game.uid}&hours=1&players=2&date="
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "16:00", "hours": 1, "players": 2}
        self.client.get(slots + self.day)
        with self.assertNumQueries(1):                 # another day
            self.assertTrue(self.client.get(slots + (timezone.localdate() + timedelta(days=2)).isoformat()).json()["slots"])
        with self.assertNumQueries(1):                 # the price of one of the times
            self.assertEqual(self.post("/api/quote", body).json()["total"], 200)
        GameDurationPrice.objects.create(game=self.game, minutes=60, price=150)  # staff change the price at this very moment
        self.assertEqual(self.post("/api/quote", body).json()["total"], 200)
        booking = self.book(self.login("player@dqd.test")).json()                # what counts is read fresh
        self.assertEqual(float(booking["total"]), 300)
        free = {s["time"]: s["free_screens"] for s in self.client.get(slots + self.day).json()["slots"]}
        self.assertEqual((free["16:00"], free["17:00"]), (1, 2))                 # the new booking is seen at once

    def test_price_checks_are_not_logged_but_mistakes_are(self):
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "16:00", "hours": 1, "players": 2}
        self.post("/api/quote", body)
        self.assertFalse(ActivityLog.objects.filter(category="quote").exists())
        self.assertEqual(self.post("/api/quote", {**body, "time": "03:00"}).status_code, 400)
        self.assertEqual(ActivityLog.objects.get(category="quote").action, "validation_failed")
