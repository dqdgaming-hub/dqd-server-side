"""Shared settings. development.py / production.py extend this. Secrets come only from .env."""
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
# Two env files only: .env for development, .env.production on the server (Docker passes it in as env_file;
# when running manage.py directly on a server with production settings, it is read from disk here).
ENV_FILE = ".env.production" if os.environ.get("DJANGO_SETTINGS_MODULE", "").endswith("production") else ".env"
load_dotenv(BASE_DIR / ENV_FILE)


def env(key, default=None):
    return os.environ.get(key, default)


def env_bool(key, default=False):
    return str(env(key, str(default))).strip().lower() in {"1", "true", "yes", "on"}


def env_int(key, default):
    try:
        return int(env(key, default))
    except (TypeError, ValueError):
        return default


def env_list(key, default=""):
    return [x.strip() for x in str(env(key, default)).split(",") if x.strip()]


SECRET_KEY = env("DJANGO_SECRET_KEY", "")
DEBUG = False
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "daphne",  # ASGI runserver in development (WebSockets)
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "channels",
    "hub",
]

MIDDLEWARE = [
    "hub.firewall.FirewallMiddleware",  # built-in firewall: bans, scanners, probes, payloads, bot traps, floods
    "hub.firewall.SecurityHeadersMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "hub.middleware.RequestTimingMiddleware",
    "hub.services.mail_quota.EmailQuotaHeaderMiddleware",
    "hub.middleware.ActivityLogMiddleware",  # logs failed requests and un-logged changes for users and visitors
]
# Let the website read these response headers (needed when the site and the API are on different domains).
CORS_EXPOSE_HEADERS = ["X-Email-Quota", "Content-Disposition"]
# The website sends its anonymous visitor id so activity logs can link a visitor's actions together.
from corsheaders.defaults import default_headers  # noqa: E402

CORS_ALLOW_HEADERS = [*default_headers, "x-visitor-id"]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

# PostgreSQL only — in development too (docker compose runs one; it's also reachable on localhost:5432).
DB_ENGINE = env("DB_ENGINE") or "django.db.backends.postgresql"
if not DB_ENGINE.endswith("postgresql"):
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("DQD Gaming Hub runs on PostgreSQL only — set DB_ENGINE=django.db.backends.postgresql.")
DATABASES = {
    "default": {
        "ENGINE": DB_ENGINE,
        "NAME": env("DB_NAME", "dqdgaming"),
        "USER": env("DB_USER", "dqd"),
        "PASSWORD": env("DB_PASSWORD", ""),
        "HOST": env("DB_HOST", "127.0.0.1"),
        "PORT": env("DB_PORT", "5432"),
        "CONN_MAX_AGE": env_int("DB_CONN_MAX_AGE", 60),
        "CONN_HEALTH_CHECKS": True,
        "OPTIONS": {
            "connect_timeout": env_int("DB_CONNECT_TIMEOUT", 5),
            # A runaway query can't hold a connection (and a worker) forever. Set for the web container only
            # (docker-compose.prod.yml); 0 = off, so migrations, backups and files_migrate are never cut short.
            **({"options": f"-c statement_timeout={env_int('DB_STATEMENT_TIMEOUT_MS', 0)}"}
               if env_int("DB_STATEMENT_TIMEOUT_MS", 0) else {}),
        },
    }
}
# Connection pooling (psycopg 3 pool, per process). production.py turns it on for the web server, sized to the
# worker count (config/sizing.py); CONN_MAX_AGE must be 0 when pooling.
if env_bool("DB_POOL", False):
    from config import sizing  # noqa: E402

    DATABASES["default"]["CONN_MAX_AGE"] = 0
    DATABASES["default"]["OPTIONS"]["pool"] = {
        "min_size": env_int("DB_POOL_MIN", 1),
        "max_size": env_int("DB_POOL_MAX", sizing.db_pool_max()),
        "timeout": env_int("DB_POOL_TIMEOUT", 10),
        "max_idle": 300,
    }

AUTH_USER_MODEL = "hub.User"
AUTHENTICATION_BACKENDS = ["hub.auth_backend.IdentifierBackend"]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = env("DJANGO_TIME_ZONE", "Asia/Kolkata")
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
# Non-file request bodies (JSON, form fields). Uploaded files don't count here; they are limited per endpoint
# (15 MB images, 10 MB attachments) and by Caddy's request_body limits.
DATA_UPLOAD_MAX_MEMORY_SIZE = env_int("DATA_UPLOAD_MAX_MEMORY_SIZE", 10 * 1024 * 1024)
DATA_UPLOAD_MAX_NUMBER_FIELDS = 2000
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

