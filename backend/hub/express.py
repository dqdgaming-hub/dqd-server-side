"""Express lane: what everybody opens is answered before Django starts to work.

Home, games, opening hours, the live café and the uploaded pictures are the same for every visitor, so one answer can
serve everybody. A normal request costs 5-15 ms of processor time (threads, middleware, Redis, JSON); one from the
express lane costs a small part of a millisecond. That is what keeps a 1 GB server quick on a busy evening.

    fresh   up to `ttl` seconds old      sent at once
    stale   up to `grace` seconds older  sent at once, while one request in the background fetches a new answer
    none    or too old                   one request asks Django; equal ones that arrive meanwhile wait for the same answer
    picture                              never changes (a new upload gets a new address): kept while there is room

Only plain GETs without a sign-in and without parameters, and only good (200) answers are kept. Everybody else takes the
normal road: signed-in people (staff see their own changes at once), addresses the firewall blocks, attack tools, and
whoever asks far more often than FIREWALL_RATE_PER_MIN.

Page views of visitors (COUNTERS) are collected here too: answered at once, saved together two seconds later.

Used in production only (config/asgi.py, EXPRESS_LANE). Every web worker keeps its own answers in memory.
"""
import asyncio
import json
import re
import time

from channels.db import database_sync_to_async
from django.conf import settings

from hub import firewall
from hub.middleware import RECENT
from hub.services import visits
from hub.services.files import ByteLRU

# path: (ttl, grace) in seconds. Prices, free times and totals are always checked again when somebody books.
FOREVER = (float("inf"), 0)
HEALTH = "/api/health"
PAGES = {
    "/api/site": (3, 20),        # opening hours, "closed today", booking times
    "/api/home": (5, 30),
    "/api/menu": (10, 60),
    "/api/categories": (30, 60),
    "/api/season": (30, 60),
    "/api/stats": (30, 60),
    "/api/live": (2, 0),         # who is playing now: never an old answer (changes arrive over the WebSocket)
    **{f"/api/catalog/{kind}": (5, 30) for kind in ("game", "event", "combo", "space")},
    HEALTH: (10, float("inf")),  # "this process is up" must not wait in line behind slow requests
}
PICTURE = re.compile(r"/api/files/[0-9a-f-]{36}(/[a-z]+)?")

VISIT, OPENED = "/api/track/visit", "/api/track/view"  # a page, or the details of a game or event
COUNTERS = {VISIT: ("visitor_id", "last_path", "referrer", "screen", "language", "timezone", "browser_email"),
            OPENED: ("kind", "id", "visitor_id")}
COLLECT, COLLECT_MAX = 2, 2000  # seconds between two saves / more than this in one go is not people

NOT_FORWARDED = {b"if-none-match", b"if-modified-since"}  # ask Django for the whole answer
NOT_KEPT = {b"server-timing", b"content-length", b"date"}
RULES_EVERY, RULES_MAX_AGE = 5, 60  # seconds: re-read the firewall's block list / stop trusting an old one
CHEAPER = 4  # so little work per answer that one address may ask this many times FIREWALL_RATE_PER_MIN (a café's shared Wi-Fi)


class Answer:
    __slots__ = ("status", "headers", "body", "etag", "at")

    def __init__(self, status, headers, body):
        self.status, self.body, self.at = status, body, time.monotonic()
        self.headers = [h for h in headers if h[0].lower() not in NOT_KEPT]
        self.etag = next((v for k, v in headers if k.lower() == b"etag"), b"")

    @property
    def shareable(self):
        return self.status == 200 and not any(k.lower() == b"set-cookie" for k, _ in self.headers)


