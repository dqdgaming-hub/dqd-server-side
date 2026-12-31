"""Availability, pricing and booking creation — shared by guests, users and admins."""
from datetime import datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Prefetch, Q, Sum
from django.utils import timezone

from hub.services import birthday_offer
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError

from hub.constants import BOOKING_MAX_PLAYERS
from hub.models import Booking, BookingPlayer, ComboPack, Event, Game, HappyHour, Screen, SiteSetting
from hub.services import timings
from hub.services.recent import recent
from hub.services.timings import opening_hours  # noqa: F401  (also imported from here by the admin views)

TWO = Decimal("0.01")
STAFF_MAX_HOURS = 12  # staff can book longer sessions than customers (private parties)


def money(v):
    return Decimal(v).quantize(TWO, rounding=ROUND_HALF_UP)


def aware(d, t):
    return timezone.make_aware(datetime.combine(d, t))


def get_item(kind, item_id, *, include_suspended=False):
    return recent(("item", kind, str(item_id), include_suspended), lambda: _get_item(kind, item_id, include_suspended))


def _get_item(kind, item_id, include_suspended):
    model = {"game": Game, "event": Event, "combo": ComboPack, "space": Screen}.get(kind)
    if not model:
        raise ValidationError({"kind": "Choose a game, event, combo or space."})
    qs = model.objects.all()
    if kind == "space":
        qs = qs.filter(space_type="streaming", hourly_rate__gt=0)
    if not include_suspended:
        qs = qs.filter(status="active")
    if kind == "game":
        qs = qs.select_related("category").prefetch_related("hour_rates", "duration_prices")
    try:
        return qs.get(uid=item_id)  # public UUID
    except (model.DoesNotExist, ValueError, TypeError, DjangoValidationError):
        raise ValidationError({"item": "This item is not available right now."})


# ─────────────────────── happy hour ───────────────────────
def _happy_hours():
    return recent("happy hours", lambda: list(
        HappyHour.objects.filter(is_active=True).prefetch_related(Prefetch("games", Game.objects.only("id")))))


