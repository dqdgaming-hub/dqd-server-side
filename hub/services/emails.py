"""Branded HTML email sending. Logo is embedded inline (CID) so it shows in every client."""
import logging
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.html import strip_tags

from hub.models import User

logger = logging.getLogger("hub")
LOGO = Path(__file__).resolve().parent.parent / "static" / "brand" / "logo.png"


class BrandedEmail(EmailMultiAlternatives):
    """Puts the logo (cid:dqdlogo) and any extra inline images inside the HTML part as multipart/related."""

    def __init__(self, *args, inline=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.inline = inline or []  # [(cid, bytes, mimetype, filename)]

    def related_parts(self):
        """Inline images as (cid, bytes, mimetype, filename) — used by the Resend API backend."""
        parts = [("dqdlogo", LOGO.read_bytes(), "image/png", "logo.png")] if LOGO.exists() else []
        return parts + [(cid, data, mime or "image/jpeg", filename) for cid, data, mime, filename in self.inline]

    def _add_bodies(self, msg):
        msg = super()._add_bodies(msg)
        for part in msg.walk():
            if part.get_content_type() == "text/html":
                if LOGO.exists():
                    part.add_related(LOGO.read_bytes(), "image", "png", cid="<dqdlogo>", filename="logo.png")
                for cid, data, mime, filename in self.inline:
                    main, _, sub = (mime or "image/jpeg").partition("/")
                    part.add_related(data, main, sub or "jpeg", cid=f"<{cid}>", filename=filename)
                break
        return msg


def admin_recipients():
    if settings.ADMIN_NOTIFY_EMAILS:
        return settings.ADMIN_NOTIFY_EMAILS
    return list(
        User.objects.filter(role__in=["admin", "super_admin"], status="active", email__isnull=False)
        .exclude(email="").values_list("email", flat=True)
    )


def send(template, to, subject, context=None, attachments=None, fail_silently=True, inline=None):
    """attachments: list of (filename, bytes, mimetype); inline: list of (cid, bytes, mimetype, filename).
    Returns False without sending when the daily / monthly email limit is reached (see services.mail_quota)."""
    from hub.services import mail_quota

    to = [t for t in (to if isinstance(to, (list, tuple)) else [to]) if t]
    if not to:
        return False
    kind = mail_quota.kind_for(template)
    if not mail_quota.reserve(len(to), kind):
        mail_quota.record(to, subject, template, kind, "blocked")
        mail_quota.flag()
        logger.warning("email limit reached — not sent: %s (%s)", subject, template)
        return False
    ctx = {
        "venue": settings.VENUE_NAME, "venue_phone": settings.VENUE_PHONE, "venue_address": settings.VENUE_ADDRESS,
        "site": settings.FRONTEND_URL, "year": timezone.now().year, "subject": subject,
        "whatsapp": f"https://wa.me/{settings.WHATSAPP_NUMBER}",
        **(context or {}),
    }
    html = render_to_string(f"emails/{template}.html", ctx)
    msg = BrandedEmail(subject, strip_tags(html), settings.DEFAULT_FROM_EMAIL, to, inline=inline)
    msg.attach_alternative(html, "text/html")
    for name, data, mime in attachments or []:
        msg.attach(name, data, mime)
    try:
        msg.send()
    except Exception:
        mail_quota.release(len(to))
        mail_quota.record(to, subject, template, kind, "failed")
        logger.exception("email send failed: %s", subject)
        if not fail_silently:
            raise
        return False
    mail_quota.record(to, subject, template, kind, "sent")
    return True


def booking_context(b):
    start = timezone.localtime(b.start_at)
    end = timezone.localtime(b.end_at)
    return {
        "b": b,
        "kind_label": b.get_kind_display(),
        "date": f"{start:%A, %d %B %Y}",
        "time": f"{start:%I:%M %p} – {end:%I:%M %p}",
        "players_list": list(b.player_list.all()),
        "manage_url": f"{settings.FRONTEND_URL}/admin/bookings?focus={b.code}",
        "my_url": f"{settings.FRONTEND_URL}/dashboard/bookings",
    }


def send_async(template, to, subject, context=None):
    """Queue a branded email on Celery (context must be JSON-serialisable)."""
    from django.db import transaction

    from hub.services import mail_quota
    from hub.tasks import send_email_task

    recipients = [t for t in (to if isinstance(to, (list, tuple)) else [to]) if t]
    if not mail_quota.precheck(len(recipients), template):  # limit reached: tell the website, don't queue a doomed job
        mail_quota.record(recipients, subject, template, mail_quota.kind_for(template), "blocked")
        return False
    transaction.on_commit(lambda: send_email_task.delay(template, to, subject, context or {}))
    return True
