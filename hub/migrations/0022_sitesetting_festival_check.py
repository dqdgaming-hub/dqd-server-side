from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("hub", "0021_split_people_permissions"),
    ]

    operations = [
        migrations.AddField(
            model_name="sitesetting",
            name="festival_check",
            field=models.JSONField(blank=True, default=dict, help_text="Last Calendarific comparison: {checked_at, years, results: {year: {key: {ours, api, match}}}, error}"),
        ),
    ]
