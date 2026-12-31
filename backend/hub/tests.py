"""End-to-end API tests.  Run:  python manage.py test hub

Covers health, auth (OTP signup, lockouts, OTP timeout), roles & permissions, bookings and capacity,
loyalty earning/claiming/refunds, WhatsApp lead confirmation, feedback, seasons and encrypted backups.
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from io import BytesIO

from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from channels.db import database_sync_to_async
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image

from hub.models import OTP, ActivityLog, Booking, GameDurationPrice, ComboPack, Feedback, Game, GameCategory, GuestLead, Screen, SiteSetting, StoredFile, User
from hub.services import seasons
from hub.services.tickets import reviews_qr_url, ticket_token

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


class TruncateDataTests(Base):
    def test_truncate_levels_and_safety(self):
        from io import StringIO

        from django.core.management import CommandError, call_command

        from hub.models import ActivityLog, LiveStation

        st = SiteSetting.get()
        st.open_hour = 9
        st.save()
        auth = self.login("player@dqd.test")
        self.assertEqual(self.book(auth).status_code, 201)
        staff = User.objects.create_user(email="staff@dqd.test", password=self.password, role="admin", is_verified=True)
        with self.assertRaises(CommandError):  # DEBUG is off in tests = looks like production
            call_command("truncate_data", yes=True, stdout=StringIO())
        call_command("truncate_data", dry_run=True, stdout=StringIO())
        self.assertEqual(Booking.objects.count(), 1)  # dry run deletes nothing

        call_command("truncate_data", yes=True, production=True, stdout=StringIO())
        self.assertEqual(Booking.objects.count(), 0)
        self.assertFalse(User.objects.filter(role="user").exists())
        self.assertTrue(User.objects.filter(pk=staff.pk).exists())  # staff + catalogue kept by default
        self.assertTrue(Game.objects.filter(pk=self.game.pk).exists())
        self.assertTrue(LiveStation.objects.exists())  # floor layout kept
        self.assertEqual(ActivityLog.objects.get().action, "data_truncated")

        call_command("truncate_data", all=True, yes=True, production=True, stdout=StringIO())
        self.assertFalse(Game.objects.exists())
        self.assertFalse(User.objects.filter(pk=staff.pk).exists())
        self.assertTrue(User.objects.filter(pk=self.boss.pk).exists())  # super admin always kept
        self.assertEqual(SiteSetting.get().open_hour, 9)  # settings untouched


class FinanceCategoryTests(Base):
    def test_typed_categories_are_tidied_and_listed(self):
        auth = self.login("boss@dqd.test")
        r = self.post("/api/admin/finance", {"date": self.day, "kind": "expense", "category": "  water   bill ", "title": "Water", "amount": "300"}, **auth)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["category"], "Water bill")
        again = self.post("/api/admin/finance", {"date": self.day, "kind": "expense", "category": "WATER BILL", "title": "Water 2", "amount": "200"}, **auth)
        self.assertEqual(again.json()["category"], "Water bill")  # same category, existing spelling
        cats = self.client.get("/api/admin/finance/categories", **auth).json()
        self.assertEqual(cats["expense"], ["Water bill"])
        self.assertEqual(cats["income"], [])


class AuthTests(Base):
    def test_signup_with_otp(self):
        r = self.post("/api/auth/signup", {"first_name": "New", "last_name": "P", "email": "new@dqd.test", "phone": "9123456789",
                                           "password": self.password, "gender": "female", "dob": "2000-02-02"})
        self.assertEqual(r.status_code, 200, r.content)
        code = next(w for w in mail.outbox[-1].body.split() if w.isdigit() and len(w) == 6)
        r = self.post("/api/auth/signup/verify", {"otp_id": r.json()["otp_id"], "code": code})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(User.objects.filter(email="new@dqd.test", phone="919123456789").exists())

    def test_change_email_with_code_to_new_address(self):
        auth = self.login("boss@dqd.test")
        bad = self.post("/api/auth/me/email", {"email": "player@dqd.test", "current_password": self.password}, **auth)
        self.assertEqual(bad.json()["errors"]["email"], "Another account already uses this email.")
        wrong = self.post("/api/auth/me/email", {"email": "owner@dqd.test", "current_password": "nope"}, **auth)
        self.assertIn("current_password", wrong.json()["errors"])
        mail.outbox.clear()
        r = self.post("/api/auth/me/email", {"email": "Owner@DQD.test", "current_password": self.password}, **auth)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(mail.outbox[-1].to, ["owner@dqd.test"])  # the code goes to the NEW address
        code = mail.outbox[-1].subject[:6]
        self.assertEqual(User.objects.get(pk=self.boss.pk).email, "boss@dqd.test")  # nothing changes before the code
        mail.outbox.clear()
        ok = self.post("/api/auth/me/email/verify", {"otp_id": r.json()["otp_id"], "code": code}, **auth)
        self.assertEqual(ok.status_code, 200, ok.content)
        self.assertEqual(ok.json()["email"], "owner@dqd.test")
        self.assertEqual(mail.outbox[-1].to, ["boss@dqd.test"])  # heads-up to the old address
        self.assertEqual(mail.outbox[-1].subject, "Your DQD Gaming email was changed")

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

    def test_super_admin_promotes_and_demotes_staff(self):
        desk = User.objects.create_user("desk2@dqd.test", self.password, role="admin", permissions=["bookings"], is_verified=True)
        sa = self.login("boss@dqd.test")
        base = f"/api/admin/staff/{desk.pk}"
        self.assertEqual(self.post(f"{base}/role", {"role": "owner"}, **sa).status_code, 400)
        r = self.post(f"{base}/role", {"role": "super_admin"}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        desk.refresh_from_db()
        self.assertTrue(desk.is_super_admin)
        self.assertIn(str(desk.pk), [u["id"] for u in self.client.get("/api/admin/staff", **sa).json()])  # still listed
        # another super admin can't be suspended, edited or deleted until demoted; nobody can change their own role
        self.assertEqual(self.post(f"{base}/toggle", **sa).status_code, 400)
        self.assertEqual(self.client.delete(base, **sa).status_code, 400)
        self.assertEqual(self.post(f"/api/admin/staff/{self.boss.pk}/role", {"role": "admin"}, **sa).status_code, 400)
        r = self.post(f"{base}/role", {"role": "admin"}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        desk.refresh_from_db()
        self.assertEqual((desk.role, desk.permissions), ("admin", ["bookings"]))  # section permissions kept
        self.assertTrue(ActivityLog.objects.filter(action="staff_demoted_to_staff").exists())
        # a suspended staff member can't be promoted; a demoted one can't use the staff page
        desk.status = "suspended"
        desk.save()
        self.assertEqual(self.post(f"{base}/role", {"role": "super_admin"}, **sa).status_code, 400)
        desk.status = "active"
        desk.save()
        self.assertEqual(self.client.get("/api/admin/staff", **self.login("desk2@dqd.test")).status_code, 403)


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


    def test_admin_edits_end_time_and_amount_paid(self):
        auth = self.login("player@dqd.test")
        first = self.book(auth, hour=16).json()["code"]
        second = self.book(auth, hour=18).json()["code"]
        sa = self.login("boss@dqd.test")
        url = f"/api/admin/bookings/{first}"
        b1 = Booking.objects.get(code=first)
        # stay longer: 16:00 -> 17:30
        r = self.client.patch(url, {"end_time": "17:30"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        b1.refresh_from_db()
        self.assertEqual(timezone.localtime(b1.end_at).strftime("%H:%M"), "17:30")
        # running into the next booking on the same screen is refused
        b2 = Booking.objects.get(code=second)
        b2.screen = b1.screen
        b2.save()
        r = self.client.patch(url, {"end_time": "18:30"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 400)
        self.assertIn("end_time", r.json()["errors"])
        # amount paid: only once paid, defaults to the total, then editable
        self.assertEqual(self.client.patch(url, {"amount_paid": "300"}, content_type="application/json", **sa).status_code, 400)
        r = self.post(f"{url}/paid", {"method": "upi"}, **sa)
        self.assertEqual(r.json()["amount_paid"], r.json()["total"])
        r = self.post(f"{url}/paid", {"method": "cash", "amount": "450"}, **sa)
        self.assertEqual(r.json()["amount_paid"], "450.00")
        self.assertEqual(self.client.patch(url, {"amount_paid": "-5"}, content_type="application/json", **sa).status_code, 400)
        r = self.client.patch(url, {"amount_paid": "500"}, content_type="application/json", **sa)
        self.assertEqual(r.json()["amount_paid"], "500.00")
        self.assertEqual(Decimal(str(self.client.get(f"/api/admin/finance-summary?from={self.day}&to={self.day}", **sa).json()["booking_revenue"])), Decimal("500"))
        self.assertIsNone(self.post(f"{url}/unpaid", **sa).json()["amount_paid"])


class DurationPriceTests(Base):
    def setUp(self):
        super().setUp()
        for minutes, price in ((30, 60), (60, 100), (120, 160)):
            GameDurationPrice.objects.create(game=self.game, minutes=minutes, price=price)

    def quote(self, hours, players=2, hour=16):
        return self.post("/api/quote", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": f"{hour}:00",
                                        "hours": hours, "players": players})

    def test_prices_by_length_times_players(self):
        self.assertEqual(self.game.price_for_minutes(120), 160)  # exact match
        self.assertEqual(self.game.price_for_minutes(180), 260)  # 2 hr + 1 hr beats three 1 hr (300)
        self.assertEqual(self.game.price_for_minutes(90), 160)   # 1 hr + 30 min
        r = self.quote(2, players=3)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["total"], 480)  # 160 per player x 3
        r = self.quote("0.5", players=2)
        self.assertEqual((r.status_code, r.json()["total"]), (200, 120))

    def test_half_hour_booking_and_whole_hours_without_prices(self):
        auth = self.login("player@dqd.test")
        r = self.post("/api/me/bookings", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "16:00",
                                           "hours": "0.5", "players": 1}, **auth)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual((b.hours, b.total), (0.5, 60))
        GameDurationPrice.objects.all().delete()
        self.assertEqual(self.quote("0.5").status_code, 400)  # per-hour games take whole hours only
        self.assertEqual(self.quote(1).json()["total"], 200)

    def test_staff_can_lower_the_final_price_only(self):
        sa = self.login("boss@dqd.test")
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "16:00", "hours": 1, "players": 2,
                "guest_name": "Walk In", "guest_phone": "9000000055"}
        r = self.post("/api/admin/bookings", {**body, "final_total": "250"}, **sa)
        self.assertEqual(r.status_code, 400)
        self.assertIn("final_total", r.json()["errors"])
        self.assertFalse(Booking.objects.exists())  # nothing created when the price is refused
        r = self.post("/api/admin/bookings", {**body, "final_total": "150"}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual((b.subtotal, b.discount, b.total), (200, 50, 150))
        self.assertTrue(b.price_breakdown[-1]["staff"])

    def test_game_form_saves_duration_prices(self):
        sa = self.login("boss@dqd.test")
        url = f"/api/admin/games/{self.game.uid}"
        r = self.client.patch(url, {"duration_prices": [{"minutes": 30, "price": 70}, {"minutes": 60, "price": 110}]}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual([(p["minutes"], p["price"]) for p in r.json()["duration_prices"]], [(30, "70.00"), (60, "110.00")])
        r = self.client.patch(url, {"duration_prices": [{"minutes": 45, "price": 70}]}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 400)


class BookingTimesTests(Base):
    """Admin → Settings → Booking times: the gap between start times, the admin's own times, typed times."""

    def setUp(self):
        super().setUp()
        st = SiteSetting.get()
        st.open_hour, st.close_hour = 15, 3  # 3 PM - 3 AM, past midnight like the real venue
        st.save()
        self.sa = self.login("boss@dqd.test")
        self.weekday = (timezone.localdate() + timedelta(days=1)).weekday()

    def settings(self, **data):
        return self.client.patch("/api/admin/site-settings", data, content_type="application/json", **self.sa)

    def slots(self, hours=1, day=None, **extra):
        r = self.client.get("/api/slots", {"kind": "game", "id": str(self.game.uid), "date": day or self.day, "players": 2, "hours": hours, **extra})
        self.assertEqual(r.status_code, 200, r.content)
        return [x["time"] for x in r.json()["slots"]]

    def quote(self, time, hours=1, auth=None, **extra):
        return self.post("/api/quote", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": time, "hours": hours,
                                        "players": 2, **extra}, **(auth or {}))

    def test_gap_between_start_times(self):
        self.assertEqual(self.slots(), ["15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00", "02:00"])
        self.assertEqual(self.slots(hours=3)[-1], "00:00")  # the last start leaves room for the whole session
        self.assertEqual(self.settings(slot_minutes=30).json()["slot_minutes"], 30)
        half = self.slots()
        self.assertEqual((half[:3], half[-1]), (["15:00", "15:30", "16:00"], "02:00"))
        self.assertEqual(self.settings(slot_minutes=15).status_code, 200)
        self.assertEqual(len(self.slots()), 45)  # 3 PM … 2 AM
        for bad in (45, "often", None):
            self.assertIn("slot_minutes", self.settings(slot_minutes=bad).json()["errors"])

    def test_own_times_by_weekday_and_date(self):
        other = (self.weekday + 1) % 7
        r = self.settings(custom_times=[{"time": "00:45"}, {"time": "16:20", "days": [self.weekday]}, {"time": "17:10", "days": [other]},
                                        {"time": "18:40", "date": self.day}, {"time": "16:20", "days": [self.weekday]}])
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual([x["time"] for x in r.json()["custom_times"]], ["16:20", "17:10", "18:40", "00:45"])  # night order, no repeats
        times = self.slots()
        self.assertEqual(times[:6], ["15:00", "16:00", "16:20", "17:00", "18:00", "18:40"])
        self.assertIn("00:45", times)
        self.assertNotIn("17:10", times)
        # the website gets them too, for the WhatsApp form
        booking = self.client.get("/api/site").json()["booking"]
        self.assertEqual((booking["slot_minutes"], booking["any_time"], len(booking["times"])), (60, True, 4))
        # only the admin's own times
        self.assertEqual(self.settings(slot_minutes=0).status_code, 200)
        self.assertEqual(self.slots(), ["16:20", "18:40", "00:45"])
        self.assertIn("slot_minutes", self.settings(custom_times=[]).json()["errors"])  # customers would have no times at all

    def test_own_times_are_checked(self):
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        for rows, text in (([{"time": "11:00"}], "outside your opening hours (3 PM to 3 AM)"), ([{"time": "25:00"}], "Pick a time"),
                           ([{"time": "16:20", "days": [9]}], "Pick the days"), ([{"time": "16:20", "date": yesterday}], "already passed"),
                           ("soon", "list of times"), ([{"time": "16:20", "date": "someday"}], "Pick the days")):
            r = self.settings(custom_times=rows)
            self.assertEqual(r.status_code, 400, rows)
            self.assertIn(text, str(r.json()["errors"]["custom_times"]), rows)
        # shorter opening hours: times that no longer fit stop showing, and saving other settings still works
        self.settings(custom_times=[{"time": "02:15"}])
        self.assertIn("02:00", self.slots())
        self.assertEqual(self.settings(close_hour=1).status_code, 200)
        self.assertNotIn("02:15", self.slots("0.5"))

    def test_typed_times_can_be_switched_off(self):
        self.assertEqual(self.quote("16:25").status_code, 200)  # any minute is fine by default
        self.settings(any_time=False, custom_times=[{"time": "17:35"}])
        r = self.quote("16:25")
        self.assertEqual(r.status_code, 400)
        self.assertIn("start times shown", str(r.json()["errors"]["time"]))
        self.assertEqual([self.quote(t).status_code for t in ("16:00", "17:35", "01:00")], [200, 200, 200])
        self.assertFalse(self.client.get("/api/slots", {"kind": "game", "id": str(self.game.uid), "date": self.day}).json()["any_time"])
        lead = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "players": 2, "phone": "9876543210"}
        self.assertIn("time", self.post("/api/track/guest-booking", {**lead, "time": "16:25"}).json()["errors"])
        self.assertEqual(self.post("/api/track/guest-booking", {**lead, "time": "17:35"}).status_code, 200)
        self.assertEqual(self.quote("16:25", auth=self.sa).status_code, 200)  # staff choose any time

    def test_after_midnight_tonight_can_still_be_booked(self):
        from unittest import mock

        night = timezone.make_aware(datetime(2027, 1, 1, 0, 40))  # New Year's night, open until 3 AM
        with mock.patch("django.utils.timezone.now", return_value=night):
            body = {"kind": "game", "item_id": str(self.game.uid), "date": "2026-12-31", "players": 2, "hours": 1}
            r = self.post("/api/quote", {**body, "time": "01:00"})
            self.assertEqual((r.status_code, r.json()["start_at"][:16]), (200, "2027-01-01T01:00"), r.content)
            self.assertIn("already passed", str(self.post("/api/quote", {**body, "time": "23:00"}).json()["errors"]["time"]))
            self.assertIn("already passed", str(self.post("/api/quote", {**body, "date": "2026-12-30", "time": "01:00"}).json()["errors"]["date"]))
            open_now = [x["time"] for x in self.client.get("/api/slots", {"kind": "game", "id": str(self.game.uid), "date": "2026-12-31"}).json()["slots"] if x["available"]]
            self.assertEqual(open_now, ["01:00", "02:00"])

    def test_staff_custom_length_and_hours(self):
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "players": 2, "guest_name": "Walk In", "guest_phone": "9000000055"}
        r = self.post("/api/admin/bookings", {**body, "time": "16:20", "hours": 1.5}, **self.sa)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual((f"{timezone.localtime(b.start_at):%H:%M}", b.hours, b.total), ("16:20", 1.5, 300))  # 100 an hour x 2 x 1.5
        # a private morning party: only when staff say so
        r = self.post("/api/admin/bookings", {**body, "time": "11:00", "hours": 8}, **self.sa)
        self.assertIn("We're open 3 PM to 3 AM", str(r.json()["errors"]["time"]))
        r = self.post("/api/admin/bookings", {**body, "time": "11:00", "hours": 8, "outside_hours": True}, **self.sa)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertEqual((timezone.localtime(b.start_at).date().isoformat(), f"{timezone.localtime(b.end_at):%H:%M}"), (self.day, "19:00"))
        # running late after closing stays the same night
        r = self.post("/api/admin/bookings", {**body, "time": "02:00", "hours": 2, "outside_hours": True}, **self.sa)
        self.assertEqual((timezone.localtime(Booking.objects.get(code=r.json()["code"]).start_at).date() - timedelta(days=1)).isoformat(), self.day)
        # customers can't use the switch
        auth = self.login("player@dqd.test")
        self.assertEqual(self.book(auth, hour=11, outside_hours=True).status_code, 400)

    def test_whatsapp_request_keeps_the_length_and_price(self):
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "18:00", "players": 3, "phone": "98765 43210", "name": "Asha"}
        r = self.post("/api/track/guest-booking", {**body, "hours": 2})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("Time: 6:00 PM for 2 hrs", r.json()["message"])
        self.assertIn("Price shown: ₹600", r.json()["message"])
        lead = GuestLead.objects.get()
        self.assertEqual(lead.hours, 2)
        self.assertIn("hours", self.post("/api/track/guest-booking", {**body, "hours": 40}).json()["errors"])
        r = self.post(f"/api/admin/leads/{lead.uid}/confirm", **self.sa)  # converts with the length they asked for
        self.assertEqual((r.status_code, Booking.objects.get(code=r.json()["booking"]["code"]).hours), (201, 2))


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
                                                    "players": 2, "phone": "98765 43210", "browser_email": "player@dqd.test", "visitor_id": "v1"})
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

        def on(*d):
            cur = seasons.current(st, date(*d))
            return cur and (cur["key"], cur["phase"])

        # Christmas: still decorations from 1 December, effects + greeting only from 5 days before, over after the 25th
        self.assertIsNone(on(2026, 11, 30))
        self.assertEqual(on(2026, 12, 1), ("christmas", "decor"))
        self.assertEqual(on(2026, 12, 19), ("christmas", "decor"))
        self.assertEqual(on(2026, 12, 20), ("christmas", "live"))
        self.assertEqual(on(2026, 12, 25), ("christmas", "live"))
        self.assertIsNone(on(2026, 12, 26))
        # New Year: 27 December to 1 January
        self.assertEqual(on(2026, 12, 27), ("new_year", "live"))
        self.assertEqual(on(2027, 1, 1), ("new_year", "live"))
        self.assertIsNone(on(2027, 1, 2))
        # Republic Day like every other festival: 21 to 26 January
        self.assertIsNone(on(2027, 1, 20))
        self.assertEqual(on(2027, 1, 21), ("republic_day", "live"))
        self.assertIsNone(on(2027, 1, 27))
        st.season_mode, st.manual_season = "manual", "onam"
        self.assertEqual(seasons.current(st)["key"], "onam")
        st.season_mode = "off"
        self.assertIsNone(seasons.current(st, date(2026, 12, 20)))

    def test_every_festival_runs_five_days_before_until_its_own_day(self):
        self.assertEqual(seasons.LEAD_DAYS, 5)
        for key in seasons.SEASONS:
            d = seasons.season_date(key, 2027)
            if d:  # the annual fest has no date until the admin sets one
                self.assertEqual(seasons.window(key, d), (d - timedelta(days=5), d), key)
        dressed = [k for k in seasons.SEASONS if (d := seasons.season_date(k, 2027)) and seasons.dressed(k, d) != seasons.window(k, d)]
        self.assertEqual(dressed, ["ramadan", "christmas"])

    def test_preview_shows_any_festival_without_changing_the_site(self):
        r = self.client.get("/api/season?preview=onam").json()["season"]
        self.assertEqual((r["key"], r["phase"], r["mode"]), ("onam", "live", "preview"))
        self.assertIsNone(self.client.get("/api/season?preview=nope").json()["season"])
        self.assertNotEqual((self.client.get("/api/site").json()["season"] or {}).get("mode"), "preview")

    def test_daily_check_mails_when_effects_start_and_end_not_for_decorations(self):
        from unittest import mock

        from hub import tasks

        with mock.patch.object(tasks.festival_greetings_today_task, "delay"):
            for day, want in ((date(2026, 12, 5), "none"), (date(2026, 12, 20), "christmas"), (date(2026, 12, 26), "none")):
                with mock.patch("django.utils.timezone.localdate", return_value=day):
                    self.assertEqual(tasks.season_check_task(), want, day)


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
        self.assertEqual(seasons.current(st, date(2027, 2, 8))["phase"], "live")         # the first day of Ramadan
        self.assertEqual(seasons.current(st, date(2027, 2, 20))["key"], "ramadan")      # mid-Ramadan: decorations only
        self.assertEqual(seasons.current(st, date(2027, 2, 20))["phase"], "decor")
        self.assertEqual(seasons.current(st, date(2027, 3, 8))["key"], "eid_ul_fitr")    # Eid lead-up wins
        self.assertEqual(seasons.current(st, date(2027, 8, 15))["key"], "independence_day")
        self.assertEqual(seasons.current(st, date(2027, 10, 31))["key"], "halloween")      # Halloween's own day
        self.assertEqual(seasons.current(st, date(2027, 11, 1))["key"], "kerala_piravi")

    def test_halloween_is_fixed_and_has_its_own_mail(self):
        from hub.services import festival_mail

        self.assertEqual(seasons.season_date_source("halloween", 2027), (date(2027, 10, 31), "fixed"))
        st = SiteSetting.get()
        self.assertEqual(seasons.current(st, date(2026, 10, 27))["key"], "halloween")      # lead-up week
        self.assertEqual(seasons.current(st, date(2026, 10, 27))["effect"], "spooky")
        self.assertEqual(seasons.festivals_on(date(2026, 10, 31), st), ["halloween"])
        self.assertEqual(festival_mail.customer_message("halloween")["title"], "Happy Halloween")
        self.assertEqual(festival_mail.staff_message("halloween", 2026, 0)["theme"]["page"], "#140c1c")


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

    def test_stray_date_overrides_are_ignored_and_refused(self):
        from hub.services import seasons

        st = SiteSetting.get()
        st.season_dates = {"ramadan": "2027-11-28", "republic_day": "2027-11-28", "onam": "2027-09-13"}  # months off / fixed / fine
        st.save()
        self.assertEqual(seasons.season_date_source("ramadan", 2027, st), (date(2027, 2, 8), "table"))  # stray value ignored
        self.assertEqual(seasons.valid_overrides(st, date(2027, 1, 1)), {"onam": "2027-09-13"})
        auth = self.login("boss@dqd.test")
        r = self.client.patch("/api/admin/site-settings", {"season_dates": {"diwali": "2027-06-01"}}, content_type="application/json", **auth)
        self.assertEqual(r.status_code, 400)
        self.assertIn("up to 20 days", r.json()["errors"]["season_dates"])
        ok = self.client.patch("/api/admin/site-settings", {"season_dates": {"ramadan": "2027-11-28", "diwali": "2027-10-30"}},
                               content_type="application/json", **auth)
        self.assertEqual(ok.status_code, 200, ok.content)
        self.assertEqual(SiteSetting.get().season_dates, {"diwali": "2027-10-30"})  # old stray value dropped on save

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
        self.assertEqual(msg.subject, "Happy Birthday, Boss")
        self.assertIn("cid:bdayphoto", msg.alternatives[0][0])
        self.assertIn("Dear Boss,", msg.body)
        self.assertEqual(msg.attachments[0][0], "boss-birthday.jpg")  # and attached (as JPEG), so they can save it
        self.assertEqual(msg.attachments[0][2], "image/jpeg")

    def test_birthday_letter_without_name_or_photo(self):
        from hub.services.birthdays import run_birthday_wishes

        self.boss.first_name = self.boss.last_name = ""
        self.boss.dob = timezone.localdate().replace(year=1991)
        self.boss.save()
        mail.outbox.clear()
        self.assertEqual(run_birthday_wishes(), 1)
        msg = mail.outbox[-1]
        self.assertEqual(msg.subject, "Happy Birthday")
        self.assertEqual(msg.attachments, [])
        self.assertNotIn("cid:bdayphoto", msg.alternatives[0][0])
        self.assertIn("Hello,", msg.body)

    def test_birthday_card_is_signed_by_the_team_and_retried_if_not_sent(self):
        from unittest import mock

        from hub.models import BirthdayWish
        from hub.services import emails
        from hub.services.birthdays import run_birthday_wishes

        User.objects.create_user(email="meera@dqd.test", password=self.password, role="admin", first_name="Meera", is_verified=True)
        self.boss.dob = timezone.localdate().replace(year=1991)
        self.boss.save()
        with mock.patch.object(emails, "send", return_value=False):  # email limit reached
            self.assertEqual(run_birthday_wishes(), 0)
        self.assertFalse(BirthdayWish.objects.filter(user=self.boss).exists())  # free for the catch-up run
        mail.outbox.clear()
        self.assertEqual(run_birthday_wishes(), 1)
        self.assertEqual(run_birthday_wishes(), 0)  # never twice
        msg = mail.outbox[-1]
        self.assertEqual(msg.to, ["boss@dqd.test"])
        self.assertEqual(msg.cc, [])  # only the birthday person gets it: no one is CC'd
        self.assertIn("Team DQD Gaming Cafe", msg.alternatives[0][0])
        self.assertIn("Dear Boss,", msg.body)
        self.assertNotIn("Meera", msg.alternatives[0][0])  # other staff aren't listed

    def test_leap_day_birthday_on_28_february(self):
        from datetime import date

        from hub.services.birthdays import birthday_people

        self.boss.dob = date(1992, 2, 29)
        self.boss.save()
        self.assertIn(self.boss, birthday_people(date(2027, 2, 28)))
        self.assertNotIn(self.boss, birthday_people(date(2028, 2, 28)))
        self.assertIn(self.boss, birthday_people(date(2028, 2, 29)))

    def test_festival_greetings_go_out_whatever_the_season_look(self):
        from datetime import date

        from hub.services import seasons

        st = SiteSetting.get()
        st.season_mode = "off"
        st.save()
        self.assertEqual(seasons.festivals_on(date(2026, 12, 25), st), ["christmas"])
        st.disabled_seasons = ["christmas"]
        self.assertEqual(seasons.festivals_on(date(2026, 12, 25), st), [])
        self.assertEqual(seasons.festivals_on(date(2026, 12, 24), SiteSetting.get()), [])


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
        ps5_2 = Screen.objects.get(live_stations__code="PS5-02")
        ps5_2.runs_simulator = False  # switched off in Screens & spaces → the floor no longer offers Simulator there
        ps5_2.save()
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

    def test_season_greeting_counts_super_admin_only(self):
        from hub.services import seasons

        r = self.client.get("/api/admin/season-greetings/counts", **self.login("boss@dqd.test"))
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(set(r.json()), set(seasons.SEASONS))
        self.assertEqual(set(next(iter(r.json().values()))), {"staff", "customers", "skipped"})
        self.assertIn(self.client.get("/api/admin/season-greetings/counts", **self.login("player@dqd.test")).status_code, (401, 403))

    def test_kitchen_closes_with_the_floor_and_reopens_on_time(self):
        auth = self.login("boss@dqd.test")
        self.act(auth, "KITCHEN-01", "busy", activity="Preparing 4 orders")
        self.act(auth, "PS5-01", "start", players=2)
        kitchen = lambda: next(s for s in self.client.get("/api/live").json()["stations"] if s["code"] == "KITCHEN-01")  # noqa: E731
        self.assertEqual(kitchen()["status"], "occupied")  # open hours: shown as staff set it
        st = SiteSetting.get()
        h = timezone.localtime().hour
        st.open_hour, st.close_hour = (h + 2) % 24, (h + 4) % 24  # closing time has passed
        st.save()
        k = kitchen()
        self.assertEqual((k["status"], k["activity"]), ("closed", ""))  # closed even though PS5-01 is still playing
        st.open_hour, st.close_hour = (h - 2) % 24, (h + 3) % 24  # opening time comes round again
        st.save()
        self.assertEqual(kitchen()["status"], "occupied")  # stored status was never changed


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

    def test_fixed_live_places_are_renamed_not_removed(self):
        theatre = Screen.objects.get(live_stations__code="STREAM-01")
        theatre.hourly_rate = 900
        theatre.save()
        sa = self.login("boss@dqd.test")
        r = self.client.patch(f"/api/admin/screens/{theatre.uid}", {"name": "Space 11"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        from hub.services import live

        place = next(x for x in live.snapshot(sync=False)["stations"] if x["code"] == "STREAM-01")
        self.assertEqual(place["name"], "Space 11")  # the live floor follows the screen's name
        r = self.client.patch(f"/api/admin/screens/{theatre.uid}", {"space_type": "gaming"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 400)
        self.assertIn("space_type", r.json()["errors"])
        r = self.client.delete(f"/api/admin/screens/{theatre.uid}", **sa)
        self.assertEqual(r.status_code, 400)
        self.assertTrue(Screen.objects.filter(pk=theatre.pk).exists())
        spare = Screen.objects.create(name="Spare TV")
        self.assertEqual(self.client.delete(f"/api/admin/screens/{spare.uid}", **sa).status_code, 204)  # others still delete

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

    def test_kerala_sun_and_moon_festivals(self):
        from datetime import date as D

        from hub.services import astro

        # Vishu = 1 Medam (sankranti before ~1 PM counts that day)
        for y, d in ((2022, 14), (2023, 15), (2024, 14), (2025, 14)):
            self.assertEqual(astro.vishu(y), D(y, 4, d), y)
        for y, d in ((2022, 5), (2023, 24), (2024, 13), (2025, 2)):  # Kerala Vidyarambham day
            self.assertEqual(astro.vijayadashami(y), D(y, 10, d), y)

    def test_only_the_agreed_festivals(self):
        from hub.services import seasons

        self.assertEqual(list(seasons.SEASONS), [
            "new_year", "republic_day", "valentines_day", "ramadan", "eid_ul_fitr", "vishu", "easter", "eid_al_adha",
            "independence_day", "onam", "vijayadashami", "diwali", "halloween", "kerala_piravi", "christmas", "annual_function"])
        self.assertEqual(seasons.season_date_source("valentines_day", 2027), (date(2027, 2, 14), "fixed"))
        st = SiteSetting.get()
        self.assertEqual(seasons.current(st, date(2027, 2, 13))["key"], "valentines_day")
        self.assertIsNone(seasons.season_date("annual_function", 2027, st))  # only when the admin sets a date
        st.season_dates = {"christmas": "2027-12-20", "onam": "2027-09-13"}
        self.assertEqual(seasons.season_date_source("christmas", 2027, st), (date(2027, 12, 25), "fixed"))  # fixed wins
        self.assertEqual(seasons.season_date_source("onam", 2027, st), (date(2027, 9, 13), "override"))

    def test_vishu_is_computed_not_fixed(self):
        from hub.services import seasons

        self.assertEqual(seasons.season_date_source("vishu", 2023), (date(2023, 4, 15), "computed"))

    def test_years_beyond_the_table_are_computed(self):
        from hub.services import seasons

        d, src = seasons.season_date_source("diwali", 2034)
        self.assertEqual((d.year, src), (2034, "computed"))
        self.assertEqual(seasons.season_date_source("diwali", 2027)[1], "table")



class NewYearTimingTests(TestCase):
    def test_new_year_effects_five_days_before_greeting_at_midnight(self):
        from datetime import date as D

        from hub.services import seasons

        st = SiteSetting.get()
        st.season_mode = "auto"
        st.save()
        self.assertIsNone(seasons.current(st, today=D(2026, 12, 26)))  # not before the 27th
        early = seasons.current(st, today=D(2026, 12, 28))
        self.assertEqual((early["key"], early["days_left"]), ("new_year", 4))
        self.assertIn("countdown", early["greeting_before"])  # shown until midnight, never "Happy New Year" too early
        eve = seasons.current(st, today=D(2026, 12, 31))
        self.assertEqual(eve["greet_from"], "2027-01-01T00:00:00+05:30")  # the wish itself waits for midnight
        self.assertEqual(seasons.current(st, today=D(2027, 1, 1))["key"], "new_year")
        self.assertIsNone(seasons.current(st, today=D(2027, 1, 2)))  # over after the day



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
        self.assertTrue(all(m.subject == "Happy Onam" for m in staff_mails))  # English wish only, no name or email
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


@override_settings(FRONTEND_URL="https://dqdgaming.com")
class ReviewQrTests(TestCase):
    def test_public_reviews_qr_and_pdf_download(self):
        self.assertEqual(reviews_qr_url(), "https://dqdgaming.com/reviews")
        qr = self.client.get("/api/reviews/qr")
        self.assertEqual(qr.status_code, 200)
        self.assertEqual(qr["Content-Type"], "image/png")
        self.assertTrue(qr.content.startswith(b"\x89PNG"))
        self.assertIn("max-age=86400", qr["Cache-Control"])

        pdf = self.client.get("/api/reviews/qr.pdf")
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf["Content-Type"], "application/pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF-"))
        self.assertIn('attachment; filename="DQD-reviews-qr.pdf"', pdf["Content-Disposition"])
        self.assertTrue(ActivityLog.objects.filter(action="reviews_qr_pdf_downloaded", target="reviews-page-qr").exists())



class SimulatorOnPs5Tests(Base):
    """A simulator game can be booked on any free PS5 that runs simulators; the other PS5s stay normal."""

    def setUp(self):
        super().setUp()
        sim_cat = GameCategory.objects.get(slug="racing-sim")
        self.sim = Game.objects.create(category=sim_cat, title="Sim Test", default_rate=300, max_players=1, loyalty_points=50)
        self.rig = Screen.objects.create(name="Rig", capacity=1)
        self.rig.games.add(self.sim)
        self.ps5 = list(Screen.objects.filter(live_stations__kind="ps5").order_by("name"))
        for sc in self.ps5:
            sc.games.add(self.game)

    def book_sim(self, auth):
        return self.post("/api/me/bookings", {"kind": "game", "item_id": str(self.sim.uid), "date": self.day, "time": "16:00",
                                              "hours": 1, "players": 1}, **auth)

    def test_sim_rig_first_then_a_ps5_and_the_rest_stay_normal(self):
        from hub.services.booking import candidate_screens, free_screens

        self.assertTrue(all(sc.runs_simulator for sc in self.ps5))  # PS5 Station 1-3 run simulators by default
        names = [sc.name for sc in candidate_screens("game", self.sim, 1)]
        self.assertEqual(names[0], "Rig")  # the dedicated rig is offered first
        self.assertEqual(set(names[1:]), {sc.name for sc in self.ps5})  # plain screens (S0, S1) never host sims
        auth = self.login("player@dqd.test")
        self.assertEqual(self.book_sim(auth).status_code, 201)
        r = self.book_sim(auth)
        self.assertEqual(r.status_code, 201, r.content)
        b = Booking.objects.get(code=r.json()["code"])
        self.assertIn(b.screen, self.ps5)  # the rig is busy, so a PS5 runs as the simulator for this hour

        normal = {sc.name for sc in free_screens("game", self.game, 2, b.start_at, b.end_at)}
        self.assertNotIn(b.screen.name, normal)  # that PS5 is taken for the hour
        self.assertTrue({sc.name for sc in self.ps5 if sc != b.screen} <= normal)  # the others book normal games

        from hub.models import LiveStation
        from hub.services.live import _mode_for

        self.assertEqual(_mode_for(LiveStation.objects.get(screen=b.screen), b), "simulator")

    def test_switching_it_off_and_moving_a_booking(self):
        from hub.models import LiveStation
        from hub.services.booking import candidate_screens

        sa = self.login("boss@dqd.test")
        first = self.ps5[0]
        r = self.client.patch(f"/api/admin/screens/{first.uid}", {"runs_simulator": False}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()["runs_simulator"])
        self.assertNotIn(first, list(candidate_screens("game", self.sim, 1)))
        self.assertEqual(LiveStation.objects.get(screen=first).modes, ["ps5"])

        auth = self.login("player@dqd.test")
        code = self.book_sim(auth).json()["code"]  # goes on the rig
        target = self.ps5[1]
        sa = self.login("boss@dqd.test")
        r = self.client.patch(f"/api/admin/bookings/{code}", {"screen": str(target.uid)}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)  # staff can move it onto a PS5 (it was always "busy" before)
        self.assertEqual(Booking.objects.get(code=code).screen, target)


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


class FestivalCheckTests(Base):
    """Calendarific is only a double-check: it is compared and stored, never applied by itself."""

    HOLIDAYS = [
        {"name": "Vishu", "date": {"iso": "2027-04-15"}},
        {"name": "Thiruvonam", "date": {"iso": "2027-09-12"}},
        {"name": "First Onam", "date": {"iso": "2027-09-11"}},
        {"name": "Diwali/Deepavali", "date": {"iso": "2027-10-30"}},
        {"name": "Ramzan Id/Eid-ul-Fitar", "date": {"iso": "2027-03-10"}},
        {"name": "Bakrid/Eid ul-Adha", "date": {"iso": "2027-05-17"}},
        {"name": "Vijaya Dashami", "date": {"iso": "2027-10-10"}},
        {"name": "Easter Sunday", "date": {"iso": "2027-03-28"}},
    ]

    def test_name_matching(self):
        from hub.services import festival_check

        found = festival_check.match([(h["name"], h["date"]["iso"]) for h in self.HOLIDAYS], 2027)
        self.assertEqual(found["onam"], "2027-09-12")  # Thiruvonam, not First Onam
        self.assertEqual(found["eid_ul_fitr"], "2027-03-10")
        self.assertEqual(found["eid_al_adha"], "2027-05-17")
        self.assertEqual(found["vijayadashami"], "2027-10-10")
        self.assertNotIn("ramadan", found)

    @override_settings(CALENDARIFIC_API_KEY="test-key")
    def test_run_stores_differences_without_changing_dates(self):
        from unittest import mock

        from hub.services import festival_check

        resp = mock.Mock(status_code=200)
        resp.json.return_value = {"meta": {"code": 200}, "response": {"holidays": self.HOLIDAYS}}
        with mock.patch("hub.services.festival_check.requests.get", return_value=resp):
            out = festival_check.run([2027])
        r = out["results"]["2027"]
        self.assertTrue(r["onam"]["match"])
        self.assertFalse(r["diwali"]["match"])  # table says 29 Oct; Calendarific (in this test) 30 Oct
        self.assertEqual(r["diwali"]["api"], "2027-10-30")
        self.assertEqual(seasons.season_date("diwali", 2027, SiteSetting.get()), date(2027, 10, 29))  # unchanged
        self.assertEqual(out["error"], "")

    @override_settings(CALENDARIFIC_API_KEY="secret-key-123")
    def test_errors_never_leak_the_key(self):
        import requests
        from unittest import mock

        from hub.services import festival_check

        boom = requests.ConnectionError("https://calendarific.com/api/v2/holidays?api_key=secret-key-123 failed")
        with mock.patch("hub.services.festival_check.requests.get", side_effect=boom):
            out = festival_check.run([2027])
        self.assertIn("Could not reach Calendarific", out["error"])
        self.assertNotIn("secret-key-123", str(SiteSetting.get().festival_check))

    def test_verify_endpoint_needs_key_and_super_admin(self):
        auth = self.login("boss@dqd.test")
        with override_settings(CALENDARIFIC_API_KEY=""):
            r = self.client.post("/api/admin/season-dates/verify", **auth)
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/admin/season-dates/verify", **self.login("player@dqd.test"))
        self.assertIn(r.status_code, (401, 403))


class ViewCountTests(Base):
    def setUp(self):
        super().setUp()
        from hub.models import Event

        self.event = Event.objects.create(title="FIFA Night", date=timezone.localdate() + timedelta(days=3), start_time=time(18), end_time=time(21), price=200)

    def visit(self, path, vid="v-1"):
        return self.post("/api/track/visit", {"visitor_id": vid, "last_path": path} if vid else {"last_path": path})

    def test_page_views_need_consent_and_are_normalised(self):
        from hub.models import ViewStat
        from hub.services.viewcounts import normalize_path

        for p in ("/", "/games", "/games/", "/admin/bookings", "/dashboard", "/wp-login.php", f"/games/{self.game.uid}", "/booking/confirmed/DQD-ABC123"):
            self.visit(p)
        self.visit("/menu", vid="")  # no visitor id = tracking not accepted → not counted
        pages = dict(ViewStat.objects.filter(scope="page").values_list("key", "views"))
        self.assertEqual(pages, {"/": 1, "/games": 2, "(other)": 1, f"/games/{self.game.uid}": 1, "/booking/confirmed": 1})
        self.assertIsNone(normalize_path("/admin"))
        self.assertEqual(normalize_path("/Games?utm=x#top"), "/games")

    def test_game_and_event_opens_are_counted_once_per_visitor(self):
        from hub.models import ViewStat

        def view(kind, item, vid):
            return self.post("/api/track/view", {"kind": kind, "id": str(item.uid), "visitor_id": vid}).json()["counted"]

        self.assertTrue(view("game", self.game, "v-1"))
        self.assertFalse(view("game", self.game, "v-1"))  # re-opened within 30 minutes
        self.assertTrue(view("game", self.game, "v-2"))
        self.assertTrue(view("event", self.event, "v-1"))
        self.assertFalse(view("game", self.game, ""))  # no consent
        self.assertFalse(self.post("/api/track/view", {"kind": "combo", "id": str(self.game.uid), "visitor_id": "v-3"}).json()["counted"])
        self.assertFalse(self.post("/api/track/view", {"kind": "game", "id": "not-a-uuid", "visitor_id": "v-3"}).json()["counted"])
        self.assertEqual(ViewStat.objects.get(scope="game").views, 2)
        self.assertEqual(ViewStat.objects.get(scope="event").views, 1)
        self.assertFalse(ActivityLog.objects.filter(target__contains="track/view").exists())  # high volume: not logged

    def test_admin_view_counts_summary_and_permissions(self):
        self.visit("/")
        self.visit(f"/events/{self.event.uid}")
        self.post("/api/track/view", {"kind": "game", "id": str(self.game.uid), "visitor_id": "v-1"})
        self.post("/api/track/view", {"kind": "event", "id": str(self.event.uid), "visitor_id": "v-1"})
        r = self.client.get("/api/admin/view-counts", **self.login("boss@dqd.test"))
        self.assertEqual(r.status_code, 200, r.content)
        d = r.json()
        self.assertEqual(d["totals"]["page"]["today"], 2)
        self.assertEqual(d["totals"]["page"]["d7"], 2)
        self.assertEqual(len(d["daily"]), 30)
        self.assertEqual(d["daily"][-1], {"date": timezone.localdate().isoformat(), "pages": 2, "games": 1, "events": 1})
        self.assertEqual(d["top_games"], [{"id": str(self.game.uid), "title": "PS5 Test", "views": 1}])
        self.assertEqual(d["top_events"][0]["title"], "FIFA Night")
        labels = [p["label"] for p in d["top_pages"]]
        self.assertIn("FIFA Night", labels)  # detail page shown by its title
        self.assertIn("Home", labels)

        User.objects.create_user(email="desk@dqd.test", password=self.password, role="admin", permissions=["bookings"], is_verified=True)
        self.assertEqual(self.client.get("/api/admin/view-counts", **self.login("desk@dqd.test")).status_code, 403)
        User.objects.create_user(email="web@dqd.test", password=self.password, role="admin", permissions=["visitors"], is_verified=True)
        self.assertEqual(self.client.get("/api/admin/view-counts", **self.login("web@dqd.test")).status_code, 200)


class CrashReportTests(Base):
    def boom(self, url="/api/stats?token=abc", **kw):
        from unittest import mock

        from django.test import Client

        err = RuntimeError("lookup failed for pat@example.com password=hunter2 phone 9876543210")
        with mock.patch("hub.services.visits.public_stats", side_effect=err):
            return Client(raise_request_exception=False).get(url, **kw)

    def test_scrub_removes_secrets(self):
        from hub.services.crashes import scrub

        text = ("password=hunter2 token: 'abc' Bearer abc.def eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sflKxwRJSMeKKF2QT4fwpM "
                "mail a.b@ex.co call +91 98765 43210 Key (email)=(a@b.co) already exists k=Zx9Qm2Lp7Rt4Vb8Nc1Yh6Gd3Fs5Ja0Ke")
        out = scrub(text)
        for secret in ("hunter2", "'abc'", "abc.def", "eyJhbGci", "a.b@ex.co", "98765", "a@b.co", "Zx9Qm2Lp7Rt4Vb8Nc1Yh6Gd3Fs5Ja0Ke"):
            self.assertNotIn(secret, out)
        self.assertIn("Key (email)=([redacted])", out)
        self.assertEqual(scrub("x" * 400, 300)[-1], "…")

    def test_server_exception_is_captured_and_grouped(self):
        from hub.models import ErrorReport

        r = self.boom()
        self.assertEqual(r.status_code, 500)
        rep = ErrorReport.objects.get()
        self.assertEqual((rep.source, rep.path, rep.method, rep.status, rep.exc_type, rep.occurrences), ("server", "/api/stats", "GET", 500, "RuntimeError", 1))
        for secret in ("pat@example.com", "hunter2", "9876543210", "token=abc"):
            self.assertNotIn(secret, rep.message + rep.traceback + rep.path)
        self.assertIn("RuntimeError", rep.traceback)
        self.assertIsNone(rep.user)
        self.boom(**self.login("player@dqd.test"))  # same crash again, now signed in
        rep.refresh_from_db()
        self.assertEqual(ErrorReport.objects.count(), 1)
        self.assertEqual(rep.occurrences, 2)
        self.assertEqual(rep.user, self.player)
        self.assertEqual(self.client.get("/api/stats").status_code, 200)  # 4xx/2xx never create reports
        self.client.get("/api/admin/vitals")
        self.assertEqual(ErrorReport.objects.count(), 1)

    def test_browser_crash_is_stored_scrubbed_and_rate_limited(self):
        from hub.models import ErrorReport

        payload = {"kind": "react", "name": "TypeError", "message": "Cannot read x of undefined (user a@b.co)", "path": "/games?ref=mail",
                   "stack": "TypeError: x\n at Card (index-abc.js:1:200)", "component_stack": "\n at Card\n at Catalog", "source": "https://dqd.test/assets/index-abc.js?v=1", "line": 1}
        self.assertEqual(self.post("/api/track/error", payload).status_code, 200)
        rep = ErrorReport.objects.get()
        self.assertEqual((rep.source, rep.exc_type, rep.path, rep.method), ("browser", "TypeError", "/games", "react"))
        self.assertNotIn("a@b.co", rep.message)
        self.assertIn("React components:", rep.traceback)
        self.assertIn("index-abc.js:1", rep.traceback)
        codes = [self.post("/api/track/error", {**payload, "message": f"crash {i}"}).status_code for i in range(12)]
        self.assertIn(429, codes)  # THROTTLE_CRASH (10/min)

    @override_settings(ERROR_REPORTS_KEEP=3)
    def test_only_newest_reports_are_kept(self):
        from hub.models import ErrorReport
        from hub.services import crashes

        class Req:
            META = {}
            user = None

        for i in range(5):
            crashes.capture_browser(Req(), {"message": f"crash number {i}", "path": "/"})
        self.assertEqual(ErrorReport.objects.count(), 3)
        self.assertEqual(set(ErrorReport.objects.values_list("message", flat=True)), {"crash number 2", "crash number 3", "crash number 4"})

    def test_admin_list_filter_detail_and_resolve(self):
        from hub.models import ErrorReport

        self.boom()
        self.post("/api/track/error", {"message": "Script error", "path": "/"})
        sa = self.login("boss@dqd.test")
        d = self.client.get("/api/admin/errors", **sa).json()
        self.assertEqual((d["count"], d["counts"]["open"], d["counts"]["server_open"], d["counts"]["browser_open"]), (2, 2, 1, 1))
        self.assertNotIn("traceback", d["results"][0])
        self.assertEqual(self.client.get("/api/admin/errors?source=server", **sa).json()["count"], 1)
        rid = ErrorReport.objects.get(source="server").pk
        detail = self.client.get(f"/api/admin/errors/{rid}", **sa).json()
        self.assertIn("RuntimeError", detail["traceback"])
        r = self.client.post(f"/api/admin/errors/{rid}", {"resolved": True}, content_type="application/json", **sa)
        self.assertTrue(r.json()["resolved"])
        self.assertEqual(r.json()["resolved_by"], "Boss")
        self.assertTrue(ActivityLog.objects.filter(action="crash_resolved").exists())
        self.assertEqual(self.client.get("/api/admin/errors", **sa).json()["count"], 1)
        self.assertEqual(self.client.get("/api/admin/errors?status=resolved", **sa).json()["count"], 1)
        self.boom()  # the same crash after it was resolved opens a new report
        self.assertEqual(ErrorReport.objects.filter(source="server").count(), 2)

        User.objects.create_user(email="desk@dqd.test", password=self.password, role="admin", permissions=["bookings"], is_verified=True)
        desk = self.login("desk@dqd.test")
        self.assertEqual(self.client.get("/api/admin/errors", **desk).status_code, 403)
        self.assertEqual(self.client.post(f"/api/admin/errors/{rid}", {"resolved": False}, content_type="application/json", **desk).status_code, 403)


class VitalsDetailTests(Base):
    def test_vitals_show_server_detail(self):
        r = self.client.get("/api/admin/vitals", **self.login("boss@dqd.test"))
        self.assertEqual(r.status_code, 200, r.content)
        sysd = r.json()["system"]
        self.assertGreaterEqual(sysd["cpu"]["count"], 1)
        self.assertIn("ram", sysd["memory"])
        self.assertIn("swap", sysd["memory"])
        self.assertEqual([v["key"] for v in sysd["volumes"]["named"]][:4], ["app", "database", "uploads", "backups"])
        self.assertIsNotNone(sysd["volumes"]["named"][0]["total"])
        self.assertIsNotNone(sysd["database"]["size"])
        self.assertIn("used_memory", sysd["redis"]) if sysd["redis"].get("ok") else self.assertIn("configured", sysd["redis"])
        self.assertIn("workers", sysd["celery"])
        self.assertGreaterEqual(sysd["uptime"]["app_seconds"], 0)
        self.assertTrue(sysd["version"]["app"])
        self.assertIn("crashes", r.json())

    def test_works_without_psutil(self):
        from unittest import mock

        from hub.services import sysinfo

        with mock.patch.object(sysinfo, "psutil", None):
            snap = sysinfo.snapshot()
        self.assertFalse(snap["psutil"])
        self.assertGreaterEqual(snap["cpu"]["count"], 1)
        self.assertEqual(snap["volumes"]["named"][0]["key"], "app")


class DashboardInsightsTests(Base):
    def setUp(self):
        super().setUp()
        from hub.models import LoyaltyTransaction

        GuestLead.objects.create(kind="game", item_title="PS5 Test", phone="919000000002", status="confirmed")
        GuestLead.objects.create(kind="game", item_title="PS5 Test", phone="919000000003")
        LoyaltyTransaction.objects.create(user=self.player, points=50, reason="Played")
        LoyaltyTransaction.objects.create(user=self.player, points=-20, reason="Redeemed")
        Feedback.objects.create(rating=5, message="Great")
        Feedback.objects.create(rating=3, message="Ok")
        Booking.objects.create(kind="game", game=self.game, user=self.player, players=2, start_at=timezone.now() - timedelta(hours=3),
                               end_at=timezone.now() - timedelta(hours=2), status="completed", total=300, payment_status="paid")
        self.post("/api/track/visit", {"visitor_id": "v-1", "last_path": "/games"})

    def test_super_admin_sees_every_section(self):
        r = self.client.get("/api/admin/dashboard", **self.login("boss@dqd.test"))
        self.assertEqual(r.status_code, 200, r.content)
        d = r.json()
        for key in ("bookings", "revenue", "signups", "traffic", "views", "leads", "loyalty", "feedback", "messages", "recent_activity", "errors", "upcoming"):
            self.assertIn(key, d)
        self.assertEqual(d["bookings"]["made_today"], 1)
        self.assertEqual(float(d["revenue"]["today"]), 300.0)
        self.assertEqual(len(d["revenue"]["daily"]), 30)
        self.assertEqual((d["leads"]["d30"], d["leads"]["confirmed_30d"], d["leads"]["conversion_30d"]), (2, 1, 50.0))
        self.assertEqual(d["loyalty"]["d30"], {"issued": 50, "redeemed": 20})
        self.assertEqual((d["feedback"]["avg_30d"], d["feedback"]["count_30d"]), (4.0, 2))
        self.assertEqual(d["traffic"]["online_now"], 1)
        self.assertEqual(d["views"]["totals"]["page"]["today"], 1)
        self.assertIn("month_revenue", d["kpis"])

    def test_staff_only_get_sections_they_can_open(self):
        User.objects.create_user(email="desk@dqd.test", password=self.password, role="admin", permissions=["dashboard"], is_verified=True)
        d = self.client.get("/api/admin/dashboard", **self.login("desk@dqd.test")).json()
        for key in ("revenue", "signups", "traffic", "views", "leads", "loyalty", "feedback", "messages", "recent_activity", "errors", "upcoming"):
            self.assertNotIn(key, d)
        self.assertNotIn("month_revenue", d["kpis"])
        self.assertNotIn("revenue", d["trend"][0])
        self.assertIn("bookings", d)
        User.objects.create_user(email="web@dqd.test", password=self.password, role="admin", permissions=["dashboard", "visitors", "vitals"], is_verified=True)
        d = self.client.get("/api/admin/dashboard", **self.login("web@dqd.test")).json()
        self.assertIn("views", d)
        self.assertIn("open", d["errors"])
        self.assertNotIn("leads", d)
        User.objects.create_user(email="nodash@dqd.test", password=self.password, role="admin", permissions=["visitors"], is_verified=True)
        self.assertEqual(self.client.get("/api/admin/dashboard", **self.login("nodash@dqd.test")).status_code, 403)


class WhatsAppLeadTests(Base):
    def lead(self, auth=None, **extra):
        body = {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "15:00", "players": 3,
                "phone": "+91 98765 43210", "name": "Asha  K", **extra}
        return self.post("/api/track/guest-booking", body, **(auth or {}))

    def test_phone_is_required_and_validated(self):
        r = self.lead(phone="")
        self.assertEqual(r.status_code, 400)
        self.assertIn("phone", r.json()["errors"])
        for bad in ("12345", "5876543210", "98765 4321", "abc"):
            self.assertEqual(self.lead(phone=bad).status_code, 400, bad)
        for good, digits in (("98765 43210", "919876543210"), ("+91-98765-43210", "919876543210"), ("098765 43210", "919876543210"),
                             ("+44 7911 123456", "447911123456")):
            r = self.lead(phone=good)
            self.assertEqual(r.status_code, 200, (good, r.content))
            self.assertEqual(GuestLead.objects.latest("id").phone, digits)
        self.assertEqual(self.lead(email="not-an-email").status_code, 400)

    def test_message_links_and_email_source(self):
        r = self.lead(email="", browser_email="Asha@Gmail.com")
        self.assertEqual(r.status_code, 200, r.content)
        d = r.json()
        lead = GuestLead.objects.get()
        self.assertTrue(d["whatsapp_url"].startswith("https://wa.me/"))
        self.assertTrue(d["whatsapp_app_url"].startswith("whatsapp://send?phone="))
        self.assertTrue(d["whatsapp_web_url"].startswith("https://web.whatsapp.com/send?phone="))
        self.assertIn("Time: 3:00 PM", d["message"])
        self.assertIn("Name: Asha K", d["message"])
        self.assertIn(f"Ref: L{lead.id}", d["message"])
        self.assertEqual((lead.name, lead.email, lead.browser_email, lead.email_source), ("Asha K", "", "asha@gmail.com", "google"))
        self.lead(email="asha@gmail.com", browser_email="asha@gmail.com")
        self.assertEqual(GuestLead.objects.latest("id").email_source, "google")
        self.lead(email="typed@example.com")
        self.assertEqual(GuestLead.objects.latest("id").email_source, "typed")
        # the activity log keeps no phone numbers or emails
        entry = ActivityLog.objects.filter(action="guest_booking_click").latest("id")
        self.assertNotIn("98765", str(entry.meta))
        self.assertNotIn("@", str(entry.meta))

    def test_signed_in_lead_links_to_account(self):
        r = self.lead(auth=self.login("player@dqd.test"), name="", email="")
        self.assertEqual(r.status_code, 200, r.content)
        lead = GuestLead.objects.get()
        self.assertEqual((lead.user, lead.name, lead.email, lead.email_source), (self.player, "Pat", "player@dqd.test", "account"))
        r = self.client.get("/api/admin/leads", **self.login("boss@dqd.test"))
        self.assertEqual(r.json()["results"][0]["account"]["id"], str(self.player.id))

    def test_stages_filters_notes_and_logs(self):
        self.lead()
        self.lead(phone="9123456789", name="Ravi")
        a, b = GuestLead.objects.order_by("id")
        sa = self.login("boss@dqd.test")
        r = self.client.get("/api/admin/leads", {"stage": "new"}, **sa)
        self.assertEqual(r.json()["count"], 2)
        self.assertEqual(r.json()["counts"], {"new": 2, "contacted": 0, "converted": 0, "lost": 0})
        replies = r.json()["results"][0]["replies"]  # ready-made one-tap links, one per template
        self.assertEqual([x["key"] for x in replies], ["received", "available", "full", "details"])
        self.assertTrue(all(x["url"].startswith("https://wa.me/91") for x in replies))
        self.assertEqual(self.client.get("/api/admin/leads", {"q": "ravi"}, **sa).json()["count"], 1)
        self.assertEqual(self.client.get("/api/admin/leads", {"q": f"L{a.id}"}, **sa).json()["results"][0]["id"], str(a.uid))
        self.assertEqual(self.client.get("/api/admin/leads", {"q": "91234"}, **sa).json()["count"], 1)

        r = self.client.patch(f"/api/admin/leads/{a.uid}", {"stage": "lost", "notes": "Wanted a slot we don't have"}, content_type="application/json", **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()["stage"], r.json()["notes"]), ("lost", "Wanted a slot we don't have"))
        changed = ActivityLog.objects.get(action="lead_status_changed")
        self.assertEqual((changed.meta["before"], changed.meta["after"]), ("new", "lost"))
        note = ActivityLog.objects.get(action="lead_note_updated")
        self.assertNotIn("slot", str(note.meta))  # never the note itself
        bad = self.client.patch(f"/api/admin/leads/{a.uid}", {"stage": "converted"}, content_type="application/json", **sa)
        self.assertEqual(bad.status_code, 400)

        # one-tap WhatsApp reply: template filled from the lead, new → contacted
        r = self.post(f"/api/admin/leads/{b.uid}/whatsapp", {"template": "available"}, **sa)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["whatsapp_url"].startswith("https://wa.me/919123456789?text="))
        self.assertIn("Hi Ravi", r.json()["message"])
        self.assertEqual(r.json()["lead"]["stage"], "contacted")
        self.assertEqual(self.client.get("/api/admin/leads", {"stage": "contacted"}, **sa).json()["count"], 1)

        # convert to booking: pre-filled from the lead (name, phone, players)
        r = self.post(f"/api/admin/leads/{b.uid}/confirm", {"hours": 2}, **sa)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["lead"]["stage"], "converted")
        booking = Booking.objects.get(code=r.json()["booking"]["code"])
        self.assertEqual((booking.guest_name, booking.guest_phone, booking.players), ("Ravi", "919123456789", 3))
        self.assertEqual(self.client.patch(f"/api/admin/leads/{b.uid}", {"stage": "new"}, content_type="application/json", **sa).status_code, 400)

    def test_leads_need_permission(self):
        self.lead()
        auth = self.login("player@dqd.test")
        lead = GuestLead.objects.get()
        self.assertIn(self.client.get("/api/admin/leads", **auth).status_code, (401, 403))
        self.assertIn(self.client.patch(f"/api/admin/leads/{lead.uid}", {"stage": "lost"}, content_type="application/json", **auth).status_code, (401, 403))


