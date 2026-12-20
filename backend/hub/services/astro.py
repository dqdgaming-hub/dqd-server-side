"""Festival dates from the sky — no network calls, no extra packages.

Used for festivals that follow the moon, for any year (the season table only lists a few years ahead):

* Diwali      — Lakshmi Puja: the Amavasya (new-moon tithi) that ends the lunar month in which the Sun enters
                Tula (sidereal Libra), on the evening (pradosh, ~6 PM IST) when that tithi is running.
* Onam        — Thiruvonam: the first day in the Malayalam month Chingam (Sun in sidereal Leo) whose sunrise in
                Kerala falls in the Thiruvonam (Shravana) nakshatra.
* Ramadan / Eid ul-Fitr / Bakrid — Islamic months start the day after the new crescent is seen; we use the
                Gulf-style rule (moon at least ~12 h old at sunset in Makkah), which Kerala usually follows.

Algorithms: J. Meeus, "Astronomical Algorithms" (new moon ch. 49, Sun ch. 25, Moon ch. 47, main terms), Lahiri
ayanamsa. Accuracy is minutes for the new moon and a fraction of a degree for longitudes — enough to pick the
right day. Moon sightings can still shift an Eid by a day; the super admin can override any date in Settings.
"""
from datetime import date, datetime, timedelta, timezone as dt_tz
from math import ceil, cos, floor, radians, sin

IST = dt_tz(timedelta(hours=5, minutes=30))
J2000 = 2451545.0

# ───────────────────────── time helpers ─────────────────────────
def jd_from_dt(dt):
    dt = dt.astimezone(dt_tz.utc)
    return J2000 + (dt - datetime(2000, 1, 1, 12, tzinfo=dt_tz.utc)).total_seconds() / 86400


def dt_from_jd(jd):
    return datetime(2000, 1, 1, 12, tzinfo=dt_tz.utc) + timedelta(days=jd - J2000)


def _norm(x):
    return x % 360.0


# ───────────────────────── Sun & Moon ─────────────────────────
def sun_longitude(jd):
    """Apparent geocentric ecliptic longitude of the Sun (degrees, tropical)."""
    t = (jd - J2000) / 36525
    l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t
    m = radians(357.52911 + 35999.05029 * t - 0.0001537 * t * t)
    c = (1.914602 - 0.004817 * t - 0.000014 * t * t) * sin(m) + (0.019993 - 0.000101 * t) * sin(2 * m) + 0.000289 * sin(3 * m)
    omega = radians(125.04 - 1934.136 * t)
    return _norm(l0 + c - 0.00569 - 0.00478 * sin(omega))


# (D, M, M', F, coefficient × 1e-6 deg) — the largest terms of the Moon's longitude
_MOON_TERMS = [
    (0, 0, 1, 0, 6288774), (2, 0, -1, 0, 1274027), (2, 0, 0, 0, 658314), (0, 0, 2, 0, 213618), (0, 1, 0, 0, -185116),
    (0, 0, 0, 2, -114332), (2, 0, -2, 0, 58793), (2, -1, -1, 0, 57066), (2, 0, 1, 0, 53322), (2, -1, 0, 0, 45758),
    (0, 1, -1, 0, -40923), (1, 0, 0, 0, -34720), (0, 1, 1, 0, -30383), (2, 0, 0, -2, 15327), (0, 0, 1, 2, -12528),
    (0, 0, 1, -2, 10980), (4, 0, -1, 0, 10675), (0, 0, 3, 0, 10034), (4, 0, -2, 0, 8548), (2, 1, -1, 0, -7888),
    (2, 1, 0, 0, -6766), (1, 0, -1, 0, -5163), (1, 1, 0, 0, 4987), (2, -1, 1, 0, 4036), (2, 0, 2, 0, 3994),
    (4, 0, 0, 0, 3861), (2, 0, -3, 0, 3665), (0, 1, -2, 0, -2689), (2, 0, -1, 2, -2602), (2, -1, -2, 0, 2390),
    (1, 0, 1, 0, -2348), (2, -2, 0, 0, 2236), (0, 1, 2, 0, -2120), (0, 2, 0, 0, -2069), (2, -2, -1, 0, 2048),
    (2, 0, 1, -2, -1773), (2, 0, 0, 2, -1595), (4, -1, -1, 0, 1215), (0, 0, 2, 2, -1110), (3, 0, -1, 0, -892),
    (2, 1, 1, 0, -810), (4, -1, -2, 0, 759), (0, 2, -1, 0, -713), (2, 2, -1, 0, -700), (2, 1, -2, 0, 691),
    (2, -1, 0, -2, 596), (4, 0, 1, 0, 549), (0, 0, 4, 0, 537), (4, -1, 0, 0, 520), (1, 0, -2, 0, -487),
]


