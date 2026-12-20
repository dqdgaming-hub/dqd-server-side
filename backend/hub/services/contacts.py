"""Contacts export: every registered player plus everyone we can reach who has no account, in one CSV.

One file, one row per person, with a `type` column ("account" or "guest"), so staff can sort and filter in Excel
without matching two files. Guest columns that only exist for accounts (dob, gender, role…) stay empty.

Guests come from WhatsApp booking requests (GuestLead), guest bookings (Booking without a user), player names
with a mobile on bookings (BookingPlayer) and the Google email of visitors who signed in with Google
(Visitor.browser_email). They're merged when they share a normalised email or mobile, and dropped when that
email or mobile already belongs to an account.
"""
import csv
from datetime import datetime

from django.db.models import Count, Max, OuterRef, Q, Subquery
from django.utils import timezone

from hub import models as m
from hub.services.phone import normalize_phone

HEADER = ["type", "id", "name", "email", "phone", "dob", "gender", "role", "status", "verified", "loyalty_points",
          "total_bookings", "last_booking", "signed_up", "sign_up_method", "first_seen", "last_seen", "source", "other_contacts"]

# Cells starting with these are treated as formulas by Excel / Sheets / LibreOffice (CSV injection).
FORMULA_START = ("=", "+", "-", "@", "\t", "\r")

SOURCE_LABEL = {"lead": "WhatsApp request", "booking": "guest booking", "player": "booking player", "visitor": "Google sign-in (visitor)"}


def safe_cell(v):
    """Text for one CSV cell. Strings that a spreadsheet would run as a formula get a leading apostrophe."""
    if v is None:
        return ""
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, datetime):
        return timezone.localtime(v).strftime("%Y-%m-%d %H:%M") if timezone.is_aware(v) else v.strftime("%Y-%m-%d %H:%M")
    if isinstance(v, (int, float)):
        return v
    s = str(v)
    return "'" + s if s.startswith(FORMULA_START) else s


def csv_phone(v):
    """Country code, a space, then the number (91 98765 43210). The space keeps Excel from turning it into
    9.19877E+11, and no leading + means it isn't read as a formula."""
    d = normalize_phone(v) or "".join(ch for ch in str(v or "") if ch.isdigit())
    if not d:
        return ""
    return f"{d[:-10]} {d[-10:-5]} {d[-5:]}" if len(d) > 10 else d


def norm_email(v):
    v = (v or "").strip().lower()
    return v if "@" in v else ""


def _users(staff_too):
    roles = ["user", "admin", "super_admin"] if staff_too else ["user"]
    last_seen = m.LoginSession.objects.filter(user=OuterRef("pk")).order_by("-last_seen_at").values("last_seen_at")[:1]
    return (m.User.objects.filter(role__in=roles)
            .annotate(n_bookings=Count("bookings", distinct=True), last_booking=Max("bookings__start_at"), seen=Subquery(last_seen))
            .order_by("created_at"))


def user_row(u):
    return ["account", str(u.id), u.full_name, u.email or "", csv_phone(u.phone), u.dob.isoformat() if u.dob else "", u.gender, u.role,
            u.status, u.is_verified, u.loyalty_points, u.n_bookings, u.last_booking, u.created_at, u.login_provider,
            u.created_at, u.seen or u.last_login, "account", ""]


