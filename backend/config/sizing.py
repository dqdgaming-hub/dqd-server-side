"""Size workers, pools and queues from the CPUs and RAM this container can really use.

Read at container start (gunicorn.conf.py, Celery settings, the DB pool). Container-aware: a cgroup CPU quota
(`cpus:` in docker compose) and memory limit (`mem_limit:`) win over the host's nproc and /proc/meminfo.
Every number can be overridden with an environment variable (shown next to each function).

    python -m config.sizing      # print what this machine / container gets
"""
import math
import os

MB = 1024 * 1024


def _env_int(key):
    try:
        v = os.environ.get(key, "")
        return int(v) if v.strip() else None
    except ValueError:
        return None


def _read(path):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return ""


def cpus() -> float:
    """Usable CPUs: cgroup quota (v2 cpu.max / v1 cfs) if set, else the CPUs we may run on. Override: SIZING_CPUS."""
    forced = _env_int("SIZING_CPUS")
    if forced:
        return float(forced)
    try:
        n = len(os.sched_getaffinity(0))
    except (AttributeError, OSError):
        n = os.cpu_count() or 1
    quota = None
    v2 = _read("/sys/fs/cgroup/cpu.max").split()
    if len(v2) == 2 and v2[0] != "max":
        quota = int(v2[0]) / int(v2[1])
    else:
        q, p = _read("/sys/fs/cgroup/cpu/cpu.cfs_quota_us"), _read("/sys/fs/cgroup/cpu/cpu.cfs_period_us")
        if q and p and int(q) > 0:
            quota = int(q) / int(p)
    return max(1.0, min(float(n), quota)) if quota else float(max(1, n))


def mem_bytes() -> int:
    """Usable RAM: the cgroup memory limit if set, else MemTotal. Override: SIZING_MEM_MB."""
    forced = _env_int("SIZING_MEM_MB")
    if forced:
        return forced * MB
    total = 0
    for line in _read("/proc/meminfo").splitlines():
        if line.startswith("MemTotal:"):
            total = int(line.split()[1]) * 1024
            break
    if not total:  # not Linux (a developer laptop): assume a small box
        total = 2048 * MB
    limit = _read("/sys/fs/cgroup/memory.max") or _read("/sys/fs/cgroup/memory/memory.limit_in_bytes")
    if limit and limit != "max" and limit.isdigit() and 0 < int(limit) < total:
        return int(limit)
    return total


# Measured on this app. Workers are forked from a process that has loaded everything already (config/gunicorn.conf.py,
# config/celery.py), so that part counts once; each worker then adds what it touches while it works.
APP_MB = _env_int("SIZING_APP_MB") or 90
WEB_WORKER_MB = _env_int("SIZING_WEB_WORKER_MB") or 70
CELERY_CHILD_MB = _env_int("SIZING_CELERY_CHILD_MB") or 60
RESERVE_MB = _env_int("SIZING_RESERVE_MB") or 192  # spikes (a big photo being resized), page cache


def web_workers() -> int:
    """(2 × CPUs) + 1, capped by what fits in RAM, at least 2. Override: WEB_CONCURRENCY."""
    forced = _env_int("WEB_CONCURRENCY")
    if forced:
        return forced
    by_cpu = int(2 * cpus()) + 1
    by_ram = (mem_bytes() // MB - APP_MB - RESERVE_MB) // WEB_WORKER_MB
    return int(max(2, min(by_cpu, by_ram, 17)))


def celery_concurrency() -> int:
    """One prefork child per CPU (tasks are mostly I/O: email, PDFs, image work), capped by RAM, at least 2.
    Override: CELERY_CONCURRENCY."""
    forced = _env_int("CELERY_CONCURRENCY")
    if forced:
        return forced
    by_ram = (mem_bytes() // MB - APP_MB - RESERVE_MB) // CELERY_CHILD_MB
    return int(max(2, min(math.ceil(cpus()), by_ram, 8)))


def db_pool_max() -> int:
    """Connections per web process = requests of one worker that can talk to the database at the same time; the next
    ones wait their turn. Python runs one of them at a time anyway, so 4 is plenty. Override: DB_POOL_MAX."""
    return _env_int("DB_POOL_MAX") or 4


def summary() -> dict:
    return {"cpus": cpus(), "mem_mb": mem_bytes() // MB, "web_workers": web_workers(),
            "celery_concurrency": celery_concurrency(), "db_pool_max": db_pool_max()}


if __name__ == "__main__":  # pragma: no cover
    print(" ".join(f"{k}={v}" for k, v in summary().items()))