def _active_happy_hours(day, every=None):
    """The happy hours of one day. `every`: all of them, already loaded (when asking for more than one day)."""
    weekday = day.weekday()
    return [h for h in (_happy_hours() if every is None else every) if not h.days or weekday in h.days]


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
        cursor, left = aware(day, start), Decimal(str(hours))
        while left > 0:  # hour by hour; a last half hour (staff bookings) costs half
            part = min(left, Decimal(1))
            local = timezone.localtime(cursor)
            rate = money(item.rate_for_hour(local.hour))
            amount = rate * players * part
            hh = happy_discount(item, day, local.time(), hhs)
            off = money(amount * hh.discount_percent / 100) if hh else Decimal(0)
            nxt = cursor + timedelta(hours=float(part))
            lines.append({
                "label": f"{local:%H:%M}–{timezone.localtime(nxt):%H:%M}",
                "rate": str(rate), "players": players, "amount": str(money(amount)),
                "discount": str(off), "happy_hour": hh.title if hh else None,
            })
            subtotal += amount
            discount += off
            cursor, left = nxt, left - part
    elif kind == "space":
        rate = money(item.hourly_rate)
        subtotal = rate * Decimal(str(hours))
        lines.append({"label": f"{item.name} × {duration_label(hours)} (private, up to {item.capacity})", "rate": str(rate),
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
    return recent(("screens", kind, item.pk, players), lambda: list(_candidate_screens(kind, item, players)))


def _candidate_screens(kind, item, players):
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
    busy = set(_overlapping(start_at, end_at, exclude_id).exclude(screen=None).order_by().values_list("screen_id", flat=True))
    return [s for s in candidate_screens(kind, item, players) if s.id not in busy]


def event_seats_left(event, exclude_id=None):
    qs = event.bookings.filter(status__in=Booking.ACTIVE_STATUSES)
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    taken = qs.aggregate(s=Sum("players"))["s"] or 0
    return max(0, event.capacity - taken)


def window(kind, item, day, start, hours, *, any_hours=False, st=None):
    """Resolve the start/end datetimes for a request, enforcing opening hours.

    A "day" is a business day: with 3 PM-3 AM hours, a 1:00 AM start on the 5th means the night of the 5th (i.e. 6th, 1 AM).
    any_hours: staff chose to book outside opening hours (a private morning party, a night that runs late).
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
    open_h, close_h = opening_hours(st)
    day_start = aware(day, time(0))
    start_at = aware(day, start)
    # After-midnight part of the same business day. Outside opening hours, only times up to closing count as "that night":
    # 11 AM stays the morning of the chosen day.
    late = close_h > 24 and start.hour < open_h
    if late and (not any_hours or start.hour * 60 + start.minute <= (close_h - 24) * 60):
        start_at += timedelta(days=1)
    end_at = start_at + timedelta(hours=float(hours))
    if not any_hours and (start_at < day_start + timedelta(hours=open_h) or end_at > day_start + timedelta(hours=close_h)):
        raise ValidationError({"time": f"We're open {timings.fmt_hour(open_h)} to {timings.fmt_hour(close_h)}."})
    return start_at, end_at


def closed_today(day, st=None):
    st = st or SiteSetting.get()
    return bool(st.closed_on and st.closed_on == day == timezone.localdate())


def validate_request(kind, item, day, start, hours, players, *, staff=False, any_hours=False):
    st = recent("settings", SiteSetting.get)
    if not staff and day and closed_today(day, st):
        note = st.closed_note
        raise ValidationError({"date": f"We're closed today{f' ({note})' if note else ''}. Please pick another day."})
    if players < 1:
        raise ValidationError({"players": "At least one player."})
    if players > BOOKING_MAX_PLAYERS:
        raise ValidationError({"players": f"Up to {BOOKING_MAX_PLAYERS} players per booking — make a second booking for bigger groups."})
    if kind in ("game", "space"):
        hours = float(hours)
        limit = STAFF_MAX_HOURS if staff else settings.BOOKING_MAX_HOURS
        if not (0.5 <= hours <= limit) or (hours * 2) != int(hours * 2):
            raise ValidationError({"hours": f"Book from 30 minutes up to {limit} hours, in half hours."})
        # Staff can sell any half hour; customers only when the game has a price for that length.
        if not staff and hours != int(hours) and (kind == "space" or item.price_for_minutes(round(hours * 60)) is None):
            raise ValidationError({"hours": "This one is booked by the hour. Pick a whole number of hours."})
    if kind == "combo" and players > min(item.max_players, BOOKING_MAX_PLAYERS):
        raise ValidationError({"players": f"This pack is for up to {min(item.max_players, BOOKING_MAX_PLAYERS)} players."})
    if kind == "event":
        day = item.date
    today = timezone.localdate()
    if not staff:
        if day < min(today, timings.business_today(st)):  # after midnight, "tonight" is still yesterday's date
            raise ValidationError({"date": "That date has already passed."})
        if day > today + timedelta(days=settings.BOOKING_MAX_DAYS_AHEAD) and kind != "event":
            raise ValidationError({"date": f"You can book up to {settings.BOOKING_MAX_DAYS_AHEAD} days ahead."})
    start_at, end_at = window(kind, item, day, start, hours, any_hours=staff and any_hours, st=st)
    if not staff and start_at < timezone.now():
        raise ValidationError({"time": "That time has already passed."})
    if not staff and kind != "event" and not timings.offered(day, start, st):
        raise ValidationError({"time": "Pick one of the start times shown for that day."})
    return start_at, end_at


def day_slots(kind, item, day, hours, players, st=None):
    """Start times for the booking screen: the gap and own times from Settings, each with what's free."""
    if kind == "event":
        left = event_seats_left(item)
        return [{"time": item.start_time.strftime("%H:%M"), "available": left >= players, "seats_left": left}]
    if kind == "combo":
        hours = item.duration_hours
    st, now = st or SiteSetting.get(), timezone.now()
    open_h, close_h = opening_hours(st)
    length = round(float(hours) * 60)
    starts = [m for m in timings.start_minutes(day, st) if m + length <= close_h * 60]
    screens = [sc.id for sc in candidate_screens(kind, item, players)]
    day_start = aware(day, time(0))
    busy = list(_overlapping(day_start + timedelta(hours=open_h), day_start + timedelta(hours=close_h + 1))
                .exclude(screen=None).order_by().values_list("screen_id", "start_at", "end_at"))
    # Happy hours go by the calendar date of the start time, like the price does.
    every = _happy_hours() if kind == "game" else []
    hhs = {d: _active_happy_hours(d, every) for d in (day, day + timedelta(days=1))}
    shut = closed_today(day, st)
    slots = []
    for m in starts:
        s = day_start + timedelta(minutes=m)
        e = s + timedelta(minutes=length)
        taken = {sid for sid, b_start, b_end in busy if b_start < e and b_end > s}
        free = sum(sid not in taken for sid in screens)
        local = timezone.localtime(s)
        hh = happy_discount(item, local.date(), local.time(), hhs.get(local.date(), [])) if kind == "game" else None
        slots.append({
            "time": f"{local:%H:%M}",
            "available": bool(free) and s > now and not shut,
            "free_screens": free,
            "happy_hour": hh.discount_percent if hh else None,
            "past": s <= now,
            "next_day": m >= timings.DAY,  # after midnight, same night
        })
    return slots


# ─────────────────────── create ───────────────────────
@transaction.atomic
def create_booking(*, kind, item, day, start, hours, players, player_list, user=None, guest=None,
                   source="online", created_by=None, notes="", staff=False, screen_id=None, any_hours=False):
    start_at, end_at = validate_request(kind, item, day, start, hours, players, staff=staff, any_hours=any_hours)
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
