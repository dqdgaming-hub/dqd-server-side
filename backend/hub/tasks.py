"""Celery tasks: everything slow or scheduled runs here, off the request thread.

Workers:   celery -A config worker -l info
Scheduler: celery -A config beat -l info   (schedule in settings.CELERY_BEAT_SCHEDULE)
"""
import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger("hub")

RETRY = {"autoretry_for": (Exception,), "retry_backoff": 30, "retry_kwargs": {"max_retries": 3}}


# ───────────── email ─────────────
@shared_task(**RETRY)
def send_email_task(template, to, subject, context=None):
    from hub.services import emails

    emails.send(template, to, subject, context or {}, fail_silently=False)


# ───────────── booking lifecycle ─────────────
@shared_task(**RETRY)
def booking_created_task(booking_id):
    from hub.services import notify

    notify.send_created(booking_id)


@shared_task(**RETRY)
def booking_approved_task(booking_id):
    from hub.services import notify

    notify.send_approved(booking_id)


@shared_task(**RETRY)
def booking_status_task(booking_id, text):
    from hub.services import notify

    notify.send_status(booking_id, text)


# ───────────── scheduled jobs (celery beat) ─────────────
@shared_task
def monthly_backup_task(force=False):
    from hub.services.scheduler import run_monthly_backup

    rec = run_monthly_backup(force=force)
    return rec.status if rec else "skipped"


@shared_task
def birthday_wishes_task():
    from hub.services.birthdays import run_birthday_wishes

    return run_birthday_wishes()


@shared_task
def season_check_task():
    """Daily: work out today's festive season, log transitions and tell super admins when its effects start or end.
    Days with still decorations only (Christmas from 1 Dec, the rest of Ramadan) count as "no season" here."""
    from hub.models import SiteSetting, User
    from hub.services import emails, seasons
    from hub.services.logs import log

    st = SiteSetting.get()
    cur = seasons.current(st)
    if cur and cur["phase"] != "live":
        cur = None
    key = cur["key"] if cur else ""
    festival_greetings_today_task.delay()  # on a festival day: greet the team, then recent players
    if key == st.active_season:
        return key or "none"
    previous = st.active_season
    st.active_season = key
    st.save(update_fields=["active_season"])
    log(None, "season_started" if key else "season_ended", "settings", key or previous, previous=previous, mode=st.season_mode)
    to = list(User.objects.filter(role="super_admin", status="active").exclude(email=None).values_list("email", flat=True))
    if to:
        name = cur["name"] if cur else seasons.SEASONS.get(previous, {}).get("name", "Season")
        emails.send("season", to, f"Season mode: {name} {'is live' if cur else 'has ended'}",
                    {"season": cur, "ended": not cur, "name": name, "date": timezone.localdate(), "lead_days": seasons.LEAD_DAYS})
    return key or "none"


@shared_task
def festival_check_task():
    """1 Jan and 1 Jun: compare the built-in festival dates with Calendarific (this year and next)."""
    from hub.services import festival_check

    return festival_check.run()


@shared_task
def cleanup_task():
    from datetime import timedelta as _td

    from hub.models import EmailLog

    EmailLog.objects.filter(created_at__lt=timezone.now() - _td(days=90)).delete()
    return _cleanup()


def _cleanup():
    """Weekly housekeeping: expired OTPs and old anonymous visitor rows."""
    from datetime import timedelta

    from hub.models import OTP, ActivityLog, Visitor

    now = timezone.now()
    otps = OTP.objects.filter(expires_at__lt=now - timedelta(days=1)).delete()[0]
    visitors = Visitor.objects.filter(user=None, updated_at__lt=now - timedelta(days=365)).delete()[0]
    # Page views are high-volume; keep 90 days of them. Every other activity log is kept.
    page_views = ActivityLog.objects.filter(action="page_view", created_at__lt=now - timedelta(days=90)).delete()[0]
    # Aggregate view counters (no personal data): ~13 months. Resolved crash reports: 90 days.
    from hub.models import ErrorReport
    from hub.services import viewcounts

    view_days = viewcounts.prune()
    crashes = ErrorReport.objects.filter(resolved=True, last_seen_at__lt=now - timedelta(days=90)).delete()[0]
    return {"otps": otps, "visitors": visitors, "page_views": page_views, "view_days": view_days, "crash_reports": crashes}



@shared_task(ignore_result=True)
def live_sync_task():
    from hub.services import live

    return len(live.sync_from_bookings())


@shared_task(ignore_result=True)
def auto_complete_task():
    from hub.services import loyalty

    return loyalty.auto_complete()



@shared_task(**RETRY)
def broadcast_emails_task(broadcast_uid):
    from hub.services import broadcasts

    return broadcasts.send_emails(broadcast_uid)


@shared_task
def festival_greetings_today_task():
    """12:05 AM (with the season check) and again at 10:05 AM as a catch-up: send the greetings for every festival
    whose day is today. Idempotent — anyone already greeted is skipped, so the second run only sends what was missed
    (server restarting at midnight, email limit reached…)."""
    from hub.services import seasons

    year = timezone.localdate().year
    return {key: season_greetings_task(key, year) for key in seasons.festivals_on()}


@shared_task
def season_greetings_task(season, year=None):
    from hub.services import festival_mail

    return festival_mail.send_season_greetings(season, year)


@shared_task(ignore_result=True)
def resume_broadcasts_task():
    from hub.services import broadcasts

    return broadcasts.resume_paused()
