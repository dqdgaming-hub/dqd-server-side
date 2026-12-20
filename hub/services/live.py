"""Live café status: validated state changes, history, public snapshot and real-time broadcast.

Two sources keep it current:
* the booking calendar — each place is linked to its Screen (Screens & spaces); approved bookings make it reserved,
  then occupied with the booked players, game and times, then free again (sync_from_bookings, every minute + on change);
* staff updates from the admin Live console (walk-ins, maintenance…), which always win over the sync.
A screen switched off in Screens & spaces freezes its place on the floor with a maintenance badge.

Public payloads never include customer names, staff names or staff notes.
"""
import logging
from datetime import datetime

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import APIException, ValidationError

logger = logging.getLogger("hub")

GROUP = "live"
GAMING_KINDS = ("ps5", "stream", "pool")      # places a visitor can use
SERVICE_KINDS = ("counter", "kitchen")       # open / busy / closed only

AVAILABLE, OCCUPIED, RESERVED, MAINTENANCE, CLOSED = "available", "occupied", "reserved", "maintenance", "closed"

# action -> (allowed from-statuses, to-status) for gaming places
TRANSITIONS = {
    "start": ({AVAILABLE, RESERVED}, OCCUPIED),
    "update": ({OCCUPIED}, OCCUPIED),
    "end": ({OCCUPIED}, AVAILABLE),
    "reserve": ({AVAILABLE}, RESERVED),
    "available": ({RESERVED, MAINTENANCE, CLOSED}, AVAILABLE),
    "maintenance": ({AVAILABLE, RESERVED, CLOSED}, MAINTENANCE),
    "close": ({AVAILABLE, RESERVED, MAINTENANCE}, CLOSED),
}
# counter / kitchen: open (available), busy (occupied), closed
SERVICE_TRANSITIONS = {
    "available": ({OCCUPIED, CLOSED, MAINTENANCE}, AVAILABLE),
    "busy": ({AVAILABLE}, OCCUPIED),
    "update": ({AVAILABLE, OCCUPIED}, None),
    "close": ({AVAILABLE, OCCUPIED, MAINTENANCE}, CLOSED),
}
EVENT_NAMES = {
    "start": "station.session_started", "end": "station.session_ended", "reserve": "station.reserved",
    "maintenance": "station.maintenance", "update": "station.session_updated",
}
KIND_EVENT = {"stream": "streaming.status_changed", "pool": "pool_table.status_changed",
              "counter": "cafe.status_changed", "kitchen": "cafe.status_changed"}


class Conflict(APIException):
    status_code = 409
    default_detail = "Someone else just updated this — refresh and try again."
    default_code = "conflict"


# ───────────────────────── reading ─────────────────────────
def cafe_state(st=None, now=None):
    """Venue open/closed from opening hours + the 'closed today' switch (Settings)."""
    from hub.models import SiteSetting

    st = st or SiteSetting.get()
    now = timezone.localtime(now or timezone.now())
    if st.closed_on == now.date():
        return {"open": False, "closed_today": True, "label": "Closed today", "note": st.closed_note}
    o, c, h = st.open_hour, st.close_hour, now.hour
    is_open = (o <= h < c) if o < c else (h >= o or h < c)
    return {"open": is_open, "closed_today": False, "label": "Open now" if is_open else "Closed now", "note": "",
            "open_hour": o, "close_hour": c}


def _iso(dt):
    return dt.isoformat() if dt else None


def is_frozen(s):
    """A place whose screen is switched off in Screens & spaces is frozen on the floor (maintenance badge)."""
    return bool(s.screen_id and s.screen.status != "active")


def _game_info(s, games=None):
    """Game on the station: from its booking, or a catalogue game whose title matches the staff-entered activity."""
    g = s.booking.game if s.booking_id and s.booking and s.booking.game_id else None
    if not g and games and s.activity:
        g = games.get(s.activity.strip().lower())
    if not g:
        return None
    from hub.serializers import file_url

    return {"title": g.title.replace("[demo]", "").strip(), "image": file_url(g.image) if g.image_id else None,
            "category": g.category.name if g.category_id else "", "category_slug": g.category.slug if g.category_id else ""}


