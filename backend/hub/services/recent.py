"""A few seconds of memory for questions.

Choosing a time asks the server again with every tap (another day, one more player, a longer session), and each time the
same game, prices, happy hours, screens and settings would be read again: 8 of the 9 database queries. Inside a view marked
with @question, `recent` keeps them for settings.QUESTION_MEMORY seconds in this process. Which screens are taken is always
read fresh, and when a booking is made everything is. Treat the results as read-only: other visitors get the same objects.
"""
import threading
import time
from functools import wraps

from django.conf import settings

_kept = {}  # key -> (good until, value)
_asking = threading.local()


def question(view):
    """For views that only answer a question (free times, a price check) and save nothing."""
    @wraps(view)
    def answer(*args, **kwargs):
        _asking.now = settings.QUESTION_MEMORY > 0
        try:
            return view(*args, **kwargs)
        finally:
            _asking.now = False
    return answer


def recent(key, read):
    """read(), or, inside a @question view, what it returned a moment ago."""
    if not getattr(_asking, "now", False):
        return read()
    now = time.monotonic()
    until, value = _kept.get(key, (0, None))
    if until <= now:
        value = read()
        if len(_kept) >= 300:
            _kept.clear()
        _kept[key] = (now + settings.QUESTION_MEMORY, value)
    return value
