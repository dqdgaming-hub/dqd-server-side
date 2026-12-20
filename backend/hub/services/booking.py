"""Availability, pricing and booking creation — shared by guests, users and admins."""
import math
from datetime import datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from hub.services import birthday_offer
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError

from hub.constants import BOOKING_MAX_PLAYERS
from hub.models import Booking, BookingPlayer, ComboPack, Event, Game, HappyHour, Screen, SiteSetting

TWO = Decimal("0.01")


def money(v):
    return Decimal(v).quantize(TWO, rounding=ROUND_HALF_UP)


def aware(d, t):
    return timezone.make_aware(datetime.combine(d, t))


def get_item(kind, item_id, *, include_suspended=False):
    model = {"game": Game, "event": Event, "combo": ComboPack, "space": Screen}.get(kind)
    if not model:
        raise ValidationError({"kind": "Choose a game, event, combo or space."})
    qs = model.objects.all()
    if kind == "space":
        qs = qs.filter(space_type="streaming", hourly_rate__gt=0)
    if not include_suspended:
        qs = qs.filter(status="active")
    if kind == "game":
        qs = qs.prefetch_related("hour_rates", "duration_prices")
    try:
        return qs.get(uid=item_id)  # public UUID
    except (model.DoesNotExist, ValueError, TypeError, DjangoValidationError):
        raise ValidationError({"item": "This item is not available right now."})


# ─────────────────────── happy hour ───────────────────────
def _active_happy_hours(day):
    weekday = day.weekday()
    return [
        h for h in HappyHour.objects.filter(is_active=True).prefetch_related("games")
        if not h.days or weekday in h.days
    ]


def happy_discount(game, day, hour_start, happy_hours=None):
    """Best discount % that applies to a game for the hour beginning at hour_start (time)."""
    best = None
    for h in happy_hours if happy_hours is not None else _active_happy_hours(day):
        game_ids = [g.id for g in h.games.all()]
        if game_ids and game.id not in game_ids:
            continue
        if h.start_time <= hour_start < h.end_time:
            if not best or h.discount_percent > best.discount_percent:
                best = h
    return best


# ─────────────────────── pricing ───────────────────────
def duration_label(hours):
    """0.5 -> "30 min", 1 -> "1 hr", 1.5 -> "1 hr 30 min", 2 -> "2 hrs"."""
    minutes = round(float(hours) * 60)
    h, mins = divmod(minutes, 60)
    parts = ([f"{h} hr{'s' if h > 1 and not mins else ''}"] if h else []) + ([f"{mins} min"] if mins else [])
    return " ".join(parts) or "0 min"


def quote(kind, item, day, start, hours, players):
    """Returns dict(subtotal, discount, total, lines)."""
    lines, subtotal, discount = [], Decimal(0), Decimal(0)
    per_player = item.price_for_minutes(round(float(hours) * 60)) if kind == "game" else None
    if per_player is not None:
        # duration price (per player for the whole session); a happy hour at the start time takes its % off
        begin = aware(day, start)
        end = begin + timedelta(hours=float(hours))
        rate = money(per_player)
        subtotal = rate * players
        hh = happy_discount(item, day, timezone.localtime(begin).time())
        discount = money(subtotal * hh.discount_percent / 100) if hh else Decimal(0)
        lines.append({
            "label": f"{duration_label(hours)} · {timezone.localtime(begin):%H:%M}–{timezone.localtime(end):%H:%M}",
            "rate": str(rate), "players": players, "amount": str(money(subtotal)),
            "discount": str(discount), "happy_hour": hh.title if hh else None, "duration": duration_label(hours),
        })
    elif kind == "game":
        hhs = _active_happy_hours(day)
        cursor = aware(day, start)
        for _ in range(int(hours)):
            local = timezone.localtime(cursor)
            rate = money(item.rate_for_hour(local.hour))
            amount = rate * players
            hh = happy_discount(item, day, local.time(), hhs)
            off = money(amount * hh.discount_percent / 100) if hh else Decimal(0)
            nxt = cursor + timedelta(hours=1)
            lines.append({
                "label": f"{local:%H:%M}–{timezone.localtime(nxt):%H:%M}",
                "rate": str(rate), "players": players, "amount": str(money(amount)),
                "discount": str(off), "happy_hour": hh.title if hh else None,
            })
            subtotal += amount
            discount += off
            cursor = nxt
    elif kind == "space":
        rate = money(item.hourly_rate)
        subtotal = rate * int(hours)
        lines.append({"label": f"{item.name} × {hours}h (private, up to {item.capacity})", "rate": str(rate),
                      "players": players, "amount": str(money(subtotal)), "discount": "0", "happy_hour": None})
    elif kind == "event":
        subtotal = money(item.price) * players
        lines.append({"label": f"{item.title} × {players}", "rate": str(item.price), "players": players,
                      "amount": str(subtotal), "discount": "0", "happy_hour": None})
    else:
        subtotal = money(item.price)
        lines.append({"label": f"{item.title} ({item.duration_hours}h, up to {item.max_players})",
                      "rate": str(item.price), "players": players, "amount": str(subtotal),
                      "discount": "0", "happy_hour": None})
    subtotal, discount = money(subtotal), money(discount)
    return {"subtotal": subtotal, "discount": discount, "total": money(subtotal - discount), "lines": lines}


