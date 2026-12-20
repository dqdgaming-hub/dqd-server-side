"""PS5 / gaming screens can also run simulator games (just for that booking)."""
from django.db import migrations, models


def ps5_can_run_sims(apps, schema_editor):
    # The three PS5 stations on the live floor double as simulators by default; staff can switch it off per screen.
    LiveStation = apps.get_model("hub", "LiveStation")
    Screen = apps.get_model("hub", "Screen")
    ids = list(LiveStation.objects.filter(kind="ps5", screen__isnull=False).values_list("screen_id", flat=True))
    Screen.objects.filter(pk__in=ids, space_type="gaming").update(runs_simulator=True)
    LiveStation.objects.filter(kind="ps5", screen__isnull=False).update(modes=["ps5", "simulator"])


class Migration(migrations.Migration):
    dependencies = [("hub", "0025_game_duration_prices")]

    operations = [
        migrations.AddField(
            model_name="screen",
            name="runs_simulator",
            field=models.BooleanField(default=False, help_text="Gaming screens only (e.g. a PS5 with a wheel): simulator games can be booked on it too. It runs as a simulator just for that booking."),
        ),
        migrations.RunPython(ps5_can_run_sims, migrations.RunPython.noop),
    ]
