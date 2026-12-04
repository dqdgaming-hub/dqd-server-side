import logging

from hub.models import ActivityLog
from hub.services.net import client_ip

logger = logging.getLogger("hub")

VISITOR_HEADER = "HTTP_X_VISITOR_ID"


def _raw(request):
    """The Django HttpRequest behind a DRF Request (attributes set on it are visible to middleware)."""
    return getattr(request, "_request", request)


def visitor_id(request):
    if request is None:
        return ""
    return str(_raw(request).META.get(VISITOR_HEADER, ""))[:64]


def mark_logged(request):
    """Tell ActivityLogMiddleware this request already has a specific log entry (so it skips the generic one)."""
    if request is not None:
        try:
            _raw(request)._activity_logged = True
        except Exception:  # pragma: no cover
            pass


def log(request, action, category="system", target="", level="info", actor=None, **meta):
    """Record an activity for a signed-in user, a visitor (no account) or the system. Never raises."""
    try:
        user = actor
        if user is None and request is not None and getattr(request, "user", None) and request.user.is_authenticated:
            user = request.user
        vid = visitor_id(request)
        if vid and "visitor_id" not in meta:
            meta["visitor_id"] = vid
        if user:
            label = f"{user.full_name} ({user.role})"
        elif request is not None:
            label = "Visitor"
        else:
            label = "System"
        ActivityLog.objects.create(
            actor=user,
            actor_label=label[:200],
            action=action[:60],
            category=category[:30],
            target=str(target)[:200],
            meta=meta,
            ip=client_ip(_raw(request)) if request is not None else None,
            user_agent=(_raw(request).META.get("HTTP_USER_AGENT", "")[:300] if request is not None else ""),
            level=level,
        )
        mark_logged(request)
    except Exception:  # pragma: no cover
        logger.exception("activity log failed")
