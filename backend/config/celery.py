"""The Celery app: background jobs (email, reminders, clean-up) and the clock that starts the scheduled ones.

In production one worker container does both (`worker -B`, docker-compose.prod.yml). Its processes are forked from one that
has loaded the app already, so together they need about 150 MB instead of 290.
"""
import gc
import os
import signal
import tempfile
from pathlib import Path

from celery import Celery
from celery.signals import heartbeat_sent, worker_before_create_process, worker_ready

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.development")

app = Celery("dqdgaming")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

# Touched with every heartbeat; its age is the container's health check. (Asking `celery inspect ping` instead starts
# the whole app every time: 3 seconds of processor time a minute.)
ALIVE = Path(tempfile.gettempdir()) / "worker-alive"
_worker = None


@worker_before_create_process.connect
def share_memory(**_):  # pragma: no cover - runs in the worker's parent process
    """Hide what is loaded from the garbage collector: walking through it would copy the memory the processes share."""
    gc.freeze()


@worker_ready.connect
def remember_worker(sender=None, **_):  # pragma: no cover - runs in the worker
    global _worker
    _worker = getattr(sender, "controller", None)


@heartbeat_sent.connect
def still_alive(**_):  # pragma: no cover - runs in the worker
    ALIVE.touch()
    clock = getattr(_worker, "beat", None)
    if clock is not None and not clock.is_alive():
        os.kill(os.getpid(), signal.SIGTERM)  # no clock, no scheduled jobs: finish what is running, Docker starts it again