def public_station(s, cafe=None, games=None):
    """What anyone may see. Outside opening hours, idle places show as closed. No customer names, ever."""
    cafe = cafe or cafe_state()
    frozen = is_frozen(s)
    status = MAINTENANCE if frozen else s.status
    if not cafe["open"] and status in (AVAILABLE, RESERVED):
        status = CLOSED
    live = status in (OCCUPIED, RESERVED)
    from_booking = s.source == "booking" and s.booking_id and live
    return {
        "code": s.code, "name": s.screen.name if s.screen_id else s.name, "kind": s.kind, "zone": s.zone,
        "modes": s.modes, "capacity": s.capacity, "frozen": frozen,
        "status": status, "mode": s.mode if status == OCCUPIED or len(s.modes or []) > 1 else "",
        "players": s.players if status == OCCUPIED else 0,
        "activity": "" if frozen else s.activity if live or s.kind in SERVICE_KINDS else "",
        "game": _game_info(s, games) if live and s.kind == "ps5" else None,
        "booked": bool(from_booking),
        "starts_at": _iso(s.booking.start_at) if from_booking and status == RESERVED else None,
        "session_started_at": _iso(s.session_started_at) if status == OCCUPIED else None,
        "expected_free_at": None if frozen and s.status != MAINTENANCE else _iso(s.expected_free_at) if status in (OCCUPIED, RESERVED, MAINTENANCE) else None,
        "updated_at": _iso(s.updated_at),
    }


def _stations():
    from hub.models import LiveStation

    return list(LiveStation.objects.select_related("screen", "booking__game__category", "booking__game__image"))


def _games_for(stations):
    """Catalogue games named in manual activities (one query)."""
    from django.db.models import Q

    from hub.models import Game

    names = {s.activity.strip() for s in stations if s.kind == "ps5" and s.activity and not s.booking_id}
    if not names:
        return {}
    cond = Q()
    for n in names:
        cond |= Q(title__iexact=n)
    return {g.title.lower(): g for g in Game.objects.filter(cond).select_related("category", "image")}


def _kitchen_follows_floor(stations, cafe):
    """The kitchen shows closed outside opening hours / on a closed day (even if PS5 sessions are still running),
    and while every other area is closed (no place open, busy or reserved).
    Display only: the stored status is untouched, so it shows open again as soon as it's opening time."""
    others = [s for s in stations if s["kind"] != "kitchen"]
    floor_closed = others and not any(s["status"] in (AVAILABLE, OCCUPIED, RESERVED) for s in others)
    if not cafe["open"] or floor_closed:
        for s in stations:
            if s["kind"] == "kitchen" and s["status"] != CLOSED:
                s.update(status=CLOSED, activity="", players=0, mode="", expected_free_at=None, session_started_at=None)
    return stations


def summary(stations):
    """Dashboard numbers, computed from the public statuses (never hardcoded)."""
    places = [s for s in stations if s["kind"] in GAMING_KINDS]
    count = lambda st: sum(1 for s in places if s["status"] == st)  # noqa: E731
    free = count(AVAILABLE)
    return {
        "total": len(places), "available": free, "occupied": count(OCCUPIED), "reserved": count(RESERVED),
        "maintenance": count(MAINTENANCE), "closed": count(CLOSED), "active_sessions": count(OCCUPIED),
        "players": sum(s["players"] for s in places),
        "overall": "closed" if places and count(CLOSED) == len(places) else "full" if places and free == 0 else "open",
    }


def snapshot(sync=True):
    if sync:
        maybe_sync()
    cafe = cafe_state()
    rows = _stations()
    games = _games_for(rows)
    stations = _kitchen_follows_floor([public_station(s, cafe, games) for s in rows], cafe)
    latest = max((s["updated_at"] for s in stations if s["updated_at"]), default=None)
    return {"type": "snapshot", "cafe": cafe, "stations": stations, "summary": summary(stations),
            "updated_at": latest, "server_time": timezone.now().isoformat()}


