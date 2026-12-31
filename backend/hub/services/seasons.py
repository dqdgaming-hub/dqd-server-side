"""Festive season mode.

One rule for every festival: the moving effects and the greeting start LEAD_DAYS (5) days before it and stop when its
day is over. If two overlap, the one whose day comes first is shown (Halloween → Kerala Piravi).

Two festivals are also *dressed* around those days: still decorations only, no moving effects and no greeting
(phase "decor"; a visitor can still switch the full effects on):
  Christmas   from 1 December, so the lights are up before the snow starts on the 20th
  Ramadan     for the rest of the holy month, after the effects of its first day have ended

Dates are found automatically for every year:
  fixed-date festivals → the calendar date; Easter → the Computus;
  sun and moon festivals (Vishu, Navaratri/Vijayadashami, Diwali, Onam, Ramadan,
  Eid, Bakrid) → the published date table where we have one, otherwise computed from the sun and moon (services/astro.py).
Twice a year (1 Jan, 1 Jun) services/festival_check.py compares these dates with the Calendarific holiday API and
shows any difference in Settings; it never changes a date by itself.
The super admin can still override any date in Settings (e.g. when the Eid moon is sighted a day later).
"""
from datetime import date, timedelta

from django.utils import timezone

LEAD_DAYS = 5

# decor_from: (month, day) the still decorations go up. decor_after: days they stay up after the festival's own day.
SEASONS = {
    # "Happy New Year" only makes sense from midnight (greet_on_day), so the days before it get their own line.
    "new_year": {"name": "New Year", "greeting": "Happy New Year! Fresh year, fresh save file — let's make it legendary", "effect": "fireworks",
                 "greeting_before": "The countdown is on. Round up your squad and see the New Year in at DQD", "greet_on_day": True},
    "republic_day": {"name": "Republic Day", "greeting": "Happy Republic Day! Proud, united and ready to play", "effect": "tricolor"},
    "valentines_day": {"name": "Valentine's Day", "greeting": "Happy Valentine's Day! Player 2 has entered the game — bring your favourite person",
                       "effect": "rose petals"},
    "ramadan": {"name": "Ramadan", "greeting": "Ramadan Kareem! Wishing you a peaceful, blessed month", "effect": "crescent moon", "decor_after": 28},
    "eid_ul_fitr": {"name": "Eid ul-Fitr", "greeting": "Eid Mubarak! Celebrate together, play together", "effect": "lanterns"},
    "vishu": {"name": "Vishu", "greeting": "Vishu Ashamsakal! May your year be golden like konna", "effect": "konna flowers"},
    "easter": {"name": "Easter", "greeting": "Happy Easter! He is risen — joy, hope and a basket full of wins", "effect": "spring blossom"},
    "eid_al_adha": {"name": "Bakrid (Eid al-Adha)", "greeting": "Eid Mubarak! Warm wishes to you and your family", "effect": "lanterns"},
    "independence_day": {"name": "Independence Day", "greeting": "Happy Independence Day! Free to dream, free to play — Jai Hind", "effect": "tricolor"},
    "onam": {"name": "Onam", "greeting": "Happy Onam! Pookkalam, sadya and game nights — Ponnonam wishes from the DQD squad", "effect": "flower petals"},
    "vijayadashami": {"name": "Navaratri & Vijayadashami", "greeting": "Happy Vijayadashami! A great day to start something new — even a new high score",
                      "effect": "diyas"},
    "diwali": {"name": "Diwali", "greeting": "Happy Diwali! Light up the screens", "effect": "diyas and fireworks"},
    # Halloween (31 Oct) runs the five days before it; Kerala Piravi (1 Nov) takes over on its own day.
    "halloween": {"name": "Halloween", "greeting": "Happy Halloween! Trick or treat? Treat yourself to a boss fight at DQD", "effect": "spooky"},
    "kerala_piravi": {"name": "Kerala Piravi", "greeting": "Kerala Piravi Ashamsakal! Happy birthday, God's own country", "effect": "palms and petals"},
    "christmas": {"name": "Christmas", "greeting": "Merry Christmas! Jingle all the way to the next level", "effect": "snow", "decor_from": (12, 1)},
    "annual_function": {"name": "DQD Annual Fest", "greeting": "It's our annual fest — thank you for playing with us!", "effect": "confetti"},
}

# Festivals on the same date every year: never overridden, never checked against Calendarific.
FIXED = {"christmas": (12, 25), "new_year": (1, 1), "republic_day": (1, 26), "valentines_day": (2, 14),
         "independence_day": (8, 15), "halloween": (10, 31), "kerala_piravi": (11, 1)}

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


# An override corrects a moving festival (moon sighting, regional calendar) by a few days — never by months.
MAX_SHIFT_DAYS = 20


def override_problem(key, value, settings_obj=None):
    """Why this override can't be used (a sentence for the admin), or None when it's fine."""
    if key not in SEASONS:
        return "Unknown festival."
    name = SEASONS[key]["name"]
    if key in FIXED:
        return f"{name} is always on the same date."
    if key == "annual_function":
        return "Set the annual function date in its own box."
    try:
        d = date.fromisoformat(str(value))
    except ValueError:
        return "Use a date like 2027-03-10."
    auto = _season_date(key, d.year, settings_obj, overrides=False)[0]
    if auto and abs((d - auto).days) > MAX_SHIFT_DAYS:
        return (f"{name} {d.year} is expected on {auto:%d %b %Y}. An override can move it by up to {MAX_SHIFT_DAYS} days "
                f"({auto - timedelta(days=MAX_SHIFT_DAYS):%d %b} – {auto + timedelta(days=MAX_SHIFT_DAYS):%d %b}).")
    return None