class ExpressLane:
    def __init__(self, app):
        self.app = app
        self.origins = {o.encode() for o in settings.CORS_ALLOWED_ORIGINS}
        self.pages, self.loading, self.tasks = {}, {}, set()
        self.pictures = ByteLRU(settings.FILE_LRU_MB * 1024 * 1024)
        self.asked, self.counted, self.minute = {}, {}, 0
        self.blocked, self.rules_at, self.reading_rules = [], float("-inf"), False
        self.collected = []
        self.counters_per_min = int(settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["track"].split("/")[0])

    async def __call__(self, scope, receive, send):
        t0 = time.perf_counter()
        head = dict(scope["headers"])
        ip = self._visitor(scope, head)
        if ip is None:
            return await self.app(scope, receive, send)
        if scope["method"] == "POST":
            return await self._count(scope, head, ip, receive, send)
        path = scope["path"]
        times, known = PAGES.get(path, FOREVER), head.get(b"if-none-match", b"")
        key, (ttl, grace) = (path, head.get(b"origin"), head.get(b"host")), times
        answer = self.pictures.get(key) if times is FOREVER else self.pages.get(key)
        age = time.monotonic() - answer.at if answer else None
        if answer is None and known and times is FOREVER:
            return await self.app(scope, receive, send)  # "still the same?" is answered there without the picture
        if answer is None or age > ttl + grace:
            first = key not in self.loading
            answer = await asyncio.shield(self._load(key, times, scope))
            if not answer.shareable and not first:  # that answer was about somebody else (blocked, too many requests…)
                return await self.app(scope, receive, send)
        elif age > ttl:
            self._load(key, times, scope)
        await self._send(answer, known, send)
        if times is not FOREVER:
            RECENT.append((time.time(), (time.perf_counter() - t0) * 1000, answer.status, path))  # Vitals page

    # ── who may use it ──
    def _visitor(self, scope, head):
        """The visitor's address when this request may use the express lane, None for the normal road."""
        path, method = scope["path"], scope["method"]
        if method == "GET":
            ours = path in PAGES or PICTURE.fullmatch(path)
        else:
            ours = method == "POST" and path in COUNTERS and int(head.get(b"content-length") or 9999) <= 4096
        origin = head.get(b"origin")
        if not ours or scope.get("query_string") or b"authorization" in head or b"range" in head:
            return None
        if origin is not None and origin not in self.origins:
            return None
        ip = self._ip(scope, head)
        if path == HEALTH:
            return ip
        if settings.SECURE_SSL_REDIRECT and head.get(b"x-forwarded-proto") != b"https":
            return None
        if settings.FIREWALL_ENABLED and not self._allowed(ip, head.get(b"user-agent", b"").decode("latin-1")):
            return None
        return ip

    @staticmethod
    def _ip(scope, head):
        """The visitor's address, by the same rule as hub.services.net.client_ip."""
        if settings.USE_X_FORWARDED_FOR:
            hops = [x.strip() for x in head.get(b"x-forwarded-for", b"").decode("latin-1").split(",") if x.strip()]
            if hops:
                return hops[-min(settings.REST_FRAMEWORK.get("NUM_PROXIES") or 1, len(hops))]
        return (scope.get("client") or ("0.0.0.0",))[0]

    def _allowed(self, ip, user_agent):
        age = time.monotonic() - self.rules_at
        if age > RULES_EVERY and not self.reading_rules:
            self.reading_rules = True
            self._background(self._read_rules())
        if age > RULES_MAX_AGE or firewall.SCANNER_UA.search(user_agent) or (self.blocked and firewall._in(ip, self.blocked)):
            return False
        return self._times_this_minute(self.asked, ip) <= settings.FIREWALL_RATE_PER_MIN * CHEAPER

    def _times_this_minute(self, seen, ip):
        minute = int(time.time() // 60)
        if minute != self.minute:
            self.minute = minute
            self.asked.clear()
            self.counted.clear()
        seen[ip] = n = seen.get(ip, 0) + 1
        return n

    async def _read_rules(self):
        try:
            rules = await database_sync_to_async(firewall.load_rules)()
            self.blocked, self.rules_at = [net for net, _id in rules["block"]], time.monotonic()
        finally:
            self.reading_rules = False

    # ── getting, keeping and sending answers ──
    def _background(self, coroutine):
        task = asyncio.create_task(coroutine)
        self.tasks.add(task)  # the event loop itself keeps only a weak reference
        task.add_done_callback(self.tasks.discard)
        task.add_done_callback(lambda t: t.cancelled() or t.exception())  # Django has logged it; nobody may be waiting
        return task

    def _load(self, key, times, scope):
        task = self.loading.get(key)
        if task is None:
            task = self.loading[key] = self._background(self._ask(key, times, scope))
            task.add_done_callback(lambda _t: self.loading.pop(key, None))
        return task

    async def _ask(self, key, times, scope):
        got, parts = {}, []

        async def send(message):
            if message["type"] == "http.response.start":
                got.update(message)
            elif message["type"] == "http.response.body":
                parts.append(message.get("body", b""))

        # This answer is for everybody, so it doesn't stop when the visitor who asked first leaves (`already_read`).
        await self.app({**scope, "headers": [h for h in scope["headers"] if h[0] not in NOT_FORWARDED]}, already_read(b""), send)
        answer = Answer(got["status"], got.get("headers", []), b"".join(parts))
        if answer.shareable and times is FOREVER:
            self.pictures.set(key, answer, len(answer.body) + 1024)
        elif answer.shareable:
            self.pages[key] = answer
        return answer

    @staticmethod
    async def _send(answer, known, send):
        if answer.etag and answer.etag in [e.strip() for e in known.split(b",")]:
            head = [h for h in answer.headers if h[0].lower() != b"content-type"]
            await send({"type": "http.response.start", "status": 304, "headers": head})
            await send({"type": "http.response.body", "body": b""})
            return
        head = [*answer.headers, (b"content-length", str(len(answer.body)).encode())]
        await send({"type": "http.response.start", "status": answer.status, "headers": head})
        await send({"type": "http.response.body", "body": answer.body})

    # ── page views ──
    async def _count(self, scope, head, ip, receive, send):
        body, more = b"", True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                return  # the browser is gone
            body, more = body + message.get("body", b""), message.get("more_body", False)
        try:
            data = {k: as_text(v) for k, v in json.loads(body).items() if k in COUNTERS[scope["path"]]}
        except (ValueError, AttributeError, RecursionError):  # not JSON, or not an object: let Django say so
            return await self.app(scope, already_read(body), send)
        if self._times_this_minute(self.counted, ip) <= self.counters_per_min and len(self.collected) < COLLECT_MAX:
            self.collected.append((scope["path"], ip, head.get(b"user-agent", b"").decode("latin-1"), data))
            if len(self.collected) == 1:
                self._background(self._save_collected())
        headers = [(b"content-type", b"application/json"), (b"content-length", b"11"), (b"cache-control", b"no-store"), (b"vary", b"origin")]
        if b"origin" in head:
            headers.append((b"access-control-allow-origin", head[b"origin"]))
        await send({"type": "http.response.start", "status": 200, "headers": headers})
        await send({"type": "http.response.body", "body": b'{"ok":true}'})

    async def _save_collected(self):
        await asyncio.sleep(COLLECT)
        batch, self.collected = self.collected, []
        await database_sync_to_async(visits.save_collected)(
            [(ip, agent, data, None) for path, ip, agent, data in batch if path == VISIT],
            [(data.get("kind", ""), data.get("id", ""), data.get("visitor_id", "")[:64]) for path, _ip, _agent, data in batch if path == OPENED])


def already_read(body):
    """An ASGI `receive` for a request whose body we have; after that the connection just stays open."""
    messages = [{"type": "http.request", "body": body, "more_body": False}]

    async def receive():
        return messages.pop() if messages else await asyncio.Future()

    return receive


def as_text(value):
    """What a browser sent, as text the database can store (no NUL characters or halves of an emoji)."""
    return str(value if isinstance(value, (str, int, float)) else "")[:500].encode("utf-8", "ignore").decode().replace("\x00", "")