# ── API ────────────────────────────────────────────────
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["hub.authentication.TrackingJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "config.throttles.SignedInRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("THROTTLE_ANON", "120/min"),
        "user": env("THROTTLE_USER", "600/min"),
        "auth": env("THROTTLE_AUTH", "10/min"),
        "otp": env("THROTTLE_OTP", "5/min"),
        "lead": env("THROTTLE_LEAD", "10/min"),
        "booking": env("THROTTLE_BOOKING", "20/min"),
        "quote": env("THROTTLE_QUOTE", "60/min"),      # price checks while choosing a time (one per tap)
        "crash": env("THROTTLE_CRASH", "10/min"),  # browser crash reports
        "track": env("THROTTLE_TRACK", "60/min"),      # page-view beacons
        "refresh": env("THROTTLE_REFRESH", "30/min"),  # token refresh
        "pdf": env("THROTTLE_PDF", "20/min"),          # generated PDFs (CPU heavy)
        "share": env("THROTTLE_SHARE", "30/min"),      # shared ticket links (token guessing)
    },
    # How many reverse proxies append to X-Forwarded-For (Caddy = 1). DRF throttles and hub.services.net.client_ip
    # both take the address that many entries from the right, so a client can't spoof its IP with the header.
    "NUM_PROXIES": env_int("NUM_PROXIES", 1) if env_bool("USE_X_FORWARDED_FOR", False) else None,
    "EXCEPTION_HANDLER": "hub.views.common.exception_handler",
}
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=env_int("JWT_ACCESS_MINUTES", 60)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env_int("JWT_REFRESH_DAYS", 14)),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "SIGNING_KEY": env("JWT_SIGNING_KEY", SECRET_KEY),
    "USER_ID_FIELD": "id",
}

CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")

# ── Built-in firewall (hub/firewall.py) ──
FIREWALL_ENABLED = env_bool("FIREWALL_ENABLED", True)
FIREWALL_RATE_PER_MIN = env_int("FIREWALL_RATE_PER_MIN", 300)     # requests per IP per minute
FIREWALL_STRIKES = env_int("FIREWALL_STRIKES", 25)               # strikes in 15 min -> automatic ban
FIREWALL_BAN_MINUTES = env_int("FIREWALL_BAN_MINUTES", 60)
FIREWALL_TRUSTED_IPS = env_list("FIREWALL_TRUSTED_IPS", "127.0.0.1,::1")  # never blocked (your office / server)

