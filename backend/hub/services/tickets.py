"""Signed QR tokens + branded PDF ticket generation."""
from io import BytesIO
from pathlib import Path

import qrcode
from django.conf import settings
from django.core import signing
from django.utils import timezone
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

SALT = "dqd-ticket-v2"
LOGO = Path(__file__).resolve().parent.parent / "static" / "brand" / "logo.png"

INK = HexColor("#0B0C10")
PANEL = HexColor("#15171D")
ICE = HexColor("#38BDF8")
MINT = HexColor("#34D399")
LIME = HexColor("#A3E635")
MUTED = HexColor("#8B93A3")
WHITE = HexColor("#F2F4F8")


def ticket_token(booking):
    return signing.dumps({"b": str(booking.id), "c": booking.code}, salt=SALT, compress=True)


def read_token(token):
    """Returns booking id or raises signing.BadSignature."""
    data = signing.loads(token.strip(), salt=SALT)
    return data["b"]


SHARE_SALT = "dqd-ticket-share-v1"
SHARE_MAX_AGE = 60 * 60 * 24 * 90  # links in WhatsApp messages stay valid for 90 days


def share_token(booking):
    """Signed token for a no-login ticket download link (sent on WhatsApp)."""
    return signing.dumps({"b": str(booking.id)}, salt=SHARE_SALT, compress=True)


def read_share_token(token):
    return signing.loads(token.strip(), salt=SHARE_SALT, max_age=SHARE_MAX_AGE)["b"]


def share_url(booking):
    return f"{settings.API_PUBLIC_URL}/api/tickets/share/{share_token(booking)}"


def qr_png(data, fill="#0B1220", back="#FFFFFF"):
    qr = qrcode.QRCode(border=2, box_size=10, error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color=fill, back_color=back)
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def reviews_qr_url():
    """The public page a printed Reviews QR code should open."""
    return f"{settings.FRONTEND_URL.rstrip('/')}/reviews"


def reviews_qr_png():
    return qr_png(reviews_qr_url())


def _round(c, x, y, w, h, r, fill):
    c.setFillColor(fill)
    c.roundRect(x, y, w, h, r, stroke=0, fill=1)


