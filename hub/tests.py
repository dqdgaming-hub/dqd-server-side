"""End-to-end API tests.  Run:  python manage.py test hub

Covers health, auth (OTP signup, lockouts, OTP timeout), roles & permissions, bookings and capacity,
loyalty earning/claiming/refunds, WhatsApp lead confirmation, feedback, seasons and encrypted backups.
"""
from datetime import date, time, timedelta
from io import BytesIO

from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from channels.db import database_sync_to_async
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image

from hub.models import OTP, Booking, ComboPack, Feedback, Game, GameCategory, GuestLead, Screen, SiteSetting, StoredFile, User
from hub.services import seasons
from hub.services.tickets import ticket_token

TEST_SETTINGS = dict(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    CELERY_TASK_ALWAYS_EAGER=True,
    CELERY_TASK_EAGER_PROPAGATES=True,
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
)


@override_settings(**TEST_SETTINGS)
class Base(TestCase):
    password = "Str0ng#Pass2026"

    def setUp(self):
        cache.clear()
        st = SiteSetting.get()
        st.open_hour, st.close_hour = 10, 23
        st.save()
        self.cat = GameCategory.objects.get(slug="ps5")
        self.game = Game.objects.create(category=self.cat, title="PS5 Test", default_rate=100, max_players=4, loyalty_points=50)
        self.screens = [Screen.objects.create(name=f"S{i}", capacity=4) for i in range(2)]
        for s in self.screens:
            s.games.add(self.game)
        self.player = User.objects.create_user(email="player@dqd.test", password=self.password, phone="9000000001",
                                               first_name="Pat", is_verified=True)
        self.boss = User.objects.create_superuser("boss@dqd.test", self.password, first_name="Boss")
        self.day = (timezone.localdate() + timedelta(days=1)).isoformat()

    def login(self, ident, role=None):
        cache.clear()
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/auth/login", {"identifier": ident, "password": self.password}, content_type="application/json")
        self.assertEqual(r.status_code, 200, r.content)
        if r.json().get("otp_required"):  # staff: second step with the emailed code
            code = mail.outbox[-1].subject[:6]
            r = self.client.post("/api/auth/login/verify", {"otp_id": r.json()["otp_id"], "code": code}, content_type="application/json")
            self.assertEqual(r.status_code, 200, r.content)
        return {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}

    def post(self, url, data=None, **kw):
        # Emails/tasks are queued "after commit"; run those callbacks so mail.outbox fills like in production.
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(url, data or {}, content_type="application/json", **kw)

    def book(self, auth, hour=16, players=2, **extra):
        return self.post("/api/me/bookings", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": f"{hour}:00",
                                              "hours": 1, "players": players, **extra}, **auth)


class HealthTests(Base):
    def test_live_and_ready(self):
        self.assertEqual(self.client.get("/api/health").json()["status"], "ok")
        r = self.client.get("/api/health/ready")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(set(r.json()["checks"]), {"database", "cache", "task_queue"})

    def test_site_has_no_secrets(self):
        body = self.client.get("/api/site").content.decode()
        for secret in ("SECRET", "PASSWORD", "ENCRYPTION", "PASSPHRASE", "smtp"):
            self.assertNotIn(secret.lower(), body.lower())


class AuthTests(Base):
    def test_signup_with_otp(self):
        r = self.post("/api/auth/signup", {"first_name": "New", "last_name": "P", "email": "new@dqd.test", "phone": "9123456789",
                                           "password": self.password, "gender": "female", "dob": "2000-02-02"})
        self.assertEqual(r.status_code, 200, r.content)
        code = next(w for w in mail.outbox[-1].body.split() if w.isdigit() and len(w) == 6)
        r = self.post("/api/auth/signup/verify", {"otp_id": r.json()["otp_id"], "code": code})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(User.objects.filter(email="new@dqd.test", phone="919123456789").exists())

    def test_three_wrong_otps_time_out(self):
        otp = OTP.objects.create(purpose="signup", target="x@dqd.test", code_hash="nope", expires_at=timezone.now() + timedelta(minutes=10))
        codes = [self.post("/api/auth/signup/verify", {"otp_id": otp.id, "code": "000000"}).status_code for _ in range(3)]
        self.assertEqual(codes, [400, 400, 429])
        cache.clear()
        self.assertEqual(self.post("/api/auth/signup/verify", {"otp_id": otp.id, "code": "000000"}).status_code, 429)

    def test_login_by_phone_and_lockouts(self):
        self.login("9000000001")
        statuses = []
        for _ in range(5):
            cache.clear()
            statuses.append(self.post("/api/auth/login", {"identifier": "player@dqd.test", "password": "wrong"}).status_code)
        self.assertEqual(statuses[-1], 429)  # 5th wrong password -> 15 minute timeout
        self.player.refresh_from_db()
        self.assertIsNotNone(self.player.locked_until)
        self.player.locked_until = None
        self.player.total_failed_logins = 14
        self.player.save()
        cache.clear()
        r = self.post("/api/auth/login", {"identifier": "player@dqd.test", "password": "wrong"})
        self.assertEqual(r.status_code, 403)  # 15th wrong password -> account locked
        self.player.refresh_from_db()
        self.assertTrue(self.player.hard_locked)

    def test_staff_permissions(self):
        sa = self.login("boss@dqd.test")
        mail.outbox.clear()
        r = self.post("/api/admin/staff", {"email": "desk@dqd.test", "first_name": "Desk", "permissions": ["bookings"]}, **sa)
        self.assertEqual(r.status_code, 201)
        self.assertTrue(r.json()["password_emailed"])
        self.assertIsNone(r.json()["temp_password"])  # emailed, never shown
        self.assertIn("Dqd-", mail.outbox[-1].alternatives[0][0])
        u = User.objects.get(email="desk@dqd.test")
        u.set_password(self.password)
        u.save()
        desk = self.login("desk@dqd.test")
        self.assertEqual(self.client.get("/api/admin/bookings", **desk).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/games", **desk).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/staff", **desk).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/bookings", **self.login("player@dqd.test")).status_code, 403)


class BookingTests(Base):
    def test_capacity_and_ticket(self):
        auth = self.login("player@dqd.test")
        codes = [self.book(auth, hour=18).status_code for _ in range(3)]
        self.assertEqual(codes, [201, 201, 400])  # only two screens
        b = Booking.objects.first()
        sa = self.login("boss@dqd.test")
        self.assertEqual(self.post(f"/api/admin/bookings/{b.code}/approve", **sa).status_code, 200)
        self.assertTrue(any(a[0].endswith(".pdf") for m in mail.outbox for a in m.attachments if isinstance(a, tuple)))
        r = self.post("/api/admin/scan", {"token": ticket_token(b)}, **sa)
        self.assertEqual(r.json()["booking"]["code"], b.code)
        self.assertEqual(self.client.get(f"/api/tickets/{b.code}.pdf", **auth)["Content-Type"], "application/pdf")


