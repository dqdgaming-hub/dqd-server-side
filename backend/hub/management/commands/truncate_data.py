"""Clear data to start fresh (e.g. after testing, before launch). It can't be undone: take a backup first.

python manage.py truncate_data --dry-run            # only show what would be deleted
python manage.py truncate_data                      # activity + customers (asks you to type DELETE)
python manage.py truncate_data --catalog            # ...and games, screens, events, combos, happy hours, menu
python manage.py truncate_data --staff              # ...and staff accounts (super admins are always kept)
python manage.py truncate_data --all                # everything above + backups + firewall rules
python manage.py truncate_data --all --yes          # no question (scripts)

Always kept: super admin accounts, site settings (hours, season, review link…), game categories and the live-café
floor layout (seeded by migrations), so the site keeps working. On a production server (DEBUG off) the command
refuses unless you add --production.
"""
from django.conf import settings
from django.core.cache import cache
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from hub import models as m

# Activity: everything that piles up while the site runs. Order matters (children before parents).
ACTIVITY = [
    m.BookingPlayer, m.LoyaltyTransaction, m.LiveStatusEvent, m.Notification, m.Broadcast, m.SeasonGreeting,
    m.BirthdayWish, m.GuestLead, m.Booking, m.Feedback, m.FinanceEntry, m.Visitor, m.VisitStat, m.ActivityLog,
    m.LoginSession, m.OTP, m.EmailLog,
]
CATALOG = [m.GameHourRate, m.HappyHour, m.ComboPack, m.Event, m.MenuItem, m.Screen, m.Game]


class Command(BaseCommand):
    help = "Delete data to start fresh. Activity + customers by default; see --catalog, --staff, --all."

    def add_arguments(self, p):
        p.add_argument("--catalog", action="store_true", help="Also delete games, screens, events, combos, happy hours and menu.")
        p.add_argument("--staff", action="store_true", help="Also delete staff accounts (super admins are always kept).")
        p.add_argument("--all", action="store_true", help="Catalogue + staff + backups + firewall rules.")
        p.add_argument("--dry-run", action="store_true", help="Only count; delete nothing.")
        p.add_argument("--yes", action="store_true", help="Don't ask to type DELETE.")
        p.add_argument("--production", action="store_true", help="Allow running with DEBUG off (a live server).")

    def handle(self, catalog=False, staff=False, all=False, dry_run=False, yes=False, production=False, **_):
        catalog, staff = catalog or all, staff or all
        if not settings.DEBUG and not production and not dry_run:
            raise CommandError("This looks like a production server (DEBUG is off). Take a backup, then re-run with --production.")

        plan = [(model._meta.verbose_name_plural, model.objects.all()) for model in ACTIVITY]
        plan.append(("customer accounts", m.User.objects.filter(role=m.User.Role.USER)))
        if staff:
            plan.append(("staff accounts", m.User.objects.filter(role=m.User.Role.ADMIN)))
        if catalog:
            plan += [(model._meta.verbose_name_plural, model.objects.all()) for model in CATALOG]
        if all:
            plan += [("backup records", m.BackupRecord.objects.all()), ("firewall rules", m.FirewallRule.objects.all())]

        counts = [(label, qs.count()) for label, qs in plan]
        self.stdout.write("Will delete:" if not dry_run else "Would delete:")
        for label, n in counts:
            if n:
                self.stdout.write(f"  {n:>7}  {label}")
        self.stdout.write("Keeps: super admins, site settings, game categories, live-café layout"
                          + ("" if staff else ", staff accounts") + ("" if catalog else ", catalogue") + ("" if all else ", backups, firewall rules") + ".")
        if dry_run:
            return
        if not any(n for _, n in counts):
            self.stdout.write(self.style.SUCCESS("Nothing to delete."))
            return
        if not yes:
            if input("This can't be undone. Type DELETE to continue: ").strip() != "DELETE":
                raise CommandError("Cancelled. Nothing was deleted.")

        with transaction.atomic():
            # The live floor points at bookings: put every station back to idle first.
            m.LiveStation.objects.update(status="available", booking=None, skip_booking=None, players=0, mode="", activity="",
                                         note="", session_started_at=None, expected_free_at=None, source="manual")
            for _, qs in plan:
                qs.delete()
            removed = self._orphan_files()
            m.User.objects.update(loyalty_points=0)  # nothing left to back the remaining balances
            from hub.services.logs import log

            # first entry of the fresh activity log: what was cleared (counts only)
            log(None, "data_truncated", "system", "database", level="warning", catalog=catalog, staff=staff, all=all,
                **{label.replace(" ", "_"): n for label, n in counts if n})
        cache.clear()  # cached stats, reviews, rate limits
        self.stdout.write(self.style.SUCCESS(f"Done. Also removed {removed} unused uploaded files."))

    def _orphan_files(self):
        """Uploaded files nothing points at any more (avatars of deleted customers, images of deleted games…)."""
        used = set()
        for model, field in [(m.User, "avatar_id"), (m.Game, "image_id"), (m.Event, "image_id"), (m.ComboPack, "image_id"),
                             (m.MenuItem, "image_id"), (m.Screen, "image_id"), (m.BackupRecord, "file_id"), (m.Broadcast, "attachment_id")]:
            used |= set(model.objects.exclude(**{field: None}).values_list(field, flat=True))
        for field in ("thumbnail_id", "image_id", "preview_id"):  # posters & invites (kept, like the catalogue)
            used |= set(m.Poster.objects.exclude(**{field: None}).values_list(field, flat=True))
        used |= set(m.Poster.assets.through.objects.values_list("storedfile_id", flat=True))
        n, _ = m.StoredFile.objects.exclude(id__in=used).delete()
        return n
