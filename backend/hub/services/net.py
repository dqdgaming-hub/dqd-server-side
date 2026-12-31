from django.conf import settings
from user_agents import parse


def client_ip(request):
    """The visitor's IP. Behind Caddy, X-Forwarded-For is trusted only for the entries our own proxies appended:
    we take the address NUM_PROXIES from the right (same rule as DRF's throttles), so a client sending a fake
    X-Forwarded-For can't pick its own IP to dodge bans and rate limits."""
    if settings.USE_X_FORWARDED_FOR:
        fwd = [x.strip() for x in request.META.get("HTTP_X_FORWARDED_FOR", "").split(",") if x.strip()]
        if fwd:
            hops = settings.REST_FRAMEWORK.get("NUM_PROXIES") or 1
            return fwd[-min(hops, len(fwd))]
    return request.META.get("REMOTE_ADDR") or None


def device_info(request):
    return device_of(request.META.get("HTTP_USER_AGENT", ""))


def device_of(user_agent):
    ua_string = user_agent[:1000]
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
