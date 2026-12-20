"""Game categories are fixed and seeded here — admins pick from them, they don't create them."""
from django.db import migrations

CATEGORIES = [
    ("ps5", "PlayStation 5", "gamepad-2"),
    ("ps4", "PlayStation 4", "gamepad"),
    ("xbox", "Xbox Series", "gamepad-2"),
    ("nintendo-switch", "Nintendo Switch", "joystick"),
    ("pc-gaming", "PC Gaming", "monitor"),
    ("vr", "Virtual Reality", "glasses"),
    ("racing-sim", "Racing Simulator", "car"),
    ("flight-sim", "Flight Simulator", "plane"),
    ("motion-sim", "Motion Simulator", "orbit"),
    ("esports", "eSports Arena", "trophy"),
    ("retro", "Retro & Arcade", "joystick"),
    ("board-games", "Board Games", "dice-5"),
    ("card-games", "Card Games", "spade"),
    ("pool", "Pool & Snooker", "circle-dot"),
    ("table-games", "Table Games (Foosball, Air Hockey)", "table"),
    ("party-games", "Party & Karaoke", "mic-vocal"),
    ("mobile-gaming", "Mobile Gaming", "smartphone"),
    ("kids", "Kids Zone", "baby"),
]


def seed(apps, schema_editor):
    GameCategory = apps.get_model("hub", "GameCategory")
    for i, (slug, name, icon) in enumerate(CATEGORIES):
        GameCategory.objects.update_or_create(slug=slug, defaults={"name": name, "icon": icon, "sort_order": i})


class Migration(migrations.Migration):
    dependencies = [("hub", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
