"""ASGI entry point: Django over HTTP + the live café WebSocket (Django Channels, Redis channel layer)."""
import os

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
django.setup(set_prefix=False)  # set up Django before importing consumers

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import OriginValidator  # noqa: E402
from django.conf import settings  # noqa: E402
from django.urls import get_resolver  # noqa: E402

from config.handler import ThreadedHandler  # noqa: E402
from hub.routing import websocket_urlpatterns  # noqa: E402

django_app = http_app = ThreadedHandler()
if settings.EXPRESS_LANE:
    from hub.express import ExpressLane

    http_app = ExpressLane(django_app)
    get_resolver().url_patterns  # load every view now, not while the first visitor waits

application = ProtocolTypeRouter({
    "http": http_app,
    # Only the site's own front-end origins may open the socket (it's read-only, but no cross-site embedding).
    "websocket": OriginValidator(URLRouter(websocket_urlpatterns), settings.WEBSOCKET_ALLOWED_ORIGINS),
})
