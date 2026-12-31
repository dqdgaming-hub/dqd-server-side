# syntax=docker/dockerfile:1
# DQD Gaming v2 API — one image, two targets: `dev` (runserver, autoreload) and `prod` (gunicorn + uvicorn workers, ASGI).

FROM python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
RUN useradd --create-home --uid 10001 app \
 && mkdir -p /app/backups \
 && chown -R app:app /app
USER app
EXPOSE 8000
ENTRYPOINT ["sh", "/app/docker/entrypoint.sh"]

FROM base AS dev
ENV DJANGO_SETTINGS_MODULE=config.settings.development
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

FROM base AS prod
# Byte-code for Python's own library and the app (the slim image comes without it): everything starts in half the time.
USER root
RUN python -m compileall -q "$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')" /app || true
USER app
# Worker count, timeouts and recycling live in config/gunicorn.conf.py and are sized from the container's CPUs and
# memory limit at start (config/sizing.py). Set WEB_CONCURRENCY only to force a number.
# MALLOC_*: give memory back after a big job (a photo, a PDF) instead of keeping it for each thread.
ENV DJANGO_SETTINGS_MODULE=config.settings.production \
    MALLOC_ARENA_MAX=2 \
    MALLOC_TRIM_THRESHOLD_=131072
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 CMD ["python", "-IS", "docker/healthcheck.py"]
# ASGI so the live café WebSocket (/api/ws/live) works; Caddy already proxies /api/* including upgrades.
CMD ["gunicorn", "-c", "config/gunicorn.conf.py", "config.asgi:application"]
