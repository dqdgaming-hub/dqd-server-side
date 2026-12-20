"""Server detail for the admin Vitals page: CPU, memory, swap, storage volumes, database, Redis, Celery, uptime, version.

Uses psutil when installed (it is in requirements.txt). Without it, falls back to the standard library and
/proc on Linux, and reports anything it can't measure as null with a note — the page never fails because of it.
Every section is measured independently: one failing source (Redis down, no permission) doesn't hide the rest.
"""
import os
import platform
import shutil
import time
from pathlib import Path

from django.conf import settings
from django.db import connection

try:  # optional dependency
    import psutil
except ImportError:  # pragma: no cover - depends on the environment
    psutil = None

if psutil:  # prime both CPU counters (overall and per core) so the first non-blocking readings aren't meaningless
    try:
        psutil.cpu_percent(interval=None)
        psutil.cpu_percent(interval=None, percpu=True)
    except Exception:  # pragma: no cover
        pass

# Filesystems that are not real storage (container plumbing, kernel views).
PSEUDO_FS = {"tmpfs", "devtmpfs", "overlay", "squashfs", "proc", "sysfs", "cgroup", "cgroup2", "devpts", "mqueue",
             "nsfs", "autofs", "tracefs", "debugfs", "securityfs", "pstore", "bpf", "fusectl", "configfs", "hugetlbfs", "ramfs"}


def _safe(fn, default=None):
    try:
        return fn()
    except Exception:
        return default


def _meminfo():
    """Linux /proc/meminfo in bytes (fallback when psutil is missing)."""
    out = {}
    with open("/proc/meminfo") as f:
        for line in f:
            k, v = line.split(":", 1)
            out[k] = int(v.strip().split()[0]) * 1024
    return out


def cpu():
    load = _safe(lambda: os.getloadavg())  # not on Windows
    data = {"count": os.cpu_count(), "physical": None, "load_avg": [round(x, 2) for x in load] if load else None,
            "percent": None, "per_cpu": None}
    if psutil:
        data["physical"] = _safe(lambda: psutil.cpu_count(logical=False))
        data["percent"] = _safe(lambda: psutil.cpu_percent(interval=None))
        data["per_cpu"] = _safe(lambda: psutil.cpu_percent(interval=None, percpu=True))
    elif load and data["count"]:
        data["percent"] = round(min(100.0, load[0] / data["count"] * 100), 1)  # estimate from the 1-minute load
        data["estimated"] = True
    return data


def memory():
    ram = swap = None
    rss = None
    if psutil:
        vm = _safe(psutil.virtual_memory)
        if vm:
            ram = {"total": vm.total, "used": vm.total - vm.available, "available": vm.available, "percent": vm.percent}
        sw = _safe(psutil.swap_memory)
        if sw:
            swap = {"total": sw.total, "used": sw.used, "free": sw.free, "percent": sw.percent}
        rss = _safe(lambda: psutil.Process().memory_info().rss)
    else:
        mi = _safe(_meminfo)
        if mi and "MemTotal" in mi:
            avail = mi.get("MemAvailable", mi.get("MemFree", 0))
            ram = {"total": mi["MemTotal"], "used": mi["MemTotal"] - avail, "available": avail,
                   "percent": round((mi["MemTotal"] - avail) / mi["MemTotal"] * 100, 1)}
            if mi.get("SwapTotal"):
                used = mi["SwapTotal"] - mi.get("SwapFree", 0)
                swap = {"total": mi["SwapTotal"], "used": used, "free": mi.get("SwapFree", 0), "percent": round(used / mi["SwapTotal"] * 100, 1)}
            else:
                swap = {"total": 0, "used": 0, "free": 0, "percent": 0}

        def _status_rss():
            with open("/proc/self/status") as f:
                for line in f:
                    if line.startswith("VmRSS:"):
                        return int(line.split()[1]) * 1024
        rss = _safe(_status_rss)
    return {"ram": ram, "swap": swap, "process_rss": rss, "process_pid": os.getpid()}


def _usage(path):
    u = shutil.disk_usage(path)
    return {"total": u.total, "used": u.used, "free": u.free, "percent": round(u.used / u.total * 100, 1) if u.total else 0}


def _existing(path):
    """The path, or its nearest existing parent (a folder that isn't created yet still lives on that disk)."""
    p = Path(path)
    while not p.exists() and p != p.parent:
        p = p.parent
    return p


def _postgres_data_dir():
    with connection.cursor() as c:
        c.execute("SHOW data_directory")  # needs superuser or pg_read_all_settings; otherwise skipped
        return c.fetchone()[0]


