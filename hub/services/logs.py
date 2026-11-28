import logging

from hub.models import ActivityLog
from hub.services.net import client_ip

logger = logging.getLogger("hub")


def log(request, action, category="system", target="", level="info", actor=None, **meta):
    """Record an activity. Never raises — logging must not break a request."""
    try:
        user = actor
        if user is None and request is not None and getattr(request, "user", None) and request.user.is_authenticated:
            user = request.user
        ActivityLog.objects.create(
            actor=user,
            actor_label=(f"{user.full_name} ({user.role})" if user else "Visitor")[:200],
            action=action,
            category=category,
            target=str(target)[:200],
            meta=meta,
            ip=client_ip(request) if request is not None else None,
            user_agent=(request.META.get("HTTP_USER_AGENT", "")[:300] if request is not None else ""),
            level=level,
        )
    except Exception:  # pragma: no cover
        logger.exception("activity log failed")
