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
