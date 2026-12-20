"""Email quota — stay inside the Resend plan: 100 emails a day and 3,000 a month (both configurable).

* Every email is counted (one per recipient) before it is sent; Redis keeps the counters atomic across workers and
  every email is also written to EmailLog (sent / blocked / failed) for the admin view.
* Resend's day resets at midnight UTC (5:30 AM in Kochi); the month is the calendar month (UTC).
* A slice of each day is kept back for the emails people are waiting on — sign-in codes, passwords and booking
  tickets ("critical"). Offers, festival greetings and other bulk mail stop earlier and continue the next day.
* When an email can't go out, the request that tried is flagged; the API adds `X-Email-Quota: exhausted` to its
  response and the website shows the "come back tomorrow" popup.
"""
import contextvars
import logging
from datetime import datetime, time, timedelta, timezone as dt_tz

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger("hub")

CRITICAL = {"otp", "temp_password", "email_changed", "staff_invite", "welcome", "booking_received", "booking_approved", "booking_status", "booking_admin"}
_flag = contextvars.ContextVar("email_quota_flag", default=False)


def limits():
    daily = int(getattr(settings, "EMAIL_DAILY_LIMIT", 100))
    monthly = int(getattr(settings, "EMAIL_MONTHLY_LIMIT", 3000))
    reserve = min(int(getattr(settings, "EMAIL_CRITICAL_RESERVE", 20)), max(0, daily - 1))
    return daily, monthly, reserve


def kind_for(template):
    return "critical" if template in CRITICAL else "bulk"


def _now():
    return datetime.now(dt_tz.utc)


def day_start(now=None):
    now = now or _now()
    return datetime.combine(now.date(), time.min, tzinfo=dt_tz.utc)


def month_start(now=None):
    now = now or _now()
    return datetime(now.year, now.month, 1, tzinfo=dt_tz.utc)


def resets_at(now=None):
    return day_start(now) + timedelta(days=1)


def _keys(now=None):
    now = now or _now()
    return f"mailq:d:{now:%Y%m%d}", f"mailq:m:{now:%Y%m}"


def _db_count(since):
    from hub.models import EmailLog

    return EmailLog.objects.filter(status="sent", created_at__gte=since).count()


def _ensure(key, since, ttl):
    if cache.get(key) is None:
        cache.add(key, _db_count(since), ttl)


def usage(now=None):
    now = now or _now()
    dk, mk = _keys(now)
    _ensure(dk, day_start(now), 60 * 60 * 26)
    _ensure(mk, month_start(now), 60 * 60 * 24 * 32)
    return int(cache.get(dk) or 0), int(cache.get(mk) or 0)


def remaining(kind="bulk", now=None):
    """How many more emails of this kind may go out right now."""
    daily, monthly, reserve = limits()
    today, month = usage(now)
    hold_day = reserve if kind == "bulk" else 0
    hold_month = reserve * 10 if kind == "bulk" else 0
    return max(0, min(daily - hold_day - today, monthly - hold_month - month))


def reserve(n=1, kind="bulk", now=None):
    """Claim n emails. Returns False (and counts nothing) if that would break the daily or monthly limit."""
    if n <= 0:
        return True
    now = now or _now()
    dk, mk = _keys(now)
    usage(now)  # make sure both counters exist
    daily, monthly, res = limits()
    hold_day = res if kind == "bulk" else 0
    hold_month = res * 10 if kind == "bulk" else 0
    try:
        d = cache.incr(dk, n)
        m = cache.incr(mk, n)
    except ValueError:  # counter expired between the check and the increment — rebuild and retry once
        cache.delete_many([dk, mk])
        usage(now)
        d, m = cache.incr(dk, n), cache.incr(mk, n)
    if d > daily - hold_day or m > monthly - hold_month:
        cache.decr(dk, n)
        cache.decr(mk, n)
        return False
    return True


def release(n=1, now=None):
    """Give back a claim when the send itself failed."""
    dk, mk = _keys(now)
    for k in (dk, mk):
        try:
            cache.decr(k, n)
        except ValueError:
            pass


def record(to, subject, template, kind, status):
    from hub.models import EmailLog

    try:
        EmailLog.objects.bulk_create([EmailLog(to=str(t)[:254], subject=str(subject)[:200], template=template[:40], kind=kind, status=status)
                                      for t in to])
    except Exception:  # never break a request because of bookkeeping
        logger.exception("email log failed")


# ── request flag → response header (website shows the popup) ──
def flag():
    _flag.set(True)


def flagged():
    return _flag.get()


def clear():
    _flag.set(False)


def precheck(n, template):
    """Before queuing emails from a request: flag the request if they can't go out today."""
    if remaining(kind_for(template)) < n:
        flag()
        return False
    return True


def summary():
    from hub.models import EmailLog

    daily, monthly, res = limits()
    today, month = usage()
    since = day_start()
    return {
        "today": today, "daily_limit": daily, "month": month, "monthly_limit": monthly, "critical_reserve": res,
        "remaining_today": max(0, min(daily - today, monthly - month)),
        "remaining_bulk_today": remaining("bulk"),
        "blocked_today": EmailLog.objects.filter(status="blocked", created_at__gte=since).count(),
        "failed_today": EmailLog.objects.filter(status="failed", created_at__gte=since).count(),
        "exhausted": today >= daily or month >= monthly,
        "resets_at": resets_at().isoformat(),
        "recent": [{"to": e.to, "subject": e.subject, "template": e.template, "status": e.status, "created_at": e.created_at}
                   for e in EmailLog.objects.order_by("-created_at")[:12]],
    }


class EmailQuotaHeaderMiddleware:
    """Adds `X-Email-Quota: exhausted` when this request wanted to send an email that the quota stopped."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        clear()
        response = self.get_response(request)
        if flagged():
            response["X-Email-Quota"] = "exhausted"
            clear()
        return response
