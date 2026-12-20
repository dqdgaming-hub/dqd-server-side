"""Benchmark stored-file size and serving speed: the old format against the new one. Writes nothing (rolled back).

    python manage.py files_bench                  # 20 synthetic 3000×2000 photos, 30 requests per case
    python manage.py files_bench --count 5 --requests 10 --json

Before = how uploads were stored until now: one 1600 px WebP, Fernet-encrypted (base64 inside), no smaller copies,
so a thumbnail on the website downloaded and decrypted the full image.
After  = DQE1 (AES-GCM, raw bytes) + thumb / medium WebP variants, per-process LRU for hot public images.
"Cold" clears every cache before each request (worst case: first view after a restart); "warm" is a repeat view.
"""
import json
import statistics
import time
from io import BytesIO

from django.core.cache import cache
from django.core.management.base import BaseCommand
from django.db import transaction
from django.test import Client
from PIL import Image, ImageDraw, ImageFilter

from hub import models as m
from hub.services import crypto, files


class _Rollback(Exception):
    pass


def synthetic_photo(i, size=(3000, 2000)):
    """A photo-like JPEG (noise + gradients + shapes) that compresses like a real picture."""
    w, h = size
    base = Image.effect_noise((w // 4, h // 4), 40 + i % 30).convert("RGB").resize(size, Image.BICUBIC)
    grad = Image.linear_gradient("L").resize(size).convert("RGB")
    img = Image.blend(base, grad, 0.45)
    d = ImageDraw.Draw(img)
    for k in range(12):
        x, y = (k * 397 + i * 131) % w, (k * 211 + i * 89) % h
        d.ellipse([x, y, x + 300 + k * 20, y + 200 + k * 15], fill=((k * 40 + i * 7) % 255, (k * 90) % 255, (i * 50) % 255))
    img = img.filter(ImageFilter.GaussianBlur(1.2))
    out = BytesIO()
    img.save(out, "JPEG", quality=90)
    return out.getvalue()


def _pct(values, p):
    values = sorted(values)
    return values[min(len(values) - 1, int(round(p / 100 * (len(values) - 1))))] if values else 0.0


def run(count=20, requests=30):
    client = Client(HTTP_HOST="localhost", REMOTE_ADDR="127.0.0.1")
    before, after, originals = [], [], 0
    for i in range(count):
        raw = synthetic_photo(i)
        originals += len(raw)
        main, ctype, w, h, variants = files.encode_image(raw, 1600)
        old = m.StoredFile(kind="image", name=f"bench-old-{i}.webp", content_type=ctype, size=len(main))
        old.data = crypto.encrypt_file(main)  # the previous format
        old.stored_size = len(old.data)
        old.save()
        before.append(old)
        after.append(files._store("image", f"bench-new-{i}.webp", ctype, main, None, w, h, variants, compress=False))

    def stored(f):
        return f.stored_size + sum(f.variants.values_list("stored_size", flat=True))

    def timeit(rows, suffix, warm):
        times, sizes = [], []
        for n in range(requests):
            f = rows[n % len(rows)]
            if not warm:
                cache.clear()
                files.LRU.clear()
            elif n < len(rows):
                client.get(f"/api/files/{f.pk}{suffix}")  # prime
            t = time.perf_counter()
            r = client.get(f"/api/files/{f.pk}{suffix}")
            times.append((time.perf_counter() - t) * 1000)
            sizes.append(len(r.content))
            assert r.status_code == 200, r.status_code
        return {"p50_ms": round(_pct(times, 50), 2), "p95_ms": round(_pct(times, 95), 2),
                "mean_kib": round(statistics.mean(sizes) / 1024, 1)}

    report = {
        "files": count,
        "storage_kib": {"uploaded_originals": round(originals / 1024), "before": round(sum(stored(f) for f in before) / 1024),
                        "after_including_variants": round(sum(stored(f) for f in after) / 1024),
                        "after_main_only": round(sum(f.stored_size for f in after) / 1024)},
        "thumbnail": {"before_cold": timeit(before, "/thumb", False), "after_cold": timeit(after, "/thumb", False),
                      "before_warm": timeit(before, "/thumb", True), "after_warm": timeit(after, "/thumb", True)},
        "full_image": {"before_cold": timeit(before, "", False), "after_cold": timeit(after, "", False),
                       "before_warm": timeit(before, "", True), "after_warm": timeit(after, "", True)},
    }
    return report


class Command(BaseCommand):
    help = "Measure stored-file size and p50/p95 serve time, old format vs new (writes nothing)."

    def add_arguments(self, parser):
        parser.add_argument("--count", type=int, default=20)
        parser.add_argument("--requests", type=int, default=30)
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **o):
        report = {}
        try:
            with transaction.atomic():
                report = run(o["count"], o["requests"])
                raise _Rollback
        except _Rollback:
            pass
        files.LRU.clear()
        if o["json"]:
            self.stdout.write(json.dumps(report, indent=2))
            return
        s = report["storage_kib"]
        self.stdout.write(f"{report['files']} photos (3000×2000 JPEG) — storage: originals {s['uploaded_originals']} KiB, "
                          f"before {s['before']} KiB, after {s['after_including_variants']} KiB "
                          f"(main images {s['after_main_only']} KiB + thumb/medium variants)")
        for what in ("thumbnail", "full_image"):
            for case, v in report[what].items():
                self.stdout.write(f"  {what:<10} {case:<12} p50 {v['p50_ms']:>7.2f} ms   p95 {v['p95_ms']:>7.2f} ms   {v['mean_kib']:>7.1f} KiB")
