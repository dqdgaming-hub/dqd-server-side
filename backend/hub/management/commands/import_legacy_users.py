"""Copy ONLY account data (users) from the old DQD database into v2.

Usage:  python manage.py import_legacy_users ../../backend/dqdgaming/db.sqlite3 [--dry-run]

Keeps ids, emails, phones, names, gender, dob, password hashes (so old passwords still work),
login provider, loyalty balance and verification state. Legacy admins become staff admins with
every permission; the super admin is created separately by the owner (createsuperuser).
"""
import sqlite3

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from datetime import timezone as dt_tz

from django.utils.dateparse import parse_date, parse_datetime


def utc(value):
    """Legacy SQLite stores naive UTC datetimes."""
    dt = parse_datetime(value) if value else None
    return dt.replace(tzinfo=dt_tz.utc) if dt and dt.tzinfo is None else dt

from hub.models import PERMISSION_KEYS, LoyaltyTransaction, User
from hub.services.phone import normalize_phone


class Command(BaseCommand):
    help = "Import users (auth data only) from the legacy SQLite database."

    def add_arguments(self, parser):
        parser.add_argument("path")
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, path, dry_run=False, **opts):
        try:
            con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
            con.row_factory = sqlite3.Row
            rows = con.execute("SELECT * FROM users").fetchall()
        except sqlite3.Error as exc:
            raise CommandError(f"Can't read legacy users from {path}: {exc}")
        created = skipped = 0
        notes = []
        seen_phones = set(User.objects.exclude(phone=None).values_list("phone", flat=True))
        with transaction.atomic():
            for r in rows:
                r = dict(r)
                if r.get("is_deleted"):
                    notes.append(f"skip deleted {r.get('email') or r['id']}")
                    skipped += 1
                    continue
                email = (r.get("email") or "").strip().lower() or None
                if User.objects.filter(pk=r["id"]).exists() or (email and User.objects.filter(email__iexact=email).exists()):
                    notes.append(f"skip existing {email or r['id']}")
                    skipped += 1
                    continue
                phone = normalize_phone(r.get("phone")) or None
                if phone and phone in seen_phones:
                    notes.append(f"phone {phone} duplicated → left empty for {email}")
                    phone = None
                if phone:
                    seen_phones.add(phone)
                legacy_admin = r.get("role") == "admin" or r.get("is_staff") or r.get("is_superuser")
                password = r.get("password") or ""
                user = User(
                    id=r["id"], email=email, phone=phone, first_name=(r.get("first_name") or "")[:100],
                    last_name=(r.get("last_name") or "")[:100], gender=(r.get("gender") or "").lower()[:20],
                    dob=parse_date(r["dob"]) if r.get("dob") else None,
                    role=User.Role.ADMIN if legacy_admin else User.Role.USER,
                    permissions=list(PERMISSION_KEYS) if legacy_admin else [],
                    status=User.Status.ACTIVE if r.get("is_active", 1) else User.Status.SUSPENDED,
                    login_provider=(r.get("login_provider") or "email")[:20],
                    loyalty_points=int(r.get("loyalty_points") or 0), is_verified=bool(r.get("is_verified")),
                    password=password if password else "!legacy-unusable",
                )
                user.last_login = utc(r.get("last_login"))
                user.save()
                User.objects.filter(pk=user.pk).update(created_at=utc(r.get("created_at")) or user.created_at)
                if user.loyalty_points:
                    LoyaltyTransaction.objects.create(user=user, points=user.loyalty_points, reason="Balance carried over from old system")
                created += 1
                self.stdout.write(f"  + {user.role:<6} {email or phone}")
            if dry_run:
                transaction.set_rollback(True)
        for n in notes:
            self.stdout.write(self.style.WARNING("  ! " + n))
        self.stdout.write(self.style.SUCCESS(f"{'Would import' if dry_run else 'Imported'} {created} users, skipped {skipped}."))
