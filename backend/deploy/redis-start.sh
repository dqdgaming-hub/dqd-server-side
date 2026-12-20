#!/bin/sh
# Start Redis with a memory cap computed from the RAM it can use (cgroup limit, else 10 % of MemTotal).
# Override with REDIS_MAXMEMORY=512mb. Mounted into the redis container by docker-compose.prod.yml.
#
# Eviction policy volatile-lru: when full, Redis drops the least-recently-used keys *that have an expiry* —
# cached pages, decrypted thumbnails, throttle counters. Celery's queue and the channel layer have no expiry, so
# they are never evicted (allkeys-lru could silently lose background jobs).
set -eu

mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
limit=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || echo max)
if [ "$limit" != "max" ] && [ "$limit" -gt 0 ] 2>/dev/null && [ $((limit / 1024)) -lt "$mem_kb" ]; then
  cap_mb=$((limit / 1024 / 1024 * 75 / 100))   # 75 % of the container limit (leave room for fork on AOF rewrite)
else
  cap_mb=$((mem_kb / 1024 / 10))               # 10 % of the host
fi
[ "$cap_mb" -lt 64 ] && cap_mb=64
[ "$cap_mb" -gt 4096 ] && cap_mb=4096
max="${REDIS_MAXMEMORY:-${cap_mb}mb}"
echo "redis-start: maxmemory=${max} policy=volatile-lru"
exec redis-server --appendonly yes --maxmemory "$max" --maxmemory-policy volatile-lru \
  --maxmemory-samples 10 --tcp-keepalive 60
