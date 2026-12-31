#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────────────────────
# DQD Gaming Hub — one-shot server setup for an Oracle Cloud "Always Free" VM (also works on any
# Ubuntu 22.04 / 24.04 VPS, e.g. AI Cloud, DigitalOcean, Hetzner).
#
# What it does: installs Docker, opens ports 80/443 in the VM firewall, adds swap on small machines,
# writes backend/.env.production (random secrets + your domain + Resend key), builds and starts the
# API stack with automatic HTTPS for api.<domain> (Caddy + Let's Encrypt), creates the super admin and a
# daily DB backup. The website is NOT on this server — it is deployed on Netlify (see DEPLOYMENT.md).
#
# Run it on the server, from the project folder that holds backend/:
#     bash backend/deploy/oracle-setup.sh
# Safe to re-run: existing settings and data are kept.
# ─────────────────────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACK="$ROOT/backend"
ENVF="$BACK/.env.production"
say()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
note() { printf '  \033[0;33m%s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

[ -d "$BACK" ] || die "Run this from the project folder that contains backend/."
[ "$(id -u)" -eq 0 ] && SUDO="" || SUDO="sudo"

# ── 1. packages + Docker ─────────────────────────────────────────────────────────────────────
say "Installing system packages and Docker"
$SUDO apt-get update -y
$SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git openssl python3 iptables-persistent netfilter-persistent cron
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | $SUDO sh          # official Docker install script
fi
$SUDO systemctl enable --now docker
$SUDO usermod -aG docker "${SUDO_USER:-$USER}" || true
DOCKER="$SUDO docker"

# ── 2. swap on small VMs (the AMD micro has 1 GB RAM) ────────────────────────────────────────
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 3000 ] && [ -z "$(swapon --show --noheadings)" ]; then
  say "Adding 2 GB swap (RAM is ${MEM_MB} MB)"
  $SUDO fallocate -l 2G /swapfile && $SUDO chmod 600 /swapfile && $SUDO mkswap /swapfile && $SUDO swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
fi
bash "$BACK/deploy/tune-host.sh" || note "Kernel settings for small VMs were skipped."

# ── 3. VM firewall: Oracle images block everything except SSH ────────────────────────────────
say "Opening ports 80 and 443 in the VM firewall"
for p in 80 443; do
  $SUDO iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || $SUDO iptables -I INPUT 6 -m state --state NEW -p tcp --dport "$p" -j ACCEPT
done
$SUDO iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || $SUDO iptables -I INPUT 6 -p udp --dport 443 -j ACCEPT
$SUDO netfilter-persistent save >/dev/null 2>&1 || true
note "Also open TCP 80 + 443 (and UDP 443) in the Oracle Cloud console: Networking → Virtual Cloud Networks →"
note "your VCN → Security Lists → Default → Add Ingress Rules (source 0.0.0.0/0). This script can't do that part."

# ── 4. production settings ───────────────────────────────────────────────────────────────────
rand() { openssl rand -base64 64 | tr -dc 'A-Za-z0-9' | head -c "${1:-50}"; }
fernet() { python3 -c 'import base64,os;print(base64.urlsafe_b64encode(os.urandom(32)).decode())'; }
set_kv() {  # set_kv KEY VALUE — replace or append in .env.production
  local k="$1" v="$2" esc
  esc=$(printf '%s' "$v" | sed -e 's/[\/&|]/\\&/g')
  if grep -qE "^${k}=" "$ENVF"; then sed -i -E "s|^${k}=.*|${k}=${esc}|" "$ENVF"; else printf '%s=%s\n' "$k" "$v" >> "$ENVF"; fi
}
get_kv() { grep -E "^$1=" "$ENVF" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '\r'; }

