"""Posters & invitations: the admin designer's API and the public /p/<slug> page.

Admin endpoints need the "posters" staff permission. Public endpoints only ever show published posters.
"""
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.html import escape
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from hub import models as m
from hub import serializers as s
from hub.permissions import feature
from hub.services import posters as svc
from hub.services.files import read_file, save_upload
from hub.services.logs import log

PARSERS = [JSONParser, MultiPartParser, FormParser]
URL_PREFIXES = ("https://", "http://", "/")


def _poster(pk):
    return get_object_or_404(m.Poster.objects.select_related("thumbnail", "image", "preview", "created_by", "updated_by"), uid=pk)


def _text(data, key, limit, label):
    value = (data.get(key) or "").strip()
    if len(value) > limit:
        raise ValidationError({key: f"Keep the {label} under {limit} characters."})
    return value


def _apply(poster, request):
    """Apply editable fields from the request (any subset). Returns the names of the fields that changed."""
    d = request.data
    changed = []
    if "name" in d:
        name = _text(d, "name", 120, "name")
        if not name:
            raise ValidationError({"name": "Give the poster a name."})
        poster.name = name
        changed.append("name")
    if "width" in d or "height" in d:
        poster.width, poster.height = svc.check_size(d.get("width", poster.width), d.get("height", poster.height))
        changed.append("size")
    if "scene" in d:
        poster.scene = svc.check_scene(d.get("scene"))
        changed.append("scene")
    if "title" in d:
        poster.title = _text(d, "title", 120, "title")
        changed.append("title")
    if "description" in d:
        poster.description = _text(d, "description", 600, "description")
        changed.append("description")
    if "cta_kind" in d:
        kind = d.get("cta_kind") or "none"
        if kind not in m.Poster.Cta.values:
            raise ValidationError({"cta_kind": "Pick a button type."})
        poster.cta_kind = kind
        changed.append("cta")
    if "cta_label" in d:
        poster.cta_label = _text(d, "cta_label", 40, "button text")
    if "cta_url" in d:
        url = _text(d, "cta_url", 255, "link")
        if url and not url.startswith(URL_PREFIXES):
            raise ValidationError({"cta_url": "Use a full link starting with https:// or a site path like /events."})
        poster.cta_url = url
    if poster.cta_kind == "link" and not poster.cta_url:
        raise ValidationError({"cta_url": "Add the link the button should open."})
    if request.FILES.get("thumbnail"):
        svc.save_thumbnail(poster, request.FILES["thumbnail"], request.user)
        changed.append("thumbnail")
    poster.updated_by = request.user
    return changed