def valid_overrides(settings_obj=None, today=None):
    """Stored overrides that actually apply: right festival, close to its real date, and not already over."""
    today = today or timezone.localdate()
    stored = (settings_obj.season_dates if settings_obj else {}) or {}
    return {k: v for k, v in stored.items()
            if v and not override_problem(k, v, settings_obj) and dressed(k, date.fromisoformat(v))[1] >= today}


def _season_date(key, year, settings_obj=None, overrides=True):
    if key in FIXED:  # same date every year — overrides don't apply
        return date(year, *FIXED[key]), "fixed"
    ov = ((settings_obj.season_dates if settings_obj else {}) or {}).get(key) if overrides else None
    if ov and not override_problem(key, ov, settings_obj):  # a stray / mistyped override is ignored
        d = date.fromisoformat(ov)
        if d.year == year:
            return d, "override"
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
    """(first, last) day of the moving effects and the greeting: LEAD_DAYS before the festival until its own day."""
    return d - timedelta(days=LEAD_DAYS), d


def dressed(key, d):
    """(first, last) day the site shows anything for this festival: the effect days plus any still-decoration days."""
    start, end = window(key, d)
    meta = SEASONS[key]
    if meta.get("decor_from"):
        start = min(start, date(d.year, *meta["decor_from"]))
    return start, end + timedelta(days=meta.get("decor_after", 0))


def upcoming(today=None, settings_obj=None):
    """Seasons that aren't over yet (decorations included), soonest date first."""
    today = today or timezone.localdate()
    disabled = set((settings_obj.disabled_seasons if settings_obj else []) or [])
    out = []
    for key in SEASONS:
        if key in disabled:
            continue
        for y in (today.year - 1, today.year, today.year + 1):
            d = season_date(key, y, settings_obj)
            if d and dressed(key, d)[1] >= today:
                out.append((d, key))
                break
    return sorted(out)


def festivals_on(today=None, settings_obj=None):
    """Enabled festivals whose day is today — the greeting mails go out for these whatever the season-mode look is
    (Automatic, Force a season or Off), and even when another festival's look is showing."""
    from hub.models import SiteSetting

    s = settings_obj or SiteSetting.get()
    today = today or timezone.localdate()
    disabled = set(s.disabled_seasons or [])
    return [k for k in SEASONS if k not in disabled and season_date(k, today.year, s) == today]


def _payload(key, **extra):
    """What the website needs to dress itself for a festival."""
    meta = SEASONS[key]
    return {"key": key, "name": meta["name"], "greeting": meta["greeting"], "greeting_before": meta.get("greeting_before", ""),
            "effect": meta["effect"], "phase": "live", "date": None, "days_left": None, "greet_from": None, **extra}


def preview(key):
    """A festival exactly as visitors will see it, to look at it early (?season=onam). None for an unknown key."""
    return _payload(key, mode="preview") if key in SEASONS else None


def current(settings_obj=None, today=None):
    """The festival showing on the website, or None. `phase` is "live" (effects + greeting) or "decor" (decorations only)."""
    from hub.models import SiteSetting

    s = settings_obj or SiteSetting.get()
    today = today or timezone.localdate()
    if s.season_mode == "off":
        return None
    if s.season_mode == "manual":
        return _payload(s.manual_season, mode="manual") if s.manual_season in SEASONS else None
    rows = upcoming(today, s)
    live = [(d, k) for d, k in rows if window(k, d)[0] <= today <= window(k, d)[1]]
    still = [(d, k) for d, k in rows if dressed(k, d)[0] <= today <= dressed(k, d)[1]]
    if not still:  # every live festival is also dressed
        return None
    # The nearest festival day wins; among decorations, one still ahead beats one that has already been celebrated.
    d, key = min(live) if live else min(still, key=lambda x: (x[0] < today, x[0]))
    return _payload(key, mode="auto", phase="live" if live else "decor", date=d.isoformat(), days_left=max(0, (d - today).days),
                    # the day's own greeting ("Happy New Year") waits for local midnight; greeting_before runs until then
                    greet_from=f"{d.isoformat()}T00:00:00+05:30" if SEASONS[key].get("greet_on_day") else None)


def calendar(settings_obj=None):
    today = timezone.localdate()
    out = []
    for d, k in upcoming(today, settings_obj):
        auto = _season_date(k, d.year, settings_obj, overrides=False)[0]
        (starts, ends), (up, down) = window(k, d), dressed(k, d)
        out.append({"key": k, "name": SEASONS[k]["name"], "date": d.isoformat(), "starts": starts.isoformat(), "ends": ends.isoformat(),
                    # still decorations outside the effect days (Christmas from 1 Dec, the rest of Ramadan)
                    "decor_starts": up.isoformat() if up < starts else None, "decor_ends": down.isoformat() if down > ends else None,
                    "source": season_date_source(k, d.year, settings_obj)[1],
                    # the date without any override, and the range an override may use (for the Settings date picker)
                    "auto_date": auto.isoformat() if auto else None,
                    "min": (auto - timedelta(days=MAX_SHIFT_DAYS)).isoformat() if auto else None,
                    "max": (auto + timedelta(days=MAX_SHIFT_DAYS)).isoformat() if auto else None})
    return out
