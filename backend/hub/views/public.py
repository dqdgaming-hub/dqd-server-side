import logging
from datetime import date as Date
from datetime import datetime
from decimal import Decimal

from django.conf import settings
from django.db.models import Count, Q
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import cache_control
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from hub import constants as K
from hub import models as m
from hub.serializers import file_url
from hub.serializers import (CategorySerializer, ComboSerializer, EventSerializer, GameSerializer,
                             HappyHourSerializer, MenuItemSerializer, ScreenSerializer)
from hub.services import seasons
from hub.services import birthday_offer, pubcache
from hub.services import timings, visits
from hub.services.booking import day_slots, duration_label, get_item, quote, validate_request, window
from hub.services import files
from hub.services.logs import log
from hub.services.net import client_ip, device_info
from hub.services.recent import question, recent
from hub.services.tickets import reviews_qr_pdf, reviews_qr_png

logger = logging.getLogger("hub")


def site_info():
    hours = m.SiteSetting.get()
    return {
        "venue": settings.VENUE_NAME, "phone": settings.VENUE_PHONE, "address": settings.VENUE_ADDRESS,
        "whatsapp": settings.WHATSAPP_NUMBER, "open_hour": hours.open_hour, "close_hour": hours.close_hour,
        "max_hours": settings.BOOKING_MAX_HOURS,
        "max_days_ahead": settings.BOOKING_MAX_DAYS_AHEAD, "max_group": K.BOOKING_MAX_PLAYERS, "points_per_hour": settings.LOYALTY_POINTS_PER_HOUR,
        # Public OAuth web client id (not a secret) - served at runtime so it isn't baked into the JS bundle.
        "google_client_id": settings.GOOGLE_CLIENT_ID,
        "season": seasons.current(),
        # Start times customers can pick (Admin → Settings → Booking times)
        "booking": timings.payload(hours),
        "loyalty_claim_min": hours.loyalty_claim_min, "loyalty_point_value": hours.loyalty_point_value,
        "google_review_url": hours.google_review_url,
        # Live open/closed status: staff can close the venue for today from Settings.
        "closed_today": hours.closed_on == timezone.localdate(), "closed_note": hours.closed_note,
    }


def _menu():
    return m.MenuItem.objects.filter(status="active")


@api_view(["GET"])
@permission_classes([AllowAny])
def menu(request):
    return pubcache.respond(request, "menu", 300, lambda: {"items": MenuItemSerializer(_menu(), many=True).data,
                                                           "categories": [{"key": k, "label": v} for k, v in m.MenuItem.Category.choices]})


def _spaces():
    # A space shows on the website once it has an hourly price (the default Mini Theatre starts unpriced).
    return m.Screen.objects.filter(space_type="streaming", status="active", hourly_rate__gt=0)


def _games():
    return m.Game.objects.filter(status="active").select_related("category").prefetch_related("hour_rates", "duration_prices")


def _events_upcoming():
    today = timezone.localdate()
    return (m.Event.objects.filter(status="active").filter(Q(date__gte=today) | Q(end_date__gte=today))
            .prefetch_related("games").order_by("date", "start_time"))


@api_view(["GET"])
@permission_classes([AllowAny])
def home(request):
    return pubcache.respond(request, "home", 120, _home_payload)


def _home_payload():
    return ({
        "site": site_info(),
        "events": EventSerializer(_events_upcoming()[:6], many=True).data,
        "games": GameSerializer(_games(), many=True).data,
        "categories": CategorySerializer(
            m.GameCategory.objects.annotate(games_count=Count("games", filter=Q(games__status="active"))), many=True).data,
        "happy_hours": HappyHourSerializer(m.HappyHour.objects.filter(is_active=True).prefetch_related("games"), many=True).data,
        "combos": ComboSerializer(m.ComboPack.objects.filter(status="active").prefetch_related("games"), many=True).data,
        "spaces": ScreenSerializer(_spaces(), many=True).data,
        "menu": MenuItemSerializer(_menu(), many=True).data,
    })


