"""Birthdays and Website visitors became their own staff permissions (they used to ride on "users").
Staff who could open Customers keep both pages, so nobody loses access."""
from django.db import migrations


def split(apps, schema_editor):
    User = apps.get_model("hub", "User")
    for u in User.objects.filter(role="admin"):
        perms = list(u.permissions or [])
        changed = False
        if "users" in perms:
            for key in ("birthdays", "visitors"):
                if key not in perms:
                    perms.append(key)
                    changed = True
        if changed:
            u.permissions = perms
            u.save(update_fields=["permissions"])


def unsplit(apps, schema_editor):
    User = apps.get_model("hub", "User")
    for u in User.objects.filter(role="admin"):
        perms = [p for p in (u.permissions or []) if p not in ("birthdays", "visitors")]
        if perms != list(u.permissions or []):
            u.permissions = perms
            u.save(update_fields=["permissions"])


class Migration(migrations.Migration):

    dependencies = [
        ("hub", "0020_email_quota"),
    ]

    operations = [
        migrations.RunPython(split, unsplit),
    ]
