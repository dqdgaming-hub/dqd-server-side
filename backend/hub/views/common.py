import json

from rest_framework.views import exception_handler as drf_handler
from rest_framework_simplejwt.tokens import RefreshToken

from hub.serializers import MeSerializer


def _flatten(detail):
    if isinstance(detail, dict):
        for k, v in detail.items():
            msg = _flatten(v)
            if msg:
                return msg if k in ("detail", "non_field_errors") else msg
    if isinstance(detail, list) and detail:
        return _flatten(detail[0])
    return str(detail) if detail else ""


def exception_handler(exc, context):
    """Adds a single human `message` to every error so the UI can show it directly."""
    response = drf_handler(exc, context)
    if response is not None:
        data = response.data
        message = _flatten(data)
        response.data = {"message": message, "errors": data if isinstance(data, dict) else {"detail": data}}
    return response


def auth_payload(user, request=None, method="password", sid=None):
    """Tokens + user. A new sign-in starts a LoginSession; a token refresh keeps the same session id (claim "sid")."""
    from hub.services import sessions

    if not sid:
        sid = sessions.start(user, request, method).pk
    refresh = RefreshToken.for_user(user)
    refresh["role"] = user.role
    refresh["sid"] = str(sid)
    return {"access": str(refresh.access_token), "refresh": str(refresh), "user": MeSerializer(user).data}


JSON_FIELDS = ("games", "days", "perks", "hour_rates", "duration_prices", "permissions", "player_list", "amenities", "season_dates", "disabled_seasons",
               "custom_times")


def normalized_data(request):
    """Multipart forms send lists as JSON strings; turn them back into python objects."""
    data = {}
    for key in request.data.keys():
        if key == "image":
            continue
        value = request.data.get(key)
        if key in JSON_FIELDS and isinstance(value, str):
            try:
                value = json.loads(value) if value else []
            except ValueError:
                pass
        elif value in ("true", "false"):
            value = value == "true"
        data[key] = value
    return data
