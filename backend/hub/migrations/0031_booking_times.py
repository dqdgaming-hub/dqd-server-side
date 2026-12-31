from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hub', '0030_file_variants_envelope'),
    ]

    operations = [
        migrations.AddField(
            model_name='sitesetting',
            name='any_time',
            field=models.BooleanField(default=True, help_text='Customers may type their own start time (inside opening hours)'),
        ),
        migrations.AddField(
            model_name='sitesetting',
            name='custom_times',
            field=models.JSONField(blank=True, default=list, help_text="Your own start times: [{time: 'HH:MM', days: [0-6] or [], date: 'YYYY-MM-DD' or null}]"),
        ),
        migrations.AddField(
            model_name='sitesetting',
            name='slot_minutes',
            field=models.PositiveSmallIntegerField(choices=[(60, 'Every hour'), (30, 'Every 30 minutes'), (15, 'Every 15 minutes'), (0, 'Only my own times')], default=60, help_text='Gap between the start times customers can pick'),
        ),
        migrations.AddField(
            model_name='guestlead',
            name='hours',
            field=models.DecimalField(blank=True, decimal_places=1, help_text='Session length they asked for', max_digits=4, null=True),
        ),
    ]