def moon_longitude(jd):
    """Apparent geocentric ecliptic longitude of the Moon (degrees, tropical)."""
    t = (jd - J2000) / 36525
    lp = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t + t ** 3 / 538841 - t ** 4 / 65194000
    d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t + t ** 3 / 545868 - t ** 4 / 113065000
    m = 357.5291092 + 35999.0502909 * t - 0.0001536 * t * t + t ** 3 / 24490000
    mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t + t ** 3 / 69699 - t ** 4 / 14712000
    f = 93.2720950 + 483202.0175233 * t - 0.0036539 * t * t - t ** 3 / 3526000 + t ** 4 / 863310000
    e = 1 - 0.002516 * t - 0.0000074 * t * t
    total = 0.0
    for cd, cm, cmp, cf, coef in _MOON_TERMS:
        arg = radians(cd * d + cm * m + cmp * mp + cf * f)
        total += coef * (e ** abs(cm)) * sin(arg)
    a1, a2 = radians(119.75 + 131.849 * t), radians(53.09 + 479264.290 * t)
    total += 3958 * sin(a1) + 1962 * sin(radians(lp - f)) + 318 * sin(a2)
    omega = radians(125.04 - 1934.136 * t)
    return _norm(lp + total / 1e6 - 0.00478 * sin(omega))


def ayanamsa(jd):
    """Lahiri (Chitrapaksha) ayanamsa, degrees."""
    return 23.85675 + 1.396042 * (jd - J2000) / 36525


def sidereal(lon, jd):
    return _norm(lon - ayanamsa(jd))


# ───────────────────────── new moons ─────────────────────────
def new_moon_jd(k):
    """Julian day (TT ≈ UT here) of new moon number k (k = 0 → 6 Jan 2000)."""
    t = k / 1236.85
    jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * t * t - 0.000000150 * t ** 3 + 0.00000000073 * t ** 4
    e = 1 - 0.002516 * t - 0.0000074 * t * t
    m = radians(2.5534 + 29.10535670 * k - 0.0000014 * t * t - 0.00000011 * t ** 3)
    mp = radians(201.5643 + 385.81693528 * k + 0.0107582 * t * t + 0.00001238 * t ** 3 - 0.000000058 * t ** 4)
    f = radians(160.7108 + 390.67050284 * k - 0.0016118 * t * t - 0.00000227 * t ** 3 + 0.000000011 * t ** 4)
    om = radians(124.7746 - 1.56375588 * k + 0.0020672 * t * t + 0.00000215 * t ** 3)
    corr = (-0.40720 * sin(mp) + 0.17241 * e * sin(m) + 0.01608 * sin(2 * mp) + 0.01039 * sin(2 * f)
            + 0.00739 * e * sin(mp - m) - 0.00514 * e * sin(mp + m) + 0.00208 * e * e * sin(2 * m)
            - 0.00111 * sin(mp - 2 * f) - 0.00057 * sin(mp + 2 * f) + 0.00056 * e * sin(2 * mp + m)
            - 0.00042 * sin(3 * mp) + 0.00042 * e * sin(m + 2 * f) + 0.00038 * e * sin(m - 2 * f)
            - 0.00024 * e * sin(2 * mp - m) - 0.00017 * sin(om) - 0.00007 * sin(mp + 2 * m)
            + 0.00004 * sin(2 * mp - 2 * f) + 0.00004 * sin(3 * m) + 0.00003 * sin(mp + m - 2 * f)
            + 0.00003 * sin(2 * mp + 2 * f) - 0.00003 * sin(mp + m + 2 * f) + 0.00003 * sin(mp - m + 2 * f)
            - 0.00002 * sin(mp - m - 2 * f) - 0.00002 * sin(3 * mp + m) + 0.00002 * sin(4 * mp))
    return jde + corr - 69 / 86400  # ΔT ≈ 69 s (TT → UT)