class ContactsExportTests(Base):
    def rows(self, auth):
        import csv
        import io

        r = self.client.get("/api/admin/customers/export", **auth)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.streaming)
        self.assertIn("text/csv", r["Content-Type"])
        self.assertIn("attachment;", r["Content-Disposition"])
        raw = b"".join(r.streaming_content)
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))  # UTF-8 BOM so Excel reads it as UTF-8
        return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))

    def test_export_accounts_and_deduplicated_guests(self):
        from hub.models import BookingPlayer, Visitor

        self.player.first_name = "=HYPERLINK(\"http://x\")"
        self.player.save()
        # one guest seen three ways (lead, guest booking, booking player) with the same mobile in different formats
        self.post("/api/track/guest-booking", {"kind": "game", "item_id": str(self.game.uid), "date": self.day, "time": "15:00",
                                               "players": 2, "phone": "98765 43210", "name": "Meera", "email": "meera@example.com"})
        start = timezone.now() + timedelta(days=2)
        b = Booking.objects.create(kind="game", game=self.game, guest_name="Meera S", guest_phone="+91 98765-43210",
                                   start_at=start, end_at=start + timedelta(hours=1))
        BookingPlayer.objects.create(booking=b, name="Kiran", phone="9123456789")
        BookingPlayer.objects.create(booking=b, name="Meera", phone="919876543210")
        BookingPlayer.objects.create(booking=b, name="No phone")
        # a guest whose mobile belongs to a registered player is not repeated
        Booking.objects.create(kind="game", game=self.game, guest_name="Pat again", guest_phone="9000000001",
                               start_at=start, end_at=start + timedelta(hours=1))
        Visitor.objects.create(visitor_id="v-google", browser_email="Solo@Gmail.com")
        Visitor.objects.create(visitor_id="v-linked", browser_email="other@gmail.com", user=self.player)

        rows = self.rows(self.login("boss@dqd.test"))
        accounts = [r for r in rows if r["type"] == "account"]
        guests = [r for r in rows if r["type"] == "guest"]
        self.assertEqual(len(accounts), 2)  # super admin export includes staff
        pat = next(r for r in accounts if r["id"] == str(self.player.id))
        self.assertTrue(pat["name"].startswith("'="))  # formula injection guard
        self.assertEqual(pat["phone"], "91 90000 00001")
        self.assertEqual((pat["verified"], pat["sign_up_method"], pat["source"]), ("yes", "email", "account"))

        self.assertEqual(len(guests), 3, guests)  # Meera (3 sources), Kiran, the Google visitor
        meera = next(r for r in guests if r["phone"] == "91 98765 43210")
        self.assertEqual(meera["email"], "meera@example.com")
        self.assertEqual(meera["total_bookings"], "1")
        self.assertEqual(meera["source"], "booking player; guest booking; WhatsApp request")
        self.assertTrue(meera["first_seen"] and meera["last_seen"] and meera["last_booking"])
        self.assertTrue(any(r["email"] == "solo@gmail.com" and r["source"] == "Google sign-in (visitor)" for r in guests))
        self.assertFalse(any("Pat again" == r["name"] or r["email"] == "other@gmail.com" for r in guests))

        entry = ActivityLog.objects.get(action="contacts_exported")
        self.assertEqual((entry.meta["accounts"], entry.meta["guests"]), (2, 3))
        self.assertNotIn("@", str(entry.meta))

    def test_staff_with_users_permission_gets_players_only(self):
        staff = User.objects.create_user(email="desk@dqd.test", password=self.password, first_name="Desk", role="admin",
                                         permissions=["users"], is_verified=True)
        rows = self.rows(self.login(staff.email))
        self.assertEqual({r["role"] for r in rows if r["type"] == "account"}, {"user"})

    def test_export_needs_users_permission(self):
        self.assertIn(self.client.get("/api/admin/customers/export", **self.login("player@dqd.test")).status_code, (401, 403))
        self.assertIn(self.client.get("/api/admin/customers/export").status_code, (401, 403))

    def test_safe_cell(self):
        from hub.services.contacts import safe_cell

        for v in ("=1+1", "+cmd", "-2", "@SUM(A1)", "\tx"):
            self.assertTrue(safe_cell(v).startswith("'"), v)
        self.assertEqual(safe_cell("Asha"), "Asha")
        self.assertEqual(safe_cell(-5), -5)  # real numbers stay numbers


