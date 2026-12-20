"""Admin → Mail: read, reply, forward, compose and organise the Resend inboxes, plus the Resend webhook."""
import json
import logging

import resend
from django.conf import settings
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from hub.permissions import feature
from hub.services import mailbox as mb
from hub.services.logs import log

logger = logging.getLogger("hub")
Mail = feature("mail")
R = resend.Inboxes


def _data(request):
    """JSON or multipart (when files are attached) → plain dict + list of files."""
    d = request.data
    if hasattr(d, "getlist"):
        out = {k: d.get(k) for k in d.keys() if k != "files"}
        for k in ("to", "cc", "bcc", "labels"):
            if k in d and len(d.getlist(k)) > 1:
                out[k] = d.getlist(k)
        return out, request.FILES.getlist("files")
    return dict(d or {}), []


# ───────────────────────── inboxes ─────────────────────────
@api_view(["GET", "POST"])
@permission_classes([Mail])
def inboxes(request):
    if request.method == "GET":
        return Response(mb.call(R.list).get("data", []))
    if not request.user.is_super_admin:
        raise ValidationError({"detail": "Only the super admin can add inboxes."})
    d, _ = _data(request)
    address = (d.get("email_address") or "").strip().lower()
    if "@" not in address:
        raise ValidationError({"detail": "Enter the inbox address, e.g. support@dqdgaming.com."})
    params = {"email_address": address, "name": (d.get("name") or "").strip() or address}
    if d.get("from_name"):
        params["from_name"] = d["from_name"].strip()
    inbox = mb.call(R.create, params)
    log(request, "mail inbox created", "settings", address)
    mb.notify("inbox.created", inbox.get("id"))
    return Response(inbox, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([Mail])
def inbox_detail(request, inbox_id):
    if request.method == "GET":
        return Response(mb.call(R.get, inbox_id))
    if not request.user.is_super_admin:
        raise ValidationError({"detail": "Only the super admin can change inboxes."})
    if request.method == "DELETE":
        mb.call(R.remove, inbox_id)
        log(request, "mail inbox deleted", "settings", inbox_id, level="warning")
        mb.notify("inbox.deleted", inbox_id)
        return Response(status=204)
    d, _ = _data(request)
    params = {"id": inbox_id, **{k: d[k] for k in ("name", "from_name") if k in d}}
    inbox = mb.call(R.update, params)
    mb.notify("inbox.updated", inbox_id)
    return Response(inbox)


# ───────────────────────── labels ─────────────────────────
@api_view(["GET", "POST"])
@permission_classes([Mail])
def labels(request, inbox_id):
    if request.method == "GET":
        return Response(mb.call(R.Labels.list, inbox_id).get("data", []))
    d, _ = _data(request)
    name = (d.get("name") or "").strip()
    if not name:
        raise ValidationError({"detail": "Give the label a name."})
    label = mb.call(R.Labels.create, {"inbox_id": inbox_id, "name": name[:40], "color": d.get("color") or "#6366F1"})
    mb.notify("labels.updated", inbox_id)
    return Response(label, status=201)


@api_view(["PATCH", "DELETE"])
@permission_classes([Mail])
def label_detail(request, inbox_id, label_id):
    if request.method == "DELETE":
        mb.call(R.Labels.remove, inbox_id, label_id)
    else:
        d, _ = _data(request)
        mb.call(R.Labels.update, {"inbox_id": inbox_id, "id": label_id, **{k: d[k] for k in ("name", "color") if k in d}})
    mb.notify("labels.updated", inbox_id)
    return Response(status=204)


# ───────────────────────── threads ─────────────────────────
@api_view(["GET"])
@permission_classes([Mail])
def threads(request, inbox_id):
    q = request.query_params
    folder = q.get("folder") or "inbox"
    if folder not in mb.FOLDERS:
        raise ValidationError({"detail": "Unknown folder."})
    params = {"folders": [folder], "limit": min(max(int(q.get("limit") or 30), 1), 100)}
    if q.get("after"):
        params["after"] = q["after"]
    if q.get("label"):
        params["labels"] = [q["label"]]
    if q.get("unread") == "1":
        params["read"] = False
    if (q.get("q") or "").strip():
        res = mb.call(R.Threads.search, inbox_id, {**params, "query": q["q"].strip()})
    else:
        res = mb.call(R.Threads.list, inbox_id, params)
    return Response({"results": res.get("data", []), "has_more": bool(res.get("has_more"))})


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([Mail])
def thread_detail(request, inbox_id, thread_id):
    if request.method == "GET":
        summary = mb.call(R.Threads.get, inbox_id, thread_id)
        emails = mb.call(R.Threads.Emails.list, inbox_id, thread_id, {"limit": 100}).get("data", [])
        if not summary.get("read"):  # opening a thread marks it read, like any mail client
            mb.call(R.Threads.update, {"inbox_id": inbox_id, "id": thread_id, "read": True})
            summary["read"] = True
            mb.notify("thread.read", inbox_id, thread_id)
        return Response({**summary, "emails": emails})
    if request.method == "DELETE":  # permanent; the UI moves to Trash first
        mb.call(R.Threads.remove, inbox_id, thread_id)
        log(request, "mail thread deleted", "system", thread_id, level="warning")
        mb.notify("thread.deleted", inbox_id, thread_id)
        return Response(status=204)
    d, _ = _data(request)
    params = {"inbox_id": inbox_id, "id": thread_id}
    if "read" in d:
        params["read"] = d["read"] in (True, "true", "1", 1)
    if d.get("folder"):
        if d["folder"] not in mb.MOVE_FOLDERS:
            raise ValidationError({"detail": "Unknown folder."})
        params["folder"] = d["folder"]
    out = mb.call(R.Threads.update, params)
    if "labels" in d:
        ids = d["labels"] if isinstance(d["labels"], list) else [x for x in str(d["labels"]).split(",") if x]
        out["labels"] = mb.call(R.Threads.Labels.set, {"inbox_id": inbox_id, "thread_id": thread_id, "labels": ids}).get("data", [])
    mb.notify("thread.updated", inbox_id, thread_id)
    return Response(out)


# ───────────────────────── sending ─────────────────────────
@api_view(["POST"])
@permission_classes([Mail])
@parser_classes([JSONParser, MultiPartParser, FormParser])
def reply(request, inbox_id, thread_id, email_id):
    d, files = _data(request)
    if not (d.get("text") or "").strip():
        raise ValidationError({"detail": "Write a message first."})
    params = {"inbox_id": inbox_id, "thread_id": thread_id, "email_id": email_id, **mb.body(d.get("text")),
              "reply_all": d.get("reply_all") in (True, "true", "1")}
    for k in ("cc", "bcc"):
        if d.get(k):
            params[k] = mb.emails_list(d[k])
    if files:
        params["attachments"] = mb.uploaded_attachments(files)
    out = mb.call(R.Threads.Emails.reply, params, mb.idem())
    log(request, "mail reply sent", "system", thread_id)
    mb.notify("email.sent", inbox_id, thread_id)
    return Response(out, status=201)


@api_view(["POST"])
@permission_classes([Mail])
@parser_classes([JSONParser, MultiPartParser, FormParser])
def forward(request, inbox_id, thread_id, email_id):
    d, files = _data(request)
    to = mb.emails_list(d.get("to"))
    if not to:
        raise ValidationError({"detail": "Who should get it? Add at least one address."})
    params = {"inbox_id": inbox_id, "thread_id": thread_id, "email_id": email_id, "to": to}
    if (d.get("text") or "").strip():
        params.update(mb.body(d["text"]))
    for k in ("cc", "bcc"):
        if d.get(k):
            params[k] = mb.emails_list(d[k])
    if files:
        params["attachments"] = mb.uploaded_attachments(files)
    out = mb.call(R.Threads.Emails.forward, params, mb.idem())
    log(request, "mail forwarded", "system", f"{thread_id} → {', '.join(to)}")
    mb.notify("email.sent", inbox_id, thread_id)
    return Response(out, status=201)


@api_view(["POST"])
@permission_classes([Mail])
@parser_classes([JSONParser, MultiPartParser, FormParser])
def compose(request, inbox_id):
    """New email from an inbox: Resend creates it as a draft, then sends it (so it lands in Sent)."""
    d, files = _data(request)
    to = mb.emails_list(d.get("to"))
    if not to:
        raise ValidationError({"detail": "Add at least one recipient."})
    subject = (d.get("subject") or "").strip()
    if not subject:
        raise ValidationError({"detail": "Add a subject."})
    if not (d.get("text") or "").strip():
        raise ValidationError({"detail": "Write a message first."})
    params = {"inbox_id": inbox_id, "to": to, "subject": subject[:300], **mb.body(d.get("text"))}
    for k in ("cc", "bcc"):
        if d.get(k):
            params[k] = mb.emails_list(d[k])
    if files:
        params["attachments"] = mb.uploaded_attachments(files)
    draft = mb.call(R.Drafts.create, params, mb.idem())
    out = mb.call(R.Drafts.send, inbox_id, draft["id"])
    log(request, "mail sent", "system", f"{subject} → {', '.join(to)}")
    mb.notify("email.sent", inbox_id, out.get("thread_id") if isinstance(out, dict) else None)
    return Response(out, status=201)


# ───────────────────────── webhook (Resend → us) ─────────────────────────
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([])
@parser_classes([])  # keep the raw body: the signature is over the exact bytes
def resend_webhook(request):
    secret = settings.RESEND_WEBHOOK_SECRET
    if not secret:
        return Response({"detail": "Webhook not configured."}, status=503)
    raw = request.body.decode("utf-8")
    h = request.headers
    try:
        event = resend.Webhooks.verify({"payload": raw, "webhook_secret": secret, "headers": {
            "id": h.get("svix-id", ""), "timestamp": h.get("svix-timestamp", ""), "signature": h.get("svix-signature", "")}})
    except ValueError:
        logger.warning("resend webhook with a bad signature rejected")
        return Response({"detail": "Bad signature."}, status=401)
    if isinstance(event, str):
        event = json.loads(event)
    kind = event.get("type", "")
    data = event.get("data") or {}
    if kind.startswith("inbox."):
        mb.notify(kind, data.get("inbox_id"), data.get("thread_id"))
    return Response({"ok": True})
