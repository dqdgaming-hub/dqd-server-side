#!/bin/sh
# Container entrypoint: wait for the database, run migrations (web role only), then exec the command.
set -e

if [ -n "$DB_HOST" ]; then
  echo "Waiting for database at $DB_HOST:${DB_PORT:-5432}…"
  python - <<'PY'
import os, socket, time
host, port = os.environ["DB_HOST"], int(os.environ.get("DB_PORT", "5432"))
for _ in range(60):
    try:
        socket.create_connection((host, port), timeout=2).close()
        break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit("Database not reachable")
PY
fi

# Log what this container was sized to (CPUs / RAM from the cgroup limit -> workers, Celery children, DB pool).
python -m config.sizing 2>/dev/null | sed 's/^/sizing: /' || true

if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  python manage.py migrate --noinput
fi

exec "$@"