class PosterTests(Base):
    """Posters & invites: permission, drafts, publishing, the public page, views, downloads, sitemap and logs."""

    def png(self, w=216, h=270):
        buf = BytesIO()
        Image.new("RGB", (w, h), (30, 150, 210)).save(buf, "PNG")
        return SimpleUploadedFile("poster.png", buf.getvalue(), content_type="image/png")

    def designer(self, perms=("posters",)):
        u = User.objects.create_user(email="designer@dqd.test", password=self.password, first_name="Dee", role="admin",
                                     permissions=list(perms), is_verified=True)
        return u, self.login("designer@dqd.test")

    def create(self, auth, **data):
        body = {"name": "Weekend Cup", "width": 1080, "height": 1350, "scene": {"version": 1, "layers": []}, **data}
        r = self.post("/api/admin/posters", body, **auth)
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    def publish(self, auth, pid, **data):
        return self.client.post(f"/api/admin/posters/{pid}/publish", {"image": self.png(), "title": "Weekend Cup",
                                                                      "cta_kind": "whatsapp", **data}, **auth)

    def test_needs_the_posters_permission(self):
        player = self.login("player@dqd.test")
        self.assertEqual(self.client.get("/api/admin/posters", **player).status_code, 403)
        User.objects.create_user(email="other@dqd.test", password=self.password, first_name="O", role="admin",
                                 permissions=["notify"], is_verified=True)
        other = self.login("other@dqd.test")
        self.assertEqual(self.client.get("/api/admin/posters", **other).status_code, 403)
        _, auth = self.designer()
        self.assertEqual(self.client.get("/api/admin/posters", **auth).status_code, 200)
        rows = self.client.get("/api/admin/permissions", **auth).json()
        row = next(r for r in rows if r["key"] == "posters")
        self.assertEqual((row["label"], row["group"], row["locked"]), ("Posters & invites", "Messages", False))

    def test_draft_lifecycle_and_logs(self):
        _, auth = self.designer()
        p = self.create(auth)
        self.assertTrue(p["slug"].startswith("weekend-cup-"))
        self.assertEqual(p["status"], "draft")
        self.assertTrue(p["public_url"].endswith(f"/p/{p['slug']}"))
        self.assertTrue(ActivityLog.objects.filter(action="poster_created", target="Weekend Cup").exists())
        # Save the scene, rename (slug stays the same so printed QR codes keep working).
        r = self.client.patch(f"/api/admin/posters/{p['id']}", {"name": "Weekend Cup 2", "scene": {"layers": [{"id": "a", "type": "text"}]}},
                              content_type="application/json", **auth)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["slug"], p["slug"])
        self.assertEqual(r.json()["scene"]["layers"][0]["id"], "a")
        self.assertTrue(ActivityLog.objects.filter(action="poster_renamed", target="Weekend Cup 2").exists())
        # Validation sits on the field.
        r = self.client.patch(f"/api/admin/posters/{p['id']}", {"width": 50}, content_type="application/json", **auth)
        self.assertEqual(r.status_code, 400)
        self.assertIn("width", r.json()["errors"])
        r = self.client.patch(f"/api/admin/posters/{p['id']}", {"cta_kind": "link", "cta_url": ""}, content_type="application/json", **auth)
        self.assertIn("cta_url", r.json()["errors"])
        r = self.client.patch(f"/api/admin/posters/{p['id']}", {"cta_kind": "link", "cta_url": "javascript:alert(1)"},
                              content_type="application/json", **auth)
        self.assertIn("cta_url", r.json()["errors"])
        # Upload a picture into the design, duplicate, list.
        r = self.client.post(f"/api/admin/posters/{p['id']}/assets", {"image": self.png()}, **auth)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertIn("/api/files/", r.json()["url"])
        r = self.post(f"/api/admin/posters/{p['id']}/duplicate", **auth)
        self.assertEqual(r.status_code, 201)
        copy = r.json()
        self.assertNotEqual(copy["slug"], p["slug"])
        self.assertEqual(copy["name"], "Copy of Weekend Cup 2")
        self.assertEqual(self.client.get("/api/admin/posters", **auth).json()["count"], 2)
        # Delete removes the poster; the shared uploaded picture stays for the copy.
        r = self.client.delete(f"/api/admin/posters/{p['id']}", **auth)
        self.assertEqual(r.status_code, 204)
        self.assertTrue(ActivityLog.objects.filter(action="poster_deleted", target="Weekend Cup 2").exists())
        from hub.models import Poster

        self.assertEqual(Poster.objects.get(uid=copy["id"]).assets.count(), 1)
        files_before = StoredFile.objects.count()
        self.client.delete(f"/api/admin/posters/{copy['id']}", **auth)
        self.assertLess(StoredFile.objects.count(), files_before)

    def test_publish_public_page_views_downloads_and_sitemap(self):
        _, auth = self.designer()
        p = self.create(auth)
        slug = p["slug"]
        # Drafts are not public.
        self.assertEqual(self.client.get(f"/api/posters/{slug}").status_code, 404)
        self.assertNotIn(f"/p/{slug}", self.client.get("/sitemap.xml").content.decode())
        # Publishing needs a real PNG.
        bad = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        r = self.client.post(f"/api/admin/posters/{p['id']}/publish", {"image": bad}, **auth)
        self.assertEqual(r.status_code, 400)
        self.assertIn("image", r.json()["errors"])
        r = self.publish(auth, p["id"], description="Sunday 4 PM. Prizes!")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["status"], "published")
        self.assertFalse(r.json()["has_unpublished_changes"])
        self.assertTrue(ActivityLog.objects.filter(action="poster_published", target="Weekend Cup").exists())
        # Public page data; views are counted once per visitor, staff previews don't count.
        hdr = {"HTTP_X_VISITOR_ID": "v-poster"}
        d = self.client.get(f"/api/posters/{slug}", **hdr).json()
        self.assertEqual(d["title"], "Weekend Cup")
        self.assertEqual(d["cta"]["kind"], "whatsapp")
        self.assertIn("wa.me", d["cta"]["href"])
        self.assertNotIn("scene", d)
        self.client.get(f"/api/posters/{slug}", **hdr)
        self.client.get(f"/api/posters/{slug}", HTTP_X_VISITOR_ID="v-other")
        self.client.get(f"/api/posters/{slug}", **auth)
        from hub.models import Poster

        self.assertEqual(Poster.objects.get(slug=slug).views, 2)
        # Downloads, share card, sitemap.
        r = self.client.get(f"/api/posters/{slug}.png")
        self.assertEqual((r.status_code, r["Content-Type"]), (200, "image/png"))
        self.assertIn("attachment", r["Content-Disposition"])
        r = self.client.get(f"/api/posters/{slug}.pdf")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.content.startswith(b"%PDF"))
        html = self.client.get(f"/share/p/{slug}").content.decode()
        self.assertIn('property="og:image"', html)
        self.assertIn(f"/p/{slug}", html)
        self.assertIn(f"/p/{slug}", self.client.get("/sitemap.xml").content.decode())
        # Editing after publishing shows "unpublished changes"; unpublishing takes the page down.
        r = self.client.patch(f"/api/admin/posters/{p['id']}", {"scene": {"layers": []}, "name": "Weekend Cup"},
                              content_type="application/json", **auth)
        Poster.objects.filter(slug=slug).update(published_at=timezone.now() - timedelta(minutes=5))
        self.assertTrue(self.client.get(f"/api/admin/posters/{p['id']}", **auth).json()["has_unpublished_changes"])
        r = self.post(f"/api/admin/posters/{p['id']}/unpublish", **auth)
        self.assertEqual(r.json()["status"], "draft")
        self.assertEqual(self.client.get(f"/api/posters/{slug}").status_code, 404)
        self.assertEqual(self.client.get(f"/api/posters/{slug}.png").status_code, 404)
        self.assertNotIn(f"/p/{slug}", self.client.get("/sitemap.xml").content.decode())


