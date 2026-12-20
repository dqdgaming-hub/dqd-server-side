"""Posters & invitations: slugs, scene checks, published renders (PNG + WebP preview + PDF) and view counting.

The editor runs in the browser (Konva). The server never renders a scene: on publish the browser uploads the
finished PNG, which is checked here, stored encrypted, and turned into a small WebP for link previews.
"""
import hashlib
import json
import secrets
from io import BytesIO

from django.conf import settings
from django.core.cache import cache
from django.utils.text import slugify
from PIL import Image
from rest_framework.exceptions import ValidationError

from hub.models import Poster, StoredFile
from hub.services.files import MAX_UPLOAD, encode_image, forget, store_bytes

MAX_SIDE = 2000          # design size limit (px) for width and height
MIN_SIDE = 200
MAX_RENDER_SIDE = 6000   # rendered PNG limit (design size × export scale)
MAX_SCENE_BYTES = 600_000
MAX_LAYERS = 300
VIEW_WINDOW = 30 * 60    # one view per visitor per poster every 30 minutes
SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def new_slug(name):
    base = slugify(name or "")[:48].strip("-") or "poster"
    for _ in range(20):
        slug = f"{base}-{''.join(secrets.choice(SLUG_ALPHABET) for _ in range(5))}"
        if not Poster.objects.filter(slug=slug).exists():
            return slug
    raise ValidationError({"name": "Couldn't make a link for this poster. Try another name."})  # pragma: no cover


def public_url(poster):
    return f"{settings.FRONTEND_URL}/p/{poster.slug}"


def check_size(width, height):
    try:
        w, h = int(width), int(height)
    except (TypeError, ValueError):
        raise ValidationError({"width": "Enter the width and height in pixels."})
    if not (MIN_SIDE <= w <= MAX_SIDE):
        raise ValidationError({"width": f"Width must be between {MIN_SIDE} and {MAX_SIDE} px."})
    if not (MIN_SIDE <= h <= MAX_SIDE):
        raise ValidationError({"height": f"Height must be between {MIN_SIDE} and {MAX_SIDE} px."})
    return w, h


def check_scene(scene):
    """The scene is the editor's own JSON. Keep it a sane size and shape; the browser is the only reader."""
    if isinstance(scene, str):
        try:
            scene = json.loads(scene or "{}")
        except ValueError:
            raise ValidationError({"scene": "The design data is damaged. Reload the editor and try again."})
    if not isinstance(scene, dict):
        raise ValidationError({"scene": "The design data is damaged. Reload the editor and try again."})
    if len(json.dumps(scene)) > MAX_SCENE_BYTES:
        raise ValidationError({"scene": "This design is too large. Remove some layers and try again."})
    layers = scene.get("layers", [])
    if not isinstance(layers, list) or len(layers) > MAX_LAYERS:
        raise ValidationError({"scene": f"A design can have up to {MAX_LAYERS} layers."})
    return scene


def _read_png(upload, field="image"):
    if not upload:
        raise ValidationError({field: "The rendered poster is missing. Try publishing again."})
    if upload.size > MAX_UPLOAD:
        raise ValidationError({field: "The rendered poster is larger than 15 MB. Use a smaller export size."})
    raw = upload.read()
    try:
        probe = Image.open(BytesIO(raw))
        probe.verify()
        img = Image.open(BytesIO(raw))
    except Exception as exc:
        raise ValidationError({field: "The rendered poster isn't a valid PNG."}) from exc
    if img.format != "PNG":
        raise ValidationError({field: "The rendered poster must be a PNG."})
    if max(img.size) > MAX_RENDER_SIDE:
        raise ValidationError({field: f"The rendered poster is too big (over {MAX_RENDER_SIDE} px)."})
    return raw, img.size


def replace_file(poster, field, new_file):
    """Point poster.<field> at new_file and delete the file it replaces (never shared with other posters)."""
    old_id = getattr(poster, f"{field}_id")
    setattr(poster, field, new_file)
    if old_id and (not new_file or old_id != new_file.pk):
        StoredFile.objects.filter(pk=old_id).delete()
        forget(old_id)


def save_thumbnail(poster, upload, user):
    """Small picture of the draft for the admin list (WebP, 480 px)."""
    from hub.services.files import save_upload

    replace_file(poster, "thumbnail", save_upload(upload, user=user, max_side=480))


def store_render(poster, upload, user):
    """Store the published PNG as-is (lossless, high resolution) plus a 1200 px WebP for og:image."""
    raw, _size = _read_png(upload)
    png = store_bytes(f"{poster.slug}.png", raw, "image/png", kind="image", user=user)
    webp, ctype, *_ = encode_image(raw, 1200)  # (bytes, type, width, height, variants): the preview needs no variants
    prev = store_bytes(f"{poster.slug}.webp", webp, ctype, kind="image", user=user)
    replace_file(poster, "image", png)
    replace_file(poster, "preview", prev)


def pdf_bytes(poster, png_raw):
    """One-page PDF of the published PNG. The design is laid out at 150 dpi, so an A4 design (1240 × 1754 px)
    prints at exactly A4 whatever export scale was used."""
    img = Image.open(BytesIO(png_raw)).convert("RGB")
    dpi = 150 * img.width / max(poster.width, 1)
    out = BytesIO()
    img.save(out, "PDF", resolution=dpi)
    return out.getvalue()


def count_view(poster, request):
    """Add one view, at most once per visitor (or IP) per 30 minutes. Staff previews don't count."""
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated and user.is_staff:
        return False
    from hub.services.logs import visitor_id
    from hub.services.net import client_ip

    who = visitor_id(request) or client_ip(getattr(request, "_request", request)) or "anon"
    key = "poster-view:" + hashlib.sha256(f"{poster.pk}:{who}".encode()).hexdigest()[:32]
    if not cache.add(key, 1, VIEW_WINDOW):
        return False
    from django.db.models import F

    Poster.objects.filter(pk=poster.pk).update(views=F("views") + 1)
    return True


def delete_poster(poster):
    """Delete a poster with its renders, thumbnail and any uploaded images no other poster uses."""
    own = [fid for fid in (poster.thumbnail_id, poster.image_id, poster.preview_id) if fid]
    assets = list(poster.assets.values_list("pk", flat=True))
    shared = set(Poster.assets.through.objects.filter(storedfile_id__in=assets).exclude(poster_id=poster.pk)
                 .values_list("storedfile_id", flat=True))
    poster.delete()
    doomed = own + [a for a in assets if a not in shared]
    StoredFile.objects.filter(pk__in=doomed).delete()
    for fid in doomed:
        forget(fid)
