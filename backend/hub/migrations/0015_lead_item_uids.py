"""WhatsApp requests stored the numeric id of the game/event/combo/space; point them at the public UUID instead."""
from django.db import migrations

KINDS = {"game": "Game", "event": "Event", "combo": "ComboPack", "space": "Screen"}


def forwards(apps, schema_editor):
    GuestLead = apps.get_model("hub", "GuestLead")
    for lead in GuestLead.objects.exclude(item_id=""):
        model = KINDS.get(lead.kind)
        if not model or not lead.item_id.isdigit():
            continue
        uid = apps.get_model("hub", model).objects.filter(pk=int(lead.item_id)).values_list("uid", flat=True).first()
        if uid:
            GuestLead.objects.filter(pk=lead.pk).update(item_id=str(uid))


class Migration(migrations.Migration):
    dependencies = [("hub", "0014_public_uids")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