@api_view(["GET"])
@permission_classes([AllowAny])
def site(request):
    return pubcache.respond(request, "site", 60, site_info)


@api_view(["GET"])
@permission_classes([AllowAny])
def categories(request):
    return pubcache.respond(request, "categories", 600, lambda: CategorySerializer(
        m.GameCategory.objects.annotate(games_count=Count("games", filter=Q(games__status="active"))), many=True).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def catalog_item(request, kind, pk):
    item = get_item(kind, pk)
    ser = {"game": GameSerializer, "event": EventSerializer, "combo": ComboSerializer, "space": ScreenSerializer}[kind]
    return Response(ser(item).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def catalog_list(request, kind):
    build = {
        "game": lambda: GameSerializer(_games(), many=True).data,
        "event": lambda: EventSerializer(_events_upcoming(), many=True).data,
        "combo": lambda: ComboSerializer(m.ComboPack.objects.filter(status="active").prefetch_related("games"), many=True).data,
        "space": lambda: ScreenSerializer(_spaces(), many=True).data,
    }.get(kind)
    if not build:
        raise Http404
    return pubcache.respond(request, f"catalog:{kind}", 120, build)


def _int(v, default, name):
    try:
        return int(v) if v not in (None, "") else default
    except (TypeError, ValueError):
        raise ValidationError({name: "Must be a number."})


@api_view(["GET"])
@permission_classes([AllowAny])
@question
def slots(request):
    """?kind=game&id=1&date=2026-11-22&players=2&hours=1"""
    kind = request.query_params.get("kind")
    item = get_item(kind, request.query_params.get("id"))
    players = _int(request.query_params.get("players"), 1, "players")
    try:
        hours = float(request.query_params.get("hours") or 1)
    except (TypeError, ValueError):
        raise ValidationError({"hours": "Must be a number."})
    if not 0.5 <= hours <= 12:
        raise ValidationError({"hours": "Pick between 30 minutes and 12 hours."})
    try:
        day = Date.fromisoformat(request.query_params.get("date") or timezone.localdate().isoformat())
    except ValueError:
        raise ValidationError({"date": "Invalid date."})
    st = recent("settings", m.SiteSetting.get)
    return Response({"date": day, "slots": day_slots(kind, item, day, hours, players, st), "any_time": st.any_time})


@api_view(["POST"])
@permission_classes([AllowAny])
@question
def quote_view(request):
    """Price + availability check for any chosen start (custom time supported)."""
    from hub.serializers import BookingRequestSerializer
    from hub.services.booking import event_seats_left, free_screens

    s = BookingRequestSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    item = get_item(d["kind"], d["item_id"])
    day = d.get("date") or getattr(item, "date", None)
    staff = bool(request.user.is_authenticated and request.user.is_staff)
    start_at, end_at = validate_request(d["kind"], item, day, d.get("time"), d.get("hours", 1), d["players"], staff=staff,
                                        any_hours=d["outside_hours"])
    if d["kind"] == "event":
        available = event_seats_left(item) >= d["players"]
    else:
        available = bool(free_screens(d["kind"], item, d["players"], start_at, end_at))
    local = timezone.localtime(start_at)
    q = quote(d["kind"], item, local.date(), local.time(), round((end_at - start_at).total_seconds() / 1800) / 2, d["players"])
    q = birthday_offer.apply(q, request.user, local.date())
    return Response({"available": available, "start_at": start_at, "end_at": end_at, **q})


@api_view(["GET"])
@permission_classes([AllowAny])
def stats(request):
    """Home page counters: visitors, bookings, happy customers (cached for 2 minutes)."""
    return Response(visits.public_stats())


# ───────────── tracking: visitors & guest leads ─────────────
class PlainJSONParser(JSONParser):
    """The website sends its counters with navigator.sendBeacon: JSON labelled as plain text, because the browser then
    doesn't have to ask for permission (a CORS preflight) first."""
    media_type = "text/plain"


# In production these two are normally answered by the express lane, which saves them in batches (hub/express.py).
@api_view(["POST"])
@permission_classes([AllowAny])
@parser_classes([JSONParser, PlainJSONParser])
def track_visit(request):
    data = request.data if isinstance(request.data, dict) else {}
    visits.save([(client_ip(request), request.META.get("HTTP_USER_AGENT", ""), data, request.user if request.user.is_authenticated else None)])
    return Response({"ok": True})


@api_view(["POST"])
@permission_classes([AllowAny])
def track_error(request):
    """A crash or failed script in a visitor's / player's browser (rate limited, nothing personal stored).
    Stored as a crash report (Vitals → Crash reports) and noted in the activity log."""
    from hub.services import crashes

    d = request.data if isinstance(request.data, dict) else {}
    crashes.capture_browser(request, d)
    log(request, "browser_error", "error", crashes.clean_path(d.get("path")), level="error",
        message=crashes.scrub(d.get("message") or "", 300), source=crashes.clean_path(d.get("source")),
        line=str(d.get("line") or "")[:10], kind=str(d.get("kind") or "error")[:20])
    return Response({"ok": True})


def _clean_email(raw, field):
    """'' if empty; a lower-cased address if valid; a field error otherwise."""
    from django.core.exceptions import ValidationError as DjangoValidationError
    from django.core.validators import validate_email

    raw = str(raw or "").strip()[:254]
    if not raw:
        return ""
    try:
        validate_email(raw)
    except DjangoValidationError:
        raise ValidationError({field: "That email doesn't look right. Check it, or leave it empty."})
    return raw.lower()


@api_view(["POST"])
@permission_classes([AllowAny])
@parser_classes([JSONParser, PlainJSONParser])
def track_view(request):
    """A game or event was opened (detail page or card pop-up). Counted per day, only for visitors who accepted tracking."""
    from hub.services import viewcounts

    d = request.data if isinstance(request.data, dict) else {}
    vid = str(d.get("visitor_id") or "")[:64]
    counted = viewcounts.count_item(str(d.get("kind") or ""), d.get("id"), vid)
    return Response({"ok": True, "counted": counted})


@api_view(["POST"])
@permission_classes([AllowAny])
def guest_lead(request):
    """'Book on WhatsApp' → save the request as a lead and build the pre-filled WhatsApp message.

    Emails: `email` is what is in the visible field (typed, filled by browser autofill or by Google);
    `browser_email` is only sent when the visitor signed in with Google (One Tap / "Continue with Google").
    """
    from hub.services.leads import time_label
    from hub.services.phone import PHONE_HELP, mobile_number, pretty_phone, whatsapp_links

    d = request.data
    kind = d.get("kind")
    item = get_item(kind, d.get("item_id"))
    user = request.user if request.user.is_authenticated else None
    errors = {}
    raw_phone = str(d.get("phone") or "").strip()
    phone = mobile_number(raw_phone)
    if not raw_phone and user and user.phone:
        phone = user.phone
    if not phone:
        errors["phone"] = PHONE_HELP if raw_phone else "Add your mobile number so we can confirm your slot on WhatsApp."
    name = " ".join(str(d.get("name") or "").split())[:120] or (user.full_name if user else "")
    players = _int(d.get("players"), 1, "players")
    if players < 1 or players > K.WHATSAPP_MAX_PEOPLE:
        errors["players"] = f"Choose between 1 and {K.WHATSAPP_MAX_PEOPLE} people."
    day, time_str = None, ""
    if kind == "event":
        day = item.date
        time_str = item.start_time.strftime("%H:%M")
    else:
        try:
            day = Date.fromisoformat(str(d.get("date") or ""))
            if day < timings.business_today():
                errors["date"] = "That date has already passed. Pick today or a later day."
        except ValueError:
            errors["date"] = "Pick the day you want to come."
        time_str = str(d.get("time") or "")[:5]
        if not time_str:
            errors["time"] = "Pick a start time from the list."
        else:
            try:
                start = datetime.strptime(time_str, "%H:%M").time()
                time_str = f"{start:%H:%M}"
                if day and not timings.offered(day, start):
                    errors["time"] = "Pick one of the start times shown for that day."
            except ValueError:
                errors["time"] = "Pick a start time from the list."
    length = _lead_hours(kind, item, d.get("hours"), errors)
    try:
        email = _clean_email(d.get("email"), "email")
    except ValidationError as e:
        errors.update(e.detail)
        email = ""
    if errors:
        raise ValidationError(errors)
    google = str(d.get("browser_email") or "").strip().lower()[:254]
    google = google if "@" in google else ""
    if email:
        source = "google" if email == google else "account" if user and email == (user.email or "").lower() else "typed"
    elif user and user.email:
        email, source = user.email.lower(), "account"
    elif google:
        source = "google"
    else:
        source = ""
    info = device_info(request)
    visitor = visits.touch(d.get("visitor_id"), client_ip(request), info["user_agent"], d, user, view=False)[0]
    lead = m.GuestLead.objects.create(
        visitor=visitor, user=user, name=name, kind=kind, item_id=str(item.uid), item_title=item.title, date=day, time=time_str,
        hours=length, players=players, phone=phone, email=email, email_source=source, browser_email=google, ip=client_ip(request),
        user_agent=info["user_agent"], device_type=info["device_type"], os=info["os"], browser=info["browser"],
    )
    # Counts only: no phone numbers or emails in the activity log.
    log(request, "guest_booking_click", "lead", item.title, lead_id=str(lead.uid), kind=kind, has_email=bool(lead.contact_email),
        email_source=source or "none", signed_in=bool(user))
    label = {"game": "Game", "event": "Event", "combo": "Combo pack", "space": "Private screening space"}[kind]
    lines = [
        f"Hi {settings.VENUE_NAME}! I'd like to book:",
        f"{label}: {item.title}",
        f"Date: {day:%a, %d %b %Y}",
        f"Time: {time_label(time_str)}" + (f" for {duration_label(length)}" if length and kind != "event" else ""),
        f"People: {players}",
    ]
    total = _lead_price(kind, item, day, time_str, length, players)
    if total is not None:
        lines.append(f"Price shown: ₹{total:,.0f} (pay at the venue)")
    if name:
        lines.append(f"Name: {name}")
    lines.append(f"Mobile: {pretty_phone(phone)}")
    if lead.contact_email:
        lines.append(f"Email: {lead.contact_email}")
    lines.append(f"Ref: L{lead.id}")
    text = "\n".join(lines)
    return Response({**whatsapp_links(text), "message": text, "lead_id": str(lead.uid), "ref": f"L{lead.id}",
                     "summary": {"item": item.title, "kind": kind, "date": day, "time": time_str, "hours": length, "players": players,
                                 "name": name, "total": total}})


def _lead_hours(kind, item, raw, errors):
    """Session length asked for on the booking page (None when the form didn't ask: events, older pages)."""
    if kind == "combo":
        return Decimal(item.duration_hours)
    if kind == "event" or raw in (None, ""):
        return None
    try:
        hours = Decimal(str(raw)).quantize(Decimal("0.1"))
    except ArithmeticError:
        hours = Decimal(0)
    if not Decimal("0.5") <= hours <= settings.BOOKING_MAX_HOURS or hours * 2 != int(hours * 2):
        errors["hours"] = f"Choose between 30 minutes and {settings.BOOKING_MAX_HOURS} hours."
        return None
    return hours


def _lead_price(kind, item, day, time_str, length, players):
    """The price the booking page showed, so staff and the customer start from the same number."""
    if kind != "event" and not length:
        return None
    start = datetime.strptime(time_str, "%H:%M").time()
    try:
        start_at, end_at = window(kind, item, day, start, length)
    except ValidationError:  # runs past closing time: staff agree the time first
        return None
    local = timezone.localtime(start_at)
    return quote(kind, item, local.date(), local.time(), round((end_at - start_at).total_seconds() / 1800) / 2, players)["total"]


# ───────────── encrypted file delivery ─────────────
def serve_file(request, pk, variant=None):
    """Public images only (backups and attachments are never served here). Files are immutable — a new upload gets
    a new id — so browsers and CDNs may cache them for a year. /api/files/<id>/thumb and /medium are smaller copies."""
    if variant and variant not in dict(files.VARIANTS):
        raise Http404
    if files.not_modified(request, files.etag_for(pk, variant)):  # revalidation without touching the database
        return files.not_modified_response(pk, variant, public=True)
    f = get_object_or_404(m.StoredFile.objects.defer("data"), pk=pk, kind="image")
    return files.respond(request, f, variant, public=True)


@api_view(["GET"])
@permission_classes([AllowAny])
def season(request):
    """The festival showing now. ?preview=onam returns that festival instead, so its look can be checked before its date."""
    key = request.query_params.get("preview")
    return Response({"season": seasons.preview(key) if key else seasons.current()})


# ───────────── SEO: share previews, sitemap, robots ─────────────
SHARE_KINDS = {"game": m.Game, "event": m.Event, "combo": m.ComboPack, "space": m.Screen}
PATHS = {"game": "games", "event": "events", "combo": "combos", "space": "spaces"}


def share_page(request, kind, pk):
    """Tiny HTML page with Open Graph tags so WhatsApp/Facebook/X show a rich card, then redirects to the app."""
    from django.utils.html import escape

    model = SHARE_KINDS.get(kind)
    if not model:
        raise Http404
    obj = get_object_or_404(model, uid=pk)
    title = getattr(obj, "title", None) or obj.name
    desc = (getattr(obj, "tagline", "") or obj.description or "Book now at DQD Gaming Hub").replace("[demo]", "").strip()[:200]
    if kind == "event":
        desc = f"{obj.date:%a %d %b} · {obj.start_time:%I:%M %p} · ₹{obj.price}/player — {desc}"
    url = f"{settings.FRONTEND_URL}/{PATHS[kind]}/{pk}"
    img = f"{settings.API_PUBLIC_URL}/api/files/{obj.image_id}" if obj.image_id else f"{settings.FRONTEND_URL}/og-card.png"
    t, d = escape(f"{title} · {settings.VENUE_NAME}"), escape(desc)
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{t}</title>
<meta name="description" content="{d}"><link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="{escape(settings.VENUE_NAME)}">
<meta property="og:title" content="{t}"><meta property="og:description" content="{d}">
<meta property="og:image" content="{img}"><meta property="og:url" content="{url}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}"><meta name="twitter:image" content="{img}">
<meta http-equiv="refresh" content="0;url={url}"></head>
<body style="background:#070d18;color:#eaf3ff;font-family:sans-serif"><a href="{url}" style="color:#5ee6ff">Open {t}</a></body></html>"""
    resp = HttpResponse(html)
    resp["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    return resp


# Date each static page's text last changed: bump it when you edit that page (frontend/src/pages/public/…).
# Catalogue pages take their date from the items' updated_at instead.
STATIC_LASTMOD = {"/about": "2026-12-20", "/contact": "2026-12-20", "/faq": "2026-12-20", "/arcade": "2026-12-20",
                  "/rules": "2026-11-22", "/terms": "2026-11-22", "/privacy": "2026-12-20", "/cancellation-policy": "2026-11-22"}


def _lastmod(objs):
    newest = max((o.updated_at for o in objs if o.updated_at), default=None)
    return timezone.localtime(newest).date().isoformat() if newest else None


def sitemap_entries():
    """(path, changefreq, priority, lastmod or None) for every indexable page: the public pages
    (frontend/src/lib/seoData.js → PAGES), a page per active game, upcoming event, combo pack and screening space,
    and every published poster."""
    games = list(m.Game.objects.filter(status="active").only("uid", "updated_at"))
    events = list(_events_upcoming().prefetch_related(None).only("uid", "updated_at"))
    combos = list(m.ComboPack.objects.filter(status="active").only("uid", "updated_at"))
    spaces = list(_spaces().select_related(None).only("uid", "updated_at"))
    happy = list(m.HappyHour.objects.filter(is_active=True).only("id", "updated_at"))
    menu_items = list(m.MenuItem.objects.filter(status="active").only("id", "updated_at"))
    catalogue = games + events + combos + spaces + happy
    entries = [
        ("/", "daily", "1.0", _lastmod(catalogue)), ("/book", "weekly", "0.9", None),
        ("/games", "daily", "0.9", _lastmod(games)), ("/events", "daily", "0.9", _lastmod(events)),
        ("/combos", "weekly", "0.8", _lastmod(combos)), ("/spaces", "weekly", "0.7", _lastmod(spaces)),
        ("/happy-hours", "weekly", "0.7", _lastmod(happy)), ("/menu", "weekly", "0.7", _lastmod(menu_items)),
        ("/live", "always", "0.6", None), ("/reviews", "weekly", "0.6", None),
        ("/about", "monthly", "0.6", None), ("/contact", "monthly", "0.7", None), ("/faq", "monthly", "0.6", None),
        ("/arcade", "monthly", "0.4", None), ("/feedback", "monthly", "0.3", None), ("/rules", "yearly", "0.4", None),
        ("/terms", "yearly", "0.3", None), ("/privacy", "yearly", "0.3", None), ("/cancellation-policy", "yearly", "0.3", None),
    ]
    entries = [(u, f, p, lm or STATIC_LASTMOD.get(u)) for u, f, p, lm in entries]
    entries += [(f"/games/{g.uid}", "weekly", "0.8", _lastmod([g])) for g in games]
    entries += [(f"/events/{e.uid}", "daily", "0.9", _lastmod([e])) for e in events]
    entries += [(f"/combos/{c.uid}", "weekly", "0.7", _lastmod([c])) for c in combos]
    entries += [(f"/spaces/{sp.uid}", "weekly", "0.6", _lastmod([sp])) for sp in spaces]
    # Published posters and invitations (/p/<slug>); drafts and unpublished ones stay out.
    posters = m.Poster.objects.filter(status="published", image__isnull=False).only("slug", "updated_at")
    entries += [(f"/p/{p.slug}", "weekly", "0.5", _lastmod([p])) for p in posters]
    return entries


def sitemap(request):
    base = settings.FRONTEND_URL.rstrip("/")
    body = "".join(
        f"<url><loc>{base}{u}</loc>{f'<lastmod>{lm}</lastmod>' if lm else ''}<changefreq>{f}</changefreq><priority>{p}</priority></url>"
        for u, f, p, lm in sitemap_entries())
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>'
    return HttpResponse(xml, content_type="application/xml")


@api_view(["POST"])
@permission_classes([AllowAny])
def feedback(request):
    """Public feedback box + Google-review funnel. Signed-in users are linked automatically."""
    d = request.data
    rating = d.get("rating")
    try:
        rating = int(rating) if rating not in (None, "") else None
    except (TypeError, ValueError):
        rating = None
    if rating is not None and not 1 <= rating <= 5:
        raise ValidationError({"rating": "Rating must be 1 to 5 stars."})
    message = (d.get("message") or "").strip()[:3000]
    if rating is None and not message:
        raise ValidationError({"message": "Tell us a little about your visit."})
    user = request.user if request.user.is_authenticated else None
    fb = m.Feedback.objects.create(
        user=user, rating=rating, message=message, sent_to_google=bool(d.get("sent_to_google")),
        name=((d.get("name") or (user.full_name if user else "")) or "").strip()[:120],
        contact=((d.get("contact") or (user.email if user and user.email else "")) or "").strip()[:254],
        ip=client_ip(request),
    )
    log(request, "feedback_received", "feedback", str(fb.uid), rating=rating)
    return Response({"ok": True, "id": str(fb.uid)}, status=201)


# ───────────── reviews ─────────────
GOOGLE_REVIEWS_KEY = "google-reviews"


def fetch_google_reviews():
    """Ask Google for the rating + latest reviews (Places API (New) — Place Details). Raises on any error."""
    import requests

    r = requests.get(
        f"https://places.googleapis.com/v1/places/{settings.GOOGLE_PLACE_ID}", timeout=6, params={"languageCode": "en"},
        headers={"X-Goog-Api-Key": settings.GOOGLE_PLACES_API_KEY,
                 "X-Goog-FieldMask": "displayName,rating,userRatingCount,googleMapsUri,reviews"})
    if not r.ok:
        raise RuntimeError(f"Google Places {r.status_code}: {r.text[:300]}")
    res = r.json()
    return {
        "name": (res.get("displayName") or {}).get("text"), "rating": res.get("rating"), "total": res.get("userRatingCount"),
        "url": res.get("googleMapsUri"),
        "reviews": [{"author": (x.get("authorAttribution") or {}).get("displayName"), "photo": (x.get("authorAttribution") or {}).get("photoUri"),
                     "rating": x.get("rating"), "text": (x.get("text") or x.get("originalText") or {}).get("text", ""),
                     "when": x.get("relativePublishTimeDescription"), "time": x.get("publishTime")}
                    for x in res.get("reviews", [])],
    }


def _google_reviews():
    """Live Google rating + latest reviews (cached 6 h, so ~120 calls a month). None when no key / place id is set."""
    from django.core.cache import cache

    if not (settings.GOOGLE_PLACES_API_KEY and settings.GOOGLE_PLACE_ID):
        return None
    cached = cache.get(GOOGLE_REVIEWS_KEY)
    if cached is not None:
        return cached or None
    try:
        data = fetch_google_reviews()
    except Exception as exc:  # wrong key, API not enabled, Google unreachable: on-site reviews only, retry in 10 min
        logger.warning("Google reviews unavailable: %s", exc)
        cache.set(GOOGLE_REVIEWS_KEY, {}, 600)
        return None
    cache.set(GOOGLE_REVIEWS_KEY, data, 6 * 3600)
    return data or None


@api_view(["GET"])
@permission_classes([AllowAny])
def reviews(request):
    """Reviews page: Google (if configured) + reviews visitors left here that staff published."""
    st = m.SiteSetting.get()
    pub = m.Feedback.objects.filter(published=True).exclude(message="").select_related("user").order_by("-created_at")[:60]
    rated = m.Feedback.objects.filter(published=True).exclude(rating=None)
    return Response({
        "google": _google_reviews(),
        "google_review_url": st.google_review_url,
        "maps_query": settings.GOOGLE_MAPS_QUERY,
        "site": {
            "average": round(sum(rated.values_list("rating", flat=True)) / rated.count(), 1) if rated.exists() else None,
            "count": rated.count(),
            "reviews": [{
                "id": str(f.uid), "name": (f.user.full_name if f.user else f.name) or "Guest", "rating": f.rating, "text": f.message,
                "created_at": f.created_at,
                "avatar_url": file_url(f.user.avatar_id) if f.user else None,
                "avatar_preset": f.user.avatar_preset if f.user else "",
            } for f in pub],
        },
    })


@api_view(["GET"])
@permission_classes([AllowAny])
def reviews_qr(request):
    """Public QR image for the Reviews page; loading it should not create an activity-log entry."""
    resp = HttpResponse(reviews_qr_png(), content_type="image/png")
    resp["Cache-Control"] = "public, max-age=86400"
    resp["Cross-Origin-Resource-Policy"] = "cross-origin"  # shown with <img> on the website
    resp["X-Content-Type-Options"] = "nosniff"
    return resp


@api_view(["GET"])
@permission_classes([AllowAny])
def reviews_qr_pdf_download(request):
    """Download a print-ready Reviews QR card."""
    log(request, "reviews_qr_pdf_downloaded", "reviews", "reviews-page-qr")
    resp = HttpResponse(reviews_qr_pdf(), content_type="application/pdf")
    resp["Content-Disposition"] = 'attachment; filename="DQD-reviews-qr.pdf"'
    resp["Cache-Control"] = "private, no-store"
    resp["X-Robots-Tag"] = "noindex"
    return resp


# ───────────── live café (public, read-only) ─────────────
@api_view(["GET"])
@permission_classes([AllowAny])
def live(request):
    """Current status of every place on the café floor (no customer or staff details)."""
    from hub.services import live as live_svc

    return Response(live_svc.snapshot())
