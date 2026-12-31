"""Open every kind of page once, before the first visitor does.

Python loads a lot only when it is needed for the first time (serializers, translations, time zones, database types): about
half a second of work on the first requests of every worker. Gunicorn runs this in its master process, right before it
forks the workers, so they start warm and share what was loaded instead of each keeping a copy.

Everything here runs in this one thread, without the event loop: threads don't survive a fork.
"""
import json
import logging
from io import BytesIO

from django.conf import settings
from django.core.handlers.asgi import ASGIRequest
from django.db import connections

logger = logging.getLogger("hub")

PAGES = ("health", "site", "season", "home", "stats", "menu", "categories", "live", "reviews",
         "catalog/game", "catalog/event", "catalog/combo", "catalog/space")
PHONE = b"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"


def ask(handler, path, query="", body=None):
    data = json.dumps(body).encode() if body else b""
    host = next((h.lstrip(".") for h in settings.ALLOWED_HOSTS if h != "*"), "localhost")
    head = [(b"host", host.encode()), (b"x-forwarded-proto", b"https"), (b"user-agent", PHONE), (b"content-type", b"application/json"),
            (b"content-length", str(len(data)).encode())]
    response = handler.get_response(ASGIRequest({
        "type": "http", "method": "POST" if body else "GET", "path": f"/api/{path}", "query_string": query.encode(), "headers": head,
        "client": ("127.0.0.1", 0), "server": ("127.0.0.1", 8000), "scheme": "http"}, BytesIO(data)))
    return json.loads(response.content) if response.status_code == 200 else {}


def run(handler):
    """Never stops the start: when something is wrong, visitors (and the health page) will show it."""
    try:
        for page in PAGES:
            ask(handler, page)
        games = ask(handler, "catalog/game")
        games = games.get("results", []) if isinstance(games, dict) else games
        if games:
            free = [s for s in ask(handler, "slots", f"kind=game&id={games[0]['id']}")["slots"] if s["available"]]
            if free:
                from django.utils import timezone

                ask(handler, "quote", body={"kind": "game", "item_id": games[0]["id"], "date": timezone.localdate().isoformat(),
                                            "time": free[-1]["time"], "hours": 1, "players": 1})
        from hub.services import net, visits  # noqa: F401  (what the page-view counter needs)

        net.device_of(PHONE.decode())
    except Exception:
        logger.exception("warm-up stopped early")
    finally:
        for connection in connections.all():  # a database connection must never be shared between processes
            connection.close()
            if hasattr(connection, "close_pool"):
                connection.close_pool()
