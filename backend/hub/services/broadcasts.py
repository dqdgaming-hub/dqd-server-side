"""Messages from the team to players: in-app notifications and/or email, with an optional document.

Admins pick everyone, a filtered group or hand-picked players; write a subject and a note; attach a file if needed.
In-app notifications are created at once; emails go out in the background (Celery) through Resend, one personal email
per player so nobody sees anyone else's address.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

logger = logging.getLogger("hub")

CHANNELS = ("in_app", "email")
MAX_ATTACHMENT = 10 * 1024 * 1024
ALLOWED_EXT = {"pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "png", "jpg", "jpeg", "webp", "zip"}


def _int(v, name):
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise ValidationError({name: "Enter a whole number."})
    if n < 0:
        raise ValidationError({name: "Use 0 or more."})
    return n


def audience_qs(spec):
    """spec = {"scope": "all" | "filtered" | "selected", "users": [ids], "filters": {...}} → players queryset."""
    from hub.models import Booking, User

    spec = spec or {}
    qs = User.objects.filter(role=User.Role.USER, status=User.Status.ACTIVE)
    scope = spec.get("scope") or "all"
    if scope == "selected":
        ids = [str(x) for x in (spec.get("users") or [])][:5000]
        if not ids:
            raise ValidationError({"users": "Pick at least one player."})
        return qs.filter(pk__in=ids)
    if scope != "filtered":
        return qs
    f = spec.get("filters") or {}
    now = timezone.now()
    live = [Booking.Status.APPROVED, Booking.Status.CHECKED_IN, Booking.Status.COMPLETED]
    if f.get("booked_within_days"):
        d = _int(f["booked_within_days"], "booked_within_days")
        qs = qs.filter(bookings__status__in=live, bookings__start_at__gte=now - timedelta(days=d))
    if f.get("completed_within_days"):
        d = _int(f["completed_within_days"], "completed_within_days")
        qs = qs.filter(bookings__status=Booking.Status.COMPLETED, bookings__end_at__gte=now - timedelta(days=d))
    if f.get("inactive_days"):  # win-back: no booking for N days
        d = _int(f["inactive_days"], "inactive_days")
        qs = qs.exclude(bookings__start_at__gte=now - timedelta(days=d))
    if f.get("min_points"):
        qs = qs.filter(loyalty_points__gte=_int(f["min_points"], "min_points"))
    if f.get("birthday_month"):
        qs = qs.filter(dob__month=timezone.localdate().month)
    if f.get("joined_within_days"):
        qs = qs.filter(created_at__gte=now - timedelta(days=_int(f["joined_within_days"], "joined_within_days")))
    if f.get("verified_only"):
        qs = qs.filter(is_verified=True)
    q = (f.get("q") or "").strip()
    if q:
        qs = qs.filter(Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(email__icontains=q) | Q(phone__icontains=q))
    return qs.distinct()


def with_email(qs):
    return qs.exclude(email__isnull=True).exclude(email="")


def preview(spec):
    qs = audience_qs(spec)
    return {"count": qs.count(), "with_email": with_email(qs).count(),
            "sample": [u.full_name or u.email for u in qs.order_by("first_name")[:6]]}


def check_attachment(upload):
    if not upload:
        return None
    ext = (upload.name.rsplit(".", 1)[-1] if "." in upload.name else "").lower()
    if ext not in ALLOWED_EXT:
        raise ValidationError({"attachment": "Attach a PDF, Word, Excel, PowerPoint, text, CSV, image or ZIP file."})
    if upload.size > MAX_ATTACHMENT:
        raise ValidationError({"attachment": "Keep the attachment under 10 MB."})
    return upload


def deliver_to(users, *, subject, message, channels=CHANNELS, link="", attachment=None, by=None, template="broadcast",
               context=None, source="admin", audience=None):
    """Create the broadcast + in-app notifications now; queue the emails after commit."""
    from hub.models import Broadcast, Notification

    channels = [c for c in channels if c in CHANNELS] or list(CHANNELS)
    users = list(users)
    with transaction.atomic():
        b = Broadcast.objects.create(subject=subject[:150], message=message, channels=channels, audience=audience or {},
                                     attachment=attachment, recipients=len(users), source=source, created_by=by,
                                     template=template, context=context or {}, link=link[:255],
                                     recipient_ids=[str(u.pk) for u in users], status="sending" if "email" in channels else "sent")
        if "in_app" in channels:
            Notification.objects.bulk_create([Notification(user=u, broadcast=b, title=b.subject, body=message, link=b.link) for u in users],
                                             batch_size=500)
        if "email" not in channels:
            b.sent_at = timezone.now()
            b.save(update_fields=["sent_at"])
        else:
            from hub.services import mail_quota
            from hub.tasks import broadcast_emails_task

            if mail_quota.remaining("bulk") <= 0:
                mail_quota.flag()  # website popup: emails can't go out now — they'll start tomorrow
            transaction.on_commit(lambda: broadcast_emails_task.delay(str(b.uid)))
    return b


def send_emails(broadcast_uid):
    """Background job: one branded email per recipient (Resend), with the attachment if there is one."""
    from hub.models import Broadcast, User
    from hub.services import emails
    from hub.services.files import read_file

    from hub.services import mail_quota

    b = Broadcast.objects.select_related("attachment").get(uid=broadcast_uid)
    if b.status == "sent":
        return 0
    if b.status == "failed":  # an admin pressed "Retry emails": only people who didn't get it yet are emailed
        b.status = "sending"
        b.save(update_fields=["status"])
    files = []
    if b.attachment_id:
        files = [(b.attachment.name, read_file(b.attachment), b.attachment.content_type or "application/octet-stream")]
    done = set(b.emailed_ids or [])
    pending = [u for u in with_email(User.objects.filter(pk__in=b.recipient_ids)) if str(u.pk) not in done]
    sent = failed = 0
    paused = False
    for u in pending:
        if mail_quota.remaining("bulk") <= 0:  # today's allowance is used up — continue tomorrow
            paused = True
            break
        ctx = {"name": emails.friendly_name(u), "subject": b.subject, "message": b.message, "link": b.link,
               "has_attachment": bool(files), **(b.context or {})}
        if emails.send(b.template or "broadcast", u.email, b.subject, ctx, attachments=files or None):
            sent += 1
            done.add(str(u.pk))
        else:
            failed += 1
    b.emailed_ids = sorted(done)
    b.emailed = len(done)
    if paused:
        b.status = "paused"
        b.save(update_fields=["emailed_ids", "emailed", "status"])
        # resume_paused() (every 30 min) continues once the daily limit resets — no duplicates, thanks to emailed_ids
        logger.info("broadcast %s paused at the email limit (%s/%s) — resumes after %s", b.uid, b.emailed, b.recipients, mail_quota.resets_at())
    else:
        # Any email Resend refused leaves the broadcast "failed" so the admin sees it and can retry.
        b.status = "failed" if failed else "sent"
        b.sent_at = timezone.now()
        b.save(update_fields=["emailed_ids", "emailed", "status", "sent_at"])
        log = logger.warning if failed else logger.info
        log("broadcast %s emailed %s/%s (%s failed)", b.uid, b.emailed, b.recipients, failed)
    return sent


def retry(b):
    """Queue the emails again for a failed broadcast (recipients already emailed are skipped)."""
    from hub.tasks import broadcast_emails_task

    if b.status != "failed":
        raise ValidationError({"detail": "Only failed broadcasts can be retried."})
    broadcast_emails_task.delay(str(b.uid))


def row(b):
    return {
        "id": str(b.uid), "subject": b.subject, "message": b.message, "channels": b.channels, "audience": b.audience,
        "recipients": b.recipients, "emailed": b.emailed, "status": b.status, "source": b.source,
        "with_email": len(b.recipient_ids or []) and with_email(_users(b)).count() if "email" in (b.channels or []) else None,
        "read": b.items.exclude(read_at=None).count() if "in_app" in (b.channels or []) else None,
        "attachment": {"name": b.attachment.name, "size": b.attachment.size} if b.attachment_id else None,
        "created_by": b.created_by.full_name if b.created_by else ("Festival greetings" if b.source == "season" else None),
        "created_at": b.created_at, "sent_at": b.sent_at,
    }


def _users(b):
    from hub.models import User

    return User.objects.filter(pk__in=b.recipient_ids or [])


def site_link(path=""):
    return f"{settings.FRONTEND_URL}{path}"


def resume_paused():
    """Continue broadcasts that stopped at the email limit, once there is allowance again."""
    from hub.models import Broadcast
    from hub.services import mail_quota

    resumed = 0
    for uid in Broadcast.objects.filter(status="paused").order_by("created_at").values_list("uid", flat=True):
        if mail_quota.remaining("bulk") <= 0:
            break
        send_emails(str(uid))
        resumed += 1
    return resumed