def ticket_pdf(booking) -> bytes:
    W, H = landscape((300, 620))  # wide ticket
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(W, H))
    c.setTitle(f"DQD Gaming ticket {booking.code}")
    _round(c, 0, 0, W, H, 0, INK)
    _round(c, 14, 14, W - 28, H - 28, 22, PANEL)

    # glow strip
    c.setFillColor(ICE)
    c.roundRect(14, H - 20, (W - 28) * 0.55, 6, 3, stroke=0, fill=1)
    c.setFillColor(MINT)
    c.roundRect(14 + (W - 28) * 0.55, H - 20, (W - 28) * 0.45, 6, 3, stroke=0, fill=1)

    if LOGO.exists():
        c.drawImage(ImageReader(str(LOGO)), 34, H - 92, width=64, height=59, mask="auto")
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(110, H - 58, settings.VENUE_NAME)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 9)
    c.drawString(110, H - 74, "E-TICKET  •  Show this QR at the counter")

    start = timezone.localtime(booking.start_at)
    end = timezone.localtime(booking.end_at)
    kind = {"game": "GAME SESSION", "event": "EVENT PASS", "combo": "COMBO PACK"}[booking.kind]
    c.setFillColor(MINT)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(34, H - 110, kind)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(34, H - 130, booking.item_title[:34])

    fields = [
        ("DATE", f"{start:%a, %d %b %Y}"), ("TIME", f"{start:%I:%M %p} - {end:%I:%M %p}"), ("PLAYERS", str(booking.players)),
        ("NAME", booking.customer_name), ("SCREEN", booking.screen.name if booking.screen else "-"), ("BOOKING ID", booking.code),
        ("AMOUNT", f"Rs. {booking.total}"),
        ("PAYMENT", "Pay at venue" if booking.payment_status == "unpaid" else booking.get_payment_status_display()),
    ]
    cols = [34, 168, 318]
    widths = [128, 144, 90]
    for i, (label, value) in enumerate(fields):
        col, row = i % 3, i // 3
        x, y = cols[col], 144 - row * 35
        c.setFillColor(MUTED)
        c.setFont("Helvetica", 7.5)
        c.drawString(x, y, label)
        c.setFillColor(WHITE)
        c.setFont("Helvetica-Bold", 10.5)
        while value and c.stringWidth(value, "Helvetica-Bold", 10.5) > widths[col]:
            value = value[:-2] + "…" if not value.endswith("…") else value[:-2] + "…"
        c.drawString(x, y - 14, value)

    # perforation
    px = W - 190
    c.setStrokeColor(HexColor("#2A2F3B"))
    c.setDash(4, 5)
    c.line(px, 30, px, H - 30)
    c.setDash()
    for yy in (14, H - 14):
        c.setFillColor(INK)
        c.circle(px, yy, 10, stroke=0, fill=1)

    qr = ImageReader(BytesIO(qr_png(ticket_token(booking))))
    _round(c, px + 22, H - 190, 146, 146, 14, WHITE)
    c.drawImage(qr, px + 28, H - 184, width=134, height=134)
    c.setFillColor(ICE)
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(px + 95, H - 212, booking.code)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 7.5)
    c.drawCentredString(px + 95, H - 226, "Scan at entry")

    c.setFillColor(MUTED)
    c.setFont("Helvetica", 7.5)
    c.drawString(34, 24, f"{settings.VENUE_ADDRESS}  •  {settings.VENUE_PHONE}"[:110])
    c.setFillColor(LIME)
    c.drawString(34, 36, "Please call us after booking to confirm your slot. Payment is collected at the venue.")
    c.showPage()
    c.save()
    return buf.getvalue()


def reviews_qr_pdf() -> bytes:
    """A printable, branded QR card for the public Reviews page."""
    W, H = A4
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"{settings.VENUE_NAME} reviews")
    c.setAuthor(settings.VENUE_NAME)

    _round(c, 0, 0, W, H, 0, INK)
    _round(c, 24, 24, W - 48, H - 48, 26, PANEL)
    c.setFillColor(ICE)
    c.roundRect(24, H - 30, (W - 48) * 0.55, 6, 3, stroke=0, fill=1)
    c.setFillColor(MINT)
    c.roundRect(24 + (W - 48) * 0.55, H - 30, (W - 48) * 0.45, 6, 3, stroke=0, fill=1)

    if LOGO.exists():
        c.drawImage(ImageReader(str(LOGO)), 48, H - 106, width=60, height=55, mask="auto")
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(120, H - 73, settings.VENUE_NAME)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 9)
    c.drawString(120, H - 89, "SCAN TO READ AND WRITE A REVIEW")

    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 30)
    c.drawCentredString(W / 2, H - 174, "Share your game day")
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 12)
    c.drawCentredString(W / 2, H - 198, "Tell other players what you loved about DQD.")

    qr_size = 276
    qr_x = (W - qr_size) / 2
    qr_y = H - 514
    _round(c, qr_x - 12, qr_y - 12, qr_size + 24, qr_size + 24, 18, WHITE)
    c.drawImage(ImageReader(BytesIO(reviews_qr_png())), qr_x, qr_y, width=qr_size, height=qr_size)

    c.setFillColor(ICE)
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(W / 2, qr_y - 38, "OPEN DQD REVIEWS")
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8.5)
    c.drawCentredString(W / 2, qr_y - 53, reviews_qr_url())
    c.drawCentredString(W / 2, 60, "Point your phone camera at the QR code to open the Reviews page.")

    c.showPage()
    c.save()
    return buf.getvalue()
