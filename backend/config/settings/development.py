"""Local development: DEBUG on, PostgreSQL, console email (or Resend when RESEND_API_KEY is set), tasks run inline unless Redis is configured."""
from .base import *  # noqa: F401,F403
from .base import env, env_bool, env_int, env_list

DEBUG = True
SECRET_KEY = SECRET_KEY or "dev-only-insecure-key-change-me"  # noqa: F405
# The JWT key defaults to SECRET_KEY; base.py read it before this fallback existed.
SIMPLE_JWT = {**SIMPLE_JWT, "SIGNING_KEY": SIMPLE_JWT["SIGNING_KEY"] or SECRET_KEY}  # noqa: F405
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,0.0.0.0,backend")
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")

# Without Redis, run Celery tasks in-process so everything still works.
CELERY_TASK_ALWAYS_EAGER = env_bool("CELERY_TASK_ALWAYS_EAGER", True)

# Any localhost port is fine in development (several dev servers / previews can run side by side).
CORS_ALLOWED_ORIGIN_REGEXES = [r"^http://(localhost|127\.0\.0\.1):\d+$"]

# The dev server starts a new thread for every request, so persistent connections (CONN_MAX_AGE) pile up until
# PostgreSQL refuses new ones ("too many clients"). Django's docs: don't enable them in development.
# Production uses a connection pool instead (DB_POOL=1 in docker-compose.prod.yml).
DATABASES["default"]["CONN_MAX_AGE"] = env_int("DB_CONN_MAX_AGE", 0)  # noqa: F405
