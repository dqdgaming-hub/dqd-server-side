#!/usr/bin/env bash
# Kernel settings for a VM with little memory (below 3 GB); does nothing on bigger ones. The setup and update scripts run
# it, running it again is safe, and deleting the two files it writes (then a reboot) undoes it.
#   zswap    what doesn't fit in RAM is compressed first (about 3:1) and stays in RAM; only the rest goes to the slow disk
#   sysctl   swap one page at a time (no read-ahead), keep file caches a little longer, let Redis save in the background
set -euo pipefail
[ "$(awk '/^MemTotal:/ {print int($2 / 1024)}' /proc/meminfo)" -lt 3000 ] || exit 0
[ "$(id -u)" -eq 0 ] && SUDO="" || SUDO="sudo"

$SUDO tee /etc/sysctl.d/60-dqd-small-vm.conf >/dev/null <<'CONF'
# Written by backend/deploy/tune-host.sh
vm.swappiness = 100
vm.page-cluster = 0
vm.vfs_cache_pressure = 60
vm.overcommit_memory = 1
CONF
$SUDO sysctl -q -p /etc/sysctl.d/60-dqd-small-vm.conf || true

if [ -d /sys/module/zswap/parameters ] && [ -n "$(swapon --show --noheadings)" ]; then
  $SUDO tee /etc/tmpfiles.d/dqd-zswap.conf >/dev/null <<'CONF'
# Written by backend/deploy/tune-host.sh: applied at every start
w- /sys/module/zswap/parameters/compressor - - - - zstd
w- /sys/module/zswap/parameters/max_pool_percent - - - - 25
w- /sys/module/zswap/parameters/enabled - - - - Y
CONF
  $SUDO systemd-tmpfiles --create /etc/tmpfiles.d/dqd-zswap.conf 2>/dev/null || true
  echo "  Compressed swap in memory: $(cat /sys/module/zswap/parameters/enabled) ($(cat /sys/module/zswap/parameters/compressor))"
fi
