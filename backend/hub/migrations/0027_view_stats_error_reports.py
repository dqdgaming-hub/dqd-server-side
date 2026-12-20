"""Daily view counters (pages, games, events) and crash reports (server 500s and browser crashes)."""
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("hub", "0026_screen_runs_simulator")]

    operations = [
        migrations.CreateModel(
            name="ViewStat",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("date", models.DateField(db_index=True)),
                ("scope", models.CharField(choices=[("page", "Page"), ("game", "Game"), ("event", "Event")], max_length=8)),
                ("key", models.CharField(help_text="Page path, or the game / event public id", max_length=120)),
                ("views", models.PositiveIntegerField(default=0)),
            ],
            options={
                "db_table": "view_stats",
                "ordering": ["-date"],
                "indexes": [models.Index(fields=["scope", "date"], name="view_stats_scope_date_idx")],
                "constraints": [models.UniqueConstraint(fields=("date", "scope", "key"), name="view_stat_unique_day")],
            },
        ),
        migrations.CreateModel(
            name="ErrorReport",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("last_seen_at", models.DateTimeField(db_index=True, default=django.utils.timezone.now)),
                ("source", models.CharField(choices=[("server", "Server"), ("browser", "Browser")], db_index=True, max_length=8)),
                ("fingerprint", models.CharField(db_index=True, max_length=40)),
                ("occurrences", models.PositiveIntegerField(default=1)),
                ("path", models.CharField(blank=True, max_length=200)),
                ("method", models.CharField(blank=True, max_length=10)),
                ("status", models.PositiveSmallIntegerField(blank=True, null=True)),
                ("exc_type", models.CharField(blank=True, max_length=120)),
                ("message", models.CharField(blank=True, max_length=300)),
                ("traceback", models.TextField(blank=True)),
                ("user_agent", models.CharField(blank=True, max_length=300)),
                ("release", models.CharField(blank=True, max_length=40)),
                ("resolved", models.BooleanField(db_index=True, default=False)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                ("resolved_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL)),
                ("user", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
            options={"db_table": "error_reports", "ordering": ["-last_seen_at"]},
        ),
    ]
