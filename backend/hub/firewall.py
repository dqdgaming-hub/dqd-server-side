"""Built-in application firewall (Django middleware, runs before everything else).

What it does, cheapest checks first (rules are cached, counters live in Redis/cache):
  1. Allow-list   — trusted IPs / ranges skip every check (FIREWALL_TRUSTED_IPS + manual "allow" rules).
  2. Block-list   — manual or automatic bans (single IP or CIDR range, optional expiry) → 403.
  3. Scanners     — known attack-tool user agents (sqlmap, nikto, nmap…) → 403 + strike.
  4. Probes       — requests for /.env, /wp-admin, .php, /.git … → 404 + strikes.
  5. Payloads     — SQL injection / XSS / path-traversal patterns in the query string → 400 + strikes.
  6. Bot trap     — the hidden "website" field on login / signup / feedback / WhatsApp forms → 400 + strikes.
  7. Flood limit  — more than FIREWALL_RATE_PER_MIN requests a minute from one IP → 429.
  8. Failed sign-ins and wrong codes add strikes after the response.
An IP that collects FIREWALL_STRIKES strikes within 15 minutes is banned for FIREWALL_BAN_MINUTES automatically.
Every ban and the first block per IP per 10 minutes is written to the activity log (category "firewall").
"""
import ipaddress
import json
import logging
import re
from datetime import timedelta
from urllib.parse import unquote_plus

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse
from django.utils import timezone

logger = logging.getLogger("hub")

RULES_KEY = "fw:rules"
SCANNER_UA = re.compile(r"sqlmap|nikto|nmap|masscan|zgrab|acunetix|nessus|wpscan|dirbuster|gobuster|nuclei|havij|fimap|w3af|openvas|jorgee|python-httpx/0\.0", re.I)
PROBE_PATH = re.compile(r"(\.env|\.git/|\.svn|\.ht(access|passwd)|wp-(admin|login|content|includes)|xmlrpc\.php|phpmyadmin|/cgi-bin/|\.php\d?$|\.asp(x)?$|/etc/passwd|/vendor/phpunit|/actuator|/server-status|/\.aws|/\.ssh|/boaform|/HNAP1|/shell)", re.I)
BAD_QUERY = re.compile(r"(\bunion\b.{0,40}\bselect\b|\bselect\b.{0,40}\bfrom\b.{0,40}\b(information_schema|pg_|mysql)|sleep\(\d+\)|benchmark\(|<\s*script|javascript:|onerror\s*=|\.\./\.\./|%00|\bexec\(|\bxp_cmdshell\b)", re.I)
HONEYPOT_PATHS = ("/api/auth/login", "/api/auth/signup", "/api/feedback", "/api/track/guest-booking", "/api/auth/forgot")
AUTH_PATHS = ("/api/auth/login", "/api/auth/login/verify", "/api/auth/signup/verify", "/api/auth/reset", "/api/auth/google")


def _client_ip(request):
    from hub.services.net import client_ip

    return client_ip(request) or "0.0.0.0"


def _net(value):
    try:
        return ipaddress.ip_network(value.strip(), strict=False)
    except ValueError:
        return None


def load_rules():
    """{'allow': [networks], 'block': [(network, rule_id)]} — cached for 30 s, refreshed on every change."""
    data = cache.get(RULES_KEY)
    if data is not None:
        return data
    from hub.models import FirewallRule

    now = timezone.now()
    allow = [n for n in (_net(x) for x in settings.FIREWALL_TRUSTED_IPS) if n]
    block = []
    for r in FirewallRule.objects.filter(active=True).exclude(expires_at__lt=now):
        n = _net(r.ip)
        if not n:
            continue
        (allow.append(n) if r.action == "allow" else block.append((n, r.id)))
    data = {"allow": allow, "block": block}
    cache.set(RULES_KEY, data, 30)
    return data


def invalidate():
    cache.delete(RULES_KEY)


def _in(ip, nets):
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in n for n in nets)


def _log_once(ip, action, **meta):
    if cache.add(f"fw:logged:{action}:{ip}", 1, 600):
        from hub.services.logs import log

        log(None, action, "firewall", ip, level="warning", ip_address=ip, **meta)


def strike(ip, reason, weight=1):
    """Add strikes; enough of them inside 15 minutes = automatic ban."""
    if not settings.FIREWALL_ENABLED or _in(ip, load_rules()["allow"]):
        return
    key = f"fw:strikes:{ip}"
    cache.add(key, 0, 15 * 60)
    try:
        total = cache.incr(key, weight)
    except ValueError:
        cache.set(key, weight, 15 * 60)
        total = weight
    if total >= settings.FIREWALL_STRIKES:
        ban(ip, f"Automatic: {reason} ({total} strikes in 15 min)", minutes=settings.FIREWALL_BAN_MINUTES, source="auto")
        cache.delete(key)