[ -f "$ENVF" ] && sed -i 's/\r$//' "$ENVF"   # a file edited on Windows may carry CRLF line endings
if [ ! -f "$ENVF" ] || grep -q 'CHANGE_ME' "$ENVF" || [ -z "$(get_kv DOMAIN)" ]; then
  say "Production settings (backend/.env.production)"
  [ -f "$ENVF" ] || : > "$ENVF"
  read -rp "  Your domain (e.g. dqdgaming.com): " DOMAIN
  [ -n "$DOMAIN" ] || die "A domain is needed for HTTPS."
  read -rp "  Email for SSL certificate notices (Let's Encrypt): " ACME
  read -rsp "  Resend API key (re_…, Enter to add later): " RESEND; echo
  read -rp "  Send emails from [DQD Gaming Hub <no-reply@$DOMAIN>]: " FROM
  FROM=${FROM:-"DQD Gaming Hub <no-reply@$DOMAIN>"}
  DBPASS=$(rand 32)
  API="https://api.$DOMAIN"
  ORIGINS="https://$DOMAIN,https://www.$DOMAIN"
  for kv in \
    "DJANGO_SETTINGS_MODULE=config.settings.production" "DOMAIN=$DOMAIN" "API_DOMAIN=api.$DOMAIN" "ACME_EMAIL=$ACME" \
    "DJANGO_ALLOWED_HOSTS=api.$DOMAIN" "DJANGO_TIME_ZONE=Asia/Kolkata" \
    "FRONTEND_URL=https://$DOMAIN" "API_PUBLIC_URL=$API" "CORS_ALLOWED_ORIGINS=$ORIGINS" "CSRF_TRUSTED_ORIGINS=$ORIGINS" \
    "WEBSOCKET_ALLOWED_ORIGINS=$ORIGINS" "USE_X_FORWARDED_FOR=True" "SECURE_SSL_REDIRECT=True" \
    "DB_ENGINE=django.db.backends.postgresql" "DB_NAME=dqdgaming" "DB_USER=dqd" "DB_HOST=db" "DB_PORT=5432" \
    "POSTGRES_DB=dqdgaming" "POSTGRES_USER=dqd" \
    "CELERY_TASK_ALWAYS_EAGER=False" "CELERY_BROKER_URL=redis://redis:6379/0" "CELERY_RESULT_BACKEND=redis://redis:6379/1" \
    "CACHE_URL=redis://redis:6379/2" "CHANNEL_REDIS_URL=redis://redis:6379/3" \
    "EMAIL_BACKEND=" "DEFAULT_FROM_EMAIL=$FROM" "ADMIN_LOGIN_OTP=True" "FIREWALL_ENABLED=True"; do
    set_kv "${kv%%=*}" "${kv#*=}"
  done
  [ -n "$RESEND" ] && set_kv RESEND_API_KEY "$RESEND"
  [ "$(get_kv RESEND_API_KEY)" = "CHANGE_ME" ] && set_kv RESEND_API_KEY ""
  # secrets: only generated when missing — re-running never rotates them (that would lock everyone out)
  for k in DJANGO_SECRET_KEY JWT_SIGNING_KEY BACKUP_PASSPHRASE; do
    v=$(get_kv "$k"); { [ -z "$v" ] || [ "$v" = "CHANGE_ME" ]; } && set_kv "$k" "$(rand 64)"
  done
  v=$(get_kv FILE_ENCRYPTION_KEY); { [ -z "$v" ] || [ "$v" = "CHANGE_ME" ]; } && set_kv FILE_ENCRYPTION_KEY "$(fernet)"
  v=$(get_kv DB_PASSWORD); if [ -z "$v" ] || [ "$v" = "CHANGE_ME" ]; then set_kv DB_PASSWORD "$DBPASS"; set_kv POSTGRES_PASSWORD "$DBPASS"; fi
  chmod 600 "$ENVF"
  note "Saved. Back it up somewhere safe: without FILE_ENCRYPTION_KEY and BACKUP_PASSPHRASE, images and backups can't be read."
fi
DOMAIN=$(get_kv DOMAIN)
API_DOMAIN=$(get_kv API_DOMAIN); API_DOMAIN=${API_DOMAIN:-api.$DOMAIN}

# ── 5. build + start ─────────────────────────────────────────────────────────────────────────
cd "$BACK"
if [ -n "$(get_kv HELPER)" ]; then   # it only answers requests: no database, no jobs, no Caddy, no backups of its own
  say "This is the second server (HELPER in .env.production): building and starting its API"
  exec bash deploy/update.sh --pulled
fi
bash deploy/size-host.sh --save   # container limits for this VM's CPUs and memory
COMPOSE=($DOCKER compose -f docker-compose.prod.yml)
[ -z "$(get_kv PRIVATE_IP)" ] || COMPOSE+=(-f deploy/two-servers.yml)
COMPOSE+=(--env-file .env.production)
say "Building and starting the API stack — the first build takes a few minutes"
"${COMPOSE[@]}" up -d --build --remove-orphans

say "Waiting for the API to be healthy"
for i in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T backend python -IS docker/healthcheck.py 2>/dev/null; then
    echo "  API is up."; break
  fi
  [ "$i" -eq 60 ] && die "The API didn't come up. Check: ${COMPOSE[*]} logs backend"
  sleep 5
done
"${COMPOSE[@]}" exec -T backend python manage.py check --deploy --fail-level ERROR || note "Review the deploy check warnings above."

# ── 6. super admin ───────────────────────────────────────────────────────────────────────────
HAS_SA=$("${COMPOSE[@]}" exec -T backend python manage.py shell -c "from hub.models import User; print(User.objects.filter(role='super_admin').exists())" 2>/dev/null | tail -1)
if [ "$HAS_SA" != "True" ]; then
  say "Create the super admin account"
  "${COMPOSE[@]}" exec backend python manage.py createsuperuser
fi

# ── 7. daily database backup (02:30, keeps 14 days) ──────────────────────────────────────────
say "Scheduling a daily database backup"
# Started with bash instead of being made executable: git counts that as a local change, and the next `git pull` stops.
CRON="30 2 * * * bash $BACK/deploy/backup-db.sh >> $ROOT/backups-db/backup.log 2>&1"
mkdir -p "$ROOT/backups-db"
# `|| true`: on a new server there is nothing to list, which must not stop the script before the job is added.
( crontab -l 2>/dev/null | grep -v 'deploy/backup-db.sh' || true; echo "$CRON" ) | crontab -

# ── 8. done ──────────────────────────────────────────────────────────────────────────────────
IP=$(curl -fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
say "All set!"
echo "  DNS:  A record  $API_DOMAIN → $IP"
echo "  API:  https://$API_DOMAIN/api/health   (certificate is issued on the first visit)"
echo "  Website: deploy frontend/ on Netlify (DEPLOYMENT.md § 4), then point $DOMAIN and www.$DOMAIN to Netlify."
echo "  Test email:   ${COMPOSE[*]} exec backend python manage.py trigger test-email you@example.com"
echo "  Update later: bash backend/deploy/update.sh"
