"""Start times customers can pick: a regular gap, the admin's own times, or both (Admin → Settings → Booking times).

A "day" is a business day: with 3 PM-3 AM hours, 1:00 AM on the 5th means the night of the 5th. In this module a time is
the number of minutes after that day's midnight, so 1:00 AM that night is 1500.
"""
from datetime import date as Date
from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from hub.models import SiteSetting

DAY = 24 * 60
MAX_TIMES = 60


def opening_hours(st=None):
    """(open_hour, close_hour_absolute). Close may be > 24 when the venue runs past midnight (3 PM-3 AM → 15, 27)."""
    s = st or SiteSetting.get()
    close = s.close_hour if s.close_hour > s.open_hour else s.close_hour + 24
    return s.open_hour, close


def fmt_hour(h):
    h %= 24
    return f"{(h % 12) or 12} {'AM' if h < 12 else 'PM'}"


def fmt_time(minutes):
    """1500 → '1:00 AM'."""
    h, mins = divmod(int(minutes) % DAY, 60)
    return f"{(h % 12) or 12}:{mins:02d} {'AM' if h < 12 else 'PM'}"


def to_minutes(t, open_h, close_h):
    """A clock time as minutes after the business day's midnight (after-midnight times count on from 1440)."""
    m = t.hour * 60 + t.minute
    return m + DAY if close_h > 24 and m < open_h * 60 else m


def business_today(st=None):
    """The date the venue is trading on: at 1 AM with 3 PM-3 AM hours it is still last night."""
    now = timezone.localtime()
    _, close_h = opening_hours(st)
    return (now - timedelta(days=1)).date() if close_h > 24 and now.hour < close_h - 24 else now.date()


def _clock(value):
    try:
        return datetime.strptime(str(value or "").strip()[:5], "%H:%M").time()
    except ValueError:
        return None


def _runs_on(row, day):
    if row.get("date"):
        return row["date"] == day.isoformat()
    return not row.get("days") or day.weekday() in row["days"]


def start_minutes(day, st=None):
    """Every start time offered on `day`, in order (bookings are not looked at here)."""
    st = st or SiteSetting.get()
    open_h, close_h = opening_hours(st)
    low, high = open_h * 60, close_h * 60
    out = set(range(low, high, st.slot_minutes)) if st.slot_minutes else set()
    for row in st.custom_times or []:
        t = _clock(row.get("time"))
        if t and _runs_on(row, day):
            m = to_minutes(t, open_h, close_h)
            if low <= m < high:  # opening hours may have changed since the time was added
                out.add(m)
    return sorted(out)


def offered(day, t, st=None):
    """May a customer start at this time? Any minute inside opening hours, or only the listed times when that's off."""
    st = st or SiteSetting.get()
    open_h, close_h = opening_hours(st)
    m = to_minutes(t, open_h, close_h)
    return open_h * 60 <= m < close_h * 60 and (st.any_time or m in start_minutes(day, st))


def clean_times(rows, st):
    """Check and tidy the admin's own times: sorted, no repeats, past one-off dates dropped."""
    if not isinstance(rows, list):
        raise ValidationError({"custom_times": "Send a list of times."})
    if len(rows) > MAX_TIMES:
        raise ValidationError({"custom_times": f"Up to {MAX_TIMES} of your own times."})
    open_h, close_h = opening_hours(st)
    before = {_key(r) for r in st.custom_times or [] if isinstance(r, dict)}
    out = {}
    for row in rows:
        t = _clock(row.get("time")) if isinstance(row, dict) else None
        if not t:
            raise ValidationError({"custom_times": "Pick a time, e.g. 4:30 PM."})
        try:
            days = sorted({int(d) for d in row.get("days") or []})
            date = Date.fromisoformat(str(row["date"])) if row.get("date") else None
        except (TypeError, ValueError):
            raise ValidationError({"custom_times": "Pick the days this time is for."})
        if any(d not in range(7) for d in days):
            raise ValidationError({"custom_times": "Pick the days this time is for."})
        clean = {"time": f"{t:%H:%M}", "days": [] if date or len(days) == 7 else days, "date": date.isoformat() if date else None}
        m = to_minutes(t, open_h, close_h)
        new = _key(clean) not in before
        if date and date < timezone.localdate():
            if new:
                raise ValidationError({"custom_times": "That date has already passed."})
            continue
        if new and not open_h * 60 <= m < close_h * 60:
            raise ValidationError({"custom_times": f"{fmt_time(m)} is outside your opening hours ({fmt_hour(open_h)} to {fmt_hour(close_h)})."})
        out[_key(clean)] = (m, clean)
    return [c for _, c in sorted(out.values(), key=lambda x: (x[0], x[1]["date"] or "", x[1]["days"]))]


def _key(row):
    return (row.get("time"), tuple(row.get("days") or []), row.get("date") or None)


def payload(st):
    """What the website needs to show start times (part of /api/site)."""
    today = timezone.localdate().isoformat()
    return {"slot_minutes": st.slot_minutes, "any_time": st.any_time,
            "times": [r for r in st.custom_times or [] if not r.get("date") or r["date"] >= today]}
