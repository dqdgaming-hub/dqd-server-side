"""Rate limits (REST_FRAMEWORK in config/settings/base.py)."""
from rest_framework.throttling import UserRateThrottle


class SignedInRateThrottle(UserRateThrottle):
    """The "user" limit, for signed-in people only. Visitors have the stricter "anon" limit already; counting them twice
    costs two trips to Redis per request and never decides anything."""

    def get_cache_key(self, request, view):
        return super().get_cache_key(request, view) if request.user and request.user.is_authenticated else None
