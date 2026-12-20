from django.conf import settings
from user_agents import parse


def client_ip(request):
    if settings.USE_X_FORWARDED_FOR:
        fwd = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR") or None


def device_info(request):
    ua_string = request.META.get("HTTP_USER_AGENT", "")[:1000]
    ua = parse(ua_string)
    if ua.is_bot:
        dtype = "bot"
    elif ua.is_tablet:
        dtype = "tablet"
    elif ua.is_mobile:
        dtype = "mobile"
    else:
        dtype = "desktop"
    device = " ".join(x for x in [ua.device.brand, ua.device.model] if x and x != "Other")
    return {
        "user_agent": ua_string,
        "device_type": dtype,
        "device": device[:80],
        "os": f"{ua.os.family} {ua.os.version_string}".strip()[:60],
        "browser": f"{ua.browser.family} {ua.browser.version_string}".strip()[:60],
    }
