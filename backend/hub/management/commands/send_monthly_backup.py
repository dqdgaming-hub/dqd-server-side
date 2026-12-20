from django.core.management.base import BaseCommand

from hub.services.scheduler import run_monthly_backup


class Command(BaseCommand):
    help = "Build last month's encrypted backup and email it to super admins (cron-friendly)."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Run even if it was already sent")

    def handle(self, force=False, **opts):
        rec = run_monthly_backup(force=force)
        if rec is None:
            self.stdout.write("Already done for last month.")
        else:
            self.stdout.write(f"{rec.status}: {rec.file_name} ({rec.size} bytes) {rec.detail}")