def ban(ip, reason, minutes=None, source="manual", by=None):
    from hub.models import FirewallRule
    from hub.services.logs import log

    rule, created = FirewallRule.objects.get_or_create(
        ip=ip, action="block", active=True,
        defaults={"reason": reason[:200], "source": source, "created_by": by,
                  "expires_at": timezone.now() + timedelta(minutes=minutes) if minutes else None})
    if not created and minutes:
        rule.expires_at = timezone.now() + timedelta(minutes=minutes)
        rule.reason = reason[:200]
        rule.save(update_fields=["expires_at", "reason"])
    invalidate()
    log(None, "firewall_ban", "firewall", ip, level="error", reason=reason, minutes=minutes, source=source)
    return rule


def _deny(status, message, ip, action, **meta):
    _log_once(ip, action, **meta)
    resp = JsonResponse({"message": message, "errors": {"detail": message}}, status=status)
    if status == 429:
        resp["Retry-After"] = "60"
    return resp


class FirewallMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not settings.FIREWALL_ENABLED or request.method == "OPTIONS" or request.path.startswith("/api/health"):
            return self.get_response(request)
        ip = _client_ip(request)
        rules = load_rules()
        if _in(ip, rules["allow"]):
            return self.get_response(request)
        for net, rule_id in rules["block"]:
            if _in(ip, [net]):
                cache.add(f"fw:hit:{rule_id}", 0, 3600)
                try:
                    cache.incr(f"fw:hit:{rule_id}")
                except ValueError:
                    pass
                return _deny(403, "Access from your network is blocked. Contact DQD Gaming Hub if this is a mistake.", ip, "firewall_blocked")

        ua = request.META.get("HTTP_USER_AGENT", "")
        if SCANNER_UA.search(ua):
            strike(ip, "attack tool", 5)
            return _deny(403, "Forbidden.", ip, "firewall_scanner", user_agent=ua[:120])
        if PROBE_PATH.search(request.path):
            strike(ip, "probing for files", 3)
            return _deny(404, "Not found.", ip, "firewall_probe", path=request.path[:120])
        query = unquote_plus(request.META.get("QUERY_STRING", ""))[:2000]
        if query and BAD_QUERY.search(query):
            strike(ip, "attack payload", 4)
            return _deny(400, "Bad request.", ip, "firewall_payload", query=query[:120])
        if request.method == "POST" and request.path.startswith(HONEYPOT_PATHS) and self._honeypot(request):
            strike(ip, "bot form trap", 10)
            return _deny(400, "Something went wrong. Please try again.", ip, "firewall_bot", path=request.path)

        minute = timezone.now().strftime("%Y%m%d%H%M")
        key = f"fw:rate:{ip}:{minute}"
        try:
            n = cache.incr(key)
        except ValueError:  # the first request of this minute
            cache.add(key, 1, 90)
            n = 1
        if n > settings.FIREWALL_RATE_PER_MIN:
            if n == settings.FIREWALL_RATE_PER_MIN + 1:
                strike(ip, "request flood", 5)
            return _deny(429, "Too many requests. Please slow down.", ip, "firewall_flood")

        response = self.get_response(request)
        if request.method == "POST" and request.path.startswith(AUTH_PATHS) and response.status_code in (400, 401, 403, 429):
            strike(ip, "failed sign-in", 1)
        return response

    @staticmethod
    def _honeypot(request):
        """True when the invisible 'website' field (humans never see it) was filled in."""
        try:
            if "json" in (request.content_type or ""):
                body = json.loads(request.body or b"{}")
                return bool(isinstance(body, dict) and str(body.get("website") or "").strip())
            return bool((request.POST.get("website") or "").strip())
        except (ValueError, UnicodeDecodeError):
            return False


# The API serves JSON (and a few PDFs / PNGs): nothing it returns should ever run scripts, load sub-resources or be
# framed. Views that return HTML (the /share/ link-preview pages) set their own, slightly wider policy.
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"


class SecurityHeadersMiddleware:
    """Hardening headers on every API response (Caddy adds HSTS at the edge, Django's SecurityMiddleware too)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        r = self.get_response(request)
        r.setdefault("X-Content-Type-Options", "nosniff")
        r.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        r.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()")
        r.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        r.setdefault("Content-Security-Policy", API_CSP)
        r.setdefault("X-Permitted-Cross-Domain-Policies", "none")
        if request.path.startswith("/api/") and not request.path.startswith("/api/files/"):
            r.setdefault("Cache-Control", "no-store")
        return r
