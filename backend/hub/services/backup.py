"""Encrypted backups (.dqdbak) and restore.

Format: b"DQDBAK2\n" + Fernet(zip{manifest.json, data.json}).
- full  : every table (uploaded files and their image variants included — they're in the database, kept in their
          compressed + encrypted DQE1 form, so a restore needs the same FILE_ENCRYPTION_KEY, or it in FILE_ENCRYPTION_KEYS_OLD).
- range : reference data (users, catalogue, files) + activity rows created inside [from, to].
Restoring a full backup replaces all data; restoring a range backup merges (upsert by id).
"""
import io
import json
import zipfile
from datetime import datetime, time

from django.conf import settings
from django.core import serializers
from django.db import transaction
from django.utils import timezone

from hub import models as m
from hub.services.crypto import InvalidToken, backup_fernet

MAGIC = b"DQDBAK2\n"
VERSION = 2

REFERENCE = [m.StoredFile, m.FileVariant, m.User, m.GameCategory, m.Game, m.GameHourRate, m.Screen, m.Event, m.ComboPack, m.HappyHour,
             m.SiteSetting, m.MenuItem, m.LiveStation, m.FirewallRule]
ACTIVITY = [m.Booking, m.BookingPlayer, m.LoyaltyTransaction, m.Visitor, m.GuestLead, m.ActivityLog, m.FinanceEntry,
            m.BirthdayWish, m.Feedback, m.LiveStatusEvent]
ORDER = REFERENCE + ACTIVITY
RANGE_FIELD = {m.BookingPlayer: "booking__created_at", m.BirthdayWish: "sent_at"}


class BackupError(Exception):
    pass


def _qs(model, start=None, end=None):
    qs = model.objects.all().order_by("pk")
    if model is m.StoredFile:
        qs = qs.exclude(kind="backup")  # never nest old backups inside new ones
    if model is m.FileVariant:
        qs = qs.exclude(file__kind="backup")
    if start and model in ACTIVITY:
        field = RANGE_FIELD.get(model, "created_at")
        qs = qs.filter(**{f"{field}__gte": start, f"{field}__lt": end})
    return qs


def build_backup(start_date=None, end_date=None, passphrase=None):
    """Returns (file_name, bytes, manifest)."""
    start = end = None
    if start_date:
        start = timezone.make_aware(datetime.combine(start_date, time.min))
        end = timezone.make_aware(datetime.combine(end_date, time.max))
    objects, counts = [], {}
    for model in ORDER:
        qs = _qs(model, start, end)
        counts[model._meta.label] = qs.count()
        objects.extend(json.loads(serializers.serialize("json", qs)))
    manifest = {
        "app": "dqdgaming", "version": VERSION, "created_at": timezone.now().isoformat(),
        "scope": "range" if start else "full",
        "from": start_date.isoformat() if start_date else None, "to": end_date.isoformat() if end_date else None,
        "counts": counts,
    }
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, indent=2))
        z.writestr("data.json", json.dumps(objects))
    blob = MAGIC + backup_fernet(passphrase).encrypt(zbuf.getvalue())
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M")
    scope = f"{start_date:%Y%m%d}-{end_date:%Y%m%d}" if start_date else "full"
    return f"dqd-backup-{scope}-{stamp}.dqdbak", blob, manifest


def open_backup(blob, passphrase=None):
    if not blob.startswith(MAGIC):
        raise BackupError("This isn't a DQD backup file.")
    try:
        raw = backup_fernet(passphrase).decrypt(blob[len(MAGIC):])
    except InvalidToken:
        raise BackupError("Couldn't decrypt — the backup passphrase doesn't match.")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        manifest = json.loads(z.read("manifest.json"))
        data = z.read("data.json").decode()
    if manifest.get("app") != "dqdgaming":
        raise BackupError("Backup is from a different application.")
    return manifest, data


def restore_backup(blob, passphrase=None):
    manifest, data = open_backup(blob, passphrase)
    full = manifest["scope"] == "full"
    restored = 0
    with transaction.atomic():
        if full:
            for model in reversed(ORDER):
                model.objects.all().delete()
        for obj in serializers.deserialize("json", data, ignorenonexistent=True):
            obj.save()
            restored += 1
    return manifest, restored


def save_local_copy(name, blob, user=None):
    """Keep a copy of a backup we created — encrypted inside the database (not on disk)."""
    from hub.services.files import store_bytes

    return store_bytes(name, blob, "application/octet-stream", kind="backup", user=user)
