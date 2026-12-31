"""Encrypted, compressed file storage and fast delivery.

Storing
  • Images: any format Pillow reads (JPEG, PNG, WebP, GIF, BMP, TIFF, ICO, AVIF, iPhone HEIC/HEIF with pillow-heif).
    The real type is sniffed from the bytes (the browser's Content-Type is ignored), the pixel count is checked
    before decoding (decompression bombs), and the picture is decoded, rotated upright and re-encoded to WebP.
    Re-encoding drops EXIF (GPS, camera serials), ICC and anything appended to the file (polyglot payloads).
    Responsive variants are made at the same time: thumb (320 px) and medium (800 px) next to the main image.
  • Other files: type sniffed from the bytes, executables / HTML / SVG refused, then compressed (zstd) when that
    helps and encrypted. See services/crypto.py for the DQE1 envelope (AES-256-GCM, chunked).

Serving (`respond`)
  • Strong ETag per (file, variant) — content never changes for an id, so a new upload gets a new URL.
    If-None-Match is answered with 304 before touching the database.
  • Public images: `public, max-age=1y, immutable` (CDN and browser cacheable; they're on the public website and in
    link previews). Private files: `private, max-age=1y, immutable` so a browser re-download is free.
  • Content-Length always; Range / If-Range for large files (video seeking, resumable downloads). Big files are
    streamed chunk by chunk straight out of Postgres (SUBSTRING on the bytea), never decrypted whole.
  • Hot public images (thumbs especially) are kept decrypted in a small per-process LRU (FILE_LRU_MB) and in Redis,
    so repeat views cost no database query and no decryption.
"""
import hashlib
import re
import threading
import time
from collections import OrderedDict
from io import BytesIO

from django.conf import settings
from django.core.cache import cache
from django.db.models.functions import Substr
from django.http import HttpResponse, StreamingHttpResponse
from django.utils.http import content_disposition_header
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError

from hub.models import FileVariant, StoredFile
from hub.services import crypto

try:  # iPhone photos (HEIC/HEIF)
    from pillow_heif import register_heif_opener

    register_heif_opener()
except Exception:  # pragma: no cover - optional
    pass

MAX_PIXELS = 60_000_000          # one frame; bigger is refused before decoding (decompression bombs)
ANIMATION_PIXEL_BUDGET = 150_000_000  # all frames together
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
MAX_UPLOAD = 15 * 1024 * 1024
VARIANTS = (("thumb", 320), ("medium", 800))
CACHE_MAX = 1024 * 1024          # decrypted public images up to 1 MB are cached in Redis
CACHE_TTL = 24 * 3600
STREAM_OVER = 2 * 1024 * 1024    # files bigger than this are streamed chunk by chunk
YEAR = 31_536_000


# ───────────────────────── tiny thread-safe LRU (bytes budget + TTL) ─────────────────────────
class ByteLRU:
    def __init__(self, max_bytes, ttl=600):
        self.max_bytes, self.ttl, self.used = max_bytes, ttl, 0
        self._d, self._lock = OrderedDict(), threading.Lock()

    def get(self, key):
        with self._lock:
            hit = self._d.get(key)
            if not hit:
                return None
            if hit[0] < time.monotonic():
                self._drop(key)
                return None
            self._d.move_to_end(key)
            return hit[1]

    def set(self, key, value, size):
        if size > self.max_bytes // 8:
            return
        with self._lock:
            if key in self._d:
                self._drop(key)
            self._d[key] = (time.monotonic() + self.ttl, value, size)
            self.used += size
            while self.used > self.max_bytes and self._d:
                self._drop(next(iter(self._d)))

    def _drop(self, key):
        self.used -= self._d.pop(key)[2]

    def forget(self, prefix):
        with self._lock:
            for k in [k for k in self._d if k[0] == prefix]:
                self._drop(k)

    def clear(self):
        with self._lock:
            self._d.clear()
            self.used = 0


# With the express lane on, that one keeps the pictures (hub/express.py): no second copy here.
LRU = ByteLRU(0 if settings.EXPRESS_LANE else settings.FILE_LRU_MB * 1024 * 1024)


