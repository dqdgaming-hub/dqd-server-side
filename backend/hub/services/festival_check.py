"""Double-check the built-in festival dates against the Calendarific holiday API (https://calendarific.com).

The website never depends on this: dates always come from services/seasons.py (overrides, fixed dates, the date
table and the sun/moon maths in services/astro.py). Twice a year (1 Jan and 1 Jun, see CELERY_BEAT_SCHEDULE) this
fetches India's holidays for Kerala for this year and next, compares them with ours and stores the result on
SiteSetting.festival_check, so the super admin can see any difference in Settings and fix it with one click.

Set CALENDARIFIC_API_KEY to turn it on. Without a key the check is skipped quietly.
"""
import logging
import re

import requests
from django.conf import settings
from django.utils import timezone

logger = logging.getLogger("hub")

API_URL = "https://calendarific.com/api/v2/holidays"
TIMEOUT = 20

# Season key → name patterns (lower case), best first. Only festivals Calendarific lists for India.
MATCHERS = {
    "ramadan": [r"(ramadan|ramzan)\s+(start|begins)", r"first day of (ramadan|ramzan)"],
    "eid_ul_fitr": [r"(e?id|ramzan|ramadan)[\s/-]*(ul|al|e)?[\s-]*fit", r"ramzan\s+id"],
    "vishu": [r"\bvishu\b"],
    "easter": [r"easter\s+(sunday|day)", r"^easter$"],
    "eid_al_adha": [r"bakr[\s-]*id", r"bakrid", r"adha", r"zuha"],
    "onam": [r"thiru\s*-?\s*v?onam", r"^onam$"],
    "vijayadashami": [r"vijaya\s*-?\s*dashami", r"dussehra|dasara"],
    "diwali": [r"diwali|deepavali"],
}


class CheckError(Exception):
    """A failed fetch, with a message that is safe to show and store (never the URL or key)."""


def configured():
    return bool(getattr(settings, "CALENDARIFIC_API_KEY", ""))


def fetch(year):
    """Calendarific holidays for India (Kerala) in `year`: a list of (name, iso date)."""
    try:
        r = requests.get(API_URL, timeout=TIMEOUT, params={
            "api_key": settings.CALENDARIFIC_API_KEY, "country": "IN", "location": "in-kl", "year": year})
    except requests.RequestException as e:  # the exception text holds the URL with the key: never pass it on
        raise CheckError(f"Could not reach Calendarific ({type(e).__name__}).") from None
    if r.status_code != 200:
        raise CheckError(f"Calendarific answered with HTTP {r.status_code}." + (" Check CALENDARIFIC_API_KEY." if r.status_code in (401, 403) else ""))
    try:
        data = r.json()
        code = (data.get("meta") or {}).get("code", 200)
        if code != 200:
            raise CheckError(f"Calendarific refused the request (code {code})." + (" Check CALENDARIFIC_API_KEY." if code in (401, 403) else ""))
        holidays = data["response"]["holidays"]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise CheckError("Calendarific sent an answer we could not read.") from None
    out = []
    for h in holidays or []:
        try:
            out.append((str(h["name"]), str(h["date"]["iso"])[:10]))
        except (KeyError, TypeError):
            continue
    return out


def match(holidays, year):
    """{season key: iso date} picked from Calendarific holidays by name (first pattern wins, then the earliest date)."""
    found = {}
    for key, patterns in MATCHERS.items():
        for pat in patterns:
            rx = re.compile(pat)
            hits = sorted(d for name, d in holidays if rx.search(name.lower()) and d.startswith(str(year)))
            if hits:
                found[key] = hits[0]
                break
    return found


def compare(year, api_dates, settings_obj):
    """Per-festival result for one year: ours (what the site uses, overrides included), the API date and whether they agree."""
    from hub.services import seasons

    out = {}
    for key, api in api_dates.items():
        if key not in seasons.SEASONS:
            continue
        ours, source = seasons.season_date_source(key, year, settings_obj)
        out[key] = {"ours": ours.isoformat() if ours else None, "api": api, "source": source,
                    "match": bool(ours) and ours.isoformat() == api}
    return out


def run(years=None):
    """Fetch, compare and store. Returns the stored result. Never raises for API trouble (the error is stored)."""
    from hub.models import SiteSetting
    from hub.services.logs import log

    st = SiteSetting.get()
    if not configured():
        return {"skipped": True, "detail": "CALENDARIFIC_API_KEY is not set."}
    today = timezone.localdate()
    years = years or [today.year, today.year + 1]
    results, error = {}, ""
    for y in years:
        try:
            results[str(y)] = compare(y, match(fetch(y), y), st)
        except CheckError as e:
            error = str(e)
            logger.warning("festival check %s: %s", y, error)
            break
    st.festival_check = {"checked_at": timezone.now().isoformat(), "years": [str(y) for y in years],
                         "results": results or (st.festival_check or {}).get("results", {}), "error": error}
    st.save(update_fields=["festival_check"])
    mismatches = [f"{k} {y}: ours {v['ours']}, Calendarific {v['api']}" for y, r in results.items() for k, v in r.items() if not v["match"]]
    if error:
        log(None, "festival dates check failed", "settings", "calendarific", level="warning", error=error)
    elif mismatches:
        log(None, "festival dates differ from Calendarific", "settings", "calendarific", level="warning", differences=mismatches)
    else:
        log(None, "festival dates checked", "settings", "calendarific", checked=sum(len(r) for r in results.values()))
    return st.festival_check
