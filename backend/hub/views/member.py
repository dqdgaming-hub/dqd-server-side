from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from hub import models as m
from hub.models import Booking, LoyaltyTransaction
from hub.permissions import IsMember
from hub.serializers import BookingRequestSerializer, BookingSerializer, LoyaltySerializer
from hub.models import SiteSetting
from hub.services import loyalty, notify
from hub.services.booking import create_booking, get_item
from hub.services.logs import log
from django.core import signing
from django.http import Http404
from rest_framework.permissions import AllowAny

from hub.services.tickets import qr_png, read_share_token, ticket_pdf, ticket_token


def _base_qs():
    return Booking.objects.select_related("user", "game__image", "event__image", "combo__image", "screen").prefetch_related("player_list")


@api_view(["GET", "POST"])
@permission_classes([IsMember])
def my_bookings(request):
    if request.method == "GET":
        qs = _base_qs().filter(user=request.user)
        scope = request.query_params.get("scope")
        if scope == "upcoming":
            qs = qs.filter(end_at__gte=timezone.now(), status__in=Booking.ACTIVE_STATUSES).order_by("start_at")
        elif scope == "past":
            qs = qs.exclude(end_at__gte=timezone.now(), status__in=Booking.ACTIVE_STATUSES)
        return Response(BookingSerializer(qs[:200], many=True).data)

    s = BookingRequestSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    if d["kind"] == "space":
        raise ValidationError({"kind": "The private screening space is booked on WhatsApp."})
    item = get_item(d["kind"], d["item_id"])
    players = d.get("player_list") or []
    if len([p for p in players if p.get("name", "").strip()]) < 1:
        players = [{"name": request.user.full_name, "phone": request.user.phone or ""}]
    b = create_booking(
        kind=d["kind"], item=item, day=d.get("date"), start=d.get("time"), hours=d.get("hours", 1),
        players=d["players"], player_list=players, user=request.user, source="online", created_by=request.user,
        notes=d.get("notes", ""),
    )
    if d.get("use_points"):
        loyalty.redeem(b, request.user, request.user)
    log(request, "booking_created", "booking", b.code, kind=b.kind, item=b.item_title, total=str(b.total),
        points_claimed=b.points_redeemed or None)
    notify.booking_created(b)
    return Response(BookingSerializer(b).data, status=201)


@api_view(["POST"])
@permission_classes([IsMember])
def cancel_booking(request, code):
    b = get_object_or_404(Booking, code=code, user=request.user)
    if b.status not in (Booking.Status.PENDING, Booking.Status.APPROVED):
        raise ValidationError({"status": "This booking can't be cancelled any more."})
    if b.start_at <= timezone.now():
        raise ValidationError({"status": "The session has already started."})
    b.status = Booking.Status.CANCELLED
    b.save(update_fields=["status"])
    loyalty.reverse(b, request.user, "cancelled")
    log(request, "booking_cancelled_by_user", "booking", b.code)
    notify.booking_status(b, "cancelled")
    return Response(BookingSerializer(b).data)


def _ticket_allowed(request, b):
    u = request.user
    return b.user_id == u.id or u.has_feature("bookings") or u.has_feature("scanner")


@api_view(["GET"])
@permission_classes([IsMember])
def ticket(request, code):
    b = get_object_or_404(_base_qs(), code=code)
    if not _ticket_allowed(request, b):
        raise ValidationError({"detail": "Not your booking."})
    if b.status not in (Booking.Status.APPROVED, Booking.Status.CHECKED_IN, Booking.Status.COMPLETED):
        raise ValidationError({"detail": "Your ticket is ready once the booking is approved."})
    log(request, "ticket_downloaded", "booking", b.code)
    resp = HttpResponse(ticket_pdf(b), content_type="application/pdf")
    resp["Content-Disposition"] = f'attachment; filename="DQD-ticket-{b.code}.pdf"'
    return resp


@api_view(["GET"])
@permission_classes([AllowAny])
def ticket_share(request, token):
    """No-login ticket PDF behind a signed link (the one sent to the customer on WhatsApp)."""
    try:
        b = _base_qs().get(pk=read_share_token(token))
    except (signing.BadSignature, Booking.DoesNotExist, KeyError, ValueError):
        raise Http404("This ticket link is invalid or has expired.")
    if b.status not in (Booking.Status.APPROVED, Booking.Status.CHECKED_IN, Booking.Status.COMPLETED):
        raise Http404("This ticket is no longer active.")
    log(request, "ticket_link_opened", "booking", b.code)
    resp = HttpResponse(ticket_pdf(b), content_type="application/pdf")
    resp["Content-Disposition"] = f'inline; filename="DQD-ticket-{b.code}.pdf"'
    resp["Cache-Control"] = "private, no-store"
    resp["X-Robots-Tag"] = "noindex"
    return resp


@api_view(["GET"])
@permission_classes([IsMember])
def ticket_qr(request, code):
    b = get_object_or_404(Booking, code=code)
    if not _ticket_allowed(request, b) or b.status not in (Booking.Status.APPROVED, Booking.Status.CHECKED_IN):
        raise ValidationError({"detail": "QR is available after approval."})
    return HttpResponse(qr_png(ticket_token(b)), content_type="image/png")


@api_view(["GET"])
@permission_classes([IsMember])
def my_loyalty(request):
    qs = LoyaltyTransaction.objects.filter(user=request.user).select_related("user", "created_by")[:100]
    st = SiteSetting.get()
    return Response({"balance": request.user.loyalty_points, "history": LoyaltySerializer(qs, many=True).data,
                     "claim_min": st.loyalty_claim_min, "point_value": st.loyalty_point_value,
                     "can_claim": request.user.loyalty_points >= st.loyalty_claim_min})



# ───────────────────────── notifications ─────────────────────────
def _note(n):
    att = n.broadcast.attachment if n.broadcast_id and n.broadcast and n.broadcast.attachment_id else None
    return {"id": str(n.uid), "title": n.title, "body": n.body, "link": n.link, "read": bool(n.read_at), "created_at": n.created_at,
            "attachment": {"name": att.name, "size": att.size} if att else None}


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_notifications(request):
    qs = m.Notification.objects.filter(user=request.user).select_related("broadcast__attachment")
    return Response({"unread": qs.filter(read_at=None).count(), "results": [_note(n) for n in qs[:50]]})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def read_notifications(request):
    """Mark one (id) or all notifications as read."""
    qs = m.Notification.objects.filter(user=request.user, read_at=None)
    if request.data.get("id"):
        qs = qs.filter(uid=request.data["id"])
    n = qs.update(read_at=timezone.now())
    return Response({"marked": n})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notification_attachment(request, pk):
    from django.http import HttpResponse
    from django.shortcuts import get_object_or_404

    from hub.services.files import read_file

    n = get_object_or_404(m.Notification.objects.select_related("broadcast__attachment"), uid=pk, user=request.user)
    att = n.broadcast.attachment if n.broadcast_id and n.broadcast else None
    if not att:
        return Response({"detail": "No attachment."}, status=404)
    resp = HttpResponse(read_file(att), content_type=att.content_type or "application/octet-stream")
    resp["Content-Disposition"] = f'attachment; filename="{att.name}"'
    return resp