def volumes():
    """Named app locations first (app code, database data, uploads, backups), then every mounted disk."""
    named = []

    def add(key, label, path, note=""):
        row = {"key": key, "label": label, "path": str(path) if path else "", "note": note, "total": None, "used": None, "free": None, "percent": None}
        if path:
            usage = _safe(lambda: _usage(_existing(path)))
            if usage:
                row.update(usage)
            else:
                row["note"] = note or "Not reachable from the app server"
        named.append(row)

    add("app", "App disk", settings.BASE_DIR)
    if connection.vendor == "sqlite":
        add("database", "Database data", Path(settings.DATABASES["default"]["NAME"]).parent)
    else:
        data_dir = _safe(_postgres_data_dir)
        if data_dir and os.path.exists(data_dir):
            add("database", "Database data", data_dir)
        else:
            add("database", "Database data", None,
                f"Runs in its own container ({settings.DATABASES['default'].get('HOST') or 'local'}); its size is shown under Database"
                + (f" · {data_dir}" if data_dir else ""))
    add("uploads", "Media / uploads", None, "Uploads are stored encrypted inside the database (see Database and Files)")
    add("backups", "Backups", getattr(settings, "BACKUP_DIR", settings.BASE_DIR / "backups"))
    for i, extra in enumerate(getattr(settings, "VITALS_EXTRA_PATHS", []) or []):
        add(f"extra{i}", extra, extra)

    mounts = []
    if psutil:
        seen = set()
        for part in _safe(lambda: psutil.disk_partitions(all=False), []) or []:
            if part.fstype in PSEUDO_FS or part.mountpoint.startswith(("/proc", "/sys", "/dev", "/run", "/etc/")):
                continue
            usage = _safe(lambda: _usage(part.mountpoint))
            if not usage or not usage["total"]:
                continue
            ident = (part.device, usage["total"])
            if ident in seen:  # bind mounts of the same disk
                continue
            seen.add(ident)
            mounts.append({"mount": part.mountpoint, "device": part.device, "fstype": part.fstype, **usage})
    else:
        mounts = [{"mount": "/", "device": "", "fstype": "", **u} for u in [_safe(lambda: _usage("/"))] if u]
    return {"named": named, "mounts": mounts}


def database():
    from hub.models import StoredFile

    out = {"vendor": connection.vendor, "size": None, "name": "", "version": "", "tables": [], "connections": None}
    if connection.vendor == "postgresql":
        def pg():
            with connection.cursor() as c:
                c.execute("SELECT current_database(), pg_database_size(current_database()), current_setting('server_version')")
                out["name"], out["size"], out["version"] = c.fetchone()
                c.execute("SELECT relname, pg_total_relation_size(relid) FROM pg_catalog.pg_statio_user_tables "
                          "ORDER BY pg_total_relation_size(relid) DESC LIMIT 8")
                out["tables"] = [{"name": n, "size": s} for n, s in c.fetchall()]
                c.execute("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()")
                out["connections"] = c.fetchone()[0]
        _safe(pg)
    elif connection.vendor == "sqlite":
        name = settings.DATABASES["default"]["NAME"]
        out["name"] = str(name)
        def sqlite_size():
            with connection.cursor() as c:  # works for a file and for an in-memory database
                c.execute("PRAGMA page_count")
                pages = c.fetchone()[0]
                c.execute("PRAGMA page_size")
                return pages * c.fetchone()[0]
        out["size"] = _safe(sqlite_size) or _safe(lambda: os.path.getsize(name))
        out["version"] = _safe(lambda: __import__("sqlite3").sqlite_version, "")
    out["files"] = _safe(lambda: StoredFile.objects.count(), 0)
    from django.db.models import Sum

    out["files_bytes"] = _safe(lambda: StoredFile.objects.aggregate(t=Sum("size"))["t"] or 0, 0)
    return out


def _redis_url():
    for url in (getattr(settings, "CACHE_URL", ""), getattr(settings, "CELERY_BROKER_URL", "")):
        if url and url.startswith(("redis://", "rediss://")):
            return url
    return ""


def redis_info():
    url = _redis_url()
    if not url:
        return {"configured": False}
    try:
        import redis

        r = redis.Redis.from_url(url, socket_timeout=1, socket_connect_timeout=1)
        mem = r.info("memory")
        srv = r.info("server")
        clients = r.info("clients")
        return {
            "configured": True, "ok": True, "version": srv.get("redis_version"), "uptime_seconds": srv.get("uptime_in_seconds"),
            "used_memory": mem.get("used_memory"), "peak_memory": mem.get("used_memory_peak"),
            "max_memory": mem.get("maxmemory") or None, "rss": mem.get("used_memory_rss"),
            "clients": clients.get("connected_clients"), "keys": _safe(r.dbsize),
        }
    except Exception as exc:
        return {"configured": True, "ok": False, "error": exc.__class__.__name__}


def uptime():
    now = time.time()
    from hub import middleware

    out = {"app_seconds": int(now - middleware.STARTED_AT), "container_seconds": None, "host_seconds": None}
    if psutil:
        out["host_seconds"] = _safe(lambda: int(now - psutil.boot_time()))
        # PID 1 is the container's first process, so its age is the container's uptime (outside Docker: the host's init).
        out["container_seconds"] = _safe(lambda: int(now - psutil.Process(1).create_time()))
    else:
        def _proc_uptime():
            with open("/proc/uptime") as f:
                return int(float(f.read().split()[0]))
        out["host_seconds"] = _safe(_proc_uptime)
    return out


def version():
    return {
        "app": getattr(settings, "APP_VERSION", ""), "commit": getattr(settings, "APP_COMMIT", "")[:12],
        "python": platform.python_version(), "django": __import__("django").get_version(),
        "os": f"{platform.system()} {platform.release()}", "host": platform.node(),
        "in_docker": os.path.exists("/.dockerenv"), "psutil": getattr(psutil, "__version__", None),
    }


def snapshot(workers=None):
    """Everything for the Vitals page. `workers`: Celery workers online (from the readiness ping), if known."""
    return {
        "cpu": _safe(cpu, {}), "memory": _safe(memory, {}), "volumes": _safe(volumes, {"named": [], "mounts": []}),
        "database": _safe(database, {}), "redis": _safe(redis_info, {"configured": False}),
        "celery": {"workers": workers, "eager": bool(settings.CELERY_TASK_ALWAYS_EAGER)},
        "uptime": _safe(uptime, {}), "version": _safe(version, {}), "psutil": psutil is not None,
    }
