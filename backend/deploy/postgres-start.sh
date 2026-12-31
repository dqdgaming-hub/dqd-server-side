#!/bin/sh
# Start PostgreSQL with memory settings computed from the RAM it can use (cgroup limit, else the host's MemTotal).
# Mounted into the db container by docker-compose.prod.yml; hands over to the official entrypoint (first-run init
# still works). Every value can be overridden: PG_SHARED_BUFFERS=1GB, PG_WORK_MEM=16MB, PG_MAX_CONNECTIONS=120 …
set -eu

mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
limit=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo max)
if [ "$limit" != "max" ] && [ "$limit" -gt 0 ] 2>/dev/null && [ $((limit / 1024)) -lt "$mem_kb" ]; then
  mem_kb=$((limit / 1024))
fi
mem_mb=$((mem_kb / 1024))
cpus=$(nproc)

# The box is shared with the API, Celery and Redis, so Postgres takes its share of *its* limit:
#   shared_buffers 25 % (max 8 GB), effective_cache_size 70 %, maintenance_work_mem 6 % (max 1 GB),
#   work_mem = 25 % of RAM spread over max_connections × 2 sorts (min 4 MB, max 64 MB).
max_conn=${PG_MAX_CONNECTIONS:-100}
sb=$((mem_mb / 4)); [ "$sb" -gt 8192 ] && sb=8192; [ "$sb" -lt 64 ] && sb=64
ecs=$((mem_mb * 70 / 100))
mwm=$((mem_mb * 6 / 100)); [ "$mwm" -gt 1024 ] && mwm=1024; [ "$mwm" -lt 32 ] && mwm=32
wm=$((mem_mb / 4 / (max_conn * 2))); [ "$wm" -lt 4 ] && wm=4; [ "$wm" -gt 64 ] && wm=64
workers=$cpus; [ "$workers" -lt 2 ] && workers=2
vacuums=3; slots=$((workers + 2)); gather=$((workers / 2))
if [ "$mem_mb" -lt 1024 ]; then workers=0; gather=0; vacuums=1; slots=2; fi   # small box: one query = one process

set -- postgres \
  -c max_connections="$max_conn" \
  -c shared_buffers="${PG_SHARED_BUFFERS:-${sb}MB}" \
  -c effective_cache_size="${PG_EFFECTIVE_CACHE_SIZE:-${ecs}MB}" \
  -c maintenance_work_mem="${PG_MAINTENANCE_WORK_MEM:-${mwm}MB}" \
  -c work_mem="${PG_WORK_MEM:-${wm}MB}" \
  -c max_worker_processes="$slots" \
  -c max_parallel_workers="$workers" \
  -c max_parallel_workers_per_gather="$gather" \
  -c max_parallel_maintenance_workers="$gather" \
  -c autovacuum_max_workers="$vacuums" \
  -c max_logical_replication_workers=0 \
  -c jit=off \
  -c random_page_cost=1.1 \
  -c effective_io_concurrency=200 \
  -c wal_compression=on \
  -c checkpoint_completion_target=0.9 \
  -c idle_in_transaction_session_timeout=60000 \
  -c log_min_duration_statement="${PG_LOG_SLOW_MS:-1000}"

echo "postgres-start: ${mem_mb} MB, ${cpus} CPUs -> shared_buffers=${PG_SHARED_BUFFERS:-${sb}MB} work_mem=${PG_WORK_MEM:-${wm}MB} max_connections=${max_conn}"
exec docker-entrypoint.sh "$@"
