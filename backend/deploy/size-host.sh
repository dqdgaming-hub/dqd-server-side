#!/usr/bin/env bash
# Print container CPU / memory limits for docker-compose.prod.yml, sized from this VM's nproc and /proc/meminfo.
# Copy the lines you want into .env.production (values already there win; nothing is written for you).
#     bash backend/deploy/size-host.sh
set -euo pipefail
cpus=$(nproc)
mem_mb=$(( $(awk '/^MemTotal:/ {print $2}' /proc/meminfo) / 1024 ))
avail=$(( mem_mb - 768 ))   # leave ~768 MB for the OS, Docker and fail2ban
[ "$avail" -lt 512 ] && avail=512

# Share of RAM: Postgres 30 %, API 25 %, Celery 15 %, Redis 8 %, Caddy 3 %, beat fixed 384 MB.
pg=$(( avail * 30 / 100 )); api=$(( avail * 25 / 100 )); wk=$(( avail * 15 / 100 ))
rd=$(( avail * 8 / 100 )); cd=$(( avail * 3 / 100 ))
[ "$pg" -lt 256 ] && pg=256; [ "$cd" -lt 128 ] && cd=128; [ "$rd" -lt 128 ] && rd=128; [ "$wk" -lt 384 ] && wk=384; [ "$api" -lt 512 ] && api=512
half=$(( cpus > 1 ? cpus / 2 : 1 ))

# Postgres connections: web workers × pool (4) + Celery children + beat + 15 spare for migrations / psql / backups.
web=$(( 2 * half + 1 )); by_ram=$(( (api - 192) / 180 )); [ "$by_ram" -lt "$web" ] && web=$by_ram; [ "$web" -lt 2 ] && web=2
celery=$half; [ "$celery" -lt 2 ] && celery=2
conns=$(( web * 4 + celery + 1 + 15 )); [ "$conns" -lt 50 ] && conns=50

cat <<EOF
# ── sized for ${cpus} CPUs / ${mem_mb} MB on $(date +%F) by deploy/size-host.sh ──
DB_CPUS=${half}
DB_MEM_LIMIT=${pg}m
PG_MAX_CONNECTIONS=${conns}
API_CPUS=${half}
API_MEM_LIMIT=${api}m
WORKER_CPUS=${half}
WORKER_MEM_LIMIT=${wk}m
REDIS_CPUS=1
REDIS_MEM_LIMIT=${rd}m
CADDY_CPUS=1
CADDY_MEM_LIMIT=${cd}m
# inside the API container this gives about ${web} gunicorn workers; Celery runs ${celery} children
EOF
