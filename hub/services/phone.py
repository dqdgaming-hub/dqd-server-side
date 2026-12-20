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


def whatsapp_link(text):
    from urllib.parse import quote

    return f"https://wa.me/{settings.WHATSAPP_NUMBER}?text={quote(text)}"
