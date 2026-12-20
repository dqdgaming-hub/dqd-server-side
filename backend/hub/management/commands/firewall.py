"""Firewall from the command line (useful if you ever lock yourself out of the admin console).

    python manage.py firewall list
    python manage.py firewall ban 203.0.113.7 --minutes 120 --reason "brute force"
    python manage.py firewall unban 203.0.113.7
    python manage.py firewall clear-auto        # remove every automatic ban
"""
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from hub import firewall
from hub.models import FirewallRule


class Command(BaseCommand):
    help = "List, add or remove firewall rules."

    def add_arguments(self, parser):
        parser.add_argument("op", choices=["list", "ban", "unban", "clear-auto"])
        parser.add_argument("ip", nargs="?")
        parser.add_argument("--minutes", type=int, default=0)
        parser.add_argument("--reason", default="Added from the command line")

    def handle(self, op, ip=None, minutes=0, reason="", **_):
        if op == "list":
            for r in FirewallRule.objects.all():
                state = "expired" if r.expires_at and r.expires_at < timezone.now() else ("on" if r.active else "off")
                self.stdout.write(f"{r.id:>4}  {r.action:<5} {r.ip:<20} {r.source:<6} {state:<7} {r.reason}")
            return
        if op == "clear-auto":
            n = FirewallRule.objects.filter(source="auto").delete()[0]
            firewall.invalidate()
            self.stdout.write(self.style.SUCCESS(f"Removed {n} automatic ban(s)."))
            return
        if not ip:
            raise CommandError("Give an IP address or range.")
        if op == "ban":
            firewall.ban(ip, reason, minutes=minutes or None, source="manual")
            self.stdout.write(self.style.SUCCESS(f"Blocked {ip}" + (f" for {minutes} min" if minutes else "")))
        else:
            n = FirewallRule.objects.filter(ip=ip, action="block").delete()[0]
            firewall.invalidate()
            self.stdout.write(self.style.SUCCESS(f"Removed {n} block rule(s) for {ip}."))