# ───────────────────────── admin ─────────────────────────
@api_view(["GET", "POST"])
@permission_classes([feature("posters")])
@parser_classes(PARSERS)
def posters(request):
    if request.method == "GET":
        qs = m.Poster.objects.select_related("thumbnail", "preview", "image", "created_by", "updated_by")
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(title__icontains=q))
        status = request.query_params.get("status")
        if status in m.Poster.Status.values:
            qs = qs.filter(status=status)
        return Response({"count": qs.count(), "results": s.PosterSerializer(qs[:200], many=True).data})
    name = _text(request.data, "name", 120, "name") or "Untitled poster"
    width, height = svc.check_size(request.data.get("width", 1080), request.data.get("height", 1350))
    scene = svc.check_scene(request.data.get("scene") or {})
    with transaction.atomic():
        p = m.Poster.objects.create(name=name, slug=svc.new_slug(name), width=width, height=height, scene=scene,
                                    created_by=request.user, updated_by=request.user)
        if request.FILES.get("thumbnail"):
            svc.save_thumbnail(p, request.FILES["thumbnail"], request.user)
            p.save(update_fields=["thumbnail"])
    log(request, "poster_created", "posters", name, slug=p.slug, size=f"{width}x{height}")
    return Response(s.PosterDetailSerializer(p).data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([feature("posters")])
@parser_classes(PARSERS)
def poster_detail(request, pk):
    p = _poster(pk)
    if request.method == "GET":
        return Response(s.PosterDetailSerializer(p).data)
    if request.method == "DELETE":
        name, slug, was_live = p.name, p.slug, p.status == "published"
        svc.delete_poster(p)
        log(request, "poster_deleted", "posters", name, slug=slug, was_published=was_live)
        return Response(status=204)
    old_name = p.name
    with transaction.atomic():
        changed = _apply(p, request)
        p.save()
    if "name" in changed and p.name != old_name:
        log(request, "poster_renamed", "posters", p.name, slug=p.slug, old_name=old_name)
    else:
        log(request, "poster_saved", "posters", p.name, slug=p.slug, fields=changed)
    return Response(s.PosterDetailSerializer(p).data)


@api_view(["POST"])
@permission_classes([feature("posters")])
def poster_duplicate(request, pk):
    src = _poster(pk)
    with transaction.atomic():
        name = f"Copy of {src.name}"[:120]
        p = m.Poster.objects.create(name=name, slug=svc.new_slug(src.name), width=src.width, height=src.height, scene=src.scene,
                                    title=src.title, description=src.description, cta_kind=src.cta_kind, cta_label=src.cta_label,
                                    cta_url=src.cta_url, created_by=request.user, updated_by=request.user)
        p.assets.set(src.assets.all())
        if src.thumbnail_id:  # thumbnails are owned by one poster; copy the (encrypted) bytes
            t = src.thumbnail
            p.thumbnail = m.StoredFile.objects.create(kind=t.kind, name=t.name, content_type=t.content_type, size=t.size, data=t.data,
                                                      uploaded_by=request.user)
            p.save(update_fields=["thumbnail"])
    log(request, "poster_duplicated", "posters", name, slug=p.slug, source=src.slug)
    return Response(s.PosterDetailSerializer(p).data, status=201)


@api_view(["POST"])
@permission_classes([feature("posters")])
@parser_classes([MultiPartParser, FormParser])
def poster_asset(request, pk):
    """Upload a picture into a design (stored encrypted, served as WebP)."""
    p = _poster(pk)
    upload = request.FILES.get("image")
    if not upload:
        raise ValidationError({"image": "Choose a picture to upload."})
    f = save_upload(upload, user=request.user, max_side=2400)
    p.assets.add(f)
    log(request, "poster_image_uploaded", "posters", p.name, slug=p.slug, size=f.size)
    return Response({"id": str(f.pk), "url": s.file_url(f)}, status=201)


@api_view(["POST"])
@permission_classes([feature("posters")])
@parser_classes([MultiPartParser, FormParser])
def poster_publish(request, pk):
    """Publish (or re-publish) with the PNG the editor rendered. Also accepts any editable field."""
    p = _poster(pk)
    first = p.status != "published"
    with transaction.atomic():
        _apply(p, request)
        if not p.title:
            p.title = p.name
        svc.store_render(p, request.FILES.get("image"), request.user)
        p.status = m.Poster.Status.PUBLISHED
        p.published_at = timezone.now()
        p.save()
        # published_at and updated_at are set in the same save; line them up so "unpublished changes" starts at no.
        m.Poster.objects.filter(pk=p.pk).update(updated_at=p.published_at)
        p.updated_at = p.published_at
    log(request, "poster_published" if first else "poster_republished", "posters", p.title, slug=p.slug, cta=p.cta_kind)
    return Response(s.PosterDetailSerializer(p).data)


@api_view(["POST"])
@permission_classes([feature("posters")])
def poster_unpublish(request, pk):
    p = _poster(pk)
    if p.status == "published":
        p.status = m.Poster.Status.DRAFT
        p.updated_by = request.user
        p.save(update_fields=["status", "updated_by", "updated_at"])
        log(request, "poster_unpublished", "posters", p.title or p.name, slug=p.slug)
    return Response(s.PosterDetailSerializer(p).data)


# ───────────────────────── public ─────────────────────────
def _published(slug):
    return get_object_or_404(m.Poster.objects.select_related("image", "preview"), slug=slug, status="published", image__isnull=False)


@api_view(["GET"])
@permission_classes([AllowAny])
def public_poster(request, slug):
    p = _published(slug)
    svc.count_view(p, request)
    return Response(s.PublicPosterSerializer(p).data)


def _download(p, raw, ext, ctype):
    resp = HttpResponse(raw, content_type=ctype)
    resp["Content-Disposition"] = f'attachment; filename="{p.slug}.{ext}"'
    resp["Cache-Control"] = "public, max-age=300"
    resp["X-Content-Type-Options"] = "nosniff"
    return resp


def public_poster_png(request, slug):
    p = _published(slug)
    return _download(p, read_file(p.image), "png", "image/png")


def public_poster_pdf(request, slug):
    """Building a PDF is CPU-heavy, so each published version is built once and served from the cache after that
    (the key changes whenever the poster is saved, so an edit never serves an old PDF)."""
    from django.core.cache import cache

    p = _published(slug)
    key = f"poster-pdf:{p.pk}:{int(p.updated_at.timestamp())}"
    raw = cache.get(key)
    if raw is None:
        raw = svc.pdf_bytes(p, read_file(p.image))
        cache.set(key, raw, 60 * 60 * 24)
    return _download(p, raw, "pdf", "application/pdf")


def poster_share_page(request, slug):
    """Open Graph card for WhatsApp / Facebook / X (they don't run the app's JavaScript), then on to /p/<slug>."""
    p = _published(slug)
    url = svc.public_url(p)
    img = s.file_url(p.preview or p.image)
    t = escape(f"{p.title or p.name} · {settings.VENUE_NAME}")
    d = escape((p.description or f"From {settings.VENUE_NAME}, Kochi").strip()[:200])
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{t}</title>
<meta name="description" content="{d}"><link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="{escape(settings.VENUE_NAME)}">
<meta property="og:title" content="{t}"><meta property="og:description" content="{d}">
<meta property="og:image" content="{img}"><meta property="og:url" content="{url}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}"><meta name="twitter:image" content="{img}">
<meta http-equiv="refresh" content="0;url={url}"></head>
<body><a href="{url}">Open {t}</a></body></html>"""
    return HttpResponse(html)
