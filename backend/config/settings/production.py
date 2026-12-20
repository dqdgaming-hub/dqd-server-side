"""Production: DEBUG off, PostgreSQL, Redis, HTTPS-only cookies and strict security headers."""
from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403
from .base import env, env_bool, env_int

DEBUG = False

for _key in ("DJANGO_SECRET_KEY", "JWT_SIGNING_KEY", "FILE_ENCRYPTION_KEY", "BACKUP_PASSPHRASE", "DJANGO_ALLOWED_HOSTS"):
    if not env(_key):
        raise ImproperlyConfigured(f"{_key} must be set in production .env")

if not DATABASES["default"]["ENGINE"].endswith("postgresql"):  # noqa: F405
    raise ImproperlyConfigured("Use PostgreSQL in production (DB_ENGINE=django.db.backends.postgresql)")

CELERY_TASK_ALWAYS_EAGER = False

# HTTPS & cookies
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)
SECURE_REDIRECT_EXEMPT = [r"^api/health"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env_int("DJANGO_HSTS_SECONDS", 31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("DJANGO_HSTS_INCLUDE_SUBDOMAINS", True)
SECURE_HSTS_PRELOAD = env_bool("DJANGO_HSTS_PRELOAD", False)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"
USE_X_FORWARDED_FOR = env_bool("USE_X_FORWARDED_FOR", True)
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# JSON-only API in production (no browsable API, so no static files are needed).
REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = ["rest_framework.renderers.JSONRenderer"]  # noqa: F405

# Allow container-internal health checks (Docker HEALTHCHECK calls 127.0.0.1).
ALLOWED_HOSTS = [*ALLOWED_HOSTS, "127.0.0.1", "localhost"]  # noqa: F405
