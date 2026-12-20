"""Admin mailbox on top of Resend Inboxes (https://resend.com/docs/api-reference/inboxes).

Resend stores the mail; we only proxy it to the admin portal. Live updates: Resend calls our webhook
(`/api/webhooks/resend`) on every inbox.* event and we push a tiny "something changed" ping to the
staff-only WebSocket `/api/ws/mail`. The ping never carries mail content — the portal re-fetches over
the authenticated REST API.
"""
import base64
import logging
import uuid

import resend
from django.conf import settings
from rest_framework.exceptions import APIException, ValidationError

logger = logging.getLogger("hub")

GROUP = "mail-staff"
FOLDERS = ("inbox", "sent", "archive", "spam", "trash")
MOVE_FOLDERS = ("inbox", "archive", "spam", "trash")
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024  # all files of one email together


class MailUnavailable(APIException):
    status_code = 503
    default_detail = "Mail isn't set up: add RESEND_API_KEY to the backend .env."


class ResendFailure(APIException):
    status_code = 502
    default_detail = "Resend didn't accept the request. Try again in a moment."


def _ready():
    key = settings.RESEND_API_KEY
    if not key:
        raise MailUnavailable()
    resend.api_key = key


def call(fn, *args, **kwargs):
    """Run one SDK call, turning Resend errors into clean API errors."""
    _ready()
    try:
        return fn(*args, **kwargs)
    except resend.exceptions.ResendError as e:
        code = int(getattr(e, "code", 0) or 0)
        msg = getattr(e, "message", "") or str(e)
        logger.warning("resend mailbox call %s failed (%s): %s", getattr(fn, "__qualname__", fn), code, msg)
        if code in (400, 404, 409, 422):
            raise ValidationError({"detail": msg})
        raise ResendFailure(msg or None)
    except resend.exceptions.NoContentError:
        return {}


def emails_list(value):
    """'a@x.com, b@y.com' or a list → clean list of addresses."""
    if not value:
        return []
    if isinstance(value, str):
        value = value.replace(";", ",").split(",")
    out = [str(v).strip() for v in value if str(v).strip()]
    bad = [v for v in out if "@" not in v or " " in v]
    if bad:
        raise ValidationError({"detail": f"Not an email address: {', '.join(bad)}"})
    return out


def uploaded_attachments(files):
    """Django UploadedFiles → Resend attachment dicts (base64)."""
    out, total = [], 0
    for f in files or []:
        total += f.size
        if total > MAX_ATTACHMENT_BYTES:
            raise ValidationError({"detail": "Attachments are limited to 10 MB per email."})
        out.append({"filename": f.name, "content": base64.b64encode(f.read()).decode("ascii"),
                    "content_type": f.content_type or "application/octet-stream"})
    return out


def body(text, html=None):
    """Plain text from the composer → text + simple HTML (line breaks kept, nothing executable)."""
    from django.utils.html import escape, linebreaks

    text = (text or "").strip()
    return {"text": text, "html": html or linebreaks(escape(text))}


def idem():
    return {"idempotency_key": str(uuid.uuid4())}


# ───────────────────────── real-time ─────────────────────────
def notify(event, inbox_id=None, thread_id=None):
    """Tell every admin with the Mail page open that something changed. Never raises."""
    try:
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer

        layer = get_channel_layer()
        if layer:
            async_to_sync(layer.group_send)(GROUP, {"type": "mail.message", "data": {
                "type": "mail", "event": event, "inbox_id": inbox_id, "thread_id": thread_id}})
    except Exception:  # pragma: no cover - realtime is best-effort; the page also polls
        logger.exception("mail live push failed (%s)", event)