def admin_station(s, games=None):
    b = s.booking if s.booking_id else None
    return {**public_station(s, {"open": True}, games), "status": MAINTENANCE if is_frozen(s) else s.status, "real_status": s.status,
            "note": s.note, "version": s.version, "players": s.players, "mode": s.mode, "activity": s.activity,
            "screen": str(s.screen.uid) if s.screen_id else None,
            "screen_name": s.screen.name if s.screen_id else None, "screen_status": s.screen.status if s.screen_id else None,
            "source": s.source,
            "booking": {"code": b.code, "customer": b.customer_name, "players": b.players, "start_at": _iso(b.start_at),
                        "end_at": _iso(b.end_at), "status": b.status} if b else None,
            "session_started_at": _iso(s.session_started_at), "expected_free_at": _iso(s.expected_free_at),
            "updated_by": s.updated_by.full_name if s.updated_by else ("Booking sync" if s.source == "booking" else None)}


# ───────────────────────── writing ─────────────────────────
def _when(v, field):
    if v in (None, ""):
        return None
    dt = v if isinstance(v, datetime) else parse_datetime(str(v))
    if not dt:
        raise ValidationError({field: "Use a valid date and time."})
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt)
    return dt


def _text(v, field, limit):
    v = " ".join(str(v or "").split())
    if len(v) > limit:
        raise ValidationError({field: f"Keep it under {limit} characters."})
    return v


def apply(code, action, data, actor):
    """Validate and apply one staff action atomically; records history and broadcasts after commit."""
    from hub.models import LiveStation, LiveStatusEvent

    data = data or {}
    with transaction.atomic():
        try:
            s = LiveStation.objects.select_for_update().get(code=code)
        except LiveStation.DoesNotExist:
            raise ValidationError({"code": "Unknown station."})
        if data.get("version") not in (None, "") and int(data["version"]) != s.version:
            raise Conflict()
        if is_frozen(s):
            raise ValidationError({"status": f"{s.screen.name} is switched off in Screens & spaces — switch it back on there first."})
        table = SERVICE_TRANSITIONS if s.kind in SERVICE_KINDS else TRANSITIONS
        if action not in table:
            raise ValidationError({"action": f"'{action}' isn't possible for {s.name}."})
        allowed, to = table[action]
        if s.status not in allowed:
            hint = " End the current session first." if s.status == OCCUPIED else ""
            raise ValidationError({"status": f"{s.name} is {s.get_status_display().lower()} — can't {action.replace('_', ' ')} it now.{hint}"})
        before = s.status
        duration = None
        now = timezone.now()

        if s.kind in SERVICE_KINDS:
            if "activity" in data:
                s.activity = _text(data["activity"], "activity", 120)
            if to:
                s.status = to
            if to == CLOSED:
                s.activity = ""
        elif action in ("start", "update"):
            players = data.get("players", s.players if action == "update" else 1)
            try:
                players = int(players)
            except (TypeError, ValueError):
                raise ValidationError({"players": "Enter the number of players."})
            from hub.constants import BOOKING_MAX_PLAYERS

            if not 1 <= players <= BOOKING_MAX_PLAYERS:
                raise ValidationError({"players": f"Enter 1 to {BOOKING_MAX_PLAYERS} players."})
            mode = data.get("mode") or s.mode or (s.modes[0] if s.modes else "")
            if s.modes and mode not in s.modes:
                raise ValidationError({"mode": f"Choose one of: {', '.join(s.modes)}."})
            s.players, s.mode = players, mode if s.modes else ""
            if "activity" in data or action == "start":
                s.activity = _text(data.get("activity"), "activity", 120)
            if "expected_free_at" in data or action == "start":
                s.expected_free_at = _when(data.get("expected_free_at"), "expected_free_at")
            if action == "start":
                s.session_started_at = now
            s.status = OCCUPIED
        elif action == "end":
            if s.session_started_at:
                duration = max(0, int((now - s.session_started_at).total_seconds()))
            s.status, s.players, s.activity, s.session_started_at, s.expected_free_at = AVAILABLE, 0, "", None, None
        else:  # reserve / available / maintenance / close
            s.status = to
            s.players, s.session_started_at = 0, None
            if action == "reserve":
                s.activity = _text(data.get("activity"), "activity", 120)
                s.expected_free_at = _when(data.get("expected_free_at"), "expected_free_at")
                if s.expected_free_at and s.expected_free_at <= now:
                    raise ValidationError({"expected_free_at": "Pick a time in the future."})
            elif action == "maintenance":
                s.activity = ""
                s.expected_free_at = _when(data.get("expected_free_at"), "expected_free_at")
            else:
                s.activity, s.expected_free_at = "", None
        if "note" in data:
            s.note = _text(data["note"], "note", 160)
        # Staff touching a booking-driven place take it over: the sync then leaves that booking alone.
        if s.source == "booking" and s.kind not in SERVICE_KINDS:
            s.skip_booking = s.booking_id
            s.source, s.booking = "manual", None
        elif action == "start":
            s.booking = None
        s.version += 1
        s.updated_by = actor
        s.save()
        name = EVENT_NAMES.get(action) or KIND_EVENT.get(s.kind, "station.status_changed")
        LiveStatusEvent.objects.create(
            station=s, event=name, from_status=before, to_status=s.status, duration_seconds=duration, actor=actor,
            actor_label=actor.full_name if actor else "", data={k: data[k] for k in ("players", "mode", "activity", "expected_free_at", "note") if k in data})
        transaction.on_commit(lambda: broadcast(name, s.code))
    return s


