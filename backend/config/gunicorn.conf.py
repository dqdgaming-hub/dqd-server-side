"""Gunicorn settings for production (Dockerfile `prod` target: gunicorn -c config/gunicorn.conf.py config.asgi:application).

Workers come from config/sizing.py: (2 × CPUs) + 1, capped by the container's RAM. Override any value with the
environment variables below (in .env.production or docker-compose.prod.yml).
"""
import os

from config import sizing

bind = os.environ.get("GUNICORN_BIND", "0.0.0.0:8000")
# ASGI (uvicorn) so the live café WebSocket works. Django runs sync views on one thread per worker under ASGI,
# so the number of workers *is* the number of requests handled in parallel — hence (2 × CPUs) + 1.
worker_class = os.environ.get("GUNICORN_WORKER_CLASS", "uvicorn_worker.UvicornWorker")
workers = sizing.web_workers()
threads = int(os.environ.get("GUNICORN_THREADS", "1"))  # only used by the gthread (WSGI) worker class

# Timeouts: a stuck worker is killed after `timeout`; on deploy / SIGTERM, workers get `graceful_timeout` to finish
# what they are doing (keep docker compose stop_grace_period above it). Caddy keeps connections alive in front.
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "60"))
graceful_timeout = int(os.environ.get("GUNICORN_GRACEFUL_TIMEOUT", "30"))
keepalive = int(os.environ.get("GUNICORN_KEEPALIVE", "15"))  # > Caddy's idle reuse, < its idle timeout

# Recycle workers after this many requests (+ random jitter so they don't all restart together): caps slow leaks.
max_requests = int(os.environ.get("GUNICORN_MAX_REQUESTS", "2000"))
max_requests_jitter = int(os.environ.get("GUNICORN_MAX_REQUESTS_JITTER", "200"))

worker_tmp_dir = "/dev/shm" if os.path.isdir("/dev/shm") else None  # heartbeat file off the overlay disk
limit_request_line = 8190
limit_request_fields = 100
limit_request_field_size = 8190
forwarded_allow_ips = os.environ.get("FORWARDED_ALLOW_IPS", "*")  # only Caddy can reach this port (no ports: in compose)
accesslog = "-"
errorlog = "-"
loglevel = os.environ.get("GUNICORN_LOG_LEVEL", "info")


def on_starting(server):  # pragma: no cover - logs the sizing once at boot
    server.log.info("sizing: %s", " ".join(f"{k}={v}" for k, v in sizing.summary().items()))
