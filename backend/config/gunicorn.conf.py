"""Gunicorn settings for production (Dockerfile `prod` target: gunicorn -c config/gunicorn.conf.py config.asgi:application).

Workers come from config/sizing.py: (2 × CPUs) + 1, capped by the container's RAM. Override any value with the
environment variables below (in .env.production or docker-compose.prod.yml).
"""
import gc
import os

from config import sizing

bind = os.environ.get("GUNICORN_BIND", "0.0.0.0:8000")
# ASGI (uvicorn) so the live café WebSocket works. Every worker answers several requests at a time (one thread each,
# config/handler.py) but Python runs one of them at a time, so more workers = more CPUs in use — hence (2 × CPUs) + 1.
worker_class = os.environ.get("GUNICORN_WORKER_CLASS", "uvicorn_worker.UvicornWorker")
workers = sizing.web_workers()
threads = int(os.environ.get("GUNICORN_THREADS", "1"))  # only used by the gthread (WSGI) worker class

# Load the app once, in the master process, and fork the workers from it. They share that memory (one more worker costs
# about 40 MB instead of 130) and are ready at once, also when one is replaced after `max_requests`.
preload_app = os.environ.get("GUNICORN_PRELOAD", "1") != "0"

# Timeouts: a stuck worker is killed after `timeout`; on deploy / SIGTERM, workers get `graceful_timeout` to finish
# what they are doing (keep docker compose stop_grace_period above it). Caddy keeps connections alive in front.
timeout = int(os.environ.get("GUNICORN_TIMEOUT", "60"))
graceful_timeout = int(os.environ.get("GUNICORN_GRACEFUL_TIMEOUT", "30"))
keepalive = int(os.environ.get("GUNICORN_KEEPALIVE", "15"))  # > Caddy's idle reuse, < its idle timeout

# Recycle workers after this many requests (+ random jitter so they don't all restart together): caps slow leaks.
max_requests = int(os.environ.get("GUNICORN_MAX_REQUESTS", "20000"))
max_requests_jitter = int(os.environ.get("GUNICORN_MAX_REQUESTS_JITTER", "4000"))

worker_tmp_dir = "/dev/shm" if os.path.isdir("/dev/shm") else None  # heartbeat file off the overlay disk
limit_request_line = 8190
limit_request_fields = 100
limit_request_field_size = 8190
forwarded_allow_ips = os.environ.get("FORWARDED_ALLOW_IPS", "*")  # only Caddy can reach this port (no ports: in compose)
# Caddy already writes an access log (logs/caddy/access.log). GUNICORN_ACCESS_LOG=- writes a second one to `docker logs`.
accesslog = os.environ.get("GUNICORN_ACCESS_LOG") or None
errorlog = "-"
loglevel = os.environ.get("GUNICORN_LOG_LEVEL", "info")


def on_starting(server):  # pragma: no cover - logs the sizing once at boot
    server.log.info("sizing: %s", " ".join(f"{k}={v}" for k, v in sizing.summary().items()))


def when_ready(server):  # pragma: no cover - runs in the master, right before the first worker is forked
    if preload_app:
        from config import asgi, warmup

        warmup.run(asgi.django_app)
        # Hide what is loaded from the garbage collector: walking through it would copy the shared memory.
        gc.collect()
        gc.freeze()
