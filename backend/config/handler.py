"""Django's ASGI handler for an app whose views and middleware are all synchronous.

Out of the box every request gets a brand-new thread (with new Redis and database objects) and jumps between that thread
and the event loop each time the code switches between async and sync: 3-4 ms of processor time before any view runs.
This handler runs a whole request in one thread and uses that thread again for the next request.

It also lets only as many requests work at the same time as there are database connections. The others wait for their turn,
first come, first served: a process computes one thing at a time anyway, and everybody is done sooner than in a scramble.
"""
import asyncio
from concurrent.futures import ThreadPoolExecutor

from asgiref.sync import ThreadSensitiveContext, sync_to_async
from django.conf import settings
from django.core.handlers.asgi import ASGIHandler


class ThreadedHandler(ASGIHandler):
    KEEP = 8  # idle threads kept per worker; a burst makes more, they go away afterwards

    def __init__(self):
        super().__init__()
        self._respond = sync_to_async(self.get_response, thread_sensitive=True)
        self._idle = []  # most recently used last, so quiet times use one or two threads only
        pool = settings.DATABASES["default"].get("OPTIONS", {}).get("pool") or {}
        self._turns = asyncio.Semaphore(pool.get("max_size", self.KEEP))

    def load_middleware(self, is_async=False):
        super().load_middleware(is_async=False)

    async def get_response_async(self, request):
        async with self._turns:
            return await self._respond(request)

    async def __call__(self, scope, receive, send):
        thread = self._idle.pop() if self._idle else ThreadPoolExecutor(max_workers=1, thread_name_prefix="request")
        try:
            async with ThreadSensitiveContext(executor=thread):
                await self.handle(scope, receive, send)
        finally:
            if len(self._idle) < self.KEEP:
                self._idle.append(thread)
            else:
                thread.shutdown(wait=False)
