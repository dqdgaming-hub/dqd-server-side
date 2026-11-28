#!/usr/bin/env bash
# Redeploy after code changes: pull (if this is a git checkout), rebuild, restart. Migrations run automatically.
#     bash backend/deploy/update.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACK="$ROOT/backend"
[ "$(id -u)" -eq 0 ] && SUDO="" || SUDO="sudo"
cd "$ROOT"
for d in "$ROOT" "$BACK" "$ROOT/frontend"; do
  if [ -d "$d/.git" ]; then echo "▶ git pull in $d"; git -C "$d" pull --ff-only; fi
done
cd "$BACK"
sed -i 's/\r$//' .env.production   # tolerate a file edited on Windows
MODE=$(grep -E '^DEPLOY_MODE=' .env.production | cut -d= -f2-); MODE=${MODE:-full}
FILES=(-f docker-compose.prod.yml)
[ "$MODE" = "api" ] && FILES+=(-f docker-compose.api.yml)
COMPOSE=($SUDO docker compose "${FILES[@]}" --env-file .env.production)
echo "▶ Building and restarting ($MODE)"
"${COMPOSE[@]}" up -d --build --remove-orphans
$SUDO docker image prune -f >/dev/null
echo "▶ Waiting for the API"
for i in $(seq 1 40); do
  "${COMPOSE[@]}" exec -T backend python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status==200 else 1)" 2>/dev/null && { echo "  healthy"; exit 0; }
  sleep 5
done
echo "✖ API not healthy — see: ${COMPOSE[*]} logs --tail 100 backend" >&2
exit 1
