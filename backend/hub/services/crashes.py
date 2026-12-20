"""Crash reports: unhandled server exceptions (HTTP 500) and crashes in visitors' browsers.

What is stored: time, page/API path (no query string), method, exception type, a short message, a truncated
traceback or stack, the signed-in user (if any), the browser's user agent and the app version.
What is never stored: request bodies, form values, headers, cookies, passwords, codes or tokens. Messages and
tracebacks are scrubbed (emails, tokens, key=value secrets, database "Key (x)=(value)" details, long numbers).

Identical unresolved crashes are grouped into one row (occurrences + last seen). Only the newest
ERROR_REPORTS_KEEP rows are kept; older ones are pruned on every new report.
"""
import hashlib
import logging
import re
import traceback as tb

from django.conf import settings
from django.db.models import F
from django.utils import timezone

logger = logging.getLogger("hub")

MAX_MESSAGE = 300
MAX_TRACE = 6000  # characters; the end of a traceback (where it failed) is kept

_SCRUB = [
    (re.compile(r"eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}"), "[token]"),  # JWTs
    (re.compile(r"(?i)\bbearer\s+\S+"), "Bearer [token]"),
    (re.compile(r"(?i)\b(password|passwd|pwd|pass|token|access|refresh|secret|api[_-]?key|authorization|otp|code|session(?:id)?|cookie|csrf\w*)"
                r"(\s*[\"']?\s*[:=]\s*[\"']?)([^\s\"'&,;)}\]]+)"), r"\1\2[redacted]"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[email]"),
    (re.compile(r"(Key \([^)]*\))=\([^)]*\)"), r"\1=([redacted])"),  # PostgreSQL unique/foreign key details carry values
    (re.compile(r"(?<![\w.])\+?\d[\d -]{7,}\d(?![\w.])"), "[number]"),  # phone / card-like numbers
    (re.compile(r"(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])\b[A-Za-z0-9_-]{32,}\b"), "[redacted]"),  # long random keys
]
_ID_IN_PATH = re.compile(r"/(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|[A-Z0-9]{2,}-[A-Z0-9-]+)(?=/|$)", re.I)


def scrub(text, limit=None):
    """Remove anything that looks personal or secret from an error message or traceback."""
    text = str(text or "")
    for rx, repl in _SCRUB:
        text = rx.sub(repl, text)
    if limit and len(text) > limit:
        text = text[: limit - 1] + "…"
    return text


def clean_path(path):
    """Path only: drop the query string and fragment (they can carry tokens)."""
    return str(path or "").split("?", 1)[0].split("#", 1)[0][:200]


def _route(path):
    """/api/admin/people/<uuid>/profile → /api/admin/people/:id/profile, so the same crash on any record groups together."""
    return _ID_IN_PATH.sub("/:id", clean_path(path))


def _trim_trace(text):
    text = scrub(text)
    return text if len(text) <= MAX_TRACE else "… (start trimmed)\n" + text[-MAX_TRACE:]


def _record(source, fingerprint, **fields):
    """Insert a crash, or add one occurrence to the same unresolved crash. Never raises."""
    from hub.models import ErrorReport

    try:
        now = timezone.now()
        fields["release"] = getattr(settings, "APP_VERSION", "")[:40]
        same = ErrorReport.objects.filter(source=source, fingerprint=fingerprint, resolved=False).order_by("-last_seen_at").first()
        if same:
            ErrorReport.objects.filter(pk=same.pk).update(
                occurrences=F("occurrences") + 1, last_seen_at=now,
                message=fields.get("message", same.message), traceback=fields.get("traceback", same.traceback),
                user=fields.get("user") or same.user, path=fields.get("path", same.path))
            return same.pk
        report = ErrorReport.objects.create(source=source, fingerprint=fingerprint, last_seen_at=now, **fields)
        prune()
        return report.pk
    except Exception:  # pragma: no cover - crash reporting must never cause another crash
        logger.exception("could not store crash report")
        return None


def prune(keep=None):
    """Keep only the newest N reports."""
    from hub.models import ErrorReport

    keep = keep or getattr(settings, "ERROR_REPORTS_KEEP", 500)
    old = list(ErrorReport.objects.order_by("-last_seen_at", "-id").values_list("id", flat=True)[keep:keep + 2000])
    if old:
        ErrorReport.objects.filter(id__in=old).delete()
    return len(old)


def _user(request):
    u = getattr(request, "user", None)
    return u if u is not None and getattr(u, "is_authenticated", False) else None


def capture_exception(request, exc):
    """An unhandled exception while serving a request (the response will be a 500)."""
    if exc is None:
        return None
    frames = tb.extract_tb(exc.__traceback__) if exc.__traceback__ else []
    where = f"{frames[-1].filename}:{frames[-1].lineno}" if frames else ""
    exc_type = f"{type(exc).__module__}.{type(exc).__qualname__}".removeprefix("builtins.")[:120]
    method = getattr(request, "method", "") or ""
    path = clean_path(getattr(request, "path", ""))
    fp = hashlib.sha1(f"{exc_type}|{where}|{method}|{_route(path)}".encode()).hexdigest()
    trace = "".join(tb.format_exception(type(exc), exc, exc.__traceback__))
    ua = request.META.get("HTTP_USER_AGENT", "")[:300] if hasattr(request, "META") else ""
    return _record("server", fp, path=path, method=method[:10], status=500, exc_type=exc_type,
                   message=scrub(str(exc) or type(exc).__name__, MAX_MESSAGE), traceback=_trim_trace(trace),
                   user=_user(request), user_agent=ua)


def capture_browser(request, data):
    """A crash reported by the website (React error boundary, window.onerror or an unhandled promise rejection)."""
    kind = str(data.get("kind") or "error")[:20]
    message = scrub(data.get("message") or "", MAX_MESSAGE)
    if not message:
        return None
    source = clean_path(data.get("source") or "")
    line = str(data.get("line") or "")[:10]
    stack = str(data.get("stack") or "")[:MAX_TRACE]
    component = str(data.get("component_stack") or "")[:2000]
    if source and line:
        stack = f"at {source}:{line}" + (f":{str(data.get('col') or '')[:10]}" if data.get("col") else "") + ("\n" + stack if stack else "")
    if component:
        stack = (stack + "\n\nReact components:" + component).strip()
    path = clean_path(data.get("path") or "")
    exc_type = (str(data.get("name") or "")[:60] or {"promise": "UnhandledRejection", "react": "ReactRenderError"}.get(kind, "Error"))
    fp = hashlib.sha1(f"{kind}|{exc_type}|{message[:120]}|{source}|{_route(path)}".encode()).hexdigest()
    return _record("browser", fp, path=path, method=kind, exc_type=exc_type[:120], message=message,
                   traceback=_trim_trace(stack), user=_user(request), user_agent=request.META.get("HTTP_USER_AGENT", "")[:300])


def on_request_exception(sender, request=None, **kwargs):
    """django.core.signals.got_request_exception receiver (connected in HubConfig.ready)."""
    import sys

    from django.core.exceptions import PermissionDenied, SuspiciousOperation
    from django.http import Http404

    exc = sys.exc_info()[1]
    if exc is None or isinstance(exc, (Http404, PermissionDenied, SuspiciousOperation)) or request is None:
        return
    capture_exception(request, exc)
