"""Health API for the frontend (server-down screen), Docker healthchecks and uptime monitors. Never reveals secrets.

GET /api/health        liveness: the process is up (no dependencies touched)
GET /api/health/ready  readiness: database, cache and task queue; 503 if a critical dependency is down
"""
import time

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.views.decorators.cache import never_cache

from hub import middleware


def _timed(fn):
    t0 = time.perf_counter()
    try:
        detail = fn()
        return {"status": "ok", "ms": round((time.perf_counter() - t0) * 1000, 1), "detail": detail or "ok"}
    except Exception as exc:  # depends on infra
        return {"status": "down", "ms": round((time.perf_counter() - t0) * 1000, 1), "detail": exc.__class__.__name__}


def _db():
    with connection.cursor() as c:
        c.execute("SELECT 1")
    return connection.vendor


def _cache():
    cache.set("health:ping", "1", 10)
    if cache.get("health:ping") != "1":
        raise RuntimeError("cache read failed")
    return "redis" if "Redis" in cache.__class__.__name__ else "local memory"


def _broker():
    from config.celery import app

    with app.connection_for_write() as conn:
        conn.ensure_connection(max_retries=1, timeout=2)
    return "connected"


def _workers():
    from config.celery import app

    replies = app.control.ping(timeout=1.0) or []
    if not replies:
        raise RuntimeError("no workers")
    return f"{len(replies)} online"


def readiness(include_workers=False):
    """Returns (healthy, checks). Used by /health/ready and the admin Vitals page."""
    checks = {"database": _timed(_db), "cache": _timed(_cache)}
    if settings.CELERY_TASK_ALWAYS_EAGER:
        checks["task_queue"] = {"status": "ok", "ms": 0, "detail": "inline (no broker)"}
    else:
        checks["task_queue"] = _timed(_broker)
        if include_workers:
            checks["workers"] = _timed(_workers)
    return all(c["status"] == "ok" for c in checks.values()), checks


@never_cache
def live(request):
    return JsonResponse({"status": "ok", "uptime_seconds": int(time.time() - middleware.STARTED_AT)})


@never_cache
def ready(request):
    healthy, checks = readiness()
    return JsonResponse({"status": "ok" if healthy else "degraded", "checks": checks}, status=200 if healthy else 503)
