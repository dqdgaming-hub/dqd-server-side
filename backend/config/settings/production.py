"""Production: DEBUG off, PostgreSQL, Redis, HTTPS-only cookies and strict security headers.

Runs behind Caddy (backend/deploy/Caddyfile.api), which terminates TLS and is the only thing that can reach
gunicorn. See docs/SECURITY.md for what each setting defends against.
"""
from urllib.parse import urlparse

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403
from .base import env, env_bool, env_int, env_list

DEBUG = False

for _key in ("DJANGO_SECRET_KEY", "JWT_SIGNING_KEY", "FILE_ENCRYPTION_KEY", "BACKUP_PASSPHRASE", "DJANGO_ALLOWED_HOSTS"):
    if not env(_key):
        raise ImproperlyConfigured(f"{_key} must be set in production .env")
if len(SECRET_KEY) < 40 or SECRET_KEY.startswith("dev-"):  # noqa: F405
    raise ImproperlyConfigured("DJANGO_SECRET_KEY is too short or a development key: use 50+ random characters.")

if not DATABASES["default"]["ENGINE"].endswith("postgresql"):  # noqa: F405
    raise ImproperlyConfigured("Use PostgreSQL in production (DB_ENGINE=django.db.backends.postgresql)")

CELERY_TASK_ALWAYS_EAGER = False
EXPRESS_LANE = env_bool("EXPRESS_LANE", True)
QUESTION_MEMORY = env_int("QUESTION_MEMORY", 5)
INSTALLED_APPS = [app for app in INSTALLED_APPS if app != "daphne"]  # noqa: F405  (only runserver needs it: 13 MB)

# ── Hosts & origins ──
if "*" in ALLOWED_HOSTS:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must list your API domain, not '*'.")
# Container-internal health checks (Docker HEALTHCHECK calls 127.0.0.1).
ALLOWED_HOSTS = [*ALLOWED_HOSTS, "127.0.0.1", "localhost"]  # noqa: F405


def _https_origins(values, name):
    bad = [o for o in values if urlparse(o).scheme != "https" or urlparse(o).hostname in ("localhost", "127.0.0.1")]
    if bad:
        raise ImproperlyConfigured(f"{name} may only list https:// origins of the real site in production: {bad}")
    return values


# The website (Netlify) is the only browser origin allowed to call the API. Defaults to FRONTEND_URL.
CORS_ALLOWED_ORIGINS = _https_origins(env_list("CORS_ALLOWED_ORIGINS", FRONTEND_URL), "CORS_ALLOWED_ORIGINS")  # noqa: F405
CORS_ALLOWED_ORIGIN_REGEXES = []
CORS_ALLOW_CREDENTIALS = False          # auth is a Bearer token, never a cookie
CORS_URLS_REGEX = r"^/api/.*$"
CORS_PREFLIGHT_MAX_AGE = 86400          # browsers cache the preflight for a day: one less round trip per call
CSRF_TRUSTED_ORIGINS = _https_origins(
    env_list("CSRF_TRUSTED_ORIGINS", ",".join([FRONTEND_URL, API_PUBLIC_URL])), "CSRF_TRUSTED_ORIGINS")  # noqa: F405
WEBSOCKET_ALLOWED_ORIGINS = env_list("WEBSOCKET_ALLOWED_ORIGINS", ",".join([*CORS_ALLOWED_ORIGINS, FRONTEND_URL]))  # noqa: F405

# ── HTTPS & cookies ── (the SPA uses Bearer tokens; these cookies only exist if Django ever sets one)
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)
SECURE_REDIRECT_EXEMPT = [r"^api/health"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")  # Caddy sets it; nothing else can reach gunicorn
USE_X_FORWARDED_FOR = env_bool("USE_X_FORWARDED_FOR", True)
REST_FRAMEWORK["NUM_PROXIES"] = env_int("NUM_PROXIES", 1)  # noqa: F405  (Caddy; 2 if a CDN sits in front)
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Strict"
SESSION_COOKIE_NAME = "__Host-sessionid"   # __Host-: Secure, Path=/, no Domain — can't be set by a subdomain
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_NAME = "__Host-csrftoken"
SECURE_HSTS_SECONDS = env_int("DJANGO_HSTS_SECONDS", 31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("DJANGO_HSTS_INCLUDE_SUBDOMAINS", True)
SECURE_HSTS_PRELOAD = env_bool("DJANGO_HSTS_PRELOAD", False)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# JSON-only API in production (no browsable API, so no static files are needed).
REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = ["rest_framework.renderers.JSONRenderer"]  # noqa: F405