# ───────────────────────── booking sync ─────────────────────────
RESERVE_AHEAD_MINUTES = 60   # an approved booking starting within the hour shows the place as reserved


def _mode_for(s, b):
    from hub.services.booking import is_sim_game

    modes = s.modes or []
    if "simulator" in modes and b.game_id and is_sim_game(b.game):
        return "simulator"
    return modes[0] if modes else ""


def _booking_activity(b):
    if b.kind == "space":
        return "Private screening"
    return (b.item_title or "").replace("[demo]", "").strip()[:120]


def sync_from_bookings(now=None):
    """Bring every booking-linked place in line with the booking calendar.

    approved / checked-in booking running now  -> occupied (players, game, start and end time from the booking)
    approved booking starting within the hour  -> reserved
    nothing booked and the sync set it          -> available
    Places staff set by hand (busy, reserved, maintenance, closed) are never overridden.
    Returns the codes that changed.
    """
    from collections import defaultdict
    from datetime import timedelta

    from hub.models import Booking, LiveStation, LiveStatusEvent

    now = now or timezone.now()
    changed = []
    with transaction.atomic():
        stations = list(LiveStation.objects.select_for_update().filter(kind__in=GAMING_KINDS, screen__isnull=False))
        if not stations:
            return changed
        screens = {s.screen_id for s in stations}
        active = [Booking.Status.APPROVED, Booking.Status.CHECKED_IN]
        rows = (Booking.objects.filter(screen_id__in=screens, status__in=active, end_at__gt=now,
                                       start_at__lt=now + timedelta(minutes=RESERVE_AHEAD_MINUTES))
                .select_related("game__category").order_by("start_at"))
        by_screen = defaultdict(list)
        for b in rows:
            by_screen[b.screen_id].append(b)
        from hub.models import Screen

        off = set(Screen.objects.filter(pk__in=screens).exclude(status="active").values_list("pk", flat=True))
        for s in stations:
            if s.screen_id in off:
                continue  # frozen: shown as maintenance, nothing moves
            if s.source == "manual" and s.status != AVAILABLE:
                continue  # staff are in charge of this place right now
            todo = [b for b in by_screen[s.screen_id] if b.pk != s.skip_booking]
            current = next((b for b in todo if b.start_at <= now), None)
            upcoming = next((b for b in todo if b.start_at > now), None)
            before = (s.status, s.booking_id, s.players, s.activity, s.expected_free_at)
            if current:
                s.status, s.source, s.booking = OCCUPIED, "booking", current
                from hub.constants import BOOKING_MAX_PLAYERS

                s.players = max(1, min(current.players or 1, BOOKING_MAX_PLAYERS))
                s.activity, s.mode = _booking_activity(current), _mode_for(s, current)
                s.session_started_at = current.checked_in_at or current.start_at
                s.expected_free_at = current.end_at
            elif upcoming:
                s.status, s.source, s.booking = RESERVED, "booking", upcoming
                s.players, s.session_started_at = 0, None
                s.activity, s.mode = _booking_activity(upcoming), _mode_for(s, upcoming)
                s.expected_free_at = upcoming.end_at
            elif s.source == "booking":
                s.status, s.source, s.booking = AVAILABLE, "manual", None
                s.players, s.activity, s.session_started_at, s.expected_free_at = 0, "", None, None
            else:
                continue
            if (s.status, s.booking_id, s.players, s.activity, s.expected_free_at) == before:
                continue
            ended = before[0] == OCCUPIED and s.status != OCCUPIED
            s.version += 1
            s.updated_by = None
            s.save()
            event = ("station.session_started" if s.status == OCCUPIED and before[0] != OCCUPIED else
                     "station.reserved" if s.status == RESERVED else
                     "station.session_ended" if ended else "station.status_changed")
            LiveStatusEvent.objects.create(station=s, event=event, from_status=before[0], to_status=s.status, actor=None,
                                           actor_label="Booking sync", data={"booking": s.booking.code if s.booking_id else None})
            changed.append((event, s.code))
        if changed:
            transaction.on_commit(lambda: broadcast(changed[0][0] if len(changed) == 1 else "station.status_changed",
                                                    changed[0][1] if len(changed) == 1 else None))
    return [c for _, c in changed]


