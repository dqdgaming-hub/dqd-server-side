"""Visitor counting and the public counters on the home page.

* Visitor  = one browser/device (anonymous id kept in localStorage), linked to the account when signed in.
* visits   = sessions (a new one starts after 30 minutes of quiet); page_views = every page opened.
* VisitStat keeps a tiny per-day tally (views, unique visitors, new visitors) for the admin chart.

Public counters (visitors, bookings, happy customers) are real numbers from the database plus the optional
"before the website" starting numbers the admin can set in Settings. Nothing is invented.
"""
from datetime import timedelta

from django.core.cache import cache
from django.db.models import Count, F, Q, Sum
from django.utils import timezone

SESSION_GAP = timedelta(minutes=30)
ONLINE_WINDOW = timedelta(minutes=5)
STATS_KEY = "pub:stats"
STATS_TTL = 120


def record(created, prev_seen):
    """Add one page view to today's tally (and one unique visitor if this browser is new today)."""
    from hub.models import VisitStat

    today = timezone.localdate()
    stat, _ = VisitStat.objects.get_or_create(date=today)
    first_today = created or (prev_seen is not None and timezone.localtime(prev_seen).date() != today)
    VisitStat.objects.filter(pk=stat.pk).update(
        views=F("views") + 1, visitors=F("visitors") + (1 if first_today else 0), new_visitors=F("new_visitors") + (1 if created else 0))


def email_of(v):
    """Best email we know for a visitor: their account, the Google email they shared, or a WhatsApp request."""
    if v.user_id and v.user and v.user.email:
        return v.user.email
    if v.browser_email:
        return v.browser_email
    lead = next((x for x in getattr(v, "_prefetched_leads", []) if x.email), None)
    return lead.email if lead else ""


def happy_customers():
    """Distinct customers (accounts + guest mobiles) with at least one completed booking."""
    from hub.models import Booking

    done = Booking.objects.filter(status=Booking.Status.COMPLETED)
    users = done.exclude(user=None).values("user").distinct().count()
    guests = done.filter(user=None).exclude(guest_phone="").values("guest_phone").distinct().count()
    return users + guests


def public_stats():
    from hub.models import Booking, SiteSetting, Visitor

    data = cache.get(STATS_KEY)
    if data is None:
        st = SiteSetting.get()
        data = {
            "show": st.show_stats,
            "visitors": Visitor.objects.count() + st.stats_base_visitors,
            "bookings": Booking.objects.exclude(status__in=[Booking.Status.REJECTED, Booking.Status.CANCELLED]).count() + st.stats_base_bookings,
            "happy_customers": happy_customers() + st.stats_base_customers,
        }
        cache.set(STATS_KEY, data, STATS_TTL)
    return data


def forget_stats():
    cache.delete(STATS_KEY)


def admin_summary(days=14):
    from hub.models import Visitor, VisitStat

    now = timezone.now()
    today = timezone.localdate()
    qs = Visitor.objects.all()
    tally = {s.date: s for s in VisitStat.objects.filter(date__gte=today - timedelta(days=days - 1))}
    daily = []
    for i in range(days - 1, -1, -1):
        d = today - timedelta(days=i)
        s = tally.get(d)
        daily.append({"date": d.isoformat(), "views": s.views if s else 0, "visitors": s.visitors if s else 0, "new": s.new_visitors if s else 0})
    t = tally.get(today)
    return {
        "summary": {
            "total": qs.count(),
            "today": t.visitors if t else 0,
            "new_today": t.new_visitors if t else 0,
            "views_today": t.views if t else 0,
            "week": qs.filter(updated_at__gte=now - timedelta(days=7)).count(),
            "online": qs.filter(updated_at__gte=now - ONLINE_WINDOW).count(),
            "signed_in": qs.exclude(user=None).count(),
            "with_email": qs.filter(Q(user__isnull=False, user__email__gt="") | Q(browser_email__gt="")).count(),
            "returning": qs.filter(visits__gt=1).count(),
            "page_views": qs.aggregate(n=Sum("page_views"))["n"] or 0,
        },
        "daily": daily,
        "devices": list(qs.exclude(device_type="").values("device_type").annotate(n=Count("id")).order_by("-n")),
        "public": public_stats(),
    }
