"""Sign-in sessions: created at login, refreshed on activity (at most once a minute), ended at logout."""
import logging
from datetime import timedelta

from django.core.cache import cache
from django.utils import timezone

logger = logging.getLogger("hub")
ONLINE_MINUTES = 10
TOUCH_EVERY = 60  # seconds


def start(user, request, method="password"):
    from hub.models import LoginSession
    from hub.services.net import client_ip, device_info

    info = device_info(request) if request is not None else {}
    return LoginSession.objects.create(
        user=user, method=method, ip=client_ip(request) if request is not None else None,
        user_agent=(info.get("user_agent") or "")[:300], device_type=info.get("device_type", ""),
        device=info.get("device", ""), os=info.get("os", ""), browser=info.get("browser", ""),
    )


def touch(sid, request=None):
    """Mark a session active. Throttled with the cache so busy pages don't write on every request."""
    if not sid:
        return
    key = f"sess-seen:{sid}"
    if cache.get(key):
        return
    cache.set(key, 1, TOUCH_EVERY)
    try:
        from hub.models import LoginSession
        from hub.services.net import client_ip

        fields = {"last_seen_at": timezone.now()}
        if request is not None:
            ip = client_ip(request)
            if ip:
                fields["ip"] = ip
        LoginSession.objects.filter(pk=sid, ended_at=None).update(**fields)
    except Exception:  # never break a request over bookkeeping
        logger.exception("session touch failed")


def end(sid):
    if not sid:
        return
    from hub.models import LoginSession

    LoginSession.objects.filter(pk=sid, ended_at=None).update(ended_at=timezone.now())
    cache.delete(f"sess-seen:{sid}")


def online_qs():
    from hub.models import LoginSession

    return LoginSession.objects.filter(ended_at=None, last_seen_at__gte=timezone.now() - timedelta(minutes=ONLINE_MINUTES))


def row(s, with_user=True):
    from hub.serializers import file_url

    out = {
        "id": str(s.id), "method": s.method, "ip": s.ip, "device_type": s.device_type, "device": s.device, "os": s.os,
        "browser": s.browser, "signed_in_at": s.created_at, "last_seen_at": s.last_seen_at, "ended_at": s.ended_at,
        "online": s.ended_at is None and s.last_seen_at >= timezone.now() - timedelta(minutes=ONLINE_MINUTES),
    }
    if with_user:
        u = s.user
        out["user"] = {"id": str(u.id), "name": u.full_name, "email": u.email, "phone": u.phone, "role": u.role,
                       "avatar_url": file_url(u.avatar_id), "avatar_preset": u.avatar_preset}
    return out
