import time
from collections import deque

# Rolling window of recent API requests for the vitals page.
RECENT = deque(maxlen=500)
STARTED_AT = time.time()


class RequestTimingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        t0 = time.perf_counter()
        response = self.get_response(request)
        ms = (time.perf_counter() - t0) * 1000
        if request.path.startswith("/api/") and not request.path.startswith("/api/files/"):
            RECENT.append((time.time(), ms, response.status_code, request.path))
        response["Server-Timing"] = f"app;dur={ms:.1f}"
        return response


# ───────────────────── activity log for every API request (signed-in users and visitors) ─────────────────────
# Views log the important actions themselves (sign-in, bookings, points…). This middleware fills the gaps:
#   • every failed request (validation errors, access denied, not found, rate limited, server errors)
#   • every successful change (POST/PUT/PATCH/DELETE) that has no specific log entry yet
# Page views are logged by /api/track/visit. Nothing sensitive is stored: only field names, never values.
WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
QUESTIONS = ("/api/quote",)  # sent as POST but nothing is saved: a price check for every time somebody taps
QUIET_PATHS = ("/api/track/visit", "/api/auth/refresh", "/api/health", "/api/files/", "/api/track/error", "/api/track/view")
ERROR_ACTIONS = {400: ("validation_failed", "info"), 401: ("unauthorized", "warning"), 403: ("access_denied", "warning"),
                 404: ("not_found", "info"), 405: ("method_not_allowed", "info"), 429: ("rate_limited", "warning")}


def _area(path):
    """Log category from the URL: /api/admin/bookings/… → bookings, /api/auth/… → auth, /api/me/… → account."""
    parts = [p for p in path.split("/") if p][1:]  # drop "api"
    if not parts:
        return "system"
    if parts[0] == "admin" and len(parts) > 1:
        return parts[1].replace("-", "_")[:30]
    return {"me": "account", "track": "visit", "catalog": "catalogue"}.get(parts[0], parts[0].replace("-", "_"))[:30]


def _error_fields(response):
    data = getattr(response, "data", None)
    if not isinstance(data, dict):
        return []
    errors = data.get("errors") if isinstance(data.get("errors"), dict) else data
    return [str(k)[:40] for k in errors.keys() if k not in ("message", "detail", "errors")][:12]


def _message(response):
    data = getattr(response, "data", None)
    if isinstance(data, dict):
        return str(data.get("message") or data.get("detail") or "")[:200]
    return ""


class ActivityLogMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        t0 = time.perf_counter()
        response = self.get_response(request)
        try:
            self._record(request, response, (time.perf_counter() - t0) * 1000)
        except Exception:  # pragma: no cover - logging must never break a request
            import logging

            logging.getLogger("hub").exception("request activity log failed")
        return response

    def process_exception(self, request, exception):
        request._activity_exception = f"{type(exception).__name__}: {exception}"[:300]

    @staticmethod
    def _record(request, response, ms):
        path = request.path
        if not path.startswith("/api/") or request.method == "OPTIONS" or path.startswith(QUIET_PATHS):
            return
        status = response.status_code
        is_write = request.method in WRITE_METHODS and path not in QUESTIONS
        if status < 400 and (not is_write or getattr(request, "_activity_logged", False)):
            return
        # An expired sign-in token (refreshed or signed out automatically by the website) is not worth a log line;
        # wrong passwords and codes have their own entries (login_failed, validation_failed).
        if status == 401 and request.META.get("HTTP_AUTHORIZATION"):
            return
        from hub.services.logs import log

        meta = {"method": request.method, "path": path[:200], "status": status, "ms": round(ms)}
        if request.META.get("QUERY_STRING") and not is_write:
            meta["query"] = request.META["QUERY_STRING"][:200]
        if status >= 500:
            action, level = "server_error", "error"
            if getattr(request, "_activity_exception", ""):
                meta["error"] = request._activity_exception
        elif status >= 400:
            action, level = ERROR_ACTIONS.get(status, ("request_failed", "warning"))
            if _message(response):
                meta["message"] = _message(response)
            if status == 400 and _error_fields(response):
                meta["fields"] = _error_fields(response)
        else:
            action, level = {"POST": "submitted", "PUT": "updated", "PATCH": "updated", "DELETE": "deleted"}[request.method], "info"
        log(request, action, _area(path), path[:200], level=level, **meta)
