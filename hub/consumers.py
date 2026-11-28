"""WebSocket: /api/ws/live — read-only live café feed for the public 3D floor and the admin console.

Clients get a full snapshot on connect, then `event` messages whenever staff change a status.
Send {"type": "refresh"} for a fresh snapshot or {"type": "ping"} to keep the socket warm.
"""
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from hub.services import live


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
