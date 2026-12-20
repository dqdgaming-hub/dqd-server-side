"""Player birthday treat: an automatic discount around the player's birthday.

Rules (set by admins in Settings → Birthdays):
  * `birthday_discount_percent` off (0 turns it off),
  * valid on bookings dated within `birthday_discount_window` days before/after the birthday,
  * once per birthday year — the first active booking that uses it claims it.
"""
from datetime import date, timedelta
from decimal import Decimal

from django.utils import timezone

ACTIVE = ("pending", "approved", "checked_in", "completed")


def as_date(v):
    """dob may still be an ISO string on a freshly created, unsaved-from-DB user."""
    if isinstance(v, str):
        try:
            return date.fromisoformat(v[:10])
        except ValueError:
            return None
    return v


def birthday_in(year, dob):
    """The birthday in a given year (29 Feb falls on 28 Feb in non-leap years)."""
    dob = as_date(dob)
    try:
        return dob.replace(year=year)
    except ValueError:
        return date(year, 2, 28)


def nearest_birthday(dob, day):
    """The birthday closest to `day` (handles windows that cross New Year)."""
    options = [birthday_in(y, dob) for y in (day.year - 1, day.year, day.year + 1)]
    return min(options, key=lambda b: abs((b - day).days))


def next_birthday(dob, today=None):
    today = today or timezone.localdate()
    b = birthday_in(today.year, dob)
    return b if b >= today else birthday_in(today.year + 1, dob)


def is_birthday(user, today=None):
    today = today or timezone.localdate()
    return bool(user and as_date(user.dob) and birthday_in(today.year, user.dob) == today)


def _used(user, bday, exclude_id=None):
    qs = user.bookings.filter(status__in=ACTIVE, start_at__date__gte=bday - timedelta(days=40),
                              start_at__date__lte=bday + timedelta(days=40))
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    return any(any(line.get("birthday") for line in (b.price_breakdown or [])) for b in qs.only("price_breakdown"))


def offer(user, day=None, settings_obj=None):
    """The treat that applies to a booking on `day` (or the player's next one), or None."""
    from hub.models import SiteSetting

    if not user or not getattr(user, "is_authenticated", False) or user.role != "user" or not as_date(user.dob):
        return None
    st = settings_obj or SiteSetting.get()
    if not st.birthday_discount_percent:
        return None
    today = timezone.localdate()
    ref = day or today
    bday = nearest_birthday(as_date(user.dob), ref)
    window = st.birthday_discount_window
    start, end = bday - timedelta(days=window), bday + timedelta(days=window)
    if day is None and end < today:  # looking ahead from today: show next year's window
        bday = next_birthday(as_date(user.dob), today)
        start, end = bday - timedelta(days=window), bday + timedelta(days=window)
    return {
        "percent": st.birthday_discount_percent, "window": window, "birthday": bday.isoformat(),
        "valid_from": max(start, today).isoformat() if end >= today else start.isoformat(), "valid_to": end.isoformat(),
        "applies": start <= ref <= end, "used": _used(user, bday), "active_now": start <= today <= end,
    }


def apply(q, user, day):
    """Add a 'Birthday treat' line to a quote dict (from services.booking.quote) when it applies."""
    o = offer(user, day)
    if not o or not o["applies"] or o["used"]:
        return q
    base = q["subtotal"] - q["discount"]
    off = (base * Decimal(o["percent"]) / 100).quantize(Decimal("0.01"))
    if off <= 0:
        return q
    q["lines"] = [*q["lines"], {"label": f"Birthday treat ({o['percent']}% off)", "birthday": True, "amount": "0",
                                 "discount": str(off), "happy_hour": None}]
    q["discount"] = q["discount"] + off
    q["total"] = q["subtotal"] - q["discount"]
    return q