# ─────────────────────── availability ───────────────────────
def _overlapping(start_at, end_at, exclude_id=None):
    qs = Booking.objects.filter(status__in=Booking.ACTIVE_STATUSES, start_at__lt=end_at, end_at__gt=start_at)
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    return qs


def is_sim_game(game):
    """Simulator games: anything in a simulator category (racing / flight / motion sim)."""
    return bool(game and game.category_id and "sim" in (game.category.slug or ""))


def candidate_screens(kind, item, players):
    """Screens that can host this booking. Groups (up to BOOKING_MAX_PLAYERS) may be bigger than the seats — they take
    turns / stand — so seats only decide the order: screens that seat everyone are offered first.

    Simulator games can also go on any gaming screen switched to "runs simulator" (the PS5 stations): that screen runs
    as a simulator for the booked time only and is busy for other games then; the other PS5s stay bookable as normal.
    Screens that list the game themselves (the dedicated sim rig) are offered before borrowed ones."""
    from django.db.models import Case, IntegerField, Q, Value, When

    if kind == "space":
        return Screen.objects.filter(pk=item.pk, status="active")
    qs = Screen.objects.filter(status="active", space_type__in=("gaming", "table"))
    own = None
    if kind == "game":
        own, sim = Q(games=item), is_sim_game(item)
    elif kind == "combo":
        games = list(item.games.select_related("category"))
        if games:
            own, sim = Q(games__id__in=[g.id for g in games]), any(is_sim_game(g) for g in games)
    if own is not None:
        own_ids = list(Screen.objects.filter(own).values_list("id", flat=True))
        if sim:
            qs = qs.filter(Q(id__in=own_ids) | Q(space_type="gaming", runs_simulator=True))
        else:
            qs = qs.filter(id__in=own_ids)
        borrowed = Case(When(id__in=own_ids, then=Value(0)), default=Value(1), output_field=IntegerField())
    else:
        borrowed = Value(0, output_field=IntegerField())
    fits = Case(When(capacity__gte=players, then=Value(0)), default=Value(1), output_field=IntegerField())
    return qs.distinct().annotate(fits=fits, borrowed=borrowed).order_by("borrowed", "fits", "capacity", "name")


def free_screens(kind, item, players, start_at, end_at, exclude_id=None):
    busy = _overlapping(start_at, end_at, exclude_id).exclude(screen=None).values_list("screen_id", flat=True)
    return list(candidate_screens(kind, item, players).exclude(id__in=list(busy)))


def event_seats_left(event, exclude_id=None):
    qs = event.bookings.filter(status__in=Booking.ACTIVE_STATUSES)
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    taken = qs.aggregate(s=Sum("players"))["s"] or 0
    return max(0, event.capacity - taken)


def opening_hours():
    """(open_hour, close_hour_absolute). Close may be > 24 when the venue runs past midnight (3 PM-3 AM → 15, 27)."""
    s = SiteSetting.get()
    close = s.close_hour if s.close_hour > s.open_hour else s.close_hour + 24
    return s.open_hour, close


def _fmt_hour(h):
    h %= 24
    return f"{(h % 12) or 12} {'AM' if h < 12 else 'PM'}"


def window(kind, item, day, start, hours):
    """Resolve the start/end datetimes for a request, enforcing opening hours.

    A "day" is a business day: with 3 PM-3 AM hours, a 1:00 AM start on the 5th means the night of the 5th (i.e. 6th, 1 AM).
    """
    if kind == "event":
        start_at = aware(item.date, item.start_time)
        end_at = aware(item.end_date or item.date, item.end_time)
        if end_at <= start_at:
            end_at += timedelta(days=1)
        return start_at, end_at
    if kind == "combo":
        hours = item.duration_hours
    if not start:
        raise ValidationError({"time": "Pick a start time."})
    open_h, close_h = opening_hours()
    day_start = aware(day, time(0))
    start_at = aware(day, start)
    if close_h > 24 and start.hour < open_h:
        start_at += timedelta(days=1)  # after-midnight part of the same business day
    end_at = start_at + timedelta(hours=float(hours))
    if start_at < day_start + timedelta(hours=open_h) or end_at > day_start + timedelta(hours=close_h):
        raise ValidationError({"time": f"We're open {_fmt_hour(open_h)} to {_fmt_hour(close_h)}."})
    return start_at, end_at


def closed_today(day):
    st = SiteSetting.get()
    return bool(st.closed_on and st.closed_on == day == timezone.localdate())


