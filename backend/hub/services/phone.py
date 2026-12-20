import re

from django.conf import settings

DEFAULT_CC = "91"


def normalize_phone(value):
    """Return digits-only international number (e.g. 919876543210) or ''."""
    if not value:
        return ""
    digits = re.sub(r"\D", "", str(value))
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10:
        digits = DEFAULT_CC + digits
    return digits if 10 <= len(digits) <= 15 else ""


PHONE_HELP = "Enter a 10-digit Indian mobile number, e.g. 98765 43210 (or +country code for a number outside India)."


def mobile_number(value):
    """Validate a mobile number typed on the website. Returns digits with the country code, or '' if it isn't valid.

    Indian numbers: 10 digits starting 6-9, optionally written with +91, 91 or a leading 0 (spaces and dashes are fine).
    A number written with a + and another country code (a visitor from abroad) is accepted if it has 8-15 digits.
    """
    raw = str(value or "").strip()
    digits = re.sub(r"\D", "", raw)
    if raw.startswith("00"):
        raw, digits = "+" + raw[2:], digits[2:]
    if raw.startswith("+") and not digits.startswith(DEFAULT_CC):
        return digits if 8 <= len(digits) <= 15 else ""
    if len(digits) == 12 and digits.startswith(DEFAULT_CC):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return DEFAULT_CC + digits if len(digits) == 10 and digits[0] in "6789" else ""


def pretty_phone(digits):
    """919876543210 → '+91 98765 43210' (other countries: '+' and the digits)."""
    if not digits:
        return ""
    if len(digits) == 12 and digits.startswith(DEFAULT_CC):
        return f"+91 {digits[2:7]} {digits[7:]}"
    return f"+{digits}"


def whatsapp_link(text):
    from urllib.parse import quote

    return f"https://wa.me/{settings.WHATSAPP_NUMBER}?text={quote(text)}"


def whatsapp_links(text, phone=None):
    """Three ways to open the same pre-filled chat, so the website can fall back if one is blocked:
    url (wa.me universal link: app on Android/iOS, WhatsApp Web or Desktop elsewhere), app (whatsapp:// scheme) and web."""
    from urllib.parse import quote

    to = normalize_phone(phone) if phone else settings.WHATSAPP_NUMBER
    q = quote(text)
    return {
        "whatsapp_url": f"https://wa.me/{to}?text={q}",
        "whatsapp_app_url": f"whatsapp://send?phone={to}&text={q}",
        "whatsapp_web_url": f"https://web.whatsapp.com/send?phone={to}&text={q}",
    }


def whatsapp_to(phone, text):
    """wa.me link that opens a chat with `phone` (any format) pre-filled with `text`."""
    from urllib.parse import quote

    return f"https://wa.me/{normalize_phone(phone)}?text={quote(text)}"


def booking_whatsapp_text(b):
    """Confirmation message for a booking, sent from the venue to the customer."""
    from django.utils import timezone

    from hub.services.tickets import share_url

    S = type(b).Status
    start, end = timezone.localtime(b.start_at), timezone.localtime(b.end_at)
    label = {"game": "Game", "event": "Event", "combo": "Combo pack", "space": "Private screening space"}.get(b.kind, "Booking")
    ticket_ready = b.status in (S.APPROVED, S.CHECKED_IN, S.COMPLETED)
    from hub.services.booking import duration_label

    lines = [
        f"Hi {b.customer_name}! 🎮",
        f"Your booking at {settings.VENUE_NAME} is {'confirmed ✅' if ticket_ready else 'received — we will confirm it shortly'}.",
        "",
        f"*Booking ID:* {b.code}",
        f"*{label}:* {b.item_title}",
    ]
    if b.screen_id:
        lines.append(f"*Screen:* {b.screen.name}")
    lines += [
        f"*Date:* {start:%a, %d %b %Y}",
        f"*Time:* {start:%I:%M %p} – {end:%I:%M %p} ({duration_label(b.hours)})",
        f"*Players:* {b.players}",
        f"*Total:* ₹{b.total:,.2f} ({'paid' if b.payment_status == 'paid' else 'pay at the venue'})",
    ]
    if ticket_ready:
        lines += ["", f"🎟️ *Your e-ticket:* {share_url(b)}"]
        if b.customer_email:
            lines.append(f"A copy was also emailed to {b.customer_email}.")
        lines.append("Show the QR code on the ticket at the counter.")
    else:
        lines += ["", "Your e-ticket with the QR code will follow once the booking is approved."]
    lines += ["", f"Questions? Call {settings.VENUE_PHONE}."]
    if settings.VENUE_ADDRESS:
        lines.append(f"📍 {settings.VENUE_ADDRESS}")
    return "\n".join(lines)


def loyalty_whatsapp_text(user, points, reason="", balance=None):
    """Message telling a player their loyalty points changed (sent from the venue's WhatsApp)."""
    from hub.models import SiteSetting

    balance = user.loyalty_points if balance is None else balance
    name = user.first_name or user.full_name or "there"
    if points > 0:
        lines = [f"Hi {name}! 🎁", f"*{points} loyalty points* have been added to your {settings.VENUE_NAME} account."]
    else:
        lines = [f"Hi {name}!", f"*{abs(points)} loyalty points* were used from your {settings.VENUE_NAME} account."]
    if reason:
        lines.append(f"*Reason:* {reason}")
    lines += ["", f"*Your balance:* {balance} points"]
    st = SiteSetting.get()
    if st.loyalty_claim_min and balance >= st.loyalty_claim_min:
        lines.append("You can use them on your next booking. 🎮")
    elif st.loyalty_claim_min:
        lines.append(f"Collect {st.loyalty_claim_min - balance} more to use them on a booking.")
    site = getattr(settings, "FRONTEND_URL", "")
    if site:
        lines += ["", f"See your points: {site}/dashboard/loyalty"]
    lines += ["", f"Questions? Call {settings.VENUE_PHONE}."]
    return "\n".join(lines)
