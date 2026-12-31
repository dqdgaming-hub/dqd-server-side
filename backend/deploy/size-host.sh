#!/usr/bin/env bash
# Container CPU / memory limits for docker-compose.prod.yml, worked out from this VM's CPUs and RAM.
#     bash backend/deploy/size-host.sh          # print them
#     bash backend/deploy/size-host.sh --save   # write them into .env.production (the setup and update scripts do this)
# Saved values get a block of their own at the end of the file, replaced on every run. A value you set yourself, anywhere
# else in the file, always wins: it is left out of the block.
set -euo pipefail
ENVF="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.env.production"
cpus=${SIZE_CPUS:-$(nproc)}
mem_mb=${SIZE_MEM_MB:-$(( $(awk '/^MemTotal:/ {print $2}' /proc/meminfo) / 1024 ))}

small() {
  # About 1 GB. The limits are safety nets and add up to more than there is; `*_KEEP` is what decides: memory that stays
  # in RAM for the website and the database while the background jobs are swapped out.
  cat <<EOT
API_CPUS=${cpus}
API_MEM_LIMIT=420m
API_MEM_KEEP=210m
DB_POOL_MAX=3
FILE_LRU_MB=6
DB_CPUS=${cpus}
DB_MEM_LIMIT=320m
DB_MEM_KEEP=100m
DB_SHM_SIZE=64m
PG_SHARED_BUFFERS=48MB
PG_MAX_CONNECTIONS=30
WORKER_CPUS=1
WORKER_MEM_LIMIT=320m
CELERY_MAX_MEMORY_PER_CHILD_KB=200000
REDIS_CPUS=1
REDIS_MEM_LIMIT=80m
REDIS_MAXMEMORY=40mb
CADDY_CPUS=${cpus}
CADDY_MEM_LIMIT=128m
CADDY_GOMEMLIMIT=80MiB
EOT
}

normal() {
  local avail=$(( mem_mb - 768 )) pg api wk rd cd half web by_ram celery conns   # ~768 MB for the OS, Docker and fail2ban
  [ "$avail" -lt 512 ] && avail=512
  # Share of RAM: Postgres 30 %, API 25 %, background jobs 15 %, Redis 8 %, Caddy 3 %.
  pg=$(( avail * 30 / 100 )); api=$(( avail * 25 / 100 )); wk=$(( avail * 15 / 100 ))
  rd=$(( avail * 8 / 100 )); cd=$(( avail * 3 / 100 ))
  [ "$pg" -lt 256 ] && pg=256; [ "$cd" -lt 128 ] && cd=128; [ "$rd" -lt 128 ] && rd=128; [ "$wk" -lt 384 ] && wk=384; [ "$api" -lt 512 ] && api=512
  half=$(( cpus > 1 ? cpus / 2 : 1 ))
  # Postgres connections: web workers × pool (4) + Celery children + clock + 15 spare for migrations / psql / backups.
  web=$(( 2 * half + 1 )); by_ram=$(( (api - 282) / 70 )); [ "$by_ram" -lt "$web" ] && web=$by_ram; [ "$web" -lt 2 ] && web=2
  grep -qs '^PRIVATE_IP=.' "$ENVF" && web=$(( web * 2 ))   # a second server opens as many again
  celery=$half; [ "$celery" -lt 2 ] && celery=2
  conns=$(( web * 4 + celery + 1 + 15 )); [ "$conns" -lt 50 ] && conns=50
  cat <<EOT
API_CPUS=${half}
API_MEM_LIMIT=${api}m
API_MEM_KEEP=$(( api / 2 ))m
DB_CPUS=${half}
DB_MEM_LIMIT=${pg}m
DB_MEM_KEEP=$(( pg / 2 ))m
PG_MAX_CONNECTIONS=${conns}
WORKER_CPUS=${half}
WORKER_MEM_LIMIT=${wk}m
REDIS_CPUS=1
REDIS_MEM_LIMIT=${rd}m
CADDY_CPUS=1
CADDY_MEM_LIMIT=${cd}m
CADDY_GOMEMLIMIT=$(( cd * 3 / 4 ))MiB
EOT
}

[ "$mem_mb" -lt 1500 ] && values=$(small) || values=$(normal)
first="# >>> sized for ${cpus} CPUs / ${mem_mb} MB by deploy/size-host.sh (replaced on every update; your own values go above this line)"
last="# <<< sized"

if [ "${1:-}" != "--save" ]; then
  printf '%s\n%s\n%s\n' "$first" "$values" "$last"
  exit 0
fi

[ -f "$ENVF" ] || { echo "There is no $ENVF yet: run deploy/oracle-setup.sh first." >&2; exit 1; }
new=$(mktemp "$ENVF.XXXXXX")          # written next to the old file and swapped in whole: the secrets in it are never at risk
trap 'rm -f "$new"' EXIT
# Leave out the old block: only lines that this script writes, so a line you added in between (or a lost end mark) is safe.
keys=$({ small; normal; } | cut -d= -f1 | sort -u | tr '\n' ' ')
tr -d '\r' < "$ENVF" | awk -v keys="$keys" '
  BEGIN { n = split(keys, k, " "); for (i = 1; i <= n; i++) ours[k[i]] = 1 }
  /^# >>> sized / { block = 1; next }
  /^# <<< sized/  { block = 0; next }
  block { name = $0; sub(/^# /, "", name); sub(/[=:].*/, "", name); if (name in ours) next }
  { print }' > "$new"
if [ "$mem_mb" -lt 1500 ] && grep -qx 'WEB_CONCURRENCY=3' "$new"; then
  sed -i '/^WEB_CONCURRENCY=3$/d' "$new"
  echo "  Removed WEB_CONCURRENCY=3 (an earlier setup script wrote it): two web processes suit ${mem_mb} MB better."
fi
{
  echo "$first"
  while IFS= read -r line; do
    if grep -qE "^${line%%=*}=." "$new"; then echo "# ${line%%=*}: your own value above is used"; else echo "$line"; fi
  done <<< "$values"
  echo "$last"
} > "$new.block"
cat "$new.block" >> "$new"; rm -f "$new.block"
chmod 600 "$new"; mv "$new" "$ENVF"; trap - EXIT
echo "  Container limits for ${cpus} CPUs / ${mem_mb} MB saved in $(basename "$ENVF")."
