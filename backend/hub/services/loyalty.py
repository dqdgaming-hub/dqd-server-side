"""Loyalty points: earning on approved bookings, claiming (redeeming) on new bookings, and reversals.

Earning   Game.loyalty_points are per hour played; ComboPack.loyalty_points are per booking. Points are added
          automatically once an approved booking is completed (staff press Complete, or it completes itself
          30 minutes after its end time). They go to the booking's account, or to the registered user whose
          mobile/email matches a guest booking.
Claiming  A player with at least SiteSetting.loyalty_claim_min points can apply them (in blocks of that size)
          to a game or combo booking; each point is worth SiteSetting.loyalty_point_value rupees.
"""
from decimal import Decimal

from django.db import transaction
from django.db.models import Q

from hub.models import Booking, LoyaltyTransaction, SiteSetting, User
from hub.services.phone import normalize_phone


def match_user(phone="", email=""):
    """Registered player whose mobile or email matches a guest booking."""
    phone = normalize_phone(phone)
    email = (email or "").strip().lower()
    cond = Q()
    if phone:
        cond |= Q(phone=phone)
    if email and "@" in email:
        cond |= Q(email__iexact=email)
    if not cond:
        return None
    return User.objects.filter(cond, role=User.Role.USER, status=User.Status.ACTIVE).first()


def attach_user(b):
    """Link a guest booking to the player's account (by mobile/email) so points land on it."""
    if b.user_id:
        return b.user
    u = match_user(b.guest_phone, b.guest_email)
    if u:
        b.user = u
        b.save(update_fields=["user"])
    return u


def points_for(b):
    if b.kind == Booking.Kind.GAME and b.game:
        return round(b.game.loyalty_points * b.hours)
    if b.kind == Booking.Kind.COMBO and b.combo:
        return b.combo.loyalty_points
    return 0


def _move(user, points, reason, booking=None, actor=None):
    LoyaltyTransaction.objects.create(user=user, points=points, reason=reason[:200], booking=booking, created_by=actor)
    User.objects.filter(pk=user.pk).update(loyalty_points=user.loyalty_points + points)
    user.loyalty_points += points


@transaction.atomic
def award(b, actor=None):
    """Idempotent: gives the booking's points once (called when the booking is completed)."""
    if b.points_awarded:
        return 0
    user = attach_user(b)
    pts = points_for(b)
    if not user or pts <= 0:
        return 0
    _move(user, pts, f"Booked {b.item_title} ({b.code})", b, actor)
    b.points_awarded = pts
    b.save(update_fields=["points_awarded"])
    from hub.services.logs import log

    log(None, "loyalty_earned", "loyalty", user, actor=actor or user, points=pts, booking=b.code, balance=user.loyalty_points)
    return pts


@transaction.atomic
def reverse(b, actor=None, why="cancelled"):
    """Undo earned points and give back claimed points when a booking is rejected or cancelled."""
    if b.points_awarded and b.user_id:
        user = User.objects.select_for_update().get(pk=b.user_id)
        take = min(b.points_awarded, user.loyalty_points)
        if take:
            _move(user, -take, f"Booking {b.code} {why}", b, actor)
        b.points_awarded = 0
    if b.points_redeemed and b.user_id:
        user = User.objects.select_for_update().get(pk=b.user_id)
        _move(user, b.points_redeemed, f"Points returned: booking {b.code} {why}", b, actor)
        b.points_redeemed = 0
    b.save(update_fields=["points_awarded", "points_redeemed"])


def claimable(user, total, st=None):
    """How many points this user can apply to a booking of `total` rupees (0 if below the threshold)."""
    st = st or SiteSetting.get()
    block, value = st.loyalty_claim_min, Decimal(st.loyalty_point_value)
    if not user or user.loyalty_points < block or value <= 0 or block <= 0:
        return 0
    by_balance = (user.loyalty_points // block) * block
    by_price = int(Decimal(total) / value) // block * block
    return max(0, min(by_balance, by_price))


@transaction.atomic
def redeem(b, user, actor=None):
    """Apply the user's claimable points to a fresh booking. Returns points used."""
    if b.kind not in (Booking.Kind.GAME, Booking.Kind.COMBO):
        return 0
    st = SiteSetting.get()
    user = User.objects.select_for_update().get(pk=user.pk)
    pts = claimable(user, b.total, st)
    if pts <= 0:
        return 0
    off = (Decimal(pts) * Decimal(st.loyalty_point_value)).quantize(Decimal("0.01"))
    b.discount += off
    b.total = max(Decimal(0), b.total - off)
    b.points_redeemed = pts
    b.price_breakdown = list(b.price_breakdown) + [{"label": f"Loyalty points ({pts})", "rate": "0", "players": 0,
                                                    "amount": "0", "discount": str(off), "happy_hour": None}]
    b.save(update_fields=["discount", "total", "points_redeemed", "price_breakdown"])
    _move(user, -pts, f"Claimed on booking {b.code}", b, actor)
    from hub.services.logs import log

    log(None, "loyalty_claimed", "loyalty", user, actor=actor or user, points=pts, booking=b.code, discount=str(off))
    return pts


AUTO_COMPLETE_GRACE_MINUTES = 30


def auto_complete(now=None, grace_minutes=AUTO_COMPLETE_GRACE_MINUTES):
    """Approved / checked-in bookings whose time is over become completed and earn their points."""
    from datetime import timedelta

    from django.utils import timezone

    from hub.services.logs import log

    now = now or timezone.now()
    done = 0
    due = Booking.objects.filter(status__in=[Booking.Status.APPROVED, Booking.Status.CHECKED_IN],
                                 end_at__lte=now - timedelta(minutes=grace_minutes)).select_related("game", "combo", "user")
    for b in due[:500]:
        with transaction.atomic():
            b.status = Booking.Status.COMPLETED
            b.save(update_fields=["status"])
            pts = award(b)
        log(None, "booking_auto_completed", "booking", b.code, points=pts)
        done += 1
    return done