def new_moons(start, end):
    """New-moon instants (UTC datetimes) between two dates."""
    k = floor(((start.year + (start.timetuple().tm_yday - 1) / 365.25) - 2000) * 12.3685) - 1
    out = []
    while True:
        dt = dt_from_jd(new_moon_jd(k))
        if dt.date() > end:
            return out
        if dt.date() >= start:
            out.append(dt)
        k += 1


def _elongation(jd):
    return _norm(moon_longitude(jd) - sun_longitude(jd))


def _find_time(fn, lo, hi, target, steps=40):
    """Bisection for the time when an increasing angle fn reaches target (handles wrap-around near 360)."""
    for _ in range(steps):
        mid = (lo + hi) / 2
        if ((fn(mid) - target + 180) % 360) - 180 < 0:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


# ───────────────────────── festivals ─────────────────────────
def diwali(year):
    """Lakshmi Puja date (IST)."""
    for nm in new_moons(date(year, 10, 1), date(year, 11, 25)):
        jd = jd_from_dt(nm)
        if 180 <= sidereal(sun_longitude(jd), jd) < 210:  # first new moon after the Sun enters Tula
            start = dt_from_jd(_find_time(_elongation, jd - 1.4, jd, 348.0))  # Amavasya tithi begins (elongation 348°)
            end = nm
            ist_day = end.astimezone(IST).date()
            for d in (ist_day - timedelta(days=1), ist_day):
                pradosh = datetime(d.year, d.month, d.day, 18, 15, tzinfo=IST)
                if start <= pradosh <= end:
                    return d
            return ist_day
    return None


def _in_star(jd, start_deg):
    return start_deg <= sidereal(moon_longitude(jd), jd) < start_deg + 40 / 3


def onam(year):
    """Thiruvonam in Chingam (IST): the day whose Kerala sunrise falls in the Thiruvonam (Shravana) nakshatra.

    A Malayalam month starts on the day of the Sun's sankranti if it happens before afternoon. When Chingam holds two
    Thiruvonam days (as in 2024), Onam is celebrated on the second one. Checked against 2022–2030.
    """
    def chingam(d):
        jd = jd_from_dt(datetime(d.year, d.month, d.day, 13, 0, tzinfo=IST))
        return 120 <= sidereal(sun_longitude(jd), jd) < 150

    found = []
    d = date(year, 8, 5)
    while d <= date(year, 9, 25):
        jd = jd_from_dt(datetime(d.year, d.month, d.day, 6, 10, tzinfo=IST))
        if _in_star(jd, 280) and chingam(d) and (not found or (d - found[-1]).days > 2):
            found.append(d)
        d += timedelta(days=1)
    return found[-1] if found else None


def _hijri_to_jd(y, m, d):
    """Tabular (arithmetic) Islamic calendar → Julian day (civil, starts at midnight)."""
    return d + ceil(29.5 * (m - 1)) + (y - 1) * 354 + floor((3 + 11 * y) / 30) + 1948439.5 - 1


