#!/usr/bin/env bash
# Daily PostgreSQL dump (cron, set up by oracle-setup.sh). Keeps 14 days in <project>/backups-db.
# Restore: gunzip -c backups-db/dqd-YYYY-MM-DD.sql.gz | docker compose -f docker-compose.prod.yml --env-file .env.production exec -T db psql -U dqd dqdgaming
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACK="$ROOT/backend"
OUT="$ROOT/backups-db"
mkdir -p "$OUT"
cd "$BACK"
DBU=$(grep -E '^POSTGRES_USER=' .env.production | cut -d= -f2- | tr -d '\r')
DBN=$(grep -E '^POSTGRES_DB=' .env.production | cut -d= -f2- | tr -d '\r')
[ "$(id -u)" -eq 0 ] && SUDO="" || SUDO="sudo"
FILE="$OUT/dqd-$(date +%F).sql.gz"
$SUDO docker compose -f docker-compose.prod.yml --env-file .env.production exec -T db pg_dump -U "${DBU:-dqd}" "${DBN:-dqdgaming}" | gzip > "$FILE"
chmod 600 "$FILE"
find "$OUT" -name 'dqd-*.sql.gz' -mtime +14 -delete
echo "$(date -Is) backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
