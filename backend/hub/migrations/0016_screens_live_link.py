"""Screens & spaces drive the live café: schema (the default places are linked in 0017)."""
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("hub", "0015_lead_item_uids")]

    operations = [
        migrations.AlterField(
            model_name="screen", name="space_type",
            field=models.CharField(choices=[("gaming", "Gaming screen"), ("streaming", "Streaming space (mini theatre)"), ("table", "Table game (pool / snooker)")],
                                   db_index=True, default="gaming", max_length=20)),
        migrations.AlterField(
            model_name="livestation", name="screen",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="live_stations", to="hub.screen",
                                    help_text="The bookable screen / space behind this place (its name, seats and on/off switch)")),
        migrations.AddField(model_name="livestation", name="source",
                            field=models.CharField(choices=[("manual", "Staff"), ("booking", "Booking")], default="manual", max_length=10,
                                                   help_text="Who set the current status: staff, or the booking sync")),
        migrations.AddField(model_name="livestation", name="booking",
                            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to="hub.booking")),
        migrations.AddField(model_name="livestation", name="skip_booking",
                            field=models.UUIDField(blank=True, null=True, help_text="Booking staff took over manually (sync leaves it alone)")),
    ]