class _Guests:
    """Union of contact sightings that share an email or a mobile."""

    def __init__(self, taken_emails, taken_phones):
        self.taken_emails, self.taken_phones = taken_emails, taken_phones
        self.people = []  # dicts
        self.by_key = {}  # "e:<email>" / "p:<phone>" → person

    def add(self, source, at, name="", emails=(), phones=(), booking=None, booked_at=None):
        emails = {e for e in (norm_email(x) for x in emails) if e}
        phones = {p for p in (normalize_phone(x) for x in phones) if p}
        if not emails and not phones:
            return
        if emails & self.taken_emails or phones & self.taken_phones:
            return  # already in the file as an account
        keys = {f"e:{e}" for e in emails} | {f"p:{p}" for p in phones}
        found = []
        for k in keys:
            p = self.by_key.get(k)
            if p is not None and all(p is not f for f in found):
                found.append(p)
        if found:
            person = found[0]
            for other in found[1:]:  # this sighting links two people we had apart: merge them
                self._merge(person, other)
        else:
            person = {"names": [], "emails": [], "phones": [], "sources": set(), "first": at, "last": at, "bookings": set(), "last_booking": None}
            self.people.append(person)
        self._absorb(person, source, at, name, emails, phones, booking, booked_at)
        for k in keys | {f"e:{e}" for e in person["emails"]} | {f"p:{p}" for p in person["phones"]}:
            self.by_key[k] = person

    def _absorb(self, person, source, at, name, emails, phones, booking, booked_at):
        name = " ".join((name or "").split())
        if name and name.lower() not in ("whatsapp guest", "guest"):
            person["names"].append((at, name))
        for e in sorted(emails):
            if e not in person["emails"]:
                person["emails"].append(e)
        for p in sorted(phones):
            if p not in person["phones"]:
                person["phones"].append(p)
        person["sources"].add(source)
        person["first"] = min(person["first"], at)
        person["last"] = max(person["last"], at)
        if booking:
            person["bookings"].add(booking)
            if booked_at and (person["last_booking"] is None or booked_at > person["last_booking"]):
                person["last_booking"] = booked_at

    def _merge(self, into, other):
        into["names"] += other["names"]
        for k in ("emails", "phones"):
            into[k] += [x for x in other[k] if x not in into[k]]
        into["sources"] |= other["sources"]
        into["bookings"] |= other["bookings"]
        into["first"], into["last"] = min(into["first"], other["first"]), max(into["last"], other["last"])
        if other["last_booking"] and (into["last_booking"] is None or other["last_booking"] > into["last_booking"]):
            into["last_booking"] = other["last_booking"]
        self.people = [p for p in self.people if p is not other]
        for k, v in list(self.by_key.items()):
            if v is other:
                self.by_key[k] = into

    def rows(self):
        out = []
        for i, p in enumerate(sorted(self.people, key=lambda x: x["first"]), start=1):
            name = max(p["names"])[1] if p["names"] else ""
            others = p["emails"][1:] + [csv_phone(x) for x in p["phones"][1:]]
            out.append(["guest", f"G{i}", name, p["emails"][0] if p["emails"] else "", csv_phone(p["phones"][0]) if p["phones"] else "",
                        "", "", "", "", "", "", len(p["bookings"]), p["last_booking"], "", "", p["first"], p["last"],
                        "; ".join(sorted((SOURCE_LABEL[s] for s in p["sources"]), key=str.lower)), "; ".join(others)])
        return out


def guest_rows(taken_emails, taken_phones):
    g = _Guests(taken_emails, taken_phones)
    for x in m.GuestLead.objects.filter(user__isnull=True).select_related("booking").order_by("created_at"):
        g.add("lead", x.created_at, x.name, (x.email, x.browser_email), (x.phone,),
              booking=x.booking_id, booked_at=x.booking.start_at if x.booking_id else None)
    for b in m.Booking.objects.filter(user__isnull=True).filter(~Q(guest_phone="") | ~Q(guest_email="")).order_by("created_at"):
        g.add("booking", b.created_at, b.guest_name, (b.guest_email,), (b.guest_phone,), booking=b.pk, booked_at=b.start_at)
    for pl in m.BookingPlayer.objects.exclude(phone="").select_related("booking").order_by("booking__created_at"):
        g.add("player", pl.booking.created_at, pl.name, (), (pl.phone,), booking=pl.booking_id, booked_at=pl.booking.start_at)
    for v in m.Visitor.objects.filter(user__isnull=True).exclude(browser_email="").order_by("created_at"):
        g.add("visitor", v.created_at, "", (v.browser_email,), ())
        p = g.by_key.get(f"e:{norm_email(v.browser_email)}")
        if p is not None:
            p["last"] = max(p["last"], v.updated_at)
    return g.rows()


class _Echo:
    def write(self, value):
        return value


def export(staff_too=False):
    """(row generator, account count, guest count). The generator yields CSV lines, starting with a UTF-8 BOM."""
    users = _users(staff_too)
    n_users = users.count()
    taken_emails = {norm_email(e) for e in m.User.objects.exclude(email=None).values_list("email", flat=True)} - {""}
    taken_phones = {normalize_phone(p) for p in m.User.objects.exclude(phone=None).values_list("phone", flat=True)} - {""}
    guests = guest_rows(taken_emails, taken_phones)

    def lines():
        w = csv.writer(_Echo())
        yield "﻿" + w.writerow(HEADER)
        for u in users.iterator(chunk_size=500):
            yield w.writerow([safe_cell(v) for v in user_row(u)])
        for row in guests:
            yield w.writerow([safe_cell(v) for v in row])

    return lines(), n_users, len(guests)
