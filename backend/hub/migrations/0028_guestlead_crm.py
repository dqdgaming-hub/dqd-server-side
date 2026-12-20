"""WhatsApp bookings: the guest's name, the account that sent it, where the email came from, and staff notes."""
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("hub", "0027_view_stats_error_reports")]

    operations = [
        migrations.AddField(
            model_name="guestlead",
            name="user",
            field=models.ForeignKey(blank=True, help_text="Signed-in player who sent the request", null=True,
                                    on_delete=django.db.models.deletion.SET_NULL, related_name="guest_leads", to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name="guestlead",
            name="name",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="guestlead",
            name="email_source",
            field=models.CharField(blank=True, choices=[("typed", "Typed"), ("google", "Google"), ("account", "Account")],
                                   help_text="Where the email came from: typed in the form, Google sign-in, or their account", max_length=10),
        ),
        migrations.AddField(
            model_name="guestlead",
            name="notes",
            field=models.TextField(blank=True, help_text="Staff notes"),
        ),
    ]
