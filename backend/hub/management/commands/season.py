"""Inspect and test festive season mode from the command line.

python manage.py season status                 # current mode + active season
python manage.py season list                   # upcoming seasons with start dates
python manage.py season on christmas           # force a season now (manual mode)
python manage.py season auto                   # back to calendar mode
python manage.py season off                    # disable season effects
python manage.py season preview 2026-12-26     # which season would be live on that date (auto mode rules)
python manage.py season check                  # run the daily Celery season check right now
python manage.py season date onam 2027-09-12   # override a festival date (lunar festivals move every year)
python manage.py season birthdays [--date 2026-03-14]  # send today's (or that day's) staff birthday wishes
"""
from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from hub.models import SiteSetting
from hub.services import seasons


class Command(BaseCommand):
    help = "Season mode controls for testing: status | list | on <key> | auto | off | preview <date> | check | date <key> <date> | birthdays"

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["status", "list", "on", "auto", "off", "preview", "check", "date", "birthdays"])
        parser.add_argument("rest", nargs="*")
        parser.add_argument("--date", dest="when", help="YYYY-MM-DD for birthdays")

    def _date(self, value):
        try:
            return date.fromisoformat(value)
        except (TypeError, ValueError):
            raise CommandError(f"Use a date like 2026-12-20 (got {value!r}).")

    def _show(self, st):
        cur = seasons.current(st)
        self.stdout.write(f"Mode: {st.season_mode}" + (f" ({st.manual_season})" if st.season_mode == "manual" else ""))
        if cur:
            left = "" if cur["days_left"] is None else f", {cur['days_left']} day(s) to go"
            what = "Live" if cur["phase"] == "live" else "Decorations only"
            self.stdout.write(self.style.SUCCESS(f"{what}: {cur['name']} [{cur['key']}] effect={cur['effect']}{left}"))
        else:
            self.stdout.write("Live: none (normal theme)")

    def handle(self, *_, action, rest, when=None, **opts):
        args = rest
        st = SiteSetting.get()
        keys = ", ".join(seasons.SEASONS)
        if action == "status":
            self._show(st)
        elif action == "list":
            for row in seasons.calendar(st):
                still = f"  decorations {row['decor_starts'] or row['starts']} to {row['decor_ends'] or row['ends']}" if row["decor_starts"] or row["decor_ends"] else ""
                self.stdout.write(f"{row['date']}  {row['name']:<26} effects {row['starts']} to {row['ends']}{still}")
        elif action == "on":
            if not args or args[0] not in seasons.SEASONS:
                raise CommandError(f"Pick a season: {keys}")
            st.season_mode, st.manual_season = "manual", args[0]
            st.save(update_fields=["season_mode", "manual_season"])
            self._show(st)
        elif action in ("auto", "off"):
            st.season_mode = action
            st.save(update_fields=["season_mode"])
            self._show(st)
        elif action == "preview":
            day = self._date(args[0] if args else None)
            st.season_mode = "auto"  # preview uses calendar rules without saving
            cur = seasons.current(st, today=day)
            still = "" if not cur or cur["phase"] == "live" else ", decorations only"
            self.stdout.write(f"{day}: " + (f"{cur['name']} ({cur['days_left']} day(s) to go{still})" if cur else "no season"))
        elif action == "check":
            from hub.tasks import season_check_task

            self.stdout.write(f"Season check -> {season_check_task.apply().get()}")
        elif action == "date":
            if len(args) != 2 or args[0] not in seasons.SEASONS:
                raise CommandError(f"Usage: season date <key> <YYYY-MM-DD>. Keys: {keys}")
            self._date(args[1])
            problem = seasons.override_problem(args[0], args[1], st)
            if problem:
                raise CommandError(problem)
            st.season_dates = {**seasons.valid_overrides(st), args[0]: args[1]}
            st.save(update_fields=["season_dates"])
            self.stdout.write(self.style.SUCCESS(f"{args[0]} set to {args[1]}"))
        elif action == "birthdays":
            from hub.services.birthdays import run_birthday_wishes

            day = self._date(when) if when else timezone.localdate()
            self.stdout.write(f"Birthday wishes sent for {day}: {run_birthday_wishes(day)}")
