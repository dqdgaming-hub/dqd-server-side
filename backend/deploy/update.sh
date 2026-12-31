#!/usr/bin/env bash
# Update the server to the latest code: pull (if this is a git checkout), build, switch over. Visitors don't notice: the new
# API starts next to the old one, which stops when the new one answers. Migrations run automatically.
#     bash backend/deploy/update.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACK="$ROOT/backend"
[ "$(id -u)" -eq 0 ] && SUDO="" || SUDO="sudo"
cd "$ROOT"
if [ "${1:-}" != "--pulled" ]; then
  for d in "$ROOT" "$BACK"; do
    if [ -d "$d/.git" ]; then echo "▶ git pull in $d"; git -C "$d" pull --ff-only; fi
  done
  exec bash "$BACK/deploy/update.sh" --pulled   # go on with the version of this script that was just pulled
fi

cd "$BACK"
sed -i 's/\r$//' .env.production   # tolerate a file edited on Windows
setting() { sed -n "s/^$1=//p" .env.production | tail -1; }
echo "▶ Fitting the containers to this VM"
bash deploy/tune-host.sh || echo "  (kernel settings skipped)"
bash deploy/size-host.sh --save

COMPOSE=($SUDO docker compose -f docker-compose.prod.yml)
[ -z "$(setting PRIVATE_IP)" ] || COMPOSE+=(-f deploy/two-servers.yml)
COMPOSE+=(--env-file .env.production)
HELPER=$(setting HELPER)           # set on a second server, which only answers requests (DEPLOYMENT.md → "Two servers")
api() { "${COMPOSE[@]}" ps -q backend 2>/dev/null || true; }
answers() {                        # wait up to 5 minutes for the API in container $1, less when it keeps crashing
  for _ in $(seq 1 100); do
    $SUDO docker exec "$1" python -IS docker/healthcheck.py >/dev/null 2>&1 && return 0
    [ "$($SUDO docker inspect -f '{{.RestartCount}}' "$1")" -lt 3 ] || return 1
    sleep 3
  done
  return 1
}

echo "▶ Building"
"${COMPOSE[@]}" build backend worker
if [ -z "$HELPER" ]; then
  echo "▶ Checking the web server settings"   # a mistake in there would take the site down, so look before switching over
  log=$(mktemp)
  "${COMPOSE[@]}" run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>"$log" || {
    tail -5 "$log" >&2; echo "✖ deploy/Caddyfile.api has a mistake. Nothing was changed." >&2; exit 1; }
  "${COMPOSE[@]}" up -d db redis
fi

echo "▶ Switching the API over"
old=$(api)
if [ -n "$old" ] && [ -z "$(setting PRIVATE_IP)" ]; then
  # Usually one is running; two when the last update was cut off halfway. One more than that is the new version.
  "${COMPOSE[@]}" rm -f backend >/dev/null 2>&1 || true
  "${COMPOSE[@]}" up -d --no-deps --no-recreate --scale backend=$(( $(wc -l <<< "$old") + 1 )) backend
  new=$(api | grep -vxF "$old" | head -1 || true)
  if ! answers "$new"; then
    $SUDO docker logs --tail 40 "$new" >&2 || true
    $SUDO docker rm -f "$new" >/dev/null || true
    echo "✖ The new version doesn't start (its last lines are above). The old one is still running." >&2
    exit 1
  fi
  $SUDO docker stop $old >/dev/null   # lets it finish what it is doing
  $SUDO docker rm $old >/dev/null
else   # with two servers the other one answers meanwhile
  "${COMPOSE[@]}" up -d --no-deps backend
  answers "$(api | head -1)" || { echo "✖ API not healthy — see: ${COMPOSE[*]} logs --tail 100 backend" >&2; exit 1; }
fi

if [ -z "$HELPER" ]; then
  "${COMPOSE[@]}" up -d --no-recreate --remove-orphans backend   # clears away containers of older versions
  "${COMPOSE[@]}" up -d worker caddy
  # The Caddyfile is mounted into the container, which only reads it when it starts.
  "${COMPOSE[@]}" exec -T caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - deploy/Caddyfile.api || "${COMPOSE[@]}" restart caddy
fi
$SUDO docker image prune -f >/dev/null
echo "  Done: the new version is running."
if [ -z "$HELPER" ] && ! crontab -l 2>/dev/null | grep -q 'deploy/backup-db.sh'; then
  echo "  Note: this user has no daily database backup scheduled. bash $BACK/deploy/oracle-setup.sh adds it."
fi
