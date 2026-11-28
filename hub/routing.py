from django.urls import path

from hub.consumers import LiveConsumer

websocket_urlpatterns = [
    path("api/ws/live", LiveConsumer.as_asgi()),
]