# ───────────────────────── type sniffing ─────────────────────────
IMAGE_SIGNATURES = ((b"\xff\xd8\xff", "image/jpeg"), (b"\x89PNG\r\n\x1a\n", "image/png"), (b"GIF87a", "image/gif"),
                    (b"GIF89a", "image/gif"), (b"BM", "image/bmp"), (b"II*\x00", "image/tiff"), (b"MM\x00*", "image/tiff"),
                    (b"\x00\x00\x01\x00", "image/x-icon"))
DANGEROUS = (b"MZ", b"\x7fELF", b"#!", b"\xca\xfe\xba\xbe", b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa", b"\x00asm")
MARKUP = re.compile(rb"^\s*(<\?xml|<!doctype\s+html|<html|<svg|<script|<head|<body|<iframe)", re.I)
OFFICE = {"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "zip": "application/zip", "doc": "application/msword", "xls": "application/vnd.ms-excel",
          "ppt": "application/vnd.ms-powerpoint"}
TEXT = {"txt": "text/plain", "csv": "text/csv"}


def sniff(raw: bytes, name: str = "") -> str | None:
    """The file's real type from its first bytes (None = unknown / not allowed)."""
    head = raw[:64]
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    for sig, mime in IMAGE_SIGNATURES:
        if head.startswith(sig):
            return mime
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in (b"avif", b"avis"):
            return "image/avif"
        if brand in (b"heic", b"heix", b"hevc", b"heim", b"heis", b"mif1", b"msf1"):
            return "image/heic"
        return None
    if head.startswith(b"%PDF-"):
        return "application/pdf"
    if head.startswith(b"PK\x03\x04"):
        return OFFICE.get(ext, "application/zip") if ext in ("docx", "xlsx", "pptx", "zip") else "application/zip"
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return OFFICE.get(ext, "application/msword") if ext in ("doc", "xls", "ppt") else None
    if head.startswith(DANGEROUS) or MARKUP.match(raw[:512]):
        return None
    sample = raw[:8192]
    if b"\x00" not in sample:
        try:
            sample.decode("utf-8")
        except UnicodeDecodeError as exc:
            if exc.start < len(sample) - 4:  # a multi-byte char cut at the sample edge is fine
                return None
        return TEXT.get(ext, "text/plain")
    return None


# ───────────────────────── images ─────────────────────────
def _bad_image(exc=None):
    raise ValidationError({"image": "That doesn't look like a valid image (JPG, PNG, WebP, GIF, HEIC…)."}) from exc


def _open_image(raw):
    if MARKUP.match(raw[:512]) or b"<svg" in raw[:1024].lower():
        raise ValidationError({"image": "SVG files can't be uploaded (they can hide scripts). Use PNG or WebP."})
    if not (sniff(raw) or "").startswith("image/"):
        _bad_image()
    try:
        probe = Image.open(BytesIO(raw))
        w, h = probe.size
        if w * h > MAX_PIXELS:
            raise ValidationError({"image": "That image is too large (over 60 megapixels). Resize it and try again."})
        probe.verify()
        return Image.open(BytesIO(raw))
    except ValidationError:
        raise
    except Exception as exc:  # Pillow raises many types for broken / hostile files
        _bad_image(exc)


def _webp(img, quality):
    out = BytesIO()
    img.save(out, "WEBP", quality=quality, method=4)
    return out.getvalue()


def encode_image(raw, max_side=1600):
    """→ (main_bytes, content_type, width, height, {label: (bytes, w, h)})"""
    img = _open_image(raw)
    if getattr(img, "is_animated", False) and getattr(img, "n_frames", 1) > 1:
        w, h = img.size
        frames_allowed = max(1, min(120, ANIMATION_PIXEL_BUDGET // max(1, w * h)))
        frames, durations = [], []
        for i in range(min(img.n_frames, frames_allowed)):
            img.seek(i)
            f = img.copy()
            f.thumbnail((max_side, max_side))
            frames.append(f.convert("RGBA"))
            durations.append(img.info.get("duration", 80))
        out = BytesIO()
        frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:], duration=durations, loop=0, quality=80)
        return out.getvalue(), "image/webp", frames[0].width, frames[0].height, {}  # animations: no still variants
    if img.format == "JPEG":
        img.draft("RGB", (max_side, max_side))  # decode big JPEGs at reduced scale: much faster, less memory
    img = ImageOps.exif_transpose(img)
    img.thumbnail((max_side, max_side))
    has_alpha = img.mode in ("RGBA", "LA", "P") and ("transparency" in img.info or img.mode in ("RGBA", "LA"))
    img = img.convert("RGBA" if has_alpha else "RGB")
    variants = {}
    for label, side in VARIANTS:
        if max(img.size) > side * 1.15:  # only when meaningfully smaller than the main image
            v = img.copy()
            v.thumbnail((side, side))
            variants[label] = (_webp(v, 78), v.width, v.height)
    return _webp(img, 82), "image/webp", img.width, img.height, variants


def make_variants(plain: bytes):
    """Variants for an image that is already stored (used by files_migrate)."""
    try:
        img = Image.open(BytesIO(plain))
        if getattr(img, "is_animated", False):
            return {}
        img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
    except Exception:
        return {}
    out = {}
    for label, side in VARIANTS:
        if max(img.size) > side * 1.15:
            v = img.copy()
            v.thumbnail((side, side))
            out[label] = (_webp(v, 78), v.width, v.height)
    return out


# ───────────────────────── storing ─────────────────────────
def _owner(user):
    return user if user and getattr(user, "is_authenticated", False) else None


def _sha(b):
    return hashlib.sha256(b).hexdigest()


def _store(kind, name, content_type, raw, user=None, width=None, height=None, variants=None, compress=None) -> StoredFile:
    f = StoredFile(kind=kind, name=name[:255], content_type=content_type, size=len(raw), sha256=_sha(raw),
                   width=width, height=height, uploaded_by=_owner(user))
    f.data = crypto.seal(raw, f.pk, compress=crypto.should_compress(content_type) if compress is None else compress)
    f.stored_size = len(f.data)
    f.save()
    for label, (vb, vw, vh) in (variants or {}).items():
        add_variant(f, label, vb, vw, vh)
    return f


def add_variant(f, label, vb, vw, vh):
    sealed = crypto.seal(vb, f"{f.pk}:{label}", compress=False)
    return FileVariant.objects.update_or_create(
        file=f, label=label, defaults={"content_type": "image/webp", "width": vw, "height": vh, "size": len(vb),
                                       "stored_size": len(sealed), "sha256": _sha(vb), "data": sealed})[0]


def save_upload(upload, user=None, image_only=True, max_side=1600) -> StoredFile:
    """Validate, normalise and store an uploaded file. Images → WebP + variants; other files → save_file rules."""
    if upload.size > MAX_UPLOAD:
        raise ValidationError({"image": "File is larger than 15 MB."})
    raw = upload.read()
    if image_only or (sniff(raw, upload.name) or "").startswith("image/"):
        main, ctype, w, h, variants = encode_image(raw, max_side)
        base = (upload.name.rsplit(".", 1)[0] or "image")[:240]
        return _store("image", base + ".webp", ctype, main, user, w, h, variants, compress=False)
    return _store_checked(upload.name, raw, user, field="image")


def save_file(upload, user=None, field="attachment", max_size=MAX_UPLOAD) -> StoredFile:
    """Store a non-image upload (attachments): size limit, sniffed type, no executables / HTML / SVG."""
    if upload.size > max_size:
        raise ValidationError({field: f"Keep the file under {max_size // (1024 * 1024)} MB."})
    return _store_checked(upload.name, upload.read(), user, field=field)


def _store_checked(name, raw, user, field):
    ctype = sniff(raw, name)
    if not ctype:
        raise ValidationError({field: "This file type isn't allowed. Attach a PDF, Office document, text, CSV, image or ZIP."})
    safe = re.sub(r"[^\w.\- ()]+", "_", name).strip()[:255] or "file"
    return _store("file", safe, ctype, raw, user)


def store_bytes(name, raw, content_type="application/octet-stream", kind="file", user=None) -> StoredFile:
    """Store bytes we produced ourselves (backups, generated files)."""
    return _store(kind, name, content_type, raw, user, compress=False if kind == "backup" else None)


# ───────────────────────── reading ─────────────────────────
def _load(model, pk):
    return bytes(model.objects.filter(pk=pk).values_list("data", flat=True).first() or b"")


def read_file(stored: StoredFile) -> bytes:
    """Whole plaintext. Public images are cached in Redis."""
    key = f"file:{stored.pk}"
    data = cache.get(key) if stored.kind == "image" and stored.size <= CACHE_MAX else None
    if data is None:
        blob = stored.__dict__.get("data")
        data = crypto.unseal(blob if blob is not None else _load(StoredFile, stored.pk), stored.pk)
        if stored.kind == "image" and len(data) <= CACHE_MAX:
            cache.set(key, data, CACHE_TTL)
    return data


def read_variant(stored: StoredFile, label: str) -> bytes | None:
    v = stored.variants.filter(label=label).first()
    return crypto.unseal(v.data, f"{stored.pk}:{label}") if v else None


def forget(stored_id):
    cache.delete_many([f"file:{stored_id}"] + [f"file:{stored_id}:{lbl}" for lbl, _ in VARIANTS])
    LRU.forget(str(stored_id))


def verify(stored: StoredFile) -> bool:
    """Decrypt everything and compare with the stored hash."""
    plain = crypto.unseal(_load(StoredFile, stored.pk), stored.pk)
    if stored.sha256 and _sha(plain) != stored.sha256:
        return False
    for v in stored.variants.all():
        if _sha(crypto.unseal(v.data, f"{stored.pk}:{v.label}")) != v.sha256:
            return False
    return True


def _slice(model, pk, start, length) -> bytes:
    got = model.objects.filter(pk=pk).annotate(_part=Substr("data", start + 1, length)).values_list("_part", flat=True).first()
    return bytes(got or b"")


def _envelope(model, pk):
    head = _slice(model, pk, 0, 4096)
    if not crypto.is_envelope(head):
        return None
    need = crypto.header_length(head)
    if need > len(head):
        head = _slice(model, pk, 0, need)
    return crypto.Envelope(head)


def _iter_plain(model, pk, aad_id, env, start, end, group=16):
    """Yield plaintext bytes [start, end] by fetching only the chunks needed, ~1 MB per query."""
    key = crypto.key_for(env.key_id)
    idxs = list(env.chunks_for(start, end))
    for g in range(0, len(idxs), group):
        part = idxs[g:g + group]
        a = env.offsets[part[0]]
        blob = _slice(model, pk, a, env.offsets[part[-1]] + env.lengths[part[-1]] - a)
        for i in part:
            o = env.offsets[i] - a
            plain = crypto.open_chunk(env, i, blob[o:o + env.lengths[i]], aad_id, key)
            base = i * env.chunk_size
            yield plain[max(start - base, 0):min(end - base + 1, len(plain))]


def _async_iter(sync_iter):
    from asgiref.sync import sync_to_async

    end = object()

    async def gen():
        step = sync_to_async(next, thread_sensitive=True)
        while True:
            piece = await step(sync_iter, end)
            if piece is end:
                return
            yield piece

    return gen()


def _is_asgi(request):
    from django.core.handlers.asgi import ASGIRequest

    return isinstance(getattr(request, "_request", request), ASGIRequest)


RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


def _parse_range(header, size):
    """→ (start, end) inclusive, None = whole file, False = unsatisfiable."""
    m = RANGE.match((header or "").strip())
    if not m or (not m.group(1) and not m.group(2)):
        return None  # missing, malformed or multi-range: serve the whole file (allowed by RFC 9110)
    if not m.group(1):
        n = int(m.group(2))
        return (max(size - n, 0), size - 1) if n and size else False
    start = int(m.group(1))
    end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
    return (start, end) if start <= end and start < size else False


def not_modified(request, etag):
    inm = request.META.get("HTTP_IF_NONE_MATCH", "")
    return bool(inm) and (inm.strip() == "*" or etag in [t.strip() for t in inm.split(",")])


def etag_for(pk, label):
    return f'"{pk}.{label or "full"}"'


def not_modified_response(pk, label, *, public=True):
    """304 for a client that already has this exact file or variant. Files are immutable, so the ETag alone proves
    it: no database or disk access. Only for ETags this server issued with a year-long cache (not fallbacks)."""
    scope = "public" if public else "private"
    return _finish(HttpResponse(status=304), etag_for(pk, label), f"{scope}, max-age={YEAR}, immutable",
                   "image/webp", public, False, None)


def respond(request, stored: StoredFile, label=None, *, public=False, attachment=False, filename=None):
    """HTTP response for a stored file or one of its variants, with caching, ETag, Content-Length and Range."""
    model, pk, aad_id, ctype, size, actual = StoredFile, stored.pk, stored.pk, stored.content_type, stored.size, None
    if label:
        v = FileVariant.objects.filter(file_id=stored.pk, label=label).defer("data").first()
        if v:
            model, pk, aad_id, ctype, size, actual = FileVariant, v.pk, f"{stored.pk}:{label}", v.content_type, v.size, label
    etag = etag_for(stored.pk, actual)
    fallback = bool(label) and not actual  # asked for a variant that doesn't exist yet: send the main image, briefly cached
    scope = "public" if public else "private"
    cache_control = f"{scope}, max-age=3600" if fallback else f"{scope}, max-age={YEAR}, immutable"
    if not fallback and not_modified(request, etag):
        return _finish(HttpResponse(status=304), etag, cache_control, ctype, public, attachment, filename or stored.name)

    rng = _parse_range(request.META.get("HTTP_RANGE"), size)
    if_range = request.META.get("HTTP_IF_RANGE")
    if rng and if_range and if_range.strip() != etag:
        rng = None
    if rng is False:
        resp = HttpResponse(status=416)
        resp["Content-Range"] = f"bytes */{size}"
        return _finish(resp, etag, cache_control, ctype, public, attachment, filename or stored.name)

    cache_key = (str(stored.pk), actual or "full")
    env = None
    if not rng and size <= STREAM_OVER:
        body = LRU.get(cache_key) if public else None
        if body is None:
            body = _whole(model, pk, aad_id, stored, actual, public)
            if public:
                LRU.set(cache_key, body, len(body))
        resp = HttpResponse(body, content_type=ctype)
    else:
        env = _envelope(model, pk)
        start, end = rng or (0, size - 1)
        if env is None:  # legacy Fernet row (not yet migrated): decrypt whole, then slice
            body = crypto.unseal(_load(model, pk), aad_id)[start:end + 1]
            resp = HttpResponse(body, content_type=ctype)
        else:
            it = _iter_plain(model, pk, aad_id, env, start, end) if size else iter(())
            resp = StreamingHttpResponse(_async_iter(it) if _is_asgi(request) else it, content_type=ctype)
        resp["Content-Length"] = str(end - start + 1 if size else 0)
        if rng:
            resp.status_code = 206
            resp["Content-Range"] = f"bytes {start}-{end}/{size}"
    return _finish(resp, etag, cache_control, ctype, public, attachment, filename or stored.name)


def _whole(model, pk, aad_id, stored, label, public):
    if public and model is StoredFile:
        return read_file(stored)
    rkey = f"file:{stored.pk}:{label}"
    data = cache.get(rkey) if public else None
    if data is None:
        data = crypto.unseal(_load(model, pk), aad_id)
        if public and len(data) <= CACHE_MAX:
            cache.set(rkey, data, CACHE_TTL)
    return data


def _finish(resp, etag, cache_control, ctype, public, attachment, filename):
    resp["ETag"] = etag
    resp["Cache-Control"] = cache_control
    resp["Accept-Ranges"] = "bytes"
    resp["X-Content-Type-Options"] = "nosniff"
    resp["Content-Security-Policy"] = "default-src 'none'; sandbox"  # nothing served here may run as a page
    resp["Cross-Origin-Resource-Policy"] = "cross-origin" if public else "same-site"
    if attachment:
        resp["Content-Disposition"] = content_disposition_header(True, filename)
        resp["Access-Control-Expose-Headers"] = "Content-Disposition"
    if not resp.has_header("Content-Type") or resp.status_code == 304:
        resp["Content-Type"] = ctype
    return resp
