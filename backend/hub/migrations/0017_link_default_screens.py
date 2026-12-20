"""Link the default live places (PS5 Station 1-3, Mini Theatre, Pool Table) to bookable screens."""
import uuid

from django.db import migrations

DEFAULTS = {
    # live code: (screen name, space type, seats, description, game category slugs)
    "PS5-01": ("PS5 Station 1", "gaming", 3, "PS5 station with a racing simulator rig.", ["ps5", "racing-sim"]),
    "PS5-02": ("PS5 Station 2", "gaming", 3, "PS5 station, big screen and comfy seats.", ["ps5"]),
    "PS5-03": ("PS5 Station 3", "gaming", 3, "PS5 station, big screen and comfy seats.", ["ps5"]),
    "STREAM-01": ("Mini Theatre", "streaming", 8, "Private screening room for movies and live sports. Bring your own content.", []),
    "POOL-01": ("Pool Table", "table", 4, "Full-size pool table.", ["pool"]),
}


def link(apps, schema_editor):
    Screen = apps.get_model("hub", "Screen")
    LiveStation = apps.get_model("hub", "LiveStation")
    Game = apps.get_model("hub", "Game")
    for code, (name, kind, seats, desc, cats) in DEFAULTS.items():
        st = LiveStation.objects.filter(code=code, screen__isnull=True).first()
        if not st:
            continue
        screen = Screen.objects.filter(name__iexact=st.name).first() or Screen.objects.filter(name__iexact=name).first()
        if not screen:
            screen = Screen.objects.create(uid=uuid.uuid4(), name=st.name or name, space_type=kind, capacity=st.capacity or seats,
                                           description=desc, amenities=["Recliner seats", "Big screen", "Sound system"] if kind == "streaming" else [])
            games = Game.objects.filter(category__slug__in=cats) if cats else Game.objects.none()
            screen.games.set(games)
        elif kind == "table" and screen.space_type == "gaming":
            screen.space_type = "table"
            screen.save(update_fields=["space_type"])
        st.screen = screen
        st.save(update_fields=["screen"])



class Migration(migrations.Migration):
    dependencies = [("hub", "0016_screens_live_link")]
    operations = [migrations.RunPython(link, migrations.RunPython.noop)]