def validate_request(kind, item, day, start, hours, players, *, staff=False):
    if not staff and day and closed_today(day):
        note = SiteSetting.get().closed_note
        raise ValidationError({"date": f"We're closed today{f' ({note})' if note else ''}. Please pick another day."})
    if players < 1:
        raise ValidationError({"players": "At least one player."})
    if players > BOOKING_MAX_PLAYERS:
        raise ValidationError({"players": f"Up to {BOOKING_MAX_PLAYERS} players per booking — make a second booking for bigger groups."})
    if kind in ("game", "space"):
        hours = float(hours)
        if not (0.5 <= hours <= settings.BOOKING_MAX_HOURS) or (hours * 2) != int(hours * 2):
            raise ValidationError({"hours": f"Book from 30 minutes up to {settings.BOOKING_MAX_HOURS} hours, in half hours."})
        if hours != int(hours) and (kind == "space" or item.price_for_minutes(round(hours * 60)) is None):
            raise ValidationError({"hours": "This one is booked by the hour. Pick a whole number of hours."})
    if kind == "combo" and players > min(item.max_players, BOOKING_MAX_PLAYERS):
        raise ValidationError({"players": f"This pack is for up to {min(item.max_players, BOOKING_MAX_PLAYERS)} players."})
    if kind == "event":
        day = item.date
    today = timezone.localdate()
    if not staff:
        if day < today:
            raise ValidationError({"date": "That date has already passed."})
        if day > today + timedelta(days=settings.BOOKING_MAX_DAYS_AHEAD) and kind != "event":
            raise ValidationError({"date": f"You can book up to {settings.BOOKING_MAX_DAYS_AHEAD} days ahead."})
    start_at, end_at = window(kind, item, day, start, hours)
    if not staff and start_at < timezone.now():
        raise ValidationError({"time": "That time has already passed."})
    return start_at, end_at


def day_slots(kind, item, day, hours, players):
    """Hourly grid for the booking screen."""
    if kind == "event":
        left = event_seats_left(item)
        return [{"time": item.start_time.strftime("%H:%M"), "available": left >= players, "seats_left": left}]
    if kind == "combo":
        hours = item.duration_hours
    now = timezone.now()
    open_h, close_h = opening_hours()
    screens = list(candidate_screens(kind, item, players))
    day_start = aware(day, time(0))
    busy = list(_overlapping(day_start + timedelta(hours=open_h), day_start + timedelta(hours=close_h + 1))
                .exclude(screen=None).values("screen_id", "start_at", "end_at"))
    hhs = _active_happy_hours(day) if kind == "game" else []
    shut = closed_today(day)
    slots = []
    for h in range(open_h, close_h - math.ceil(float(hours)) + 1):
        s = day_start + timedelta(hours=h)
        e = s + timedelta(hours=float(hours))
        taken = {b["screen_id"] for b in busy if b["start_at"] < e and b["end_at"] > s}
        free = [sc for sc in screens if sc.id not in taken]
        local = timezone.localtime(s)
        hh = happy_discount(item, day, local.time(), hhs) if kind == "game" else None
        slots.append({
            "time": f"{local:%H:%M}",
            "available": bool(free) and s > now and not shut,
            "free_screens": len(free),
            "happy_hour": hh.discount_percent if hh else None,
            "past": s <= now,
        })
    return slots


# ─────────────────────── create ───────────────────────
@transaction.atomic
def create_booking(*, kind, item, day, start, hours, players, player_list, user=None, guest=None,
                   source="online", created_by=None, notes="", staff=False, screen_id=None):
    start_at, end_at = validate_request(kind, item, day, start, hours, players, staff=staff)
    screen = None
    if kind == "event":
        if event_seats_left(item) < players:
            raise ValidationError({"players": "Not enough seats left for this event."})
    else:
        list(Screen.objects.select_for_update().filter(status="active"))  # lock (Postgres)
        free = free_screens(kind, item, players, start_at, end_at)
        if screen_id:
            screen = next((s for s in free if str(s.uid) == str(screen_id)), None)
            if not screen:
                raise ValidationError({"screen": "That screen is busy at this time."})
        elif free:
            screen = free[0]
        else:
            raise ValidationError({"time": "This slot is fully booked. Try another time."})
    hours_real = round((end_at - start_at) / timedelta(minutes=30)) / 2
    q = quote(kind, item, timezone.localtime(start_at).date(), timezone.localtime(start_at).time(), hours_real, players)
    q = birthday_offer.apply(q, user, timezone.localtime(start_at).date())
    guest = guest or {}
    booking = Booking.objects.create(
        kind=kind, game=item if kind == "game" else None, event=item if kind == "event" else None,
        combo=item if kind == "combo" else None, screen=screen, user=user,
        guest_name=guest.get("name", ""), guest_phone=guest.get("phone", ""), guest_email=guest.get("email", ""),
        start_at=start_at, end_at=end_at, players=players, subtotal=q["subtotal"], discount=q["discount"],
        total=q["total"], price_breakdown=q["lines"], source=source, created_by=created_by, notes=notes,
    )
    names = [p for p in (player_list or []) if (p.get("name") or "").strip()]
    BookingPlayer.objects.bulk_create(
        [BookingPlayer(booking=booking, name=p["name"].strip()[:120], phone=(p.get("phone") or "")[:20]) for p in names]
    )
    return booking


def upcoming_q():
    return Q(end_at__gte=timezone.now())
