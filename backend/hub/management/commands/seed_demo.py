"""Optional sample catalogue so a fresh install doesn't look empty.

python manage.py seed_demo          # add sample games, screens, events, combos, happy hours
python manage.py seed_demo --clear  # remove everything this command created (tagged [demo])
"""
from datetime import time, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from hub.models import Booking, ComboPack, Event, Game, GameCategory, GameHourRate, HappyHour, MenuItem, Screen

TAG = "[demo]"


class Command(BaseCommand):
    help = "Seed or clear demo catalogue data."

    def add_arguments(self, parser):
        parser.add_argument("--clear", action="store_true")

    def handle(self, clear=False, **opts):
        if clear:
            games = Game.objects.filter(description__endswith=TAG)
            events = Event.objects.filter(description__endswith=TAG)
            combos = ComboPack.objects.filter(description__endswith=TAG)
            screens = Screen.objects.filter(description__endswith=TAG)
            # bookings reference the catalogue with PROTECT, so remove them first
            Booking.objects.filter(game__in=games).delete()
            Booking.objects.filter(event__in=events).delete()
            Booking.objects.filter(combo__in=combos).delete()
            Booking.objects.filter(kind="space", screen__in=screens).delete()
            MenuItem.objects.filter(description__endswith=TAG).delete()
            for qs in (events, combos, HappyHour.objects.filter(description__endswith=TAG), screens, games):
                qs.delete()
            self.stdout.write(self.style.SUCCESS("Demo data removed."))
            return

        cat = {c.slug: c for c in GameCategory.objects.all()}
        games = {}
        for slug, title, desc, rate, mx, featured in [
            ("ps5", "PS5 · EA FC 26", "Couch football on a 65\" 4K screen with DualSense haptics.", 150, 4, True),
            ("ps5", "PS5 · Story & Action", "Spider-Man 2, God of War, GTA and more — pick any title.", 150, 4, False),
            ("vr", "VR Arena", "Free-roam virtual reality with Meta Quest 3 headsets.", 300, 2, True),
            ("racing-sim", "Racing Simulator", "Direct-drive wheel, pedals and a bucket seat. Feel every corner.", 350, 1, True),
            ("pc-gaming", "PC eSports Rig", "240Hz monitors, mechanical keyboards — Valorant, CS2, Dota.", 120, 5, False),
            ("board-games", "Board Game Lounge", "Catan, Codenames, Monopoly Deal and 40+ more titles.", 80, 8, False),
            ("card-games", "Card Table", "UNO, Exploding Kittens, poker set — great for groups.", 60, 8, False),
        ]:
            g = Game.objects.create(category=cat[slug], title=title, description=f"{desc} {TAG}", default_rate=rate,
                                    max_players=mx, featured=featured)
            games[title] = g
        # cheaper mornings on PS5
        for h in (10, 11, 12):
            GameHourRate.objects.create(game=games["PS5 · EA FC 26"], hour=h, rate=110)
        ps = [games["PS5 · EA FC 26"], games["PS5 · Story & Action"]]
        for name, cap, gl in [("Screen 1 · Living Room", 4, ps), ("Screen 2 · Living Room", 4, ps), ("VR Bay", 2, [games["VR Arena"]]),
                              ("Sim Rig", 1, [games["Racing Simulator"]]), ("PC Pod", 5, [games["PC eSports Rig"]]),
                              ("Lounge Table", 8, [games["Board Game Lounge"], games["Card Table"]])]:
            s = Screen.objects.create(name=name, capacity=cap, description=f"Demo screen {TAG}")
            s.games.set(gl)
        today = timezone.localdate()
        e = Event.objects.create(title="FC 26 Weekend Cup", tagline="1v1 knockout · ₹10,000 prize pool",
                                 description=f"Bring your best squad. Group stage then knockouts on the big screen. {TAG}",
                                 date=today + timedelta(days=6), start_time=time(16), end_time=time(21), price=299,
                                 capacity=32, prize="₹10,000 + trophy")
        e.games.set([games["PS5 · EA FC 26"]])
        Event.objects.create(title="VR Horror Night", tagline="Lights off. Headsets on.", description=f"Late-night VR horror marathon. {TAG}",
                             date=today + timedelta(days=13), start_time=time(19), end_time=time(23), price=499, capacity=12)
        c = ComboPack.objects.create(title="Squad Night", description=f"2 hours of PS5 for 4 + snacks & drinks. {TAG}", price=999,
                                     original_price=1400, duration_hours=2, max_players=4, perks=["4 controllers", "Popcorn & 4 drinks", "Free photo"])
        c.games.set(ps)
        c2 = ComboPack.objects.create(title="Date Duo", description=f"1 hour VR + 1 hour PS5 for two. {TAG}", price=749,
                                      original_price=900, duration_hours=2, max_players=2, perks=["VR + PS5", "2 mocktails"])
        c2.games.set([games["VR Arena"], ps[0]])
        HappyHour.objects.create(title="Morning Warm-up", description=f"Start early, save more. {TAG}", days=[0, 1, 2, 3, 4],
                                 start_time=time(10), end_time=time(13), discount_percent=25)
        hh = HappyHour.objects.create(title="Late Night Grind", description=f"Night owls get PS5 & PC deals. {TAG}", days=[],
                                      start_time=time(21), end_time=time(23), discount_percent=15)
        hh.games.set(ps + [games["PC eSports Rig"]])
        Screen.objects.create(space_type="streaming", name="Cinema Lounge", capacity=8, hourly_rate=899,
                              amenities=["120\" 4K projector", "Dolby 7.1", "Recliners", "Bring your own login"],
                              description=f"A private room with a big screen: watch live sports, movies or series on your own accounts. {TAG}")
        for cat, name, price, veg, popular, desc in [
            ("burgers", "Classic Chicken Burger", 189, False, True, "Crispy chicken, lettuce, house sauce"),
            ("burgers", "Paneer Tikka Burger", 169, True, False, "Smoky paneer, mint mayo"),
            ("loaded", "Loaded Cheese Fries", 179, True, True, "Fries, cheese sauce, jalapenos"),
            ("fries", "French Fries", 99, True, False, "Salted or peri-peri"),
            ("mojitos", "Virgin Mojito", 129, True, True, "Mint, lime, soda"),
            ("mojitos", "Blue Lagoon Mojito", 149, True, False, "Blue curacao syrup, lime, mint"),
            ("iced_tea", "Lemon Iced Tea", 109, True, False, "Fresh-brewed, lemon"),
            ("iced_tea", "Peach Iced Tea", 119, True, False, "Peach, black tea"),
        ]:
            MenuItem.objects.create(category=cat, name=name, price=price, is_veg=veg, popular=popular, description=f"{desc} {TAG}")
        self.stdout.write(self.style.SUCCESS("Demo catalogue added. Remove with: python manage.py seed_demo --clear"))
