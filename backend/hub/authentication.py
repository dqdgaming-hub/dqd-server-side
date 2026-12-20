"""JWT authentication that also keeps the sign-in session's last-seen time fresh (for the online list)."""
from rest_framework_simplejwt.authentication import JWTAuthentication

from hub.services import sessions


class TrackingJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            _user, token = result
            sessions.touch(token.get("sid"), request)
        return result
