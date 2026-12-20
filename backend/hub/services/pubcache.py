"""Redis cache for public, read-heavy endpoints (home, catalogue, menu, site info).

Every cached value is keyed by a global version number. Any change staff make (games, events, menu, screens,
settings, bookings…) bumps the version via model signals, so visitors never see stale data, while thousands of
page views between changes are served straight from Redis without touching Postgres.
"""
from django.core.cache import cache

VERSION_KEY = "pub:version"


def version():
    v = cache.get(VERSION_KEY)
    if v is None:
        v = 1
        cache.add(VERSION_KEY, v, None)
    return v


def bump(*_args, **_kwargs):
    try:
        cache.incr(VERSION_KEY)
    except ValueError:
        cache.set(VERSION_KEY, 2, None)


def cached(name, ttl, fn):
    key = f"pub:{version()}:{name}"
    data = cache.get(key)
    if data is None:
        data = fn()
        cache.set(key, data, ttl)
    return data


def connect_signals():
    from django.db.models.signals import m2m_changed, post_delete, post_save

    from hub import models as m

    for model in (m.Game, m.GameHourRate, m.GameCategory, m.Event, m.ComboPack, m.HappyHour, m.Screen, m.MenuItem,
                  m.SiteSetting, m.Booking, m.Feedback, m.StoredFile):
        post_save.connect(bump, sender=model, dispatch_uid=f"pubcache-save-{model.__name__}")
        post_delete.connect(bump, sender=model, dispatch_uid=f"pubcache-del-{model.__name__}")
    for through in (m.Event.games.through, m.ComboPack.games.through, m.HappyHour.games.through, m.Screen.games.through):
        m2m_changed.connect(bump, sender=through, dispatch_uid=f"pubcache-m2m-{through.__name__}")