def islamic_month_start(year, month):
    """First day (Gregorian) of Islamic `month` falling in Gregorian `year` (crescent rule, Makkah sunset)."""
    approx_hy = int((year - 622) * 33 / 32)
    for hy in range(approx_hy - 2, approx_hy + 3):
        guess = dt_from_jd(_hijri_to_jd(hy, month, 1)).date()
        if guess.year not in (year - 1, year, year + 1):
            continue
        # the conjunction just before the arithmetic estimate
        cands = new_moons(guess - timedelta(days=4), guess + timedelta(days=2))
        if not cands:
            continue
        conj = min(cands, key=lambda c: abs((c.date() - (guess - timedelta(days=1))).days))
        day0 = conj.date()
        sunset = datetime(day0.year, day0.month, day0.day, 15, 30, tzinfo=dt_tz.utc)  # ~6:30 PM in Makkah
        age = (sunset - conj).total_seconds() / 3600
        first = day0 + timedelta(days=1 if age >= 12 else 2)
        if first.year == year:
            return first
    return None


def ramadan(year):
    return islamic_month_start(year, 9)


def eid_ul_fitr(year):
    return islamic_month_start(year, 10)


def eid_al_adha(year):
    start = islamic_month_start(year, 12)
    if start is None:  # 10 Dhul Hijjah may fall in January from a December start
        prev = islamic_month_start(year - 1, 12)
        start = prev if prev and (prev + timedelta(days=9)).year == year else None
    if start and (start + timedelta(days=9)).year != year:
        return None
    return start + timedelta(days=9) if start else None


def sun_sidereal_at(d, hour, minute=0):
    jd = jd_from_dt(datetime(d.year, d.month, d.day, hour, minute, tzinfo=IST))
    return sidereal(sun_longitude(jd), jd)


def elongation_at(d, hour, minute=0):
    """Moon − Sun angle (degrees) at a local IST time; tithi n runs from 12·(n−1)° to 12·n°."""
    return _elongation(jd_from_dt(datetime(d.year, d.month, d.day, hour, minute, tzinfo=IST)))


def sankranti_day(year, deg, start, end, cutoff=(13, 0)):
    """First day in [start, end] (month, day pairs) whose Sun at `cutoff` IST is in the sidereal sign starting at `deg`.

    This is the Kerala rule for the first day of a Malayalam month: the month starts on the day of the
    Sun's sankranti if it happens before the cutoff, otherwise the next day.
    """
    d, last = date(year, *start), date(year, *end)
    while d <= last:
        if ((sun_sidereal_at(d, *cutoff) - deg) % 360) < 30:
            return d
        d += timedelta(days=1)
    return None


def vishu(year):
    """Vishu — 1 Medam: Sun enters sidereal Aries (0°), counted from that day when before ~1 PM IST."""
    return sankranti_day(year, 0, (4, 10), (4, 18), (13, 0))


def _amanta_new_moon(year, sign_start, months):
    """The new moon in `months` (first, last month of the year) with the sidereal Sun in [sign_start, sign_start+30)."""
    for nm in new_moons(date(year, months[0], 1), date(year, months[1], 28)):
        jd = jd_from_dt(nm)
        if ((sidereal(sun_longitude(jd), jd) - sign_start) % 360) < 30:
            return nm
    return None


def vijayadashami(year):
    """Vijayadashami as Kerala keeps it (Vidyarambham) — the day whose sunrise (~6:15 AM IST) falls in Shukla Dashami
    (elongation 108°–120°) of Ashwin, the lunar month that starts with the new moon while the Sun is in Kanya (150°–180°)."""
    nm = _amanta_new_moon(year, 150, (9, 10))
    if not nm:
        return None
    start = nm.astimezone(IST).date()
    for i in range(7, 14):
        d = start + timedelta(days=i)
        e = elongation_at(d, 6, 15)
        if 108 <= e < 120:
            return d
        if 120 <= e < 132:  # Dashami never met a sunrise (kshaya tithi): it fell on the day before this one
            return d - timedelta(days=1)
    return None


COMPUTED = {"diwali": diwali, "onam": onam, "ramadan": ramadan, "eid_ul_fitr": eid_ul_fitr, "eid_al_adha": eid_al_adha,
            "vishu": vishu, "vijayadashami": vijayadashami}
