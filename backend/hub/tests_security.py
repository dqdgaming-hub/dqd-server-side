"""Security, storage and scaling tests.  Run:  python manage.py test hub

Covers: encrypted/compressed storage round-trip and tamper detection, key rotation and the in-place migration,
image variants / EXIF stripping / SVG and bomb refusal, attachment type sniffing, file serving (ETag, 304 without a
query, Range, If-Range, 416), security headers and CSP, cache headers on public endpoints, rate limits (login,
tracking, per-address OTP cap), X-Forwarded-For spoofing, admin endpoints behind permissions, sizing.
"""
import os
import re
from io import BytesIO
from unittest import mock

from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import RequestFactory, TestCase, override_settings
from django.urls import get_resolver
from PIL import Image

from hub import models as m
from hub.services import crypto, files
from hub.tests import TEST_SETTINGS, Base

OLD_KEY = "b2xkLWtleS1vbGQta2V5LW9sZC1rZXktb2xkLWtleS0xMjM="  # base64 of 32+ bytes
NEW_KEY = "bmV3LWtleS1uZXcta2V5LW5ldy1rZXktbmV3LWtleS0xMjM="


def jpeg(size=(1200, 900), exif_gps=False):
    img = Image.new("RGB", size, (30, 120, 200))
    out = BytesIO()
    kw = {}
    if exif_gps:
        exif = Image.Exif()
        exif[0x010F] = "SpyCam"          # Make
        exif[0x8825] = {2: (9.0, 57.0, 59.0)}  # GPS IFD
        kw["exif"] = exif.tobytes()
    img.save(out, "JPEG", quality=90, **kw)
    return out.getvalue()


