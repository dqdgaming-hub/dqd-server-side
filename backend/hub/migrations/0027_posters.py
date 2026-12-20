"""Posters & invites: designs made in the admin editor, published at /p/<slug>.

The new "posters" staff permission is not given to anyone automatically: publishing makes a public page,
so the super admin grants it per staff account."""

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hub', '0026_screen_runs_simulator'),
    ]

    operations = [
        migrations.CreateModel(
            name='Poster',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('uid', models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ('slug', models.SlugField(max_length=80, unique=True)),
                ('name', models.CharField(help_text='Name in the admin list (not shown publicly)', max_length=120)),
                ('width', models.PositiveIntegerField(default=1080)),
                ('height', models.PositiveIntegerField(default=1350)),
                ('scene', models.JSONField(blank=True, default=dict, help_text='Editor scene: background and layers')),
                ('status', models.CharField(choices=[('draft', 'Draft'), ('published', 'Published')], db_index=True, default='draft', max_length=10)),
                ('title', models.CharField(blank=True, help_text='Public page heading', max_length=120)),
                ('description', models.TextField(blank=True, max_length=600)),
                ('cta_kind', models.CharField(choices=[('none', 'No button'), ('book', 'Book now'), ('whatsapp', 'RSVP on WhatsApp'), ('link', 'Custom link')], default='none', max_length=10)),
                ('cta_label', models.CharField(blank=True, max_length=40)),
                ('cta_url', models.CharField(blank=True, max_length=255)),
                ('published_at', models.DateTimeField(blank=True, null=True)),
                ('views', models.PositiveIntegerField(default=0)),
                ('assets', models.ManyToManyField(blank=True, help_text='Images uploaded into the design', related_name='+', to='hub.storedfile')),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('image', models.ForeignKey(blank=True, help_text='Published high-resolution PNG', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='hub.storedfile')),
                ('preview', models.ForeignKey(blank=True, help_text='Published WebP for link previews (og:image)', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='hub.storedfile')),
                ('thumbnail', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='hub.storedfile')),
                ('updated_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'posters',
                'ordering': ['-updated_at'],
            },
        ),
    ]
