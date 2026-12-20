"""Create local QA accounts for checking the player and admin portals (development only).

    python manage.py seed_qa

Accounts (password from QA_PASSWORD, default below — never use on a real deployment):
    qa-admin@dqd.test    super admin (with a birthday today, to preview birthday features)
    qa-staff@dqd.test    staff admin (limited permissions)
    qa-player@dqd.test   player (with a birthday today)
"""
import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from hub.models import PERMISSION_KEYS, User

DEFAULT_PASSWORD = "Qa-Local-Test-2026"


class Command(BaseCommand):
    help = "Create local QA accounts (development only)."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_qa only runs with DEBUG=True.")
        pw = os.environ.get("QA_PASSWORD", DEFAULT_PASSWORD)
        today = timezone.localdate()
        bday = today.replace(year=today.year - 25)
        rows = [
            ("qa-admin@dqd.test", "Quinn", "Admin", User.Role.SUPER_ADMIN, [], bday),
            ("qa-staff@dqd.test", "Sam", "Staff", User.Role.ADMIN, [k for k in PERMISSION_KEYS if k not in ("backups", "finance")], bday),
            ("qa-player@dqd.test", "Priya", "Player", User.Role.USER, [], bday),
        ]
        for email, first, last, role, perms, dob in rows:
            u = User.objects.filter(email=email).first() or User(email=email)
            u.first_name, u.last_name, u.role, u.permissions, u.dob = first, last, role, perms, dob
            u.is_verified, u.status = True, User.Status.ACTIVE
            u.hard_locked, u.failed_logins, u.total_failed_logins, u.locked_until = False, 0, 0, None
            u.set_password(pw)
            u.save()
            self.stdout.write(f"{role:12} {email}")
        self.stdout.write(self.style.SUCCESS("QA accounts ready (password: QA_PASSWORD or the default in this file)."))
