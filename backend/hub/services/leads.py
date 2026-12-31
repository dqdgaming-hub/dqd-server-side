"""WhatsApp booking requests (GuestLead): reply templates staff send with one tap."""
from django.conf import settings

from hub.services.phone import normalize_phone, whatsapp_to

# key → (button label, message). Placeholders: name, venue, item, date, time, people, ref.
TEMPLATES = {
    "received": ("Got your request",
                 "Hi {name}! Thanks for your booking request at {venue}: {item} on {date} at {time} for {people}. "
                 "We're checking the slot and will confirm here shortly. (Ref {ref})"),
    "available": ("Slot is free",
                  "Hi {name}! Good news: {item} is free on {date} at {time} for {people}. "
                  "Shall we confirm it? Reply YES and we'll send your e-ticket. (Ref {ref})"),
    "full": ("Slot is full",
             "Hi {name}, sorry, {item} is fully booked on {date} at {time}. "
             "Would another time or day work for you? (Ref {ref})"),
    "details": ("Ask for details",
                "Hi {name}! About your request for {item} on {date} (Ref {ref}): how many hours would you like to play, "
                "and what name should we put the booking under?"),
}


def time_label(hhmm):
    """'15:00' → '3:00 PM'."""
    try:
        h, mins = (int(x) for x in str(hhmm).split(":")[:2])
    except ValueError:
        return hhmm
    return f"{(h % 12) or 12}:{mins:02d} {'AM' if h < 12 else 'PM'}"


def reply_phone(lead):
    return normalize_phone(lead.phone or (lead.user.phone if lead.user_id and lead.user else ""))


def message(lead, template):
    from hub.services.booking import duration_label

    tpl = TEMPLATES.get(template, TEMPLATES["received"])[1]
    people = f"{lead.players} {'person' if lead.players == 1 else 'people'}"
    first = (lead.name or (lead.user.full_name if lead.user_id and lead.user else "") or "there").split()[0]
    return tpl.format(name=first, venue=settings.VENUE_NAME, item=lead.item_title,
                      date=f"{lead.date:%a, %d %b}" if lead.date else "your chosen day",
                      time=time_label(lead.time) if lead.time else "your chosen time",
                      people=f"{people}, {duration_label(lead.hours)}" if lead.hours else people, ref=f"L{lead.id}")


def replies(lead):
    """Ready-made wa.me links, one per template ([] when there's no mobile number)."""
    phone = reply_phone(lead)
    if not phone:
        return []
    return [{"key": k, "label": label, "url": whatsapp_to(phone, message(lead, k))} for k, (label, _) in TEMPLATES.items()]
