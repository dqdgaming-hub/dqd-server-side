"""Run any scheduled job or send any email by hand — for testing, or when the scheduler was down.

  python manage.py trigger list                                  # everything you can trigger
  python manage.py trigger test-email you@example.com           # check Resend / SMTP delivery
  python manage.py trigger season-check                         # the 12:05 AM festival check (+ greetings on the day)
  python manage.py trigger season-greetings onam --dry-run      # who would get the festival mails
  python manage.py trigger season-greetings onam                # send them now (never twice per person/year)
  python manage.py trigger season-greetings onam --staff-only   # just the team
  python manage.py trigger birthdays                            # today's staff + player birthday wishes
  python manage.py trigger live-sync                            # bring the live café in line with bookings
  python manage.py trigger auto-complete                        # complete finished bookings + add loyalty points
  python manage.py trigger monthly-backup [--force]             # build + email last month's encrypted backup
  python manage.py trigger cleanup                              # weekly housekeeping
  python manage.py trigger notify "Subject" "Message" [--email] [--to all|recent]   # message players
  python manage.py trigger find-place "DQD Gaming Hub Kochi"    # look up GOOGLE_PLACE_ID
  python manage.py trigger google-reviews                       # test the Google reviews settings (refreshes the cache)
Add --async to queue the job on Celery instead of running it here.
"""
from django.core.management.base import BaseCommand, CommandError

JOBS = {
    "test-email": "Send a test email (argument: address)",
    "season-check": "Daily festival check; on the festival day it queues the greetings",
    "season-greetings": "Festival mails: staff (personal wishes) then recent players (argument: festival key)",
    "birthdays": "Today's birthday wishes",
    "live-sync": "Live café ← booking calendar",
    "auto-complete": "Complete finished bookings and add loyalty points",
    "monthly-backup": "Build and email last month's encrypted backup",
    "cleanup": "Delete expired codes and old anonymous visitors",
    "notify": "Message players in-app (and by email with --email) (arguments: subject message)",
    "find-place": "Find your Google Place ID with the API key (argument: business name + town)",
    "google-reviews": "Fetch the Google rating + reviews now (checks GOOGLE_PLACES_API_KEY / GOOGLE_PLACE_ID)",
}


class Command(BaseCommand):
    help = "Trigger scheduled jobs and emails by hand. Run `manage.py trigger list` to see them all."

    def add_arguments(self, parser):
        parser.add_argument("job", choices=["list", *JOBS])
        parser.add_argument("params", nargs="*")
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--staff-only", action="store_true")
        parser.add_argument("--customers-only", action="store_true")
        parser.add_argument("--year", type=int)
        parser.add_argument("--force", action="store_true")
        parser.add_argument("--email", action="store_true", help="notify: also send by email")
        parser.add_argument("--to", default="all", choices=["all", "recent"], help="notify: all players or those who booked in 60 days")
        parser.add_argument("--async", dest="use_async", action="store_true", help="queue on Celery instead of running here")

    def out(self, msg):
        self.stdout.write(self.style.SUCCESS(str(msg)))

    def handle(self, job, params, **o):
        args = params
        from hub import tasks

        if job == "list":
            for k, v in JOBS.items():
                self.stdout.write(f"  {k:<18} {v}")
            return
        run = (lambda t, *a, **kw: t.delay(*a, **kw)) if o["use_async"] else (lambda t, *a, **kw: t.run(*a, **kw))

        if job == "test-email":
            if not args:
                raise CommandError("Give an address: trigger test-email you@example.com")
            from django.conf import settings

            from hub.services import emails

            ok = emails.send("broadcast", args[0], "DQD Gaming Hub — test email",
                             {"name": "there", "subject": "Email is working", "message": f"Sent with {settings.EMAIL_BACKEND}."}, fail_silently=False)
            self.out(f"sent={ok} via {settings.EMAIL_BACKEND}")
        elif job == "season-check":
            self.out(run(tasks.season_check_task))
        elif job == "season-greetings":
            from hub.services import festival_mail, seasons

            key = args[0] if args else (seasons.current() or {}).get("key")
            if key not in seasons.SEASONS:
                raise CommandError(f"Choose a festival: {', '.join(seasons.SEASONS)}")
            if o["use_async"] and not o["dry_run"]:
                self.out(tasks.season_greetings_task.delay(key, o["year"]))
                return
            self.out(festival_mail.send_season_greetings(key, o["year"], staff=not o["customers_only"], customers=not o["staff_only"],
                                                         dry_run=o["dry_run"]))
        elif job == "birthdays":
            self.out(run(tasks.birthday_wishes_task))
        elif job == "live-sync":
            self.out(run(tasks.live_sync_task))
        elif job == "auto-complete":
            self.out(run(tasks.auto_complete_task))
        elif job == "monthly-backup":
            self.out(run(tasks.monthly_backup_task, force=o["force"]))
        elif job == "cleanup":
            self.out(run(tasks.cleanup_task))
        elif job == "notify":
            if len(args) < 2:
                raise CommandError('Usage: trigger notify "Subject" "Message" [--email] [--to all|recent]')
            from hub.services import broadcasts

            spec = {"scope": "filtered", "filters": {"completed_within_days": 60}} if o["to"] == "recent" else {"scope": "all"}
            users = list(broadcasts.audience_qs(spec))
            if o["dry_run"]:
                self.out(f"would message {len(users)} players")
                return
            b = broadcasts.deliver_to(users, subject=args[0], message=args[1], channels=["in_app", "email"] if o["email"] else ["in_app"], audience=spec)
            self.out(f"broadcast {b.uid}: {b.recipients} players")
        elif job == "find-place":
            self._find_place(" ".join(args) or "DQD Gaming Hub Kochi")
        elif job == "google-reviews":
            self._google_reviews()

    def _find_place(self, query):
        import requests
        from django.conf import settings

        if not settings.GOOGLE_PLACES_API_KEY:
            raise CommandError("Set GOOGLE_PLACES_API_KEY in the env file first.")
        r = requests.post("https://places.googleapis.com/v1/places:searchText", timeout=10, json={"textQuery": query, "languageCode": "en"},
                          headers={"X-Goog-Api-Key": settings.GOOGLE_PLACES_API_KEY,
                                   "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount"})
        if not r.ok:
            raise CommandError(f"Google said {r.status_code}: {r.text[:400]}")
        places = r.json().get("places", [])
        if not places:
            self.stdout.write("No match — try the exact name shown on Google Maps plus the area.")
        for p in places[:5]:
            self.out(f"GOOGLE_PLACE_ID={p['id']}")
            self.stdout.write(f"    {p.get('displayName', {}).get('text')} — {p.get('formattedAddress')} · {p.get('rating', '–')}★ ({p.get('userRatingCount', 0)} reviews)")

    def _google_reviews(self):
        from django.conf import settings
        from django.core.cache import cache

        from hub.views.public import GOOGLE_REVIEWS_KEY, fetch_google_reviews

        if not (settings.GOOGLE_PLACES_API_KEY and settings.GOOGLE_PLACE_ID):
            raise CommandError("Set both GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID in the env file.")
        try:
            data = fetch_google_reviews()
        except Exception as exc:
            raise CommandError(str(exc))
        cache.set(GOOGLE_REVIEWS_KEY, data, 6 * 3600)  # the Reviews page shows it straight away
        self.out(f"{data['name']}: {data['rating']}★ from {data['total']} reviews — {len(data['reviews'])} shown on the site")