@override_settings(**TEST_SETTINGS)
class StorageRoundTripTests(TestCase):
    def setUp(self):
        cache.clear()
        files.LRU.clear()

    def test_store_and_read_back_identical_compressed(self):
        text = ("booking,player,hours\n" + "\n".join(f"{i},Player {i},2" for i in range(20000))).encode()
        f = files.store_bytes("report.csv", text, "text/csv")
        f.refresh_from_db()
        self.assertTrue(bytes(f.data).startswith(b"DQE1"))
        self.assertNotIn(b"Player 1", bytes(f.data))           # encrypted
        self.assertLess(f.stored_size, len(text) // 3)          # and compressed
        self.assertEqual(files.read_file(f), text)
        self.assertTrue(files.verify(f))

    def test_tampered_ciphertext_header_or_swap_is_rejected(self):
        raw = os.urandom(200_000)  # 4 chunks
        f = files.store_bytes("blob.bin", raw)
        blob = bytearray(bytes(f.data))
        env = crypto.Envelope(bytes(blob))
        for pos in (env.offsets[1] + 5, len(blob) - 1, 10, len(env.header) - 2):  # chunk body, last tag, header, index
            bad = bytearray(blob)
            bad[pos] ^= 0x01
            with self.assertRaises(crypto.InvalidToken):
                crypto.unseal(bytes(bad), f.pk)
        with self.assertRaises(crypto.InvalidToken):  # truncated
            crypto.unseal(bytes(blob[:-100]), f.pk)
        with self.assertRaises(crypto.InvalidToken):  # same ciphertext under another row's id
            crypto.unseal(bytes(blob), "00000000-0000-0000-0000-000000000000")
        self.assertEqual(crypto.unseal(bytes(blob), f.pk), raw)

    def test_empty_file(self):
        f = files.store_bytes("empty.txt", b"", "text/plain")
        self.assertEqual(files.read_file(f), b"")

    @override_settings(FILE_ENCRYPTION_KEY=OLD_KEY)
    def test_key_rotation_and_legacy_fernet_migration(self):
        legacy = m.StoredFile.objects.create(kind="file", name="old.txt", content_type="text/plain", size=5,
                                             data=crypto.encrypt_file(b"hello"))
        under_old = files.store_bytes("doc.txt", b"rotate me " * 100, "text/plain")
        with override_settings(FILE_ENCRYPTION_KEY=NEW_KEY, FILE_ENCRYPTION_KEYS_OLD=OLD_KEY):
            self.assertEqual(files.read_file(m.StoredFile.objects.get(pk=under_old.pk)), b"rotate me " * 100)
            self.assertEqual(files.read_file(m.StoredFile.objects.get(pk=legacy.pk)), b"hello")
            call_command("files_migrate", stdout=BytesIOText())  # dry run writes nothing
            self.assertFalse(crypto.is_envelope(m.StoredFile.objects.get(pk=legacy.pk).data))
            call_command("files_migrate", "--apply", "--rotate", "--no-backup", stdout=BytesIOText())
            new_kid = crypto.current_key()[0]
            for pk in (legacy.pk, under_old.pk):
                row = m.StoredFile.objects.get(pk=pk)
                self.assertEqual(crypto.Envelope(bytes(row.data)).key_id, new_kid)
            self.assertEqual(files.read_file(m.StoredFile.objects.get(pk=legacy.pk)), b"hello")
            out = BytesIOText()
            call_command("files_migrate", "--apply", "--rotate", "--no-backup", stdout=out)  # resumable: nothing left
            self.assertIn("converted 0", out.getvalue())
            call_command("files_migrate", "--verify", stdout=BytesIOText())
        with override_settings(FILE_ENCRYPTION_KEY=NEW_KEY, FILE_ENCRYPTION_KEYS_OLD=""):
            self.assertEqual(files.read_file(m.StoredFile.objects.get(pk=under_old.pk)), b"rotate me " * 100)

    def test_migration_adds_variants_to_old_images(self):
        main, ctype, w, h, _ = files.encode_image(jpeg((2000, 1500)))
        old = m.StoredFile.objects.create(kind="image", name="old.webp", content_type=ctype, size=len(main),
                                          data=crypto.encrypt_file(main))
        call_command("files_migrate", "--apply", "--no-backup", stdout=BytesIOText())
        old.refresh_from_db()
        self.assertEqual(sorted(old.variants.values_list("label", flat=True)), ["medium", "thumb"])
        self.assertEqual(files.read_file(old), main)  # main image bytes unchanged → same URL, same ETag stays valid
        self.assertEqual((old.width, old.height), (w, h))


class BytesIOText:
    def __init__(self):
        self.parts = []

    def write(self, s):
        self.parts.append(s)

    def flush(self):
        pass

    def getvalue(self):
        return "".join(self.parts)


class UploadAndServeTests(Base):
    def upload_avatar(self, raw, name="me.jpg", ctype="image/jpeg"):
        auth = self.login("player@dqd.test")
        return self.client.post("/api/auth/me/avatar", {"image": SimpleUploadedFile(name, raw, content_type=ctype)}, **auth)

    def test_image_variants_exif_stripped_and_caching(self):
        r = self.upload_avatar(jpeg((1400, 1000), exif_gps=True))
        self.assertEqual(r.status_code, 200, r.content)
        f = m.StoredFile.objects.get(kind="image")
        self.assertEqual(f.content_type, "image/webp")
        self.assertEqual(list(f.variants.values_list("label", flat=True)), ["thumb"])  # avatars are 512 px: thumb only
        full = self.client.get(f"/api/files/{f.pk}")
        img = Image.open(BytesIO(full.content))
        self.assertEqual(max(img.size), 512)
        self.assertFalse(img.getexif())                      # GPS / camera data gone
        self.assertNotIn(b"SpyCam", full.content)
        thumb = self.client.get(f"/api/files/{f.pk}/thumb")
        self.assertEqual(thumb.status_code, 200)
        self.assertLessEqual(max(Image.open(BytesIO(thumb.content)).size), 320)
        self.assertIn("immutable", thumb["Cache-Control"])
        self.assertEqual(thumb["Content-Length"], str(len(thumb.content)))
        with self.assertNumQueries(0):                       # revalidation never touches the database
            self.assertEqual(self.client.get(f"/api/files/{f.pk}/thumb", HTTP_IF_NONE_MATCH=thumb["ETag"]).status_code, 304)
        missing = self.client.get(f"/api/files/{f.pk}/medium")  # no medium for a small image: main image, short cache
        self.assertEqual(missing.status_code, 200)
        self.assertNotIn("immutable", missing["Cache-Control"])
        self.assertEqual(self.client.get(f"/api/files/{f.pk}/huge").status_code, 404)
        self.assertIn("sandbox", full["Content-Security-Policy"])

    def test_hostile_images_are_refused(self):
        svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        self.assertEqual(self.upload_avatar(svg, "x.svg", "image/svg+xml").status_code, 400)
        self.assertEqual(self.upload_avatar(svg, "x.png", "image/png").status_code, 400)  # lying content type
        self.assertEqual(self.upload_avatar(b"MZ\x90\x00" + b"\x00" * 100, "x.jpg").status_code, 400)
        with mock.patch.object(files, "MAX_PIXELS", 1000):   # decompression-bomb guard, checked before decoding
            r = self.upload_avatar(jpeg((100, 100)))
        self.assertEqual(r.status_code, 400)
        self.assertIn("too large", r.json()["errors"]["image"])

    def test_sniffing(self):
        self.assertEqual(files.sniff(b"%PDF-1.7 ..."), "application/pdf")
        self.assertEqual(files.sniff(b"a,b\n1,2\n", "x.csv"), "text/csv")
        self.assertEqual(files.sniff(b"PK\x03\x04....", "x.docx").split(".")[-1], "document")
        for bad in (b"MZ\x90\x00binary", b"\x7fELF....", b"#!/bin/sh\nrm -rf /", b"<!DOCTYPE html><script>", b"<svg onload=x>",
                    b"\x00\x01\x02\x03binary\x00"):
            self.assertIsNone(files.sniff(bad, "x.txt"), bad)

    def test_range_requests_stream_only_needed_chunks(self):
        raw = os.urandom(300_000)
        f = files.store_bytes("video.bin", raw)
        rf = RequestFactory()

        def get(**h):
            resp = files.respond(rf.get("/x", **h), m.StoredFile.objects.defer("data").get(pk=f.pk), attachment=True)
            body = b"".join(resp.streaming_content) if resp.streaming else resp.content
            return resp, body

        r, body = get(HTTP_RANGE="bytes=70000-140000")
        self.assertEqual(r.status_code, 206)
        self.assertEqual(body, raw[70000:140001])
        self.assertEqual(r["Content-Range"], f"bytes 70000-140000/{len(raw)}")
        self.assertEqual(r["Content-Length"], "70001")
        self.assertEqual(get(HTTP_RANGE="bytes=-100")[1], raw[-100:])
        self.assertEqual(get(HTTP_RANGE="bytes=299990-")[1], raw[299990:])
        self.assertEqual(get(HTTP_RANGE="bytes=400000-")[0].status_code, 416)
        r, body = get(HTTP_RANGE="bytes=0-10", HTTP_IF_RANGE='"stale"')  # changed validator: whole file
        self.assertEqual((r.status_code, body), (200, raw))
        self.assertIn("attachment", r["Content-Disposition"])
        self.assertTrue(r["Cache-Control"].startswith("private"))

    def test_attachment_upload_is_sniffed(self):
        sa = self.login("boss@dqd.test")
        exe = SimpleUploadedFile("invoice.pdf", b"MZ\x90\x00" + b"\x00" * 64, content_type="application/pdf")
        r = self.client.post("/api/admin/broadcasts", {"subject": "Hi", "message": "Hello", "channels": "in_app",
                                                       "audience": '{"scope": "all"}', "attachment": exe}, **sa)
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("attachment", r.json()["errors"])

    def test_backup_contains_variants(self):
        self.upload_avatar(jpeg((1400, 1000)))
        from hub.services.backup import build_backup

        _, _, manifest = build_backup()
        self.assertEqual(manifest["counts"]["hub.FileVariant"], 1)


class HeadersAndCachingTests(Base):
    def test_api_security_headers(self):
        r = self.client.get("/api/site")
        self.assertEqual(r["X-Content-Type-Options"], "nosniff")
        self.assertIn("default-src 'none'", r["Content-Security-Policy"])
        self.assertIn("frame-ancestors 'none'", r["Content-Security-Policy"])
        self.assertEqual(r["Referrer-Policy"], "strict-origin-when-cross-origin")
        self.assertIn("camera=()", r["Permissions-Policy"])
        self.assertEqual(r["X-Frame-Options"], "DENY")

    def test_public_endpoints_etag_and_304(self):
        for path in ("/api/site", "/api/home", "/api/menu", "/api/categories", "/api/catalog/game"):
            r = self.client.get(path)
            self.assertEqual(r.status_code, 200, path)
            self.assertTrue(r["ETag"].startswith('"p-'), path)
            self.assertIn("public", r["Cache-Control"])
            again = self.client.get(path, HTTP_IF_NONE_MATCH=r["ETag"])
            self.assertEqual(again.status_code, 304, path)
        before = self.client.get("/api/home")["ETag"]
        self.game.title = "Renamed"
        self.game.save()                                     # staff change → new version → new ETag
        self.assertNotEqual(self.client.get("/api/home")["ETag"], before)

    def test_private_endpoints_are_not_cached(self):
        auth = self.login("player@dqd.test")
        self.assertEqual(self.client.get("/api/auth/me", **auth)["Cache-Control"], "no-store")

    def test_share_page_has_its_own_csp(self):
        r = self.client.get(f"/share/game/{self.game.uid}")
        self.assertEqual(r.status_code, 200)
        self.assertIn("style-src 'unsafe-inline'", r["Content-Security-Policy"])
        self.assertNotIn("script-src", r["Content-Security-Policy"])


class RateLimitTests(Base):
    def test_login_throttled_per_ip(self):
        codes = [self.client.post("/api/auth/login", {"identifier": f"nobody{i}@x.test", "password": "wrong"},
                                  content_type="application/json", REMOTE_ADDR="198.51.100.77").status_code for i in range(12)]
        self.assertIn(429, codes)
        self.assertEqual(codes[0], 401)  # wrong password: 401 until the limit, then 429

    def test_tracking_throttled(self):
        codes = [self.client.post("/api/track/error", {"message": "x"}, content_type="application/json",
                                  REMOTE_ADDR="198.51.100.78").status_code for _ in range(62)]
        self.assertIn(429, codes)

    def test_codes_per_address_capped_across_ips(self):
        mail.outbox.clear()
        for i in range(8):
            with self.captureOnCommitCallbacks(execute=True):
                r = self.client.post("/api/auth/forgot", {"identifier": "player@dqd.test"}, content_type="application/json",
                                     REMOTE_ADDR=f"198.51.100.{100 + i}")
            self.assertEqual(r.status_code, 200)              # same answer as for an unknown account
        self.assertEqual(len(mail.outbox), 6)                 # OTP_PER_TARGET_HOUR
        r = self.client.post("/api/auth/signup", {"first_name": "A", "email": "player@dqd.test"}, content_type="application/json",
                             REMOTE_ADDR="198.51.100.120")
        self.assertEqual(r.status_code, 400)                  # existing email is a field error, not a code

    def test_login_lockout_after_wrong_passwords(self):
        codes = [self.client.post("/api/auth/login", {"identifier": "player@dqd.test", "password": "nope"},
                                  content_type="application/json", REMOTE_ADDR=f"198.51.100.{150 + i}").status_code for i in range(6)]
        self.assertEqual(codes[-1], 429)                      # account timeout, whatever the IP

    @override_settings(USE_X_FORWARDED_FOR=True)
    def test_forwarded_for_cannot_be_spoofed(self):
        from hub.services.net import client_ip

        rf = RequestFactory()
        with self.settings(REST_FRAMEWORK={**__import__("django.conf").conf.settings.REST_FRAMEWORK, "NUM_PROXIES": 1}):
            req = rf.get("/", HTTP_X_FORWARDED_FOR="6.6.6.6, 203.0.113.9", REMOTE_ADDR="172.18.0.5")
            self.assertEqual(client_ip(req), "203.0.113.9")  # the entry Caddy added, not the client's claim


class AdminProtectionTests(Base):
    STAFF_ANY = {"admin/user-search", "admin/permissions", "admin/categories", "admin/email-usage",
                 "admin/staff-birthdays"}  # any staff: the team birthday pop-up

    def admin_paths(self):
        out = []
        for p in get_resolver().url_patterns:
            for sub in getattr(p, "url_patterns", []):
                route = str(sub.pattern)
                if route.startswith("admin/") and route != "admin/" and not route.startswith("admin/^"):
                    # every path converter gets a value of its type: <uuid:…> a UUID, <int:…> a number, the rest "x"
                    fill = {"uuid": "00000000-0000-0000-0000-000000000000", "int": "1"}
                    out.append(re.sub(r"<(\w+):\w+>", lambda mt: fill.get(mt.group(1), "x"), route))
                elif route == "admin/":
                    out += ["admin/games", "admin/screens", "admin/events", "admin/combos", "admin/happy-hours", "admin/menu",
                            "admin/customers", "admin/staff", "admin/finance"]
        return out

    def test_every_admin_endpoint_needs_staff_and_permission(self):
        paths = self.admin_paths()
        self.assertGreater(len(paths), 40)
        for path in paths:
            for method in ("get", "post"):
                r = getattr(self.client, method)(f"/api/{path}", REMOTE_ADDR="127.0.0.1")
                self.assertIn(r.status_code, (401, 403, 405), f"anonymous {method.upper()} /api/{path} → {r.status_code}")
        staff = m.User.objects.create_user(email="staff@dqd.test", password=self.password, role="admin", permissions=[],
                                           first_name="Sam", is_verified=True)
        auth = self.login(staff.email)
        for path in paths:
            if path in self.STAFF_ANY:
                continue
            r = self.client.get(f"/api/{path}", REMOTE_ADDR="127.0.0.1", **auth)
            self.assertIn(r.status_code, (403, 405), f"staff without permissions GET /api/{path} → {r.status_code}")


class SizingTests(TestCase):
    def test_sizing_and_overrides(self):
        from config import sizing

        with mock.patch.dict(os.environ, {"SIZING_CPUS": "4", "SIZING_MEM_MB": "24000"}):
            self.assertEqual(sizing.web_workers(), 9)          # (2 × 4) + 1
            self.assertEqual(sizing.celery_concurrency(), 4)
        with mock.patch.dict(os.environ, {"SIZING_CPUS": "8", "SIZING_MEM_MB": "1024"}):
            self.assertEqual(sizing.web_workers(), 10)         # capped by RAM: (1024 - 90 - 192) // 70
        with mock.patch.dict(os.environ, {"SIZING_CPUS": "2", "SIZING_MEM_MB": "420"}):  # a 1 GB server
            self.assertEqual((sizing.web_workers(), sizing.celery_concurrency()), (2, 2))
        with mock.patch.dict(os.environ, {"WEB_CONCURRENCY": "3", "CELERY_CONCURRENCY": "5"}):
            self.assertEqual((sizing.web_workers(), sizing.celery_concurrency()), (3, 5))


@override_settings(**TEST_SETTINGS)
class BenchmarkCommandTests(TestCase):
    def test_bench_runs_and_writes_nothing(self):
        out = BytesIOText()
        call_command("files_bench", "--count", "2", "--requests", "4", "--json", stdout=out)
        import json

        report = json.loads(out.getvalue())
        self.assertLess(report["thumbnail"]["after_cold"]["mean_kib"], report["thumbnail"]["before_cold"]["mean_kib"])
        self.assertLess(report["storage_kib"]["after_main_only"], report["storage_kib"]["before"])
        self.assertFalse(m.StoredFile.objects.exists())
