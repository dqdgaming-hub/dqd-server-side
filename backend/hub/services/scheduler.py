"""Monthly encrypted backup job (run by Celery beat via hub.tasks.monthly_backup_task).

A unique DB constraint guarantees only one run per month even with several workers.
`python manage.py send_monthly_backup` runs the same job by hand.
"""
import logging
from datetime import timedelta

from django.db import IntegrityError
from django.utils import timezone

logger = logging.getLogger("hub")


def previous_month(today=None):
    today = today or timezone.localdate()
    last_day = today.replace(day=1) - timedelta(days=1)
    return last_day.replace(day=1), last_day


def run_monthly_backup(force=False):
    from hub.models import BackupRecord, User
    from hub.services import emails
    from hub.services.backup import build_backup, save_local_copy

    start, end = previous_month()
    period = f"{start:%Y-%m}"
    if force:
        BackupRecord.objects.filter(kind="monthly", period=period).delete()
    try:
        record = BackupRecord.objects.create(kind="monthly", period=period, file_name="(running)", status="running")
    except IntegrityError:
        return None  # already done (or in progress) for this month
    try:
        name, blob, manifest = build_backup(start, end)
        stored = save_local_copy(name, blob)
        to = list(User.objects.filter(role="super_admin", status="active").exclude(email=None).values_list("email", flat=True))
        sent = emails.send(
            "backup", to, f"Monthly backup · {start:%B %Y}",
            {"heading": f"Your {start:%B %Y} backup", "file_name": name, "size_kb": len(blob) // 1024,
             "period": f"{start:%d %b} – {end:%d %b %Y}"},
            attachments=[(name, blob, "application/octet-stream")],
        )
        record.file_name, record.size, record.file = name, len(blob), stored
        record.status = "ok" if sent else "saved (email failed)"
        record.detail = f"emailed to {', '.join(to) or 'nobody'}"
        record.save()
        return record
    except Exception as exc:
        logger.exception("monthly backup failed")
        record.status, record.detail = "failed", str(exc)[:500]
        record.save()
        return record