@override_settings(FRONTEND_URL="https://dqdgaming.com", **TEST_SETTINGS)
class SitemapTests(TestCase):
    """sitemap.xml lists every public page plus a page per active game, upcoming event, combo and screening space."""

    def test_sitemap_lists_detail_pages_with_lastmod(self):
        from hub.models import Event

        cat = GameCategory.objects.get(slug="ps5")
        game = Game.objects.create(category=cat, title="Sitemap Game", default_rate=100)
        hidden = Game.objects.create(category=cat, title="Hidden Game", default_rate=100, status="suspended")
        today = timezone.localdate()
        upcoming = Event.objects.create(title="Cup", date=today + timedelta(days=3), start_time=time(18), end_time=time(22), price=100)
        running = Event.objects.create(title="Long Cup", date=today - timedelta(days=1), end_date=today + timedelta(days=1),
                                       start_time=time(18), end_time=time(22), price=100)
        past = Event.objects.create(title="Old Cup", date=today - timedelta(days=5), start_time=time(18), end_time=time(22), price=100)
        combo = ComboPack.objects.create(title="Squad", price=900, duration_hours=2, max_players=4)
        space = Screen.objects.create(name="Theatre", space_type="streaming", hourly_rate=300, capacity=8)

        r = self.client.get("/sitemap.xml")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "application/xml")
        xml = r.content.decode()
        for path in ["/", "/games", "/events", "/combos", "/spaces", "/faq", "/contact", f"/games/{game.uid}",
                     f"/events/{upcoming.uid}", f"/events/{running.uid}", f"/combos/{combo.uid}", f"/spaces/{space.uid}"]:
            self.assertIn(f"<loc>https://dqdgaming.com{path}</loc>", xml)
        for gone in [f"/games/{hidden.uid}", f"/events/{past.uid}", "/signup", "/login", "/admin", "/dashboard"]:
            self.assertNotIn(f"https://dqdgaming.com{gone}<", xml)
        self.assertIn(f"<loc>https://dqdgaming.com/games/{game.uid}</loc><lastmod>{today.isoformat()}</lastmod>", xml)
        self.assertIn("<loc>https://dqdgaming.com/privacy</loc><lastmod>2026-12-20</lastmod>", xml)