# ── Real-time (Django Channels) ── the live café WebSocket at /api/ws/live
ASGI_APPLICATION = "config.asgi.application"
CHANNEL_REDIS_URL = env("CHANNEL_REDIS_URL", "")
CHANNEL_LAYERS = (
    {"default": {"BACKEND": "channels_redis.core.RedisChannelLayer", "CONFIG": {"hosts": [CHANNEL_REDIS_URL], "capacity": 200, "expiry": 30}}}
    if CHANNEL_REDIS_URL else {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
)
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "http://localhost:5173")
USE_X_FORWARDED_FOR = env_bool("USE_X_FORWARDED_FOR", False)
if env_bool("USE_X_FORWARDED_PROTO", False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"  # same as production, so tests see it

# ── Email ──────────────────────────────────────────────
# Resend (https://resend.com): set RESEND_API_KEY and every email goes out through its HTTPS API.
# Without a key, emails are printed to the console (development). SMTP still works via EMAIL_BACKEND=…smtp.EmailBackend
# (Resend SMTP: host smtp.resend.com, port 587, user "resend", password = the API key).
RESEND_API_KEY = env("RESEND_API_KEY", "")
# Signing secret (whsec_…) of the Resend webhook pointing at /api/webhooks/resend — powers live updates on Admin → Mail.
RESEND_WEBHOOK_SECRET = env("RESEND_WEBHOOK_SECRET", "")
# Resend plan limits. Codes, passwords and booking tickets keep EMAIL_CRITICAL_RESERVE of each day for themselves.
EMAIL_DAILY_LIMIT = env_int("EMAIL_DAILY_LIMIT", 100)
EMAIL_MONTHLY_LIMIT = env_int("EMAIL_MONTHLY_LIMIT", 3000)
EMAIL_CRITICAL_RESERVE = env_int("EMAIL_CRITICAL_RESERVE", 20)
EMAIL_BACKEND = env("EMAIL_BACKEND") or (
    "hub.mail_backends.ResendEmailBackend" if RESEND_API_KEY else "django.core.mail.backends.console.EmailBackend")
EMAIL_HOST = env("EMAIL_HOST", "")
EMAIL_PORT = env_int("EMAIL_PORT", 587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
EMAIL_TIMEOUT = env_int("EMAIL_TIMEOUT", 15)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "DQD Gaming <no-reply@dqdgaming.com>")
# Festival greetings: a friendly sender and a real inbox to reply to help them land in Gmail's Primary tab.
FESTIVAL_FROM_EMAIL = env("FESTIVAL_FROM_EMAIL", "")   # e.g. "DQD Gaming Hub <hello@dqdgaming.com>"; empty = DEFAULT_FROM_EMAIL
REPLY_TO_EMAIL = env("REPLY_TO_EMAIL", "")             # a mailbox someone reads, e.g. hello@dqdgaming.com
# Booking alerts go here; if empty, every active admin/super admin with an email gets them.
ADMIN_NOTIFY_EMAILS = env_list("ADMIN_NOTIFY_EMAILS", "")

# ── Business ───────────────────────────────────────────
GOOGLE_CLIENT_ID = env("GOOGLE_CLIENT_ID", "")
# Staff & admins confirm every sign-in with a one-time code emailed to them (2-step login).
ADMIN_LOGIN_OTP = env_bool("ADMIN_LOGIN_OTP", True)
# Optional: show live Google reviews on /reviews (Places API key restricted to the server IP + the place id of the venue).
GOOGLE_PLACES_API_KEY = env("GOOGLE_PLACES_API_KEY", "")
GOOGLE_PLACE_ID = env("GOOGLE_PLACE_ID", "")
GOOGLE_MAPS_QUERY = env("GOOGLE_MAPS_QUERY", "DQD Gaming Hub, Kadavanthra, Kochi")
# Calendarific (https://calendarific.com): optional. Only used twice a year to double-check festival dates.
CALENDARIFIC_API_KEY = env("CALENDARIFIC_API_KEY", "")
FRONTEND_URL = env("FRONTEND_URL", "http://localhost:5173").rstrip("/")
# Browser origins allowed to open the live WebSocket (defaults: the CORS origins + the site itself).
WEBSOCKET_ALLOWED_ORIGINS = env_list("WEBSOCKET_ALLOWED_ORIGINS", ",".join([*CORS_ALLOWED_ORIGINS, FRONTEND_URL]))
API_PUBLIC_URL = env("API_PUBLIC_URL", "http://localhost:8000").rstrip("/")
WHATSAPP_NUMBER = env("WHATSAPP_NUMBER", "917947105311")
VENUE_NAME = env("VENUE_NAME", "DQD Gaming Hub")
VENUE_ADDRESS = env("VENUE_ADDRESS", "")
VENUE_PHONE = env("VENUE_PHONE", "+91 7947105311")
BOOKING_MAX_HOURS = env_int("BOOKING_MAX_HOURS", 6)
BOOKING_MAX_DAYS_AHEAD = env_int("BOOKING_MAX_DAYS_AHEAD", 30)
LOYALTY_POINTS_PER_HOUR = env_int("LOYALTY_POINTS_PER_HOUR", 100)
OTP_TTL_MINUTES = env_int("OTP_TTL_MINUTES", 10)
# At most this many codes are emailed to one address per hour (stops inbox flooding and email-quota burning
# from many IPs; the per-IP "otp" throttle can't see that).
OTP_PER_TARGET_HOUR = env_int("OTP_PER_TARGET_HOUR", 6)

# ── Encryption & backups ───────────────────────────────
# Uploaded files are compressed + encrypted at rest (AES-256-GCM) inside the database with this key.
# Rotation: move the old key into FILE_ENCRYPTION_KEYS_OLD (comma separated, still readable), put a new key here,
# then run `manage.py files_migrate --apply --rotate`. Generate a key: python -c "import os,base64;print(base64.urlsafe_b64encode(os.urandom(32)).decode())"
FILE_ENCRYPTION_KEY = env("FILE_ENCRYPTION_KEY", "")
FILE_ENCRYPTION_KEYS_OLD = env("FILE_ENCRYPTION_KEYS_OLD", "")
# Decrypted hot public images kept in each web process (MB).
FILE_LRU_MB = env_int("FILE_LRU_MB", 32)
# Answer the public pages everybody opens before Django starts to work (hub/express.py). Production only.
EXPRESS_LANE = False
# Seconds that free times and price checks may reuse the game, its prices and the settings (hub/services/recent.py).
QUESTION_MEMORY = 0
# Backup files are encrypted with this passphrase. Keep it safe: without it a backup cannot be restored.
BACKUP_PASSPHRASE = env("BACKUP_PASSPHRASE", "")
BACKUP_DIR = BASE_DIR / "backups"

# ── Vitals, crash reports, version ─────────────────────
APP_VERSION = env("APP_VERSION", "2.0.0")
APP_COMMIT = env("GIT_COMMIT", "")
ERROR_REPORTS_KEEP = env_int("ERROR_REPORTS_KEEP", 500)  # newest crash reports kept; older ones are pruned
# Extra folders / mounts to show on the Vitals storage panel (comma separated), e.g. a host volume.
VITALS_EXTRA_PATHS = env_list("VITALS_EXTRA_PATHS", "")

# ── Celery (background jobs + schedules) ───────────────
from celery.schedules import crontab  # noqa: E402

CELERY_BROKER_URL = env("CELERY_BROKER_URL", "redis://localhost:6379/0")
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", CELERY_BROKER_URL)
# True = run tasks inline (handy for local dev without Redis). Keep False in production.
CELERY_TASK_ALWAYS_EAGER = env_bool("CELERY_TASK_ALWAYS_EAGER", False)
CELERY_TASK_EAGER_PROPAGATES = False
CELERY_TIMEZONE = TIME_ZONE
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1      # with acks_late: one task at a time per child, fair under load
CELERY_TASK_SOFT_TIME_LIMIT = 270          # task gets SoftTimeLimitExceeded first, then is killed at 300 s
CELERY_TASK_TIME_LIMIT = 300
from config import sizing as _sizing  # noqa: E402

CELERY_WORKER_CONCURRENCY = _sizing.celery_concurrency()  # CPUs, capped by RAM (CELERY_CONCURRENCY overrides)
CELERY_WORKER_MAX_TASKS_PER_CHILD = env_int("CELERY_MAX_TASKS_PER_CHILD", 200)        # recycle children (leaks)
CELERY_WORKER_MAX_MEMORY_PER_CHILD = env_int("CELERY_MAX_MEMORY_PER_CHILD_KB", 400_000)  # KB; recycle when bigger
CELERY_BROKER_TRANSPORT_OPTIONS = {"visibility_timeout": 3600}
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_RESULT_EXPIRES = 3600
CELERY_BEAT_SCHEDULE = {
    "monthly-backup": {"task": "hub.tasks.monthly_backup_task", "schedule": crontab(minute=15, hour=3, day_of_month=1)},
    # Birthday wishes at 8 AM, festival greetings at 12:05 AM; each runs again later as a catch-up (never sends twice).
    "birthday-wishes": {"task": "hub.tasks.birthday_wishes_task", "schedule": crontab(minute=0, hour=8)},
    "birthday-wishes-catchup": {"task": "hub.tasks.birthday_wishes_task", "schedule": crontab(minute=0, hour=13)},
    "season-check": {"task": "hub.tasks.season_check_task", "schedule": crontab(minute=5, hour=0)},
    "festival-greetings-catchup": {"task": "hub.tasks.festival_greetings_today_task", "schedule": crontab(minute=5, hour=10)},
    "festival-dates-check": {"task": "hub.tasks.festival_check_task", "schedule": crontab(minute=30, hour=6, day_of_month=1, month_of_year="1,6")},
    "weekly-cleanup": {"task": "hub.tasks.cleanup_task", "schedule": crontab(minute=30, hour=4, day_of_week=1)},
    # Live café follows the booking calendar (reserved -> occupied -> free) and finished bookings earn points.
    "live-sync": {"task": "hub.tasks.live_sync_task", "schedule": 60.0},
    "auto-complete-bookings": {"task": "hub.tasks.auto_complete_task", "schedule": crontab(minute="*/10")},
    # Bulk email paused at the daily limit continues when the limit resets (midnight UTC).
    "resume-paused-emails": {"task": "hub.tasks.resume_broadcasts_task", "schedule": crontab(minute="*/30")},
}

# Throttle counters live in the cache; Redis keeps limits consistent across workers.
CACHE_URL = env("CACHE_URL", "")
CACHES = {
    "default": (
        {"BACKEND": "config.cache.SharedRedisCache", "LOCATION": CACHE_URL, "KEY_PREFIX": "dqd",
         "OPTIONS": {"socket_connect_timeout": 2, "socket_timeout": 2}}
        if CACHE_URL
        else {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
    )
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", "INFO")},
}

