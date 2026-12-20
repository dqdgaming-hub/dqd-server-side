from django.urls import path

from hub.consumers import LiveConsumer, MailConsumer

websocket_urlpatterns = [
    path("api/ws/live", LiveConsumer.as_asgi()),
    path("api/ws/mail", MailConsumer.as_asgi()),
]