class LoyaltyTests(Base):
    def test_earn_claim_and_refund(self):
        auth = self.login("player@dqd.test")
        sa = self.login("boss@dqd.test")
        code = self.book(auth).json()["code"]
        self.post(f"/api/admin/bookings/{code}/approve", **sa)
        self.player.refresh_from_db()
        self.assertEqual(self.player.loyalty_points, 0)  # nothing until the booking is completed
        self.post(f"/api/admin/bookings/{code}/complete", **sa)
        self.player.refresh_from_db()
        self.assertEqual(self.player.loyalty_points, 50)  # 50 per hour x 1 hour

        # below the 100-point threshold nothing is claimed
        r = self.book(auth, hour=17, use_points=True)
        self.assertEqual(r.json()["points_redeemed"], 0)

        self.post("/api/admin/loyalty", {"user_id": str(self.player.id), "points": 100, "reason": "bonus"}, **sa)
        r = self.book(auth, hour=19, use_points=True)
        self.assertEqual(r.json()["points_redeemed"], 100)
        self.assertEqual(float(r.json()["total"]), 100.0)  # 200 - 100 points x Rs 1
        self.player.refresh_from_db()
        self.assertEqual(self.player.loyalty_points, 50)

        self.post(f"/api/me/bookings/{r.json()['code']}/cancel", **auth)
        self.player.refresh_from_db()
        self.assertEqual(self.player.loyalty_points, 150)  # claimed points returned


    def test_combo_points_and_guest_match_by_phone(self):
        combo = ComboPack.objects.create(title="Squad", price=900, duration_hours=2, max_players=4, loyalty_points=120)
        combo.games.add(self.game)
        sa = self.login("boss@dqd.test")
        r = self.post("/api/admin/bookings", {"kind": "combo", "item_id": str(combo.uid), "date": self.day, "time": "14:00", "players": 3,
                                              "guest_name": "Walk in", "guest_phone": "9000000001", "auto_approve": True}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.player.refresh_from_db()
        self.assertEqual(self.player.loyalty_points, 0)  # approved, not played yet
        from hub.services import loyalty

        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual(loyalty.auto_complete(now=b.end_at + timedelta(minutes=10)), 0)  # still inside the grace period
        self.assertEqual(loyalty.auto_complete(now=b.end_at + timedelta(minutes=31)), 1)
        b.refresh_from_db()
        self.player.refresh_from_db()
        self.assertEqual((b.status, self.player.loyalty_points), ("completed", 120))  # completed automatically, points added


class LeadAndFeedbackTests(Base):
    def test_whatsapp_lead_confirm_creates_booking(self):
        r = self.post("/api/track/guest-booking", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "15:00",
                                                    "players": 2, "browser_email": "player@dqd.test", "visitor_id": "v1"})
        self.assertIn("wa.me", r.json()["whatsapp_url"])
        lead = GuestLead.objects.get()
        self.assertEqual(lead.status, "pending")
        sa = self.login("boss@dqd.test")
        r = self.post(f"/api/admin/leads/{lead.uid}/confirm", {"hours": 1}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        lead.refresh_from_db()
        self.assertEqual(lead.status, "confirmed")
        self.assertEqual(lead.booking.user, self.player)  # matched by the browser email
        self.assertEqual(lead.booking.status, "approved")

    def test_feedback(self):
        self.assertEqual(self.post("/api/feedback", {"rating": 5, "message": "Great PS5 setup", "sent_to_google": True}).status_code, 201)
        self.assertEqual(self.post("/api/feedback", {}).status_code, 400)
        r = self.client.get("/api/admin/feedback", **self.login("boss@dqd.test"))
        self.assertEqual(r.json()["count"], 1)
        self.assertEqual(Feedback.objects.get().rating, 5)


class SeasonTests(Base):
    def test_priority_and_handover(self):
        st = SiteSetting.get()
        self.assertEqual(seasons.current(st, date(2026, 12, 15))["key"], "christmas")
        self.assertEqual(seasons.current(st, date(2026, 12, 25))["key"], "christmas")
        self.assertIsNone(seasons.current(st, date(2026, 12, 26)))  # New Year effects start only on the eve
        self.assertEqual(seasons.current(st, date(2026, 12, 31))["key"], "new_year")
        self.assertIsNone(seasons.current(st, date(2026, 12, 14)))
        st.season_mode, st.manual_season = "manual", "onam"
        self.assertEqual(seasons.current(st)["key"], "onam")
        st.season_mode = "off"
        self.assertIsNone(seasons.current(st, date(2026, 12, 20)))


class FilesAndBackupTests(Base):
    def test_encrypted_upload_and_backup_roundtrip(self):
        sa = self.login("boss@dqd.test")
        buf = BytesIO()
        Image.new("RGB", (40, 30), (10, 160, 200)).save(buf, "JPEG")
        img = SimpleUploadedFile("x.jpg", buf.getvalue(), content_type="image/jpeg")
        r = self.client.post("/api/admin/games", {"title": "VR", "category": str(self.cat.uid), "default_rate": "300", "image": img}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        stored = StoredFile.objects.get(kind="image")
        self.assertNotEqual(bytes(stored.data[:4]), b"RIFF")  # encrypted at rest
        first = self.client.get(f"/api/files/{stored.pk}")
        self.assertEqual(first["Content-Type"], "image/webp")  # re-encoded small + fast
        self.assertIn("immutable", first["Cache-Control"])
        self.assertEqual(self.client.get(f"/api/files/{stored.pk}", HTTP_IF_NONE_MATCH=first["ETag"]).status_code, 304)

        blob = self.post("/api/admin/backups", {"scope": "full"}, **sa).content
        self.assertTrue(blob.startswith(b"DQDBAK2\n"))
        kept = StoredFile.objects.get(kind="backup")  # our backup is kept, encrypted, in the database
        self.assertNotEqual(bytes(kept.data[:8]), b"DQDBAK2\n")
        self.assertEqual(self.client.get(f"/api/files/{kept.pk}").status_code, 404)  # never served publicly
        Game.objects.filter(title="VR").delete()
        r = self.client.post("/api/admin/backups/restore", {"file": SimpleUploadedFile("uploaded-restore.dqdbak", blob), "confirm": "RESTORE"}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(Game.objects.filter(title="VR").exists())
        self.assertFalse(StoredFile.objects.filter(name__icontains="uploaded-restore").exists())  # restore upload not stored


class KeralaSeasonTests(Base):
    def test_month_long_ramadan_hands_over_to_eid(self):
        st = SiteSetting.get()
        self.assertEqual(seasons.current(st, date(2027, 1, 26))["key"], "republic_day")
        self.assertEqual(seasons.current(st, date(2027, 2, 20))["key"], "ramadan")      # mid-Ramadan
        self.assertEqual(seasons.current(st, date(2027, 3, 8))["key"], "eid_ul_fitr")    # Eid lead-up wins
        self.assertEqual(seasons.current(st, date(2027, 8, 15))["key"], "independence_day")
        self.assertEqual(seasons.current(st, date(2027, 10, 31))["key"], "kerala_piravi")


class BirthdayAndClosedTests(Base):
    def test_birthday_treat_applies_once(self):
        st = SiteSetting.get()
        st.birthday_discount_percent, st.birthday_discount_window = 10, 3
        st.save()
        tomorrow = timezone.localdate() + timedelta(days=1)
        self.player.dob = tomorrow.replace(year=tomorrow.year - 20)
        self.player.save()
        auth = self.login("player@dqd.test")
        r = self.book(auth, hour=16, players=2)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual(float(b.discount), 20.0)  # 10% of 2 players × ₹100
        self.assertTrue(any(line.get("birthday") for line in b.price_breakdown))
        r2 = self.book(auth, hour=18, players=2)  # second booking in the same birthday window: no treat
        self.assertEqual(float(Booking.objects.get(code=r2.json()["code"]).discount), 0.0)
        me = self.client.get("/api/auth/me", **auth).json()
        self.assertEqual(me["birthday"]["days_to_go"], 1)
        self.assertTrue(me["avatar_preset"].startswith("fun-"))

    def test_birthdays_admin_and_staff_popup(self):
        self.boss.dob = timezone.localdate().replace(year=1990)
        self.boss.save()
        auth = self.login("boss@dqd.test")
        r = self.client.get("/api/admin/birthdays", **auth)
        self.assertEqual(r.status_code, 200)
        self.assertEqual([p["name"] for p in r.json()["today"]], ["Boss"])
        r = self.client.patch("/api/admin/birthdays", {"birthday_discount_percent": 15}, content_type="application/json", **auth)
        self.assertEqual(r.json()["settings"]["percent"], 15)
        r = self.client.get("/api/admin/staff-birthdays", **auth).json()
        self.assertTrue(r["me_today"])
        self.assertEqual(self.client.get("/api/admin/birthdays", **self.login("player@dqd.test")).status_code, 403)

    def test_closed_today_blocks_online_bookings(self):
        auth = self.login("boss@dqd.test")
        r = self.client.patch("/api/admin/site-settings", {"closed_today": True, "closed_note": "Maintenance"}, content_type="application/json", **auth)
        self.assertTrue(r.json()["closed_today"])
        site = self.client.get("/api/site").json()
        self.assertTrue(site["closed_today"])
        self.assertEqual(site["closed_note"], "Maintenance")
        self.day = timezone.localdate().isoformat()
        r = self.book(self.login("player@dqd.test"), hour=22)
        self.assertEqual(r.status_code, 400)
        self.assertIn("closed today", r.content.decode())

    def test_menu_original_price_and_published_reviews(self):
        auth = self.login("boss@dqd.test")
        r = self.client.post("/api/admin/menu", {"name": "Loaded Fries", "category": "loaded", "price": "149", "original_price": "199"},
                             content_type="application/json", **auth)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["original_price"], "199.00")
        bad = self.client.post("/api/admin/menu", {"name": "X", "category": "loaded", "price": "149", "original_price": "99"},
                               content_type="application/json", **auth)
        self.assertEqual(bad.status_code, 400)
        fb = Feedback.objects.create(name="Asha", rating=5, message="Great PS5 setup!")
        self.assertEqual(self.client.get("/api/reviews").json()["site"]["count"], 0)
        self.client.patch(f"/api/admin/feedback/{fb.uid}", {"published": True}, content_type="application/json", **auth)
        data = self.client.get("/api/reviews").json()
        self.assertEqual(data["site"]["count"], 1)
        self.assertIsNone(data["google"])  # no Places API key in tests

    def test_staff_birthday_mail_attaches_their_photo(self):
        from hub.services.birthdays import run_birthday_wishes
        from hub.services.files import save_upload

        buf = BytesIO()
        Image.new("RGB", (40, 40), (41, 170, 228)).save(buf, "PNG")
        self.boss.avatar = save_upload(SimpleUploadedFile("me.png", buf.getvalue(), "image/png"), self.boss, max_side=128)
        self.boss.dob = timezone.localdate().replace(year=1991)
        self.boss.save()
        mail.outbox.clear()
        self.assertEqual(run_birthday_wishes(), 1)
        msg = mail.outbox[-1]
        self.assertIn("boss@dqd.test", msg.to)
        self.assertTrue(any("birthday" in (a[0] or "") for a in msg.attachments))
        self.assertIn("cid:bdayphoto", msg.alternatives[0][0])


# ───────────────────────── live café ─────────────────────────
LIVE_TEST = {**TEST_SETTINGS, "CHANNEL_LAYERS": {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}}


@override_settings(**LIVE_TEST)
class LiveCafeTests(Base):
    def setUp(self):
        super().setUp()
        st = SiteSetting.get()
        h = timezone.localtime().hour
        st.open_hour, st.close_hour = (h - 2) % 24, (h + 3) % 24  # open right now, whatever time the tests run
        st.save()

    def act(self, auth, code, action, **data):
        return self.post(f"/api/admin/live/{code}/{action}", data, **auth)

    def test_session_lifecycle_history_and_public_privacy(self):
        auth = self.login("boss@dqd.test")
        r = self.act(auth, "PS5-01", "start", players=2, mode="simulator", activity="Gran Turismo 7", note="VIP regulars")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["status"], "occupied")
        pub = self.client.get("/api/live").json()
        s1 = next(s for s in pub["stations"] if s["code"] == "PS5-01")
        self.assertEqual((s1["status"], s1["mode"], s1["players"], s1["activity"]), ("occupied", "simulator", 2, "Gran Turismo 7"))
        self.assertNotIn("note", s1)
        self.assertNotIn("updated_by", s1)
        self.assertEqual(pub["summary"]["occupied"], 1)
        self.assertEqual(pub["summary"]["available"], pub["summary"]["total"] - 1)
        # duplicate session blocked, capacity + mode validated
        self.assertEqual(self.act(auth, "PS5-01", "start", players=1).status_code, 400)
        self.assertEqual(self.act(auth, "PS5-02", "start", players=11).status_code, 400)  # groups up to 10
        self.assertEqual(self.act(auth, "PS5-02", "start", players=1, mode="simulator").status_code, 400)
        self.assertEqual(self.act(auth, "PS5-01", "maintenance").status_code, 400)  # must end the session first
        r = self.act(auth, "PS5-01", "end")
        self.assertEqual(r.json()["status"], "available")
        hist = self.client.get("/api/admin/live", **auth).json()["history"]
        self.assertEqual(hist[0]["event"], "station.session_ended")
        self.assertEqual(hist[0]["actor"], "Boss")
        self.assertIsNotNone(hist[0]["duration_seconds"])

    def test_reserve_maintenance_conflicts_and_service_areas(self):
        auth = self.login("boss@dqd.test")
        later = (timezone.now() + timedelta(hours=2)).isoformat()
        r = self.act(auth, "POOL-01", "reserve", expected_free_at=later)
        self.assertEqual(r.json()["status"], "reserved")
        version = r.json()["version"]
        self.assertEqual(self.act(auth, "POOL-01", "start", players=2, version=version - 1).status_code, 409)  # stale screen
        self.assertEqual(self.act(auth, "POOL-01", "start", players=2, version=version).json()["status"], "occupied")
        self.assertEqual(self.act(auth, "STREAM-01", "maintenance").json()["status"], "maintenance")
        self.assertEqual(self.act(auth, "STREAM-01", "start", players=2).status_code, 400)
        k = self.act(auth, "KITCHEN-01", "busy", activity="Preparing 4 orders")
        self.assertEqual(k.json()["status"], "occupied")
        kp = next(s for s in self.client.get("/api/live").json()["stations"] if s["code"] == "KITCHEN-01")
        self.assertEqual(kp["activity"], "Preparing 4 orders")
        self.assertEqual(self.act(auth, "KITCHEN-01", "start", players=1).status_code, 400)  # not a gaming action

    def test_permissions(self):
        self.assertEqual(self.client.get("/api/live").status_code, 200)  # public
        self.assertIn(self.client.post("/api/admin/live/PS5-01/start", {"players": 1}, content_type="application/json").status_code, (401, 403))
        self.assertEqual(self.act(self.login("player@dqd.test"), "PS5-01", "start", players=1).status_code, 403)
        staff = User.objects.create_user(email="staff@dqd.test", password=self.password, role="admin", permissions=["bookings"], is_verified=True)
        self.assertEqual(self.act(self.login("staff@dqd.test"), "PS5-01", "start", players=1).status_code, 403)
        staff.permissions = ["live"]
        staff.save()
        self.assertEqual(self.act(self.login("staff@dqd.test"), "PS5-01", "start", players=1).status_code, 200)

    def test_closed_venue_shows_idle_places_closed(self):
        auth = self.login("boss@dqd.test")
        self.act(auth, "PS5-02", "start", players=1)
        self.client.patch("/api/admin/site-settings", {"closed_today": True}, content_type="application/json", **auth)
        pub = self.client.get("/api/live").json()
        statuses = {s["code"]: s["status"] for s in pub["stations"]}
        self.assertEqual(statuses["PS5-01"], "closed")
        self.assertEqual(statuses["PS5-02"], "occupied")  # a running session is still shown honestly
        self.assertFalse(pub["cafe"]["open"])


@override_settings(**LIVE_TEST)
class LiveSocketTests(TransactionTestCase):
    serialized_rollback = True  # keep the migrated stations for the other tests

    async def test_socket_gets_snapshot_then_live_events(self):
        from channels.testing import WebsocketCommunicator

        from config.asgi import application

        comm = WebsocketCommunicator(application, "/api/ws/live", headers=[(b"origin", b"http://localhost:5173")])
        connected, _ = await comm.connect()
        self.assertTrue(connected)
        snap = await comm.receive_json_from(timeout=5)
        self.assertEqual(snap["type"], "snapshot")
        self.assertTrue(any(s["code"] == "PS5-01" for s in snap["stations"]))
        boss = await database_sync_to_async(User.objects.create_superuser)("ws-boss@dqd.test", "x-Str0ng-2026")
        from hub.services import live

        await database_sync_to_async(live.apply)("PS5-03", "start", {"players": 2, "activity": "EA FC 26"}, boss)
        msg = await comm.receive_json_from(timeout=5)
        self.assertEqual(msg["event"], "station.session_started")
        self.assertEqual(msg["station"]["status"], "occupied")
        self.assertEqual(msg["summary"]["occupied"], 1)
        await comm.send_json_to({"type": "ping"})
        self.assertEqual((await comm.receive_json_from(timeout=5))["type"], "pong")
        await comm.disconnect()

    async def test_foreign_origin_is_rejected(self):
        from channels.testing import WebsocketCommunicator

        from config.asgi import application

        comm = WebsocketCommunicator(application, "/api/ws/live", headers=[(b"origin", b"https://evil.example")])
        connected, _ = await comm.connect()
        self.assertFalse(connected)


class AdminPeopleTests(Base):
    def test_customer_without_email_gets_one_time_password_and_profile(self):
        sa = self.login("boss@dqd.test")
        r = self.post("/api/admin/customers", {"first_name": "Nila", "phone": "9000000077"}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertFalse(r.json()["password_emailed"])
        self.assertTrue(r.json()["temp_password"].startswith("Dqd-"))
        uid = r.json()["id"]
        prof = self.client.get(f"/api/admin/customers/{uid}/profile", **sa).json()
        self.assertEqual(prof["user"]["first_name"], "Nila")
        self.assertTrue(any(a["action"] == "customer_created" for a in prof["staff_actions"]))
        reset = self.post(f"/api/admin/customers/{uid}/reset-password", {}, **sa).json()
        self.assertTrue(reset["temp_password"].startswith("Dqd-"))
        online = self.client.get("/api/admin/online", **sa).json()
        self.assertGreaterEqual(online["counts"]["staff"], 1)


class AdminOtpLoginTests(Base):
    def test_staff_need_emailed_code_and_wrong_codes_time_out(self):
        cache.clear()
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/auth/login", {"identifier": "boss@dqd.test", "password": self.password}, content_type="application/json")
        body = r.json()
        self.assertTrue(body["otp_required"])
        self.assertNotIn("access", body)  # no tokens before the code
        for _ in range(2):
            bad = self.client.post("/api/auth/login/verify", {"otp_id": body["otp_id"], "code": "000000"}, content_type="application/json")
            self.assertEqual(bad.status_code, 400)
        third = self.client.post("/api/auth/login/verify", {"otp_id": body["otp_id"], "code": "000000"}, content_type="application/json")
        self.assertEqual(third.status_code, 429)
        self.assertIn("15 minutes", third.content.decode())
        good = self.client.post("/api/auth/login/verify", {"otp_id": body["otp_id"], "code": mail.outbox[-1].subject[:6]}, content_type="application/json")
        self.assertEqual(good.status_code, 429)  # still timed out, even with the right code

    def test_players_sign_in_directly(self):
        cache.clear()
        r = self.client.post("/api/auth/login", {"identifier": "player@dqd.test", "password": self.password}, content_type="application/json")
        self.assertIn("access", r.json())


@override_settings(**TEST_SETTINGS, FIREWALL_TRUSTED_IPS=[], FIREWALL_STRIKES=6, FIREWALL_RATE_PER_MIN=40)
class FirewallTests(Base):
    IP = {"REMOTE_ADDR": "198.51.100.23"}

    def setUp(self):
        super().setUp()
        from hub import firewall
        firewall.invalidate()

    def test_probes_scanners_payloads_and_honeypot(self):
        self.assertEqual(self.client.get("/wp-admin/install.php", **self.IP).status_code, 404)
        self.assertEqual(self.client.get("/api/home", HTTP_USER_AGENT="sqlmap/1.7", REMOTE_ADDR="198.51.100.24").status_code, 403)
        self.assertEqual(self.client.get("/api/home?q=1 UNION SELECT password FROM users", REMOTE_ADDR="198.51.100.25").status_code, 400)
        r = self.client.post("/api/auth/login", {"identifier": "x@y.z", "password": "nope", "website": "http://spam"}, content_type="application/json", REMOTE_ADDR="198.51.100.26")
        self.assertEqual(r.status_code, 400)
        from hub.models import FirewallRule
        self.assertTrue(FirewallRule.objects.filter(ip="198.51.100.26", source="auto").exists())  # honeypot = instant ban
        self.assertEqual(self.client.get("/api/home", REMOTE_ADDR="198.51.100.26").status_code, 403)

    def test_repeated_probing_auto_bans_and_admin_can_unban(self):
        for _ in range(2):
            self.client.get("/.env", **self.IP)
        self.assertEqual(self.client.get("/api/home", **self.IP).status_code, 403)
        from hub.models import FirewallRule
        rule = FirewallRule.objects.get(ip=self.IP["REMOTE_ADDR"])
        sa = self.login("boss@dqd.test")
        self.assertEqual(self.client.delete(f"/api/admin/firewall/{rule.uid}", **sa).status_code, 200)
        self.assertEqual(self.client.get("/api/home", **self.IP).status_code, 200)

    def test_flood_limit(self):
        codes = [self.client.get("/api/site", REMOTE_ADDR="198.51.100.40").status_code for _ in range(45)]
        self.assertIn(429, codes)

    def test_manual_rule_and_security_headers(self):
        sa = self.login("boss@dqd.test")
        r = self.post("/api/admin/firewall", {"ip": "203.0.113.0/24", "reason": "Test range", "minutes": 30}, **sa)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.client.get("/api/site", REMOTE_ADDR="203.0.113.99").status_code, 403)
        ok = self.client.get("/api/site", REMOTE_ADDR="192.0.2.10")
        self.assertEqual(ok["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.post("/api/admin/firewall", {"ip": "not-an-ip"}, **sa).status_code, 400)



class PublicIdTests(Base):
    def test_api_exposes_uuids_not_numeric_ids(self):
        r = self.client.get("/api/catalog/game")
        game = next(g for g in r.json() if g["title"] == "PS5 Test")
        self.assertEqual(game["id"], str(self.game.uid))
        self.assertEqual(game["category"], str(self.cat.uid))
        self.assertEqual(self.client.get(f"/api/catalog/game/{self.game.uid}").status_code, 200)
        self.assertEqual(self.client.get(f"/api/catalog/game/{self.game.pk}").status_code, 404)  # numeric ids are not routable
        self.assertEqual(self.client.get(f"/share/game/{self.game.uid}").status_code, 200)

    def test_admin_crud_by_uuid(self):
        sa = self.login("boss@dqd.test")
        r = self.client.patch(f"/api/admin/games/{self.game.uid}", {"title": "PS5 Renamed"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["id"], str(self.game.uid))
        self.assertEqual(self.client.patch(f"/api/admin/games/{self.game.pk}", {"title": "x"}, content_type="application/json", **sa).status_code, 404)


class ResendBackendTests(TestCase):
    def test_payload_and_inline_logo(self):
        from unittest import mock

        from django.test import override_settings

        from hub.mail_backends import ResendEmailBackend, payload
        from hub.services.emails import BrandedEmail

        msg = BrandedEmail("Hi", "plain", "DQD <no-reply@dqd.test>", ["a@dqd.test"], reply_to=["desk@dqd.test"],
                           inline=[("photo", b"img", "image/jpeg", "p.jpg")])
        msg.attach_alternative("<p>hi <img src=cid:photo></p>", "text/html")
        msg.attach("t.pdf", b"%PDF", "application/pdf")
        data = payload(msg)
        self.assertEqual(data["to"], ["a@dqd.test"])
        self.assertEqual(data["reply_to"], ["desk@dqd.test"])
        self.assertIn("<p>hi", data["html"])
        self.assertEqual(data["text"], "plain")
        names = {a["filename"]: a for a in data["attachments"]}
        self.assertEqual(names["t.pdf"]["content_type"], "application/pdf")
        self.assertEqual(names["p.jpg"]["content_id"], "photo")

        ok = mock.Mock(status_code=200, headers={}, json=lambda: {"id": "abc"})
        busy = mock.Mock(status_code=429, headers={"retry-after": "0"}, json=lambda: {})
        with override_settings(RESEND_API_KEY="re_test"), mock.patch("hub.mail_backends.time.sleep"), \
                mock.patch("requests.Session.post", side_effect=[busy, ok]) as post:
            self.assertEqual(ResendEmailBackend().send_messages([msg]), 1)
        self.assertEqual(post.call_count, 2)  # retried once after 429
        keys = {c.kwargs["headers"]["Idempotency-Key"] for c in post.call_args_list}
        self.assertEqual(len(keys), 1)  # same idempotency key on the retry



class ScreensDriveLiveTests(Base):
    def setUp(self):
        super().setUp()
        from hub.models import LiveStation

        site = SiteSetting.get()
        h = timezone.localtime().hour
        site.open_hour, site.close_hour = (h - 2) % 24, (h + 3) % 24  # open right now, whatever time the tests run
        site.save()
        self.st = LiveStation.objects.get(code="PS5-02")
        self.screen = self.st.screen
        self.screen.games.add(self.game)
        self.st.status, self.st.source, self.st.players, self.st.activity = "available", "manual", 0, ""
        self.st.save()

    def station(self):
        from hub.services import live

        return next(x for x in live.snapshot(sync=False)["stations"] if x["code"] == "PS5-02")

    def test_default_screens_exist_and_rename_and_freeze(self):
        names = set(Screen.objects.filter(live_stations__isnull=False).values_list("name", flat=True))
        self.assertTrue({"PS5 Station 1", "PS5 Station 2", "PS5 Station 3", "Mini Theatre", "Pool Table"} <= names)
        sa = self.login("boss@dqd.test")
        r = self.client.patch(f"/api/admin/screens/{self.screen.uid}", {"name": "PS5 Arena", "capacity": 4}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["live_code"], "PS5-02")
        self.assertEqual((self.station()["name"], self.station()["capacity"]), ("PS5 Arena", 4))

        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post(f"/api/admin/screens/{self.screen.uid}/toggle", **sa)
        self.assertEqual(r.json()["status"], "maintenance")
        self.assertEqual((self.station()["status"], self.station()["frozen"]), ("maintenance", True))
        r = self.post("/api/admin/live/PS5-02/start", {"players": 2}, **sa)
        self.assertEqual(r.status_code, 400)  # frozen places can't be changed on the floor
        self.post(f"/api/admin/screens/{self.screen.uid}/toggle", **sa)
        self.assertEqual((self.station()["status"], self.station()["frozen"]), ("available", False))

    def test_bookings_drive_live_status(self):
        from hub.services import live

        now = timezone.now().replace(second=0, microsecond=0)
        b = Booking.objects.create(kind="game", game=self.game, screen=self.screen, user=self.player, players=3,
                                   start_at=now + timedelta(minutes=30), end_at=now + timedelta(minutes=90), status="approved", total=300)
        self.assertIn("PS5-02", live.sync_from_bookings(now=now))
        st = self.station()
        self.assertEqual((st["status"], st["booked"]), ("reserved", True))
        self.assertTrue(st["starts_at"])
        self.assertNotIn("Pat", str(st))  # never the customer's name

        live.sync_from_bookings(now=now + timedelta(minutes=31))
        st = self.station()
        self.assertEqual((st["status"], st["players"], st["game"]["title"]), ("occupied", 3, "PS5 Test"))
        self.assertTrue(st["session_started_at"] and st["expected_free_at"])

        live.sync_from_bookings(now=now + timedelta(minutes=95))
        self.assertEqual(self.station()["status"], "available")

    def test_staff_take_over_a_booked_session(self):
        from hub.services import live

        now = timezone.now()
        Booking.objects.create(kind="game", game=self.game, screen=self.screen, players=2, start_at=now - timedelta(minutes=5),
                               end_at=now + timedelta(minutes=55), status="checked_in", total=200)
        live.sync_from_bookings(now=now)
        self.assertEqual(self.station()["status"], "occupied")
        sa = self.login("boss@dqd.test")
        self.assertEqual(self.post("/api/admin/live/PS5-02/end", **sa).status_code, 200)  # group left early
        live.sync_from_bookings(now=now + timedelta(minutes=1))
        self.assertEqual(self.station()["status"], "available")  # the sync doesn't put it back



class VisitorStatsTests(Base):
    def test_visits_sessions_and_public_counters(self):
        from hub.models import Visitor, VisitStat

        for path in ("/", "/games", "/games"):
            self.client.post("/api/track/visit", {"visitor_id": "v-abc", "last_path": path, "referrer": "https://www.google.com/"},
                             content_type="application/json", REMOTE_ADDR="10.1.2.3")
        v = Visitor.objects.get(visitor_id="v-abc")
        self.assertEqual((v.visits, v.page_views, v.first_path, v.referrer, v.ip), (1, 3, "/", "https://www.google.com/", "10.1.2.3"))
        day = VisitStat.objects.get()
        self.assertEqual((day.views, day.visitors, day.new_visitors), (3, 1, 1))

        st = SiteSetting.get()
        st.stats_base_customers = 500
        st.save()
        cache.clear()
        b = Booking.objects.create(kind="game", game=self.game, user=self.player, players=2, start_at=timezone.now() - timedelta(hours=2),
                                   end_at=timezone.now() - timedelta(hours=1), status="completed", total=200)
        Booking.objects.create(kind="game", game=self.game, guest_name="G", guest_phone="9000000009", players=1, start_at=b.start_at,
                               end_at=b.end_at, status="rejected", total=100)
        r = self.client.get("/api/stats").json()
        self.assertEqual((r["visitors"], r["bookings"], r["happy_customers"]), (1, 1, 501))

    def test_admin_sees_visitor_details_with_email(self):
        auth = self.login("player@dqd.test")
        self.client.post("/api/track/visit", {"visitor_id": "v-pat", "last_path": "/menu"}, content_type="application/json", **auth)
        sa = self.login("boss@dqd.test")
        r = self.client.get("/api/admin/visitors?q=player@dqd", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        row = r.json()["results"][0]
        self.assertEqual((row["id"], row["email"], row["email_source"]), ("v-pat", "player@dqd.test", "account"))
        self.assertIn("summary", r.json())
        self.assertEqual(len(r.json()["daily"]), 14)
        self.assertEqual(self.client.get("/api/admin/visitors", **self.login("player@dqd.test")).status_code, 403)



class AstroDatesTests(TestCase):
    """Moon festivals are computed for any year; they agree with published dates."""

    def test_computed_dates_match_published_ones(self):
        from datetime import date as D

        from hub.services import astro

        self.assertEqual(astro.diwali(2025), D(2025, 10, 20))
        self.assertEqual(astro.diwali(2026), D(2026, 11, 8))
        self.assertEqual(astro.onam(2024), D(2024, 9, 15))  # two Thiruvonams in Chingam → the second
        self.assertEqual(astro.onam(2025), D(2025, 9, 5))
        self.assertEqual(astro.onam(2026), D(2026, 8, 26))
        self.assertEqual(astro.ramadan(2026), D(2026, 2, 19))
        self.assertEqual(astro.eid_ul_fitr(2026), D(2026, 3, 20))
        self.assertEqual(astro.eid_al_adha(2026), D(2026, 5, 27))
        for key, fn in astro.COMPUTED.items():  # every year after the table still gets a date
            self.assertIsNotNone(fn(2033), key)

    def test_years_beyond_the_table_are_computed(self):
        from hub.services import seasons

        d, src = seasons.season_date_source("diwali", 2034)
        self.assertEqual((d.year, src), (2034, "computed"))
        self.assertEqual(seasons.season_date_source("diwali", 2027)[1], "table")



class NewYearTimingTests(TestCase):
    def test_new_year_effects_eve_greeting_at_midnight(self):
        from datetime import date as D

        from hub.services import seasons

        st = SiteSetting.get()
        st.season_mode = "auto"
        st.save()
        self.assertNotEqual((seasons.current(st, today=D(2026, 12, 30)) or {}).get("key"), "new_year")  # not before the eve
        eve = seasons.current(st, today=D(2026, 12, 31))
        self.assertEqual(eve["key"], "new_year")
        self.assertEqual(eve["greet_from"], "2027-01-01T00:00:00+05:30")  # greeting waits for midnight
        self.assertEqual(seasons.current(st, today=D(2027, 1, 1))["key"], "new_year")
        self.assertNotEqual((seasons.current(st, today=D(2027, 1, 2)) or {}).get("key"), "new_year")



class BroadcastTests(Base):
    def test_admin_sends_in_app_and_email_with_attachment_to_filtered_players(self):
        other = User.objects.create_user(email="sam@dqd.test", password=self.password, phone="9000000002", first_name="Sam", is_verified=True)
        Booking.objects.create(kind="game", game=self.game, user=self.player, players=1, start_at=timezone.now() - timedelta(days=3),
                               end_at=timezone.now() - timedelta(days=3, hours=-1), status="completed", total=100)
        sa = self.login("boss@dqd.test")
        spec = {"scope": "filtered", "filters": {"booked_within_days": 30}}
        r = self.post("/api/admin/broadcasts/preview", {"audience": spec}, **sa)
        self.assertEqual(r.json()["count"], 1)  # only Pat booked recently
        mail.outbox.clear()
        doc = SimpleUploadedFile("offer.pdf", b"%PDF-1.4 test", content_type="application/pdf")
        import json

        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/admin/broadcasts", {"subject": "Weekend offer", "message": "20% off this weekend!",
                                 "channels": ["in_app", "email"], "audience": json.dumps(spec), "attachment": doc}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual((r.json()["recipients"], r.json()["attachment"]["name"]), (1, "offer.pdf"))
        self.assertEqual([m.to for m in mail.outbox], [["player@dqd.test"]])
        self.assertTrue(any(a[0] == "offer.pdf" for a in mail.outbox[0].attachments))

        auth = self.login("player@dqd.test")
        notes = self.client.get("/api/me/notifications", **auth).json()
        self.assertEqual((notes["unread"], notes["results"][0]["title"]), (1, "Weekend offer"))
        nid = notes["results"][0]["id"]
        self.assertEqual(self.client.get(f"/api/me/notifications/{nid}/attachment", **auth).status_code, 200)
        self.post("/api/me/notifications/read", {"id": nid}, **auth)
        self.assertEqual(self.client.get("/api/me/notifications", **auth).json()["unread"], 0)
        # Sam got nothing and can't open Pat's attachment
        sam = self.login("sam@dqd.test")
        self.assertEqual(self.client.get("/api/me/notifications", **sam).json()["unread"], 0)
        self.assertEqual(self.client.get(f"/api/me/notifications/{nid}/attachment", **sam).status_code, 404)
        self.assertEqual(self.client.post("/api/admin/broadcasts", {}, **sam).status_code, 403)
        self.assertTrue(other.pk)


class FestivalMailTests(Base):
    def test_staff_get_different_wishes_then_recent_players_get_one_booking_nudge(self):
        from hub.services import festival_mail

        for i in range(3):
            User.objects.create_user(email=f"admin{i}@dqd.test", password=self.password, role="admin", first_name=f"A{i}")
        Booking.objects.create(kind="game", game=self.game, user=self.player, players=1, start_at=timezone.now() - timedelta(days=20),
                               end_at=timezone.now() - timedelta(days=20, hours=-1), status="completed", total=100)
        lapsed = User.objects.create_user(email="old@dqd.test", password=self.password, phone="9000000003", first_name="Old")
        Booking.objects.create(kind="game", game=self.game, user=lapsed, players=1, start_at=timezone.now() - timedelta(days=90),
                               end_at=timezone.now() - timedelta(days=90, hours=-1), status="completed", total=100)
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            out = festival_mail.send_season_greetings("onam", 2026)
        self.assertEqual((out["staff"], out["customers"]), (4, 1))  # boss + 3 admins; only the recent player
        staff_mails = [m for m in mail.outbox if m.to[0] != "player@dqd.test"]
        bodies = {m.alternatives[0][0] for m in staff_mails}
        self.assertEqual(len(bodies), 4)  # nobody got the same message
        self.assertTrue(all("ഓണാശംസകൾ" in m.subject for m in staff_mails))
        self.assertFalse(any("old@dqd.test" in m.to for m in mail.outbox))
        self.assertEqual(self.player.notifications.count(), 1)
        # running again sends nothing new
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            again = festival_mail.send_season_greetings("onam", 2026)
        self.assertEqual((again["staff"], again["customers"], len(mail.outbox)), (0, 0, 0))



@override_settings(EMAIL_DAILY_LIMIT=5, EMAIL_MONTHLY_LIMIT=3000, EMAIL_CRITICAL_RESERVE=2)
class EmailQuotaTests(Base):
    def test_bulk_stops_first_critical_keeps_a_reserve_then_everything_stops(self):
        from hub.models import EmailLog
        from hub.services import emails, mail_quota

        sa = self.login("boss@dqd.test")  # (the staff sign-in code is an email too — start the count after it)
        EmailLog.objects.all().delete()
        cache.clear()
        sent = [emails.send("broadcast", f"p{i}@dqd.test", "Offer", {"message": "hi"}) for i in range(5)]
        self.assertEqual(sent, [True, True, True, False, False])  # bulk may use 5 - 2 reserved = 3
        self.assertTrue(emails.send("otp", "a@dqd.test", "Code", {"code": "123456"}))  # codes still go out
        self.assertTrue(emails.send("booking_approved", "b@dqd.test", "Ticket", {}))
        self.assertFalse(emails.send("otp", "c@dqd.test", "Code", {"code": "1"}))   # daily limit reached
        self.assertEqual(mail_quota.usage()[0], 5)
        self.assertEqual(EmailLog.objects.filter(status="blocked").count(), 3)
        summary = self.client.get("/api/admin/email-usage", **sa).json()
        self.assertEqual((summary["daily_limit"], summary["monthly_limit"]), (5, 3000))
        self.assertTrue(summary["exhausted"])

    def test_website_is_told_when_a_code_cannot_be_emailed(self):
        from hub.services import emails

        cache.clear()
        for i in range(5):
            emails.send("otp", f"x{i}@dqd.test", "Code", {"code": "1"})
        r = self.post("/api/auth/signup", {"first_name": "New", "email": "new@dqd.test", "phone": "9000000077", "password": self.password,
                                           "gender": "other", "dob": "2000-01-01"})
        self.assertEqual(r.get("X-Email-Quota"), "exhausted", r.content)

    def test_broadcast_pauses_at_the_limit_and_resumes_without_duplicates(self):
        import json

        from hub.models import Broadcast
        from hub.services import broadcasts, mail_quota

        for i in range(4):
            User.objects.create_user(email=f"fan{i}@dqd.test", password=self.password, phone=f"90000001{i:02d}", first_name=f"F{i}")
        sa = self.login("boss@dqd.test")
        from hub.models import EmailLog

        EmailLog.objects.all().delete()  # (the staff sign-in code above used one email)
        cache.clear()
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/admin/broadcasts", {"subject": "Hi", "message": "Hello", "channels": ["email"],
                                                           "audience": json.dumps({"scope": "all"})}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        b = Broadcast.objects.get(uid=r.json()["id"])
        self.assertEqual((b.status, b.emailed, len(mail.outbox)), ("paused", 3, 3))  # 5 players, bulk allowance 3
        # next day: the limit resets and the rest go out — nobody gets it twice
        cache.clear()
        EmailLog.objects.all().delete()
        self.assertEqual(broadcasts.resume_paused(), 1)
        b.refresh_from_db()
        self.assertEqual((b.status, b.emailed, len(mail.outbox)), ("sent", 5, 5))
        self.assertEqual(len({m.to[0] for m in mail.outbox}), 5)
        self.assertTrue(mail_quota.remaining("bulk") >= 0)


@override_settings(GOOGLE_PLACES_API_KEY="test-key", GOOGLE_PLACE_ID="ChIJtest")
class GoogleReviewsTests(TestCase):
    def test_reviews_page_reads_places_api_new_and_caches(self):
        from unittest import mock

        cache.clear()
        body = {"displayName": {"text": "DQD Gaming Hub"}, "rating": 4.8, "userRatingCount": 212, "googleMapsUri": "https://maps.google.com/?cid=1",
                "reviews": [{"rating": 5, "text": {"text": "Adipoli place!"}, "relativePublishTimeDescription": "a week ago",
                             "publishTime": "2026-11-20T10:00:00Z", "authorAttribution": {"displayName": "Anu", "photoUri": "https://x/p.jpg"}}]}
        resp = mock.Mock(ok=True, status_code=200, json=lambda: body)
        with mock.patch("requests.get", return_value=resp) as get:
            g = self.client.get("/api/reviews").json()["google"]
            self.client.get("/api/reviews")  # second view comes from the cache
        self.assertEqual(get.call_count, 1)
        url, kwargs = get.call_args[0][0], get.call_args[1]
        self.assertEqual(url, "https://places.googleapis.com/v1/places/ChIJtest")
        self.assertEqual(kwargs["headers"]["X-Goog-Api-Key"], "test-key")
        self.assertEqual((g["rating"], g["total"], g["reviews"][0]["author"], g["reviews"][0]["text"]), (4.8, 212, "Anu", "Adipoli place!"))

    def test_google_error_falls_back_quietly(self):
        from unittest import mock

        cache.clear()
        bad = mock.Mock(ok=False, status_code=403, text="API not enabled")
        with mock.patch("requests.get", return_value=bad):
            r = self.client.get("/api/reviews")
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.json()["google"])  # on-site reviews still show



class GroupSizeTests(Base):
    def test_groups_up_to_ten_on_any_free_screen(self):
        auth = self.login("player@dqd.test")
        self.assertEqual(self.book(auth, hour=18, players=10).status_code, 201)  # game max_players is 4, screens seat 4
        r = self.book(auth, hour=19, players=11)
        self.assertEqual(r.status_code, 400)
        self.assertIn("10", r.json()["errors"]["players"])

    def test_live_place_takes_a_group_of_ten(self):
        from hub.models import LiveStation

        st = LiveStation.objects.get(code="PS5-02")
        st.status = "available"
        st.save()
        site = SiteSetting.get()
        h = timezone.localtime().hour
        site.open_hour, site.close_hour = (h - 2) % 24, (h + 3) % 24
        site.save()
        sa = self.login("boss@dqd.test")
        r = self.post("/api/admin/live/PS5-02/start", {"players": 10}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["players"], 10)
        self.assertEqual(self.post("/api/admin/live/PS5-02/update", {"players": 11}, **sa).status_code, 400)


class LoyaltyWhatsAppTests(Base):
    def test_points_with_optional_whatsapp_and_resend_from_history(self):
        sa = self.login("boss@dqd.test")
        # Without the WhatsApp option nothing changes: no link.
        r = self.post("/api/admin/loyalty", {"user_id": str(self.player.id), "points": 100, "reason": "Welcome bonus"}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertNotIn("whatsapp_url", r.json())
        self.assertEqual(r.json()["balance"], 100)
        # With it: a wa.me link to the player's mobile with the points, reason and balance.
        r = self.post("/api/admin/loyalty", {"user_id": str(self.player.id), "points": 50, "reason": "Birthday gift", "whatsapp": True}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        url = r.json()["whatsapp_url"]
        self.assertTrue(url.startswith("https://wa.me/919000000001?text="))
        self.assertIn("50%20loyalty%20points", url)
        self.assertIn("150%20points", url)
        # Any history row can be sent later.
        r = self.post(f"/api/admin/loyalty/{r.json()['id']}/whatsapp", {}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["whatsapp_url"].startswith("https://wa.me/919000000001"))

    def test_player_without_mobile_needs_a_number(self):
        self.player.phone = None
        self.player.save()
        sa = self.login("boss@dqd.test")
        r = self.post("/api/admin/loyalty", {"user_id": str(self.player.id), "points": 10, "whatsapp": True}, **sa)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.player.loyalty.count(), 0)  # nothing saved when the message can't be sent
        r = self.post("/api/admin/loyalty", {"user_id": str(self.player.id), "points": 10, "whatsapp": True, "whatsapp_phone": "98765 43210"}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.player.refresh_from_db()
        self.assertEqual(self.player.phone, "919876543210")


class SidebarPermissionTests(Base):
    def test_catalog_matches_sidebar_and_sections_are_separate(self):
        sa = self.login("boss@dqd.test")
        rows = self.client.get("/api/admin/permissions", **sa).json()
        labels = [r["label"] for r in rows]
        for name in ("Dashboard", "WhatsApp bookings", "Screens & spaces", "Food & drinks", "Birthdays", "Website visitors",
                     "Staff & permissions", "Firewall", "Hours, season & settings"):
            self.assertIn(name, labels)
        locked = {r["key"] for r in rows if r["locked"]}
        self.assertEqual(locked, {"staff", "firewall"})
        # A locked section can't be given to staff.
        r = self.post("/api/admin/staff", {"email": "x@dqd.test", "first_name": "X", "permissions": ["firewall"]}, **sa)
        self.assertEqual(r.status_code, 400)
        # Birthdays alone opens Birthdays, not Customers or Website visitors.
        u = User.objects.create_user(email="bday@dqd.test", password=self.password, first_name="B", role="admin", permissions=["birthdays"])
        u.is_verified = True
        u.save()
        auth = self.login("bday@dqd.test")
        self.assertEqual(self.client.get("/api/admin/birthdays", **auth).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/customers", **auth).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/visitors", **auth).status_code, 403)


class ActivityLogCoverageTests(Base):
    def test_visitors_and_signed_in_users_are_logged(self):
        from hub.models import ActivityLog

        # Visitor (no account): page view, a failed form and a browser error, all linked by visitor id.
        hdr = {"HTTP_X_VISITOR_ID": "v-anon"}
        self.post("/api/track/visit", {"visitor_id": "v-anon", "last_path": "/games"}, **hdr)
        self.post("/api/auth/signup", {"email": "bad"}, **hdr)
        self.post("/api/track/error", {"message": "boom", "path": "/games"}, **hdr)
        rows = ActivityLog.objects.filter(meta__visitor_id="v-anon")
        self.assertEqual({r.action for r in rows}, {"page_view", "validation_failed", "browser_error"})
        self.assertTrue(all(r.actor is None and r.actor_label == "Visitor" for r in rows))
        failed = rows.get(action="validation_failed")
        self.assertIn("email", failed.meta["fields"])
        self.assertNotIn("bad", str(failed.meta))  # field names only, never what was typed
        # Signed-in player: a change with no specific log gets a generic entry; denied admin access is logged.
        auth = self.login("player@dqd.test")
        self.post("/api/me/notifications/read", {}, **auth)
        self.client.get("/api/admin/bookings", **auth)
        mine = ActivityLog.objects.filter(actor=self.player)
        self.assertTrue(mine.filter(action="submitted", target="/api/me/notifications/read").exists())
        self.assertTrue(mine.filter(action="access_denied", level="warning").exists())
        # Admin filters by who did it.
        sa = self.login("boss@dqd.test")
        vis = self.client.get("/api/admin/logs?who=visitors&limit=100", **sa).json()["results"]
        self.assertTrue(vis and all(r["actor"] is None for r in vis))
        players = self.client.get("/api/admin/logs?who=players&limit=100", **sa).json()["results"]
        self.assertTrue(players and all(r["actor"] == str(self.player.id) for r in players))
