"""Booking lifecycle side-effects: emails (queued to Celery after commit), tickets, loyalty."""
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from hub.models import Booking, LoyaltyTransaction
from hub.services import emails
from hub.services.tickets import ticket_pdf


def _reload(booking_id):
    return Booking.objects.select_related("user", "game", "event", "combo", "screen").prefetch_related("player_list").get(pk=booking_id)


# ───────── work done inside Celery workers ─────────
def send_created(booking_id):
    b = _reload(booking_id)
    ctx = emails.booking_context(b)
    emails.send("booking_admin", emails.admin_recipients(), f"New booking {b.code} · {b.item_title}", ctx, fail_silently=False)
    if b.customer_email:
        emails.send("booking_received", b.customer_email, f"Booking received · {b.code}", ctx, fail_silently=False)


def send_approved(booking_id):
    b = _reload(booking_id)
    if b.customer_email:
        emails.send("booking_approved", b.customer_email, f"Your ticket · {b.item_title} · {b.code}", emails.booking_context(b),
                    attachments=[(f"DQD-ticket-{b.code}.pdf", ticket_pdf(b), "application/pdf")], fail_silently=False)


def send_status(booking_id, text):
    b = _reload(booking_id)
    if b.customer_email:
        emails.send("booking_status", b.customer_email, f"Booking {text} · {b.code}",
                    {**emails.booking_context(b), "status_text": text}, fail_silently=False)


# ───────── called from views: enqueue after the DB commit ─────────
def _queue(task, *args):
    from hub.services import mail_quota

    mail_quota.precheck(1, "booking_received")  # flags the request (popup) when even critical mail is out
    transaction.on_commit(lambda: task.delay(*args))


def booking_created(b):
    from hub.tasks import booking_created_task

    _queue(booking_created_task, str(b.id))


def booking_approved(b):
    from hub.tasks import booking_approved_task

    _queue(booking_approved_task, str(b.id))


def booking_status(b, text):
    from hub.tasks import booking_status_task

    _queue(booking_status_task, str(b.id), text)


def award_points(b, actor=None):
    """Kept for callers: points are earned per game/combo settings (see services.loyalty)."""
    from hub.services import loyalty

    return loyalty.award(b, actor)


def check_in(b, actor):
    b.status = Booking.Status.CHECKED_IN
    b.checked_in_at = timezone.now()
    b.save(update_fields=["status", "checked_in_at"])
