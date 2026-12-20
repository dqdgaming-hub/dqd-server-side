"""Email delivery through Resend (https://resend.com) over its HTTPS API.

Enable it by setting RESEND_API_KEY in .env (EMAIL_BACKEND then defaults to this backend). The sender address in
DEFAULT_FROM_EMAIL must be on a domain you verified in the Resend dashboard.

* Plain Django mail (send_mail, EmailMessage, EmailMultiAlternatives) works unchanged.
* Our branded emails keep the inline logo / photos: they become attachments with `content_id`, so `cid:` images
  in the HTML still render.
* 429 (rate limit) and 5xx answers are retried a few times, honouring `retry-after`. Every message carries an
  `Idempotency-Key`, so a retry can never deliver the same email twice.
"""
import base64
import logging
import time
import uuid

import requests
from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

logger = logging.getLogger("hub")

API_URL = "https://api.resend.com/emails"
SKIP_HEADERS = {"from", "to", "cc", "bcc", "reply-to", "subject", "content-type", "mime-version", "content-transfer-encoding"}


class ResendError(Exception):
    pass


def _b64(data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    return base64.b64encode(data).decode("ascii")


def _attachment(item):
    """Django keeps attachments as (filename, content, mimetype) tuples or MIMEBase parts."""
    if isinstance(item, tuple) or hasattr(item, "filename"):
        filename, content, mimetype = item[0], item[1], item[2]
    else:  # email.mime part
        filename = item.get_filename() or "attachment"
        content, mimetype = item.get_payload(decode=True) or b"", item.get_content_type()
    out = {"filename": filename or "attachment", "content": _b64(content)}
    if mimetype:
        out["content_type"] = mimetype
    return out


def payload(message):
    """Translate a Django EmailMessage into the JSON Resend expects."""
    html = text = None
    if getattr(message, "content_subtype", "plain") == "html":
        html = message.body
    else:
        text = message.body
    for alt in getattr(message, "alternatives", []) or []:
        content, mimetype = alt[0], alt[1]
        if mimetype == "text/html":
            html = content
    data = {
        "from": message.from_email or settings.DEFAULT_FROM_EMAIL,
        "to": list(message.to),
        "subject": message.subject,
    }
    if html:
        data["html"] = html
    if text:
        data["text"] = text
    if message.cc:
        data["cc"] = list(message.cc)
    if message.bcc:
        data["bcc"] = list(message.bcc)
    if message.reply_to:
        data["reply_to"] = list(message.reply_to)
    headers = {k: str(v) for k, v in (message.extra_headers or {}).items() if k.lower() not in SKIP_HEADERS}
    if headers:
        data["headers"] = headers
    files = [_attachment(a) for a in message.attachments or []]
    # inline images (cid:…) from BrandedEmail
    for cid, content, mimetype, filename in getattr(message, "related_parts", lambda: [])():
        files.append({"filename": filename, "content": _b64(content), "content_type": mimetype, "content_id": cid})
    if files:
        data["attachments"] = files
    tags = getattr(message, "tags", None)
    if tags:
        data["tags"] = [{"name": k, "value": v} for k, v in tags.items()]
    return data


class ResendEmailBackend(BaseEmailBackend):
    def __init__(self, api_key=None, fail_silently=False, timeout=None, retries=3, **kwargs):
        super().__init__(fail_silently=fail_silently, **kwargs)
        self.api_key = api_key or getattr(settings, "RESEND_API_KEY", "")
        self.timeout = timeout or getattr(settings, "EMAIL_TIMEOUT", 15)
        self.retries = retries
        self.session = None

    def open(self):
        if self.session is None:
            self.session = requests.Session()
            self.session.headers.update({"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json",
                                         "User-Agent": "dqd-hub/2 (django)"})
            return True
        return False

    def close(self):
        if self.session is not None:
            self.session.close()
            self.session = None

    def _post(self, data):
        key = str(uuid.uuid4())
        for attempt in range(self.retries + 1):
            r = self.session.post(API_URL, json=data, timeout=self.timeout, headers={"Idempotency-Key": key})
            if r.status_code < 300:
                return r.json().get("id")
            retry = r.status_code == 429 or r.status_code >= 500
            if retry and attempt < self.retries:
                try:
                    wait = float(r.headers.get("retry-after") or 0)
                except ValueError:
                    wait = 0
                time.sleep(min(max(wait, 0.5 * (2 ** attempt)), 10))
                continue
            try:
                detail = r.json()
            except ValueError:
                detail = r.text[:300]
            raise ResendError(f"Resend refused the email ({r.status_code}): {detail}")
        return None

    def send_messages(self, email_messages):
        if not email_messages:
            return 0
        if not self.api_key:
            if not self.fail_silently:
                raise ResendError("RESEND_API_KEY is not set.")
            return 0
        created = self.open()
        sent = 0
        try:
            for message in email_messages:
                if not message.recipients():
                    continue
                try:
                    msg_id = self._post(payload(message))
                    logger.info("email sent via Resend id=%s subject=%s", msg_id, message.subject)
                    sent += 1
                except Exception:
                    if not self.fail_silently:
                        raise
                    logger.exception("Resend send failed: %s", message.subject)
        finally:
            if created:
                self.close()
        return sent
