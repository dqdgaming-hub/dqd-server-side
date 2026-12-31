"""Visitor counting and the public counters on the home page.

* Visitor  = one browser/device (anonymous id kept in localStorage), linked to the account when signed in.
* visits   = sessions (a new one starts after 30 minutes of quiet); page_views = every page opened.
* VisitStat keeps a tiny per-day tally (views, unique visitors, new visitors) for the admin chart.
* Page views arrive in batches (hub/express.py collects them for two seconds), or one by one from signed-in people.

Public counters (visitors, bookings, happy customers) are real numbers from the database plus the optional
"before the website" starting numbers the admin can set in Settings. Nothing is invented.
"""
import logging
from collections import Counter
from datetime import timedelta

from django.core.cache import cache
from django.db import connection, transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone

from hub.services.net import device_of

logger = logging.getLogger("hub")

SESSION_GAP = timedelta(minutes=30)
ONLINE_WINDOW = timedelta(minutes=5)
STATS_KEY = "pub:stats"
STATS_TTL = 120


def touch(vid, ip, user_agent, data=None, user=None, view=True):
    """Save what we know about this browser. view=True counts a page view (and a new session after 30 quiet minutes).
    Returns (visitor or None, first time ever, first time today)."""
    from hub.models import Visitor

    vid, data = str(vid or "")[:64], data or {}
    if not vid:
        return None, False, False
    info = device_of(user_agent)
    ref = str(data.get("referrer") or "")[:255]
    if not ref.startswith(("http://", "https://")):
        ref = ""
    v, new = Visitor.objects.get_or_create(
        visitor_id=vid, defaults={"ip": ip, **info, "first_path": str(data.get("last_path") or "")[:255], "referrer": ref})
    first_today = new or timezone.localtime(v.updated_at).date() != timezone.localdate()
    if not new and view:
        if timezone.now() - v.updated_at > SESSION_GAP:
            v.visits += 1
        v.page_views += 1
    v.referrer = v.referrer or ref
    v.ip = ip
    for k, val in info.items():
        setattr(v, k, val)
    for k in ("screen", "language", "timezone", "last_path"):
        if data.get(k):
            setattr(v, k, str(data[k])[: Visitor._meta.get_field(k).max_length])
    if "@" in str(data.get("browser_email") or ""):
        v.browser_email = str(data["browser_email"])[:254]
    if user:
        v.user = user
    v.save()
    return v, new, first_today


def save(views):
    """Write page views: visitor rows, today's tallies and the activity log, all in one transaction however many there are.
    Each view is (ip, user agent, what the browser sent, signed-in user or None)."""
    from hub.models import ActivityLog, VisitStat
    from hub.services import viewcounts

    tally, pages, lines = Counter(), Counter(), []
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SET LOCAL synchronous_commit TO OFF")  # only counters and log lines: don't wait for the disk
        # Always in the same order, so that two batches can't block each other.
        for ip, user_agent, data, user in sorted(views, key=lambda v: str(v[2].get("visitor_id") or "")):
            path = str(data.get("last_path") or "")[:200] or "/"
            meta = {}
            # A visitor id exists only after the visitor accepted tracking on the cookie banner.
            v, new, first_today = touch(data.get("visitor_id"), ip, user_agent, data, user)
            if v:
                meta["visitor_id"] = v.visitor_id
                tally.update(views=1, visitors=int(first_today), new_visitors=int(new))
                page = viewcounts.normalize_path(path)
                if page:
                    pages[page] += 1
            if data.get("referrer"):
                meta["referrer"] = str(data["referrer"])[:200]
            if v and v.page_views <= 1:
                meta["first_visit"] = True
            lines.append(ActivityLog(
                actor=user, actor_label=(f"{user.full_name} ({user.role})" if user else "Visitor")[:200], action="page_view",
                category="visit", target=path, meta=meta, ip=ip, user_agent=user_agent[:300]))
        if tally:
            today, add = timezone.localdate(), {k: F(k) + n for k, n in tally.items()}
            if not VisitStat.objects.filter(date=today).update(**add):  # the first view of the day
                VisitStat.objects.get_or_create(date=today)
                VisitStat.objects.filter(date=today).update(**add)
        for page, n in sorted(pages.items()):
            viewcounts.bump("page", page, n)
        ActivityLog.objects.bulk_create(lines)


def save_collected(views, opened):
    """What the express lane collected in the last seconds: page views and opened games / events ((kind, id, visitor id)).
    Something odd in one of them must not cost the others, so after an error they are saved one at a time."""
    from hub.services import viewcounts

    try:
        if views:
            save(views)
    except Exception:
        if len(views) == 1:
            logger.exception("page view not counted")
        else:
            for v in views:
                save_collected([v], [])
    for item in opened:
        try:
            viewcounts.count_item(*item)
        except Exception:
            logger.exception("opened game or event not counted")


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
