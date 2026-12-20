"""Encrypted file storage. Every upload (images, backups, other files) lives in the database, Fernet-encrypted.

Images: any format Pillow can read (JPEG, PNG, WebP, GIF, BMP, TIFF, ICO, AVIF) plus iPhone HEIC/HEIF when
pillow-heif is installed. They are rotated upright (EXIF), resized and re-encoded to WebP — small files load fast.
Animated GIF/WebP keep their animation. Decrypted bytes are cached in Redis so repeat views skip decryption.
"""
from io import BytesIO

from django.core.cache import cache
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError

from hub.models import StoredFile
from hub.services.crypto import decrypt_file, encrypt_file

try:  # iPhone photos (HEIC/HEIF)
    from pillow_heif import register_heif_opener

    register_heif_opener()
except Exception:  # pragma: no cover - optional
    pass

Image.MAX_IMAGE_PIXELS = 60_000_000  # refuse decompression bombs
MAX_UPLOAD = 15 * 1024 * 1024
CACHE_MAX = 2 * 1024 * 1024        # cache decrypted files up to 2 MB
CACHE_TTL = 24 * 3600


def _encode_image(raw, max_side):
    try:
        probe = Image.open(BytesIO(raw))
        probe.verify()
        img = Image.open(BytesIO(raw))
    except Exception as exc:
        raise ValidationError({"image": "That doesn't look like a valid image (JPG, PNG, WebP, GIF, HEIC…)."}) from exc
    out = BytesIO()
    if getattr(img, "is_animated", False) and getattr(img, "n_frames", 1) > 1:
        frames = []
        for i in range(min(img.n_frames, 120)):
            img.seek(i)
            f = img.convert("RGBA")
            f.thumbnail((max_side, max_side))
            frames.append(f)
        frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:], duration=img.info.get("duration", 80), loop=0, quality=80)
        return out.getvalue(), "image/webp"
    img = ImageOps.exif_transpose(img)
    img.thumbnail((max_side, max_side))
    has_alpha = img.mode in ("RGBA", "LA", "P") and ("transparency" in img.info or img.mode in ("RGBA", "LA"))
    img = img.convert("RGBA" if has_alpha else "RGB")
    img.save(out, "WEBP", quality=82, method=4)
    return out.getvalue(), "image/webp"


def save_upload(upload, user=None, image_only=True, max_side=1600) -> StoredFile:
    """Validate, normalise (images) and store encrypted in the database."""
    if upload.size > MAX_UPLOAD:
        raise ValidationError({"image": "File is larger than 15 MB."})
    content_type = getattr(upload, "content_type", "") or "application/octet-stream"
    raw = upload.read()
    kind = "file"
    if image_only or content_type.startswith("image/"):
        if content_type == "image/svg+xml" or upload.name.lower().endswith(".svg"):
            raise ValidationError({"image": "SVG files can't be uploaded (they can hide scripts). Use PNG or WebP."})
        raw, content_type = _encode_image(raw, max_side)
        kind = "image"
    name = upload.name.rsplit(".", 1)[0][:240] + (".webp" if kind == "image" else ("." + upload.name.rsplit(".", 1)[-1] if "." in upload.name else ""))
    return StoredFile.objects.create(kind=kind, name=name[:255], content_type=content_type, size=len(raw), data=encrypt_file(raw),
                                     uploaded_by=user if user and getattr(user, "is_authenticated", False) else None)


def store_bytes(name, raw, content_type="application/octet-stream", kind="file", user=None) -> StoredFile:
    """Store any bytes encrypted (used for backups)."""
    return StoredFile.objects.create(kind=kind, name=name[:255], content_type=content_type, size=len(raw), data=encrypt_file(raw),
                                     uploaded_by=user if user and getattr(user, "is_authenticated", False) else None)


def read_file(stored: StoredFile) -> bytes:
    key = f"file:{stored.pk}"
    data = cache.get(key) if stored.size <= CACHE_MAX else None
    if data is None:
        data = decrypt_file(stored.data)
        if len(data) <= CACHE_MAX:
            cache.set(key, data, CACHE_TTL)
    return data


def forget(stored_id):
    cache.delete(f"file:{stored_id}")
