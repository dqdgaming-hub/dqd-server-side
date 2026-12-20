"""WebSocket: /api/ws/live — read-only live café feed for the public 3D floor and the admin console.

Clients get a full snapshot on connect, then `event` messages whenever staff change a status.
Send {"type": "refresh"} for a fresh snapshot or {"type": "ping"} to keep the socket warm.
"""
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from hub.services import live, mailbox


class LiveConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        await self.channel_layer.group_add(live.GROUP, self.channel_name)
        await self.accept()
        await self.send_json(await database_sync_to_async(live.snapshot)())

    async def disconnect(self, code):
        await self.channel_layer.group_discard(live.GROUP, self.channel_name)

    async def receive_json(self, content, **kwargs):
        kind = (content or {}).get("type")
        if kind == "ping":
            await self.send_json({"type": "pong"})
        elif kind == "refresh":
            await self.send_json(await database_sync_to_async(live.snapshot)())

    async def live_message(self, event):
        await self.send_json(event["data"])


class MailConsumer(AsyncJsonWebsocketConsumer):
    """WebSocket: /api/ws/mail — staff-only "mail changed" pings for Admin → Mail.

    The browser connects, then sends {"type": "auth", "token": "<JWT access token>"} as its first message
    (kept out of the URL so it never lands in access logs). Only staff with the "mail" feature join the group.
    Pings carry no mail content — just {event, inbox_id, thread_id}; the page re-fetches over REST.
    """

    joined = False

    async def connect(self):
        await self.accept()

    async def disconnect(self, code):
        if self.joined:
            await self.channel_layer.group_discard(mailbox.GROUP, self.channel_name)

    async def receive_json(self, content, **kwargs):
        kind = (content or {}).get("type")
        if kind == "ping":
            await self.send_json({"type": "pong"})
        elif kind == "auth" and not self.joined:
            if await database_sync_to_async(_mail_user_ok)(str(content.get("token") or "")):
                self.joined = True
                await self.channel_layer.group_add(mailbox.GROUP, self.channel_name)
                await self.send_json({"type": "ready"})
            else:
                await self.close(code=4401)

    async def mail_message(self, event):
        await self.send_json(event["data"])


def _mail_user_ok(raw):
    from rest_framework_simplejwt.authentication import JWTAuthentication

    try:
        auth = JWTAuthentication()
        user = auth.get_user(auth.get_validated_token(raw))
    except Exception:
        return False
    return bool(user and user.is_active and user.has_feature("mail"))
