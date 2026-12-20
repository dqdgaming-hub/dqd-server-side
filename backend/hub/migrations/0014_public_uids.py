"""Public UUIDs for every record exposed in URLs / APIs (numeric ids stay internal)."""
import uuid

from django.db import migrations, models

MODELS = ['GameCategory', 'Game', 'Screen', 'Event', 'ComboPack', 'HappyHour', 'MenuItem', 'FinanceEntry', 'Feedback', 'GuestLead', 'FirewallRule', 'BackupRecord', 'LoyaltyTransaction']


def fill_uids(apps, schema_editor):
    for name in MODELS:
        Model = apps.get_model("hub", name)
        for pk in Model.objects.filter(uid__isnull=True).values_list("pk", flat=True):
            Model.objects.filter(pk=pk).update(uid=uuid.uuid4())


class Migration(migrations.Migration):
    dependencies = [("hub", "0013_encrypted_files")]

    operations = [
        migrations.AddField(model_name="gamecategory", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="game", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="screen", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="event", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="combopack", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="happyhour", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="menuitem", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="financeentry", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="feedback", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="guestlead", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="firewallrule", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="backuprecord", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.AddField(model_name="loyaltytransaction", name="uid", field=models.UUIDField(null=True, editable=False)),
        migrations.RunPython(fill_uids, migrations.RunPython.noop),
        migrations.AlterField(model_name="gamecategory", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="game", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="screen", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="event", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="combopack", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="happyhour", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="menuitem", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="financeentry", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="feedback", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="guestlead", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="firewallrule", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="backuprecord", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
        migrations.AlterField(model_name="loyaltytransaction", name="uid", field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False, help_text="Public id used in URLs and APIs")),
    ]
