"""Festive season mode.

A season becomes active `lead` days (default 10) before its date and runs for `span` days
(default 1, Ramadan 29). If two overlap, a festival still ahead wins over one already running,
and between two ahead the earlier date wins (Christmas → New Year, Ramadan → Eid).

Dates are found automatically for every year:
  fixed-date festivals → the calendar date; Easter → the Computus;
  moon festivals (Diwali, Onam, Ramadan, Eid, Bakrid) → the published date table where we have one,
  otherwise computed from the sun and moon (services/astro.py).
The super admin can still override any date in Settings (e.g. when the Eid moon is sighted a day later).
"""
from datetime import date, timedelta

from django.utils import timezone

LEAD_DAYS = 10

SEASONS = {
    # Effects from New Year's Eve; the greeting appears only at 12:00 AM on 1 January (greet_on_day).
    "new_year": {"name": "New Year", "greeting": "Happy New Year! Fresh year, fresh save file — let's make it legendary", "effect": "fireworks",
                 "lead": 1, "span": 1, "greet_on_day": True},
    "republic_day": {"name": "Republic Day", "greeting": "Happy Republic Day! Proud, united and ready to play", "effect": "tricolor"},
    "ramadan": {"name": "Ramadan", "greeting": "Ramadan Kareem! Wishing you a peaceful, blessed month", "effect": "crescent", "lead": 2, "span": 29},
    "eid_ul_fitr": {"name": "Eid ul-Fitr", "greeting": "Eid Mubarak! Celebrate together, play together", "effect": "lanterns", "lead": 3, "span": 1},
    "vishu": {"name": "Vishu", "greeting": "Vishu Ashamsakal! May your year be golden like konna", "effect": "konna"},
    "easter": {"name": "Easter", "greeting": "Happy Easter! He is risen — joy, hope and a basket full of wins", "effect": "eggs"},
    "eid_al_adha": {"name": "Bakrid (Eid al-Adha)", "greeting": "Eid Mubarak! Warm wishes to you and your family", "effect": "lanterns", "span": 1},
    "independence_day": {"name": "Independence Day", "greeting": "Happy Independence Day! Free to dream, free to play — Jai Hind", "effect": "tricolor"},
    "onam": {"name": "Onam", "greeting": "Happy Onam! Pookkalam, sadya and game nights — Ponnonam wishes from the DQD squad", "effect": "petals", "span": 1},
    "diwali": {"name": "Diwali", "greeting": "Happy Diwali! Light up the screens", "effect": "diyas", "span": 1},
    "kerala_piravi": {"name": "Kerala Piravi", "greeting": "Kerala Piravi Ashamsakal! Happy birthday, God's own country", "effect": "kerala", "lead": 3},
    "christmas": {"name": "Christmas", "greeting": "Merry Christmas! Jingle all the way to the next level", "effect": "snow", "span": 1},
    "annual_function": {"name": "DQD Annual Fest", "greeting": "It's our annual fest — thank you for playing with us!", "effect": "confetti"},
}

# Best-known dates for festivals that move every year (super admin can override).
TABLE = {
    "diwali": {2026: "2026-11-08", 2027: "2027-10-29", 2028: "2028-10-17", 2029: "2029-11-05", 2030: "2030-10-26"},
    "onam": {2026: "2026-08-26", 2027: "2027-09-12", 2028: "2028-08-31", 2029: "2029-08-21", 2030: "2030-09-09"},
    "eid_ul_fitr": {2026: "2026-03-20", 2027: "2027-03-10", 2028: "2028-02-27", 2029: "2029-02-15", 2030: "2030-02-05"},
    "eid_al_adha": {2026: "2026-05-27", 2027: "2027-05-17", 2028: "2028-05-05", 2029: "2029-04-24", 2030: "2030-04-13"},
    # First day of Ramadan in Kerala (moon sighting can shift this by a day — override in Settings).
    "ramadan": {2026: "2026-02-19", 2027: "2027-02-08", 2028: "2028-01-28", 2029: "2029-01-16", 2030: "2030-01-06"},
}