def maybe_sync():
    """Cheap fallback for setups without Celery beat: re-sync at most every 30 seconds when someone looks."""
    from django.core.cache import cache

    try:
        if cache.add("live:sync", 1, 30):
            sync_from_bookings()
    except Exception:  # pragma: no cover - never break a page view
        logger.exception("live sync failed")


def resync_soon(sender=None, instance=None, **_kwargs):
    """Signal hook (bookings / screens changed): sync and push after the transaction commits."""
    from hub.models import LiveStation, Screen

    if sender is Screen and instance is not None and instance.pk:
        # the screen is the master record: its name and seats are what the floor shows
        LiveStation.objects.filter(screen_id=instance.pk).exclude(name=instance.name, capacity=instance.capacity).update(
            name=instance.name[:60], capacity=instance.capacity)
        # a PS5 that can run simulator games gets the Simulator mode on the floor (and loses it when switched off)
        modes = ["ps5", "simulator"] if instance.runs_simulator else ["ps5"]
        LiveStation.objects.filter(screen_id=instance.pk, kind="ps5").exclude(modes=modes).update(modes=modes)

    def run():
        try:
            from django.core.cache import cache

            cache.delete("live:sync")
            if not sync_from_bookings():
                broadcast("station.status_changed")  # names / seats / on-off switch may have changed
        except Exception:  # pragma: no cover
            logger.exception("live resync failed")

    transaction.on_commit(run)


def connect_signals():
    from django.db.models.signals import post_delete, post_save

    from hub.models import Booking, Screen

    for model in (Booking, Screen):
        post_save.connect(resync_soon, sender=model, dispatch_uid=f"live-save-{model.__name__}")
        post_delete.connect(resync_soon, sender=model, dispatch_uid=f"live-del-{model.__name__}")


# ───────────────────────── real-time ─────────────────────────
def broadcast(event, code=None):
    """Push the change to every connected /live client. Never fails the request if Redis is down."""
    try:
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer

        layer = get_channel_layer()
        if not layer:
            return
        snap = snapshot(sync=False)
        station = next((x for x in snap["stations"] if x["code"] == code), None) if code else None
        async_to_sync(layer.group_send)(GROUP, {"type": "live.message", "data": {
            "type": "event", "event": event, "station": station, "stations": snap["stations"], "summary": snap["summary"],
            "cafe": snap["cafe"], "updated_at": snap["updated_at"], "server_time": snap["server_time"]}})
    except Exception:  # pragma: no cover - realtime is best-effort; clients also poll on reconnect
        logger.exception("live broadcast failed (%s)", event)
