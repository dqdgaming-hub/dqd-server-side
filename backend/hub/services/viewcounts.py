"""Daily view counters: website pages (per path) and opens of each game and event.

Same consent gate as visitor tracking: the website only sends these after the visitor accepts on the cookie banner,
and the server only counts a request that carries the visitor id that acceptance creates. Only aggregate numbers
per day are stored here (date, page or item, count) — nothing about who viewed.
"""
import re
import uuid
from datetime import timedelta

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone

# Exact public pages, and pages under these prefixes (detail pages). Anything else counts as "(other)" so random
# or mistyped URLs can't fill the table with junk rows.
PUBLIC_PAGES = {
    "/", "/games", "/events", "/combos", "/spaces", "/happy-hours", "/menu", "/reviews", "/feedback", "/arcade",
    "/about", "/contact", "/faq", "/rules", "/terms", "/privacy", "/cancellation-policy", "/welcome",
    "/booking/requested", "/live", "/login", "/signup", "/forgot-password",
}
DETAIL_PREFIXES = ("/games/", "/events/", "/combos/", "/spaces/")
OTHER = "(other)"
ITEM_DEDUPE = timedelta(minutes=30)  # the same visitor re-opening the same game/event within this counts once
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def normalize_path(raw):
    """Public page path to count, or None for pages we never count (admin, player dashboard)."""
    path = str(raw or "").split("?", 1)[0].split("#", 1)[0].strip().lower()
    if not path.startswith("/"):
        return None
    if len(path) > 1:
        path = path.rstrip("/")
    if path.startswith(("/admin", "/dashboard")):
        return None
    if path in PUBLIC_PAGES:
        return path
    if path.startswith("/booking/confirmed/"):
        return "/booking/confirmed"  # never keep booking codes
    for prefix in DETAIL_PREFIXES:
        rest = path[len(prefix):]
        if path.startswith(prefix) and _UUID.match(rest):
            return path
    return OTHER


def bump(scope, key, day=None):
    """Add one view to today's counter for (scope, key)."""
    from hub.models import ViewStat

    day = day or timezone.localdate()
    updated = ViewStat.objects.filter(date=day, scope=scope, key=key).update(views=F("views") + 1)
    if updated:
        return
    try:
        with transaction.atomic():
            ViewStat.objects.create(date=day, scope=scope, key=key, views=1)
    except IntegrityError:  # another request created it first
        ViewStat.objects.filter(date=day, scope=scope, key=key).update(views=F("views") + 1)


def count_page(path):
    key = normalize_path(path)
    if key:
        bump("page", key)
    return key


def count_item(kind, item_uid, visitor_id):
    """One open of a game or event (detail page or card pop-up). Returns True when it was counted."""
    from hub.models import Event, Game

    if kind not in ("game", "event") or not visitor_id:
        return False
    try:
        uid = str(uuid.UUID(str(item_uid)))
    except (ValueError, TypeError):
        return False
    model = Game if kind == "game" else Event
    if not model.objects.filter(uid=uid).exists():
        return False
    if not cache.add(f"iv:{visitor_id}:{kind}:{uid}", 1, int(ITEM_DEDUPE.total_seconds())):
        return False
    bump(kind, uid)
    return True


# ─────────────────────── admin summaries ───────────────────────
def _titles(scope, keys):
    from hub.models import ComboPack, Event, Game, Screen

    model, field = {"game": (Game, "title"), "event": (Event, "title"), "combo": (ComboPack, "title"), "space": (Screen, "name")}[scope]
    valid = [k for k in keys if _UUID.match(str(k))]
    return {str(u): t for u, t in model.objects.filter(uid__in=valid).values_list("uid", field)}


def _page_label(path, names):
    if path == "/":
        return "Home"
    for prefix, scope in (("/games/", "game"), ("/events/", "event"), ("/combos/", "combo"), ("/spaces/", "space")):
        if path.startswith(prefix):
            return names.get(scope, {}).get(path[len(prefix):]) or path
    return path


def _top(scope, since, limit):
    from hub.models import ViewStat

    return list(ViewStat.objects.filter(scope=scope, date__gte=since).values("key").annotate(n=Sum("views")).order_by("-n", "key")[:limit])


def summary(days=30, limit=8):
    """Totals (today, 7 days, the whole `days` period, all time), a daily series (pages / game opens / event opens) and the top pages, games and events."""
    from hub.models import ViewStat

    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    d7 = today - timedelta(days=6)
    rows = ViewStat.objects.filter(date__gte=start).values("date", "scope").annotate(n=Sum("views"))
    per_day = {}
    for r in rows:
        per_day.setdefault(r["date"], {})[r["scope"]] = r["n"]
    daily = []
    for i in range(days):
        d = start + timedelta(days=i)
        v = per_day.get(d, {})
        daily.append({"date": d.isoformat(), "pages": v.get("page", 0), "games": v.get("game", 0), "events": v.get("event", 0)})

    def total(scope, since=None):
        qs = ViewStat.objects.filter(scope=scope)
        if since:
            qs = qs.filter(date__gte=since)
        return qs.aggregate(n=Sum("views"))["n"] or 0

    totals = {s: {"today": total(s, today), "d7": total(s, d7), "period": total(s, start), "all": total(s)} for s in ("page", "game", "event")}
    # previous 7 days, for the "vs last week" trend
    prev = ViewStat.objects.filter(scope="page", date__gte=d7 - timedelta(days=7), date__lt=d7).aggregate(n=Sum("views"))["n"] or 0
    totals["page"]["prev_d7"] = prev

    top_pages = _top("page", start, limit)
    detail_keys = {}
    for r in top_pages:
        for prefix, scope in (("/games/", "game"), ("/events/", "event"), ("/combos/", "combo"), ("/spaces/", "space")):
            if r["key"].startswith(prefix):
                detail_keys.setdefault(scope, []).append(r["key"][len(prefix):])
    names = {scope: _titles(scope, keys) for scope, keys in detail_keys.items()}
    top_games = _top("game", start, limit)
    top_events = _top("event", start, limit)
    game_names = _titles("game", [r["key"] for r in top_games])
    event_names = _titles("event", [r["key"] for r in top_events])
    return {
        "days": days,
        "totals": totals,
        "daily": daily,
        "top_pages": [{"path": r["key"], "label": _page_label(r["key"], names), "views": r["n"]} for r in top_pages],
        "top_games": [{"id": r["key"], "title": game_names.get(r["key"], "Removed game"), "views": r["n"]} for r in top_games],
        "top_events": [{"id": r["key"], "title": event_names.get(r["key"], "Removed event"), "views": r["n"]} for r in top_events],
    }


def prune(days=400):
    """Aggregate counters are kept ~13 months (for year-on-year comparisons)."""
    from hub.models import ViewStat

    return ViewStat.objects.filter(date__lt=timezone.localdate() - timedelta(days=days)).delete()[0]