def easter(year):
    a, b, c = year % 19, year // 100, year % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    ll = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * ll) // 451
    month = (h + ll - 7 * m + 114) // 31
    day = (h + ll - 7 * m + 114) % 31 + 1
    return date(year, month, day)


def season_date(key, year, settings_obj=None):
    return season_date_source(key, year, settings_obj)[0]


def season_date_source(key, year, settings_obj=None):
    """(date, source) where source is override | fixed | table | computed."""
    d, src = _season_date(key, year, settings_obj)
    return d, src


def _season_date(key, year, settings_obj=None):
    overrides = (settings_obj.season_dates if settings_obj else {}) or {}
    ov = overrides.get(key)
    if ov:
        try:
            d = date.fromisoformat(ov)
            if d.year == year:
                return d, "override"
        except ValueError:
            pass
    fixed = {"christmas": (12, 25), "new_year": (1, 1), "vishu": (4, 14), "republic_day": (1, 26),
             "independence_day": (8, 15), "kerala_piravi": (11, 1)}
    if key in fixed:
        return date(year, *fixed[key]), "fixed"
    if key == "easter":
        return easter(year), "computed"
    if key == "annual_function":
        afd = settings_obj.annual_function_date if settings_obj else None
        return (afd, "override") if afd and afd.year == year else (None, None)
    v = TABLE.get(key, {}).get(year)
    if v:
        return date.fromisoformat(v), "table"
    from hub.services import astro

    fn = astro.COMPUTED.get(key)
    if fn:
        try:
            d = fn(year)
        except Exception:  # pragma: no cover - never break the site over a date
            d = None
        if d:
            return d, "computed"
    return None, None


def window(key, d):
    """(start, end) dates a season is live: `lead` days before its date until `span` days after it."""
    meta = SEASONS[key]
    return d - timedelta(days=meta.get("lead", LEAD_DAYS)), d + timedelta(days=max(0, meta.get("span", 1) - 1))


def upcoming(today=None, settings_obj=None):
    """Seasons whose window hasn't ended yet, soonest date first."""
    today = today or timezone.localdate()
    disabled = set((settings_obj.disabled_seasons if settings_obj else []) or [])
    out = []
    for key in SEASONS:
        if key in disabled:
            continue
        for y in (today.year - 1, today.year, today.year + 1):
            d = season_date(key, y, settings_obj)
            if d and window(key, d)[1] >= today:
                out.append((d, key))
                break
    return sorted(out)


def current(settings_obj=None, today=None):
    from hub.models import SiteSetting

    s = settings_obj or SiteSetting.get()
    today = today or timezone.localdate()
    if s.season_mode == "off":
        return None
    if s.season_mode == "manual":
        if s.manual_season in SEASONS:
            return {"key": s.manual_season, **SEASONS[s.manual_season], "date": None, "days_left": None, "mode": "manual"}
        return None
    live = [(d, key) for d, key in upcoming(today, s) if window(key, d)[0] <= today <= window(key, d)[1]]
    if not live:
        return None
    # A festival still ahead (in its lead-up) beats one that is already running (e.g. Eid takes over from Ramadan).
    d, key = sorted(live, key=lambda x: (x[0] < today, x[0]))[0]
    meta = SEASONS[key]
    return {"key": key, **meta, "date": d.isoformat(), "days_left": max(0, (d - today).days),
            "running": d < today, "mode": "auto",
            # greeting text only from local midnight of the festival day (New Year); effects run before that
            "greet_from": f"{d.isoformat()}T00:00:00+05:30" if meta.get("greet_on_day") else None}


def calendar(settings_obj=None):
    today = timezone.localdate()
    return [{"key": k, "name": SEASONS[k]["name"], "date": d.isoformat(), "starts": window(k, d)[0].isoformat(),
             "ends": window(k, d)[1].isoformat(), "source": season_date_source(k, d.year, settings_obj)[1]}
            for d, k in upcoming(today, settings_obj)]
