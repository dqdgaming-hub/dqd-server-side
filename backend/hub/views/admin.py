import platform
import shutil
import time
from datetime import date as Date
from datetime import datetime, timedelta
from decimal import Decimal

import django
from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import connection, transaction
from django.db.models import Count, ProtectedError, Q, Sum
from django.db.models.functions import Coalesce, ExtractHour, TruncDate, TruncMonth
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action, api_view, parser_classes, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from hub import middleware
from hub import models as m
from hub import serializers as s
from hub.permissions import IsStaff, IsSuperAdmin, feature
from hub.services import emails, notify
from hub.services import loyalty as points
from hub.services.backup import BackupError, build_backup, restore_backup, save_local_copy
from hub.services.booking import create_booking, free_screens, get_item

# Money actually taken for paid bookings: the amount staff entered, else the booking total.
PAID_SUM = Sum(Coalesce("amount_paid", "total"))


def _money(raw, field):
    """Parse a rupee amount from a form (>= 0, two decimals)."""
    try:
        v = Decimal(str(raw).replace(",", "").strip()).quantize(Decimal("0.01"))
    except Exception:
        raise ValidationError({field: "Enter the amount in rupees, e.g. 450."})
    if v < 0 or v > Decimal("9999999"):
        raise ValidationError({field: "Enter an amount between 0 and 99,99,999."})
    return v


def _set_end_time(b, raw):
    """Move a booking's end time (HH:MM, on the play date; earlier than the start means after midnight)."""
    if b.kind == "event":
        raise ValidationError({"end_time": "Event times come from the event itself."})
    try:
        hh, mm = (int(x) for x in str(raw).split(":")[:2])
        start = timezone.localtime(b.start_at)
        end = start.replace(hour=hh, minute=mm, second=0, microsecond=0)
    except (TypeError, ValueError):
        raise ValidationError({"end_time": "Pick an end time, e.g. 9:30 PM."})
    if end <= start:
        end += timedelta(days=1)
    if end - start > timedelta(hours=12):
        raise ValidationError({"end_time": "A booking can't run longer than 12 hours. Check the end time."})
    if b.screen_id:
        from hub.services.booking import _overlapping

        clash = _overlapping(b.start_at, end, exclude_id=b.id).filter(screen_id=b.screen_id).order_by("start_at").first()
        if clash:
            at = timezone.localtime(clash.start_at).strftime("%I:%M %p").lstrip("0")
            raise ValidationError({"end_time": f"{b.screen.name} is booked from {at} ({clash.code}). "
                                               "Pick an earlier end time or move this booking to another screen."})
    b.end_at = end
from hub.services.files import save_upload
from hub.services.logs import log
from hub.services.phone import booking_whatsapp_text, loyalty_whatsapp_text, normalize_phone, whatsapp_to
from hub.services.tickets import read_token
from hub.views.common import normalized_data


def paginate(request, qs, serializer, default=50):
    try:
        limit = min(int(request.query_params.get("limit", default)), 500)
        offset = max(int(request.query_params.get("offset", 0)), 0)
    except ValueError:
        limit, offset = default, 0
    total = qs.count()
    return Response({"count": total, "results": serializer(qs[offset: offset + limit], many=True).data})


def parse_date(v, name="date"):
    if not v:
        return None
    try:
        return Date.fromisoformat(v)
    except ValueError:
        raise ValidationError({name: "Invalid date."})


# ───────────────────────── audit trail (who changed what) ─────────────────────────
AUDIT_SKIP = {"updated_at", "created_at", "updated_by", "created_by", "version", "password", "image"}


def _plain(v):
    """JSON-safe, human-readable form of a field value for the activity log."""
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if isinstance(v, (Decimal, Date, datetime)) or hasattr(v, "isoformat"):
        return v.isoformat() if hasattr(v, "isoformat") else str(v)
    if hasattr(v, "all") and callable(v.all):  # related manager
        return sorted(str(x) for x in v.all())
    if isinstance(v, (list, tuple, set)):
        return [_plain(x) for x in v]
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    return str(v)


def audit_snapshot(instance, fields):
    """Current values of the fields about to change (call before save)."""
    out = {}
    for name in fields or {}:
        if name in AUDIT_SKIP or not hasattr(instance, name):
            continue
        try:
            out[name] = _plain(getattr(instance, name))
        except Exception:  # noqa: BLE001 - never break a save because of logging
            continue
    return out


def audit_diff(before, obj):
    """{field: [old, new]} for every field whose value actually changed."""
    changes = {}
    for name, old in before.items():
        try:
            new = _plain(getattr(obj, name))
        except Exception:  # noqa: BLE001
            continue
        if new != old:
            changes[name] = [old, new]
    return changes


# ───────────────────────── catalogue CRUD ─────────────────────────
class CatalogViewSet(viewsets.ModelViewSet):
    """Shared behaviour: image upload (encrypted), suspend/activate, friendly delete, activity logs.
    Records are addressed by their public UUID (lookup_field = uid)."""

    lookup_field = "uid"
    lookup_value_regex = "[0-9a-f-]{36}"

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    feature_key = ""
    label = "item"
    search_fields = ("title",)

    def get_permissions(self):
        return [feature(self.feature_key)()]

    def get_queryset(self):
        qs = self.queryset.all()
        q = self.request.query_params.get("q")
        if q:
            cond = Q()
            for f in self.search_fields:
                cond |= Q(**{f"{f}__icontains": q})
            qs = qs.filter(cond)
        status = self.request.query_params.get("status")
        if status and hasattr(self.queryset.model, "status"):
            qs = qs.filter(status=status)
        return qs

    def _save(self, serializer, created):
        image = self.request.FILES.get("image")
        extra = {}
        if image:
            extra["image"] = save_upload(image, self.request.user)
        model_fields = {f.name for f in serializer.Meta.model._meta.get_fields()}
        if "updated_by" in model_fields:
            extra["updated_by"] = self.request.user
        if created and "created_by" in model_fields:
            extra["created_by"] = self.request.user
        before = {} if created else audit_snapshot(serializer.instance, serializer.validated_data)
        old_image = getattr(serializer.instance, "image", None) if not created else None
        obj = serializer.save(**extra)
        self._changes = audit_diff(before, obj) if not created else {}
        if image and old_image:
            old_image.delete()
        if self.request.data.get("remove_image") in ("true", True) and getattr(obj, "image", None) and not image:
            img = obj.image
            obj.image = None
            obj.save(update_fields=["image"])
            img.delete()
        self.after_save(obj)
        log(self.request, f"{self.label}_{'created' if created else 'updated'}", self.feature_key, str(obj), id=str(getattr(obj, "uid", obj.pk)),
            **({"changes": self._changes} if self._changes else {}), **({"image": "replaced"} if image and not created else {}))
        return obj

    def after_save(self, obj):
        pass

    def create(self, request, *args, **kwargs):
        ser = self.get_serializer(data=normalized_data(request))
        ser.is_valid(raise_exception=True)
        obj = self._save(ser, True)
        return Response(self.get_serializer(obj).data, status=201)

    def update(self, request, *args, **kwargs):
        ser = self.get_serializer(self.get_object(), data=normalized_data(request), partial=True)
        ser.is_valid(raise_exception=True)
        obj = self._save(ser, False)
        return Response(self.get_serializer(obj).data)

    def destroy(self, request, *args, **kwargs):
        obj = self.get_object()
        name = str(obj)
        try:
            image = getattr(obj, "image", None)
            obj.delete()
            if image:
                image.delete()
        except ProtectedError:
            raise ValidationError({"detail": f"This {self.label} has bookings, so it can't be deleted. Suspend it instead."})
        log(request, f"{self.label}_deleted", self.feature_key, name, level="warning")
        return Response(status=204)

    @action(detail=True, methods=["post"])
    def toggle(self, request, *args, **kwargs):
        obj = self.get_object()
        if hasattr(obj, "status"):
            obj.status = "suspended" if obj.status == "active" else "active"
            obj.save(update_fields=["status"])
            state = obj.status
        else:
            obj.is_active = not obj.is_active
            obj.save(update_fields=["is_active"])
            state = "active" if obj.is_active else "paused"
        log(request, f"{self.label}_{state}", self.feature_key, str(obj))
        return Response(self.get_serializer(obj).data)


class GameViewSet(CatalogViewSet):
    queryset = m.Game.objects.select_related("category").prefetch_related("hour_rates", "duration_prices")
    serializer_class = s.GameSerializer
    feature_key, label = "games", "game"

    def after_save(self, obj):
        data = normalized_data(self.request)
        prices = data.get("duration_prices")
        if prices is not None:
            self._save_duration_prices(obj, prices)
            obj.hour_rates.all().delete()  # duration prices replace the old per-start-hour overrides
            return
        rates = data.get("hour_rates")
        if rates is None:
            return
        if not isinstance(rates, list):
            raise ValidationError({"hour_rates": "Invalid hourly rates."})
        obj.hour_rates.all().delete()
        seen = set()
        for r in rates:
            try:
                hour, rate = int(r["hour"]), Decimal(str(r["rate"]))
            except (KeyError, ValueError, TypeError, ArithmeticError):
                raise ValidationError({"hour_rates": "Each hourly rate needs an hour and a price."})
            if not 0 <= hour <= 23 or rate < 0 or hour in seen:
                raise ValidationError({"hour_rates": "Hours must be 0–23, each once, with a positive price."})
            seen.add(hour)
            m.GameHourRate.objects.create(game=obj, hour=hour, rate=rate)

    @staticmethod
    def _save_duration_prices(obj, prices):
        if not isinstance(prices, list):
            raise ValidationError({"duration_prices": "Invalid duration prices."})
        rows, seen = [], set()
        for p in prices:
            try:
                minutes, price = int(p["minutes"]), Decimal(str(p["price"]))
            except (KeyError, ValueError, TypeError, ArithmeticError):
                raise ValidationError({"duration_prices": "Each duration needs a length and a price."})
            if minutes % 30 or not 30 <= minutes <= settings.BOOKING_MAX_HOURS * 60:
                raise ValidationError({"duration_prices": f"Lengths go in half hours, from 30 minutes to {settings.BOOKING_MAX_HOURS} hours."})
            if minutes in seen:
                raise ValidationError({"duration_prices": "Each length can only be listed once."})
            if price < 0:
                raise ValidationError({"duration_prices": "Prices can't be below zero."})
            seen.add(minutes)
            rows.append(m.GameDurationPrice(game=obj, minutes=minutes, price=price))
        obj.duration_prices.all().delete()
        m.GameDurationPrice.objects.bulk_create(rows)


class ScreenViewSet(CatalogViewSet):
    """Screens & spaces. The default ones are linked to the live café floor: their name, seats and on/off switch show
    there, and switching one off (maintenance) freezes it on /live with a maintenance badge."""

    queryset = m.Screen.objects.prefetch_related("games", "live_stations")
    serializer_class = s.ScreenSerializer
    feature_key, label = "screens", "screen"
    search_fields = ("name",)

    def destroy(self, request, *args, **kwargs):
        obj = self.get_object()
        if obj.live_stations.exists():
            # PS5 Station 1-3, the theatre and the pool table always exist on the floor; they're renamed, never removed.
            raise ValidationError({"detail": f"{obj.name} is a fixed place on the live café floor, so it can't be deleted. "
                                             "Rename it, or switch it to Maintenance to take it out of service."})
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"])
    def toggle(self, request, *args, **kwargs):
        obj = self.get_object()
        before = obj.status
        # Default switch: in service <-> under maintenance (suspended stays available for retired screens).
        obj.status = request.data.get("status") or ("maintenance" if obj.status == "active" else "active")
        if obj.status not in dict(m.Screen.Status.choices):
            raise ValidationError({"status": "Unknown status."})
        obj.updated_by = request.user
        obj.save(update_fields=["status", "updated_by", "updated_at"])
        log(request, f"screen_{obj.status}", "screens", str(obj), changes={"status": [before, obj.status]})
        return Response(self.get_serializer(obj).data)


class EventViewSet(CatalogViewSet):
    queryset = m.Event.objects.prefetch_related("games")
    serializer_class = s.EventSerializer
    feature_key, label = "events", "event"


class ComboViewSet(CatalogViewSet):
    queryset = m.ComboPack.objects.prefetch_related("games")
    serializer_class = s.ComboSerializer
    feature_key, label = "combos", "combo"


class MenuItemViewSet(CatalogViewSet):
    queryset = m.MenuItem.objects.all()
    serializer_class = s.MenuItemSerializer
    feature_key, label = "menu", "menu_item"
    search_fields = ("name", "description")


class HappyHourViewSet(CatalogViewSet):
    queryset = m.HappyHour.objects.prefetch_related("games")
    serializer_class = s.HappyHourSerializer
    feature_key, label = "happy_hours", "happy_hour"


# ───────────────────────── customers ─────────────────────────
class CustomerViewSet(viewsets.ModelViewSet):
    serializer_class = s.AdminUserSerializer
    permission_classes = [feature("users")]
    http_method_names = ["get", "post", "patch", "delete"]

    def get_queryset(self):
        qs = m.User.objects.filter(role="user").annotate(bookings_count=Count("bookings"))
        q = self.request.query_params.get("q")
        if q:
            qs = qs.filter(Q(email__icontains=q) | Q(phone__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        if self.request.query_params.get("status"):
            qs = qs.filter(status=self.request.query_params["status"])
        return qs

    def list(self, request, *args, **kwargs):
        return paginate(request, self.get_queryset(), s.AdminUserSerializer)

    @action(detail=False, methods=["get"], url_path="export")
    def export(self, request):
        """Download every contact as one CSV (streamed, UTF-8 with BOM for Excel): registered players, then people
        without an account from WhatsApp requests, guest bookings, booking players and Google sign-ins.
        Staff accounts are included only for the super admin."""
        from django.http import StreamingHttpResponse

        from hub.services import contacts

        rows, n_accounts, n_guests = contacts.export(staff_too=request.user.is_super_admin)
        log(request, "contacts_exported", "users", "contacts.csv", accounts=n_accounts, guests=n_guests,
            staff_included=request.user.is_super_admin)
        resp = StreamingHttpResponse(rows, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="dqd-contacts-{timezone.localdate():%Y-%m-%d}.csv"'
        resp["Cache-Control"] = "no-store"
        resp["X-Content-Type-Options"] = "nosniff"
        return resp

    @action(detail=True, methods=["get"])
    def profile(self, request, pk=None):
        """Everything about one customer: details, stats, bookings, points, their activity, staff actions, sign-ins, devices."""
        return Response(person_profile(self.get_object()))

    def create(self, request, *args, **kwargs):
        d = request.data
        email = (d.get("email") or "").strip().lower() or None
        phone = normalize_phone(d.get("phone")) or None
        if not email and not phone:
            raise ValidationError({"phone": "Add a mobile number or email."})
        if email and m.User.objects.filter(email__iexact=email).exists():
            raise ValidationError({"email": "Another account already uses this email."})
        if phone and m.User.objects.filter(phone=phone).exists():
            raise ValidationError({"phone": "This number is already registered."})
        if not (d.get("first_name") or "").strip():
            raise ValidationError({"first_name": "Add the customer's first name."})
        user = m.User.objects.create_user(
            email=email, phone=phone, first_name=(d.get("first_name") or "").strip()[:100],
            last_name=(d.get("last_name") or "").strip()[:100], dob=d.get("dob") or None,
            created_by=request.user, is_verified=True,
        )
        from hub.services import passwords

        pw, emailed = passwords.issue(user, request, request.user)
        log(request, "customer_created", "users", user, password_emailed=emailed)
        # The temporary password is only returned when there's no email to send it to — show it once to the admin.
        return Response({**s.AdminUserSerializer(user).data, "temp_password": pw, "password_emailed": emailed}, status=201)

    def perform_update(self, serializer):
        user = serializer.save()
        log(self.request, "customer_updated", "users", user, fields=list(self.request.data.keys()))

    def perform_destroy(self, instance):
        log(self.request, "customer_deleted", "users", instance, level="warning")
        instance.delete()

    @action(detail=True, methods=["post"])
    def toggle(self, request, pk=None):
        u = self.get_object()
        u.status = "suspended" if u.status == "active" else "active"
        u.save(update_fields=["status"])
        log(request, f"customer_{u.status}", "users", u, level="warning")
        return Response(s.AdminUserSerializer(u).data)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        u = self.get_object()
        u.failed_logins, u.total_failed_logins, u.locked_until, u.hard_locked = 0, 0, None, False
        u.save(update_fields=["failed_logins", "total_failed_logins", "locked_until", "hard_locked"])
        log(request, "account_unlocked", "users", u, level="warning")
        return Response(s.AdminUserSerializer(u).data)

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        """New temporary password: emailed if the customer has an email, otherwise returned once for the admin."""
        from hub.services import passwords

        u = self.get_object()
        pw, emailed = passwords.issue(u, request, request.user, reason="reset")
        u.failed_logins, u.total_failed_logins, u.locked_until, u.hard_locked = 0, 0, None, False
        u.save(update_fields=["failed_logins", "total_failed_logins", "locked_until", "hard_locked"])
        log(request, "customer_password_reset", "users", u, emailed=emailed, level="warning")
        return Response({"ok": True, "temp_password": pw, "password_emailed": emailed})


@api_view(["GET"])
@permission_classes([IsStaff])
def user_search(request):
    """Quick picker for 'book for a customer'."""
    q = (request.query_params.get("q") or "").strip()
    qs = m.User.objects.filter(role="user", status="active")
    if q:
        qs = qs.filter(Q(email__icontains=q) | Q(phone__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
    return Response(s.UserMiniSerializer(qs[:12], many=True).data)


# ───────────────────────── staff (super admin only) ─────────────────────────
class StaffViewSet(viewsets.ModelViewSet):
    serializer_class = s.AdminUserSerializer
    permission_classes = [IsSuperAdmin]
    http_method_names = ["get", "post", "patch", "delete"]

    def get_queryset(self):
        # Super admins are listed too, so another super admin can demote them.
        return m.User.objects.filter(role__in=["admin", "super_admin"]).annotate(bookings_count=Count("bookings"))

    def _guard(self, u, what):
        """Super admins can't act on their own account here, and must demote another super admin first."""
        if u.pk == self.request.user.pk:
            raise ValidationError({"detail": f"You can't {what} your own account here. Use My profile instead."})
        if u.is_super_admin:
            raise ValidationError({"detail": f"{u.full_name} is a super admin. Make them staff first, then {what} them."})

    @staticmethod
    def _perms(value):
        perms = value if isinstance(value, list) else []
        bad = [p for p in perms if p not in m.PERMISSION_KEYS]
        if bad:
            raise ValidationError({"permissions": f"Unknown permissions: {', '.join(bad)}"})
        return perms

    def create(self, request, *args, **kwargs):
        d = request.data
        email = (d.get("email") or "").strip().lower()
        if "@" not in email:
            raise ValidationError({"email": "Staff need an email to sign in."})
        if m.User.objects.filter(email__iexact=email).exists():
            raise ValidationError({"email": "This email already has an account."})
        phone = normalize_phone(d.get("phone")) or None
        if phone and m.User.objects.filter(phone=phone).exists():
            raise ValidationError({"phone": "This number is already registered."})
        user = m.User.objects.create_user(
            email=email, phone=phone, first_name=(d.get("first_name") or "").strip()[:100],
            last_name=(d.get("last_name") or "").strip()[:100], role="admin", permissions=self._perms(d.get("permissions", [])),
            created_by=request.user, is_verified=True,
        )
        from hub.services import passwords

        pw, emailed = passwords.issue(user, request, request.user)
        log(request, "staff_created", "staff", user, permissions=user.permissions, password_emailed=emailed, level="warning")
        return Response({**s.AdminUserSerializer(user).data, "temp_password": pw, "password_emailed": emailed}, status=201)

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        from hub.services import passwords

        u = self.get_object()
        self._guard(u, "reset the password of")
        pw, emailed = passwords.issue(u, request, request.user, reason="reset")
        u.failed_logins, u.total_failed_logins, u.locked_until, u.hard_locked = 0, 0, None, False
        u.save(update_fields=["failed_logins", "total_failed_logins", "locked_until", "hard_locked"])
        log(request, "staff_password_reset", "staff", u, emailed=emailed, level="warning")
        return Response({"ok": True, "temp_password": pw, "password_emailed": emailed})

    def partial_update(self, request, *args, **kwargs):
        u = self.get_object()
        self._guard(u, "update")
        d = request.data
        ser = s.AdminUserSerializer(u, data={k: v for k, v in d.items() if k not in ("permissions", "password", "role")}, partial=True)
        ser.is_valid(raise_exception=True)
        u = ser.save()
        if "permissions" in d:
            u.permissions = self._perms(d["permissions"])
            u.save(update_fields=["permissions"])
        if d.get("password"):
            try:
                validate_password(d["password"], u)
            except DjangoValidationError as e:
                raise ValidationError({"password": " ".join(e.messages)})
            u.set_password(d["password"])
            u.save()
        log(request, "staff_updated", "staff", u, fields=list(d.keys()), level="warning")
        return Response(s.AdminUserSerializer(u).data)

    def perform_destroy(self, instance):
        self._guard(instance, "delete")
        log(self.request, "staff_deleted", "staff", instance, level="warning")
        instance.delete()

    @action(detail=True, methods=["post"])
    def role(self, request, pk=None):
        """Promote a staff member to super admin, or demote a super admin back to staff (keeps their section permissions)."""
        u = self.get_object()
        new = request.data.get("role")
        if new not in ("admin", "super_admin"):
            raise ValidationError({"role": "Choose staff or super admin."})
        if u.pk == request.user.pk:
            raise ValidationError({"detail": "You can't change your own role. Ask another super admin."})
        if new == u.role:
            return Response(s.AdminUserSerializer(u).data)
        if new == "super_admin" and u.status != "active":
            raise ValidationError({"detail": f"Activate {u.full_name} before making them a super admin."})
        if new == "admin" and not m.User.objects.filter(role="super_admin", status="active").exclude(pk=u.pk).exists():
            raise ValidationError({"detail": "There must always be at least one active super admin."})
        u.role = new
        u.save(update_fields=["role"])
        log(request, "staff_promoted_super_admin" if new == "super_admin" else "staff_demoted_to_staff", "staff", u, level="warning")
        return Response(s.AdminUserSerializer(u).data)

    @action(detail=True, methods=["post"])
    def toggle(self, request, pk=None):
        u = self.get_object()
        self._guard(u, "suspend or activate")
        u.status = "suspended" if u.status == "active" else "active"
        u.save(update_fields=["status"])
        log(request, f"staff_{u.status}", "staff", u, level="warning")
        return Response(s.AdminUserSerializer(u).data)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        u = self.get_object()
        u.failed_logins, u.total_failed_logins, u.locked_until, u.hard_locked = 0, 0, None, False
        u.save(update_fields=["failed_logins", "total_failed_logins", "locked_until", "hard_locked"])
        log(request, "account_unlocked", "users", u, level="warning")
        return Response(s.AdminUserSerializer(u).data)


@api_view(["GET"])
@permission_classes([IsStaff])
def permission_catalog(request):
    """Every admin sidebar section, in sidebar order and with its sidebar name, for the staff permission picker."""
    rows = [{"key": k, "label": label, "group": group, "hint": hint, "locked": False} for k, label, group, hint in m.STAFF_PERMISSIONS]
    rows += [{"key": k, "label": label, "group": group, "hint": hint, "locked": True} for k, label, group, hint in m.SUPER_ADMIN_SECTIONS]
    order = ["Overview", "Catalogue", "People", "Messages", "Business", "System"]
    rows.sort(key=lambda r: order.index(r["group"]) if r["group"] in order else len(order))  # stable: keeps sidebar order
    return Response(rows)


@api_view(["GET"])
@permission_classes([IsStaff])
def categories(request):
    return Response(s.CategorySerializer(m.GameCategory.objects.annotate(games_count=Count("games")), many=True).data)


# ───────────────────────── bookings ─────────────────────────
def _bookings_qs():
    return m.Booking.objects.select_related("user", "game", "event", "combo", "screen").prefetch_related("player_list")


@api_view(["GET", "POST"])
@permission_classes([feature("bookings")])
def bookings(request):
    if request.method == "GET":
        qs = _bookings_qs()
        p = request.query_params
        if p.get("status"):
            qs = qs.filter(status__in=p["status"].split(","))
        if p.get("kind"):
            qs = qs.filter(kind=p["kind"])
        if p.get("date"):
            day = parse_date(p["date"])
            qs = qs.filter(start_at__date=day)
        if p.get("from"):
            qs = qs.filter(start_at__date__gte=parse_date(p["from"], "from"))
        if p.get("to"):
            qs = qs.filter(start_at__date__lte=parse_date(p["to"], "to"))
        if p.get("q"):
            q = p["q"]
            qs = qs.filter(Q(code__icontains=q) | Q(guest_name__icontains=q) | Q(guest_phone__icontains=q)
                           | Q(user__first_name__icontains=q) | Q(user__email__icontains=q) | Q(user__phone__icontains=q)
                           | Q(game__title__icontains=q) | Q(event__title__icontains=q) | Q(combo__title__icontains=q))
        order = "start_at" if p.get("order") == "start" else "-created_at"
        return paginate(request, qs.order_by(order), s.BookingSerializer)

    # Admin creates a booking for a customer or a walk-in guest.
    ser = s.BookingRequestSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    d = ser.validated_data
    item = get_item(d["kind"], d["item_id"])
    user = None
    guest = {}
    if request.data.get("user_id"):
        user = get_object_or_404(m.User, pk=request.data["user_id"], role="user")
    else:
        guest = {"name": (request.data.get("guest_name") or "").strip()[:120],
                 "phone": normalize_phone(request.data.get("guest_phone")),
                 "email": (request.data.get("guest_email") or "").strip()[:254]}
        if not guest["name"] or not guest["phone"]:
            raise ValidationError({"guest_name": "Add the guest's name and mobile number."})
    players = d.get("player_list") or [{"name": user.full_name if user else guest["name"]}]
    final = _final_total(request.data.get("final_total"))
    with transaction.atomic():
        b = create_booking(kind=d["kind"], item=item, day=d.get("date"), start=d.get("time"), hours=d.get("hours", 1),
                           players=d["players"], player_list=players, user=user, guest=guest, source="admin",
                           created_by=request.user, notes=d.get("notes", ""), staff=True, any_hours=d["outside_hours"],
                           screen_id=request.data.get("screen_id") or None)
        if final is not None and final != b.total:
            if final > b.total:
                raise ValidationError({"final_total": f"The final price can't be more than the calculated total ({b.total})."})
            off = b.total - final
            b.discount += off
            b.total = final
            b.price_breakdown = [*b.price_breakdown, {"label": "Staff discount", "rate": "0", "players": b.players, "amount": "0",
                                                      "discount": str(off), "happy_hour": None, "staff": True}]
            b.save(update_fields=["discount", "total", "price_breakdown"])
            log(request, "booking_price_changed", "booking", b.code, staff_discount=str(off), total=str(final))
    points.attach_user(b)
    if user and not user.phone and (request.data.get("whatsapp_phone") or "").strip():
        _set_whatsapp_number(b, request.data["whatsapp_phone"])
    if request.data.get("auto_approve") in (True, "true"):
        b.status, b.approved_by, b.approved_at = m.Booking.Status.APPROVED, request.user, timezone.now()
        b.updated_by = request.user
        b.save(update_fields=["status", "approved_by", "approved_at", "updated_by"])
        notify.booking_approved(b)
    log(request, "booking_created_by_admin", "booking", b.code, customer=b.customer_name, total=str(b.total))
    b.refresh_from_db()
    return Response({**s.BookingSerializer(b).data, **_whatsapp_payload(b)}, status=201)


def _final_total(raw):
    """Staff-entered final price for a new booking (None = keep the calculated total)."""
    if raw in (None, ""):
        return None
    try:
        v = Decimal(str(raw)).quantize(Decimal("0.01"))
    except (ArithmeticError, ValueError, TypeError):
        raise ValidationError({"final_total": "Enter the final price as a number, e.g. 450."})
    if v < 0:
        raise ValidationError({"final_total": "The final price can't be below zero."})
    return v


def _set_whatsapp_number(b, raw):
    """Store a WhatsApp number for a booking whose customer has none on file.
    Saved on the account when it's free; otherwise kept on the booking only."""
    phone = normalize_phone(raw)
    if not phone:
        raise ValidationError({"whatsapp_phone": "That WhatsApp number doesn't look right."})
    if b.user_id and not b.user.phone and not m.User.objects.filter(phone=phone).exclude(pk=b.user_id).exists():
        b.user.phone = phone
        b.user.save(update_fields=["phone"])
    else:
        b.guest_phone = phone
        b.save(update_fields=["guest_phone"])
    return phone


def _whatsapp_payload(b):
    phone = b.customer_phone
    return {"whatsapp_url": whatsapp_to(phone, booking_whatsapp_text(b)) if phone else None, "whatsapp_phone": phone or None}


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([feature("bookings")])
def booking_detail(request, code):
    b = get_object_or_404(_bookings_qs(), code=code)
    if request.method == "DELETE":
        if not request.user.is_super_admin:
            raise ValidationError({"detail": "Only the super admin can delete bookings. Cancel it instead."})
        log(request, "booking_deleted", "booking", b.code, level="warning")
        b.delete()
        return Response(status=204)
    if request.method == "PATCH":
        changed = []
        for f in ("admin_note", "notes", "payment_method"):
            if f in request.data:
                setattr(b, f, str(request.data[f])[:1000])
                changed.append(f)
        if "end_time" in request.data:
            _set_end_time(b, request.data["end_time"])
            changed.append("end_at")
        if "amount_paid" in request.data:
            if b.payment_status != m.Booking.Payment.PAID:
                raise ValidationError({"amount_paid": "Mark the booking as paid first."})
            b.amount_paid = _money(request.data["amount_paid"], "amount_paid")
            changed.append("amount_paid")
        if "screen" in request.data:
            sid = request.data["screen"]
            if sid:
                free = free_screens(b.kind, b.item, b.players, b.start_at, b.end_at, exclude_id=b.id)
                screen = next((x for x in free if str(x.uid) == str(sid)), None)  # the page sends the public id
                if not screen:
                    raise ValidationError({"screen": "That screen is busy at this time."})
                b.screen = screen
            else:
                b.screen = None
            changed.append("screen")
        b.save()
        log(request, "booking_updated", "booking", b.code, fields=changed)
    data = s.BookingSerializer(b).data
    if b.kind != "event":
        data["free_screens"] = [{"id": str(x.uid), "name": x.name, "capacity": x.capacity, "as_simulator": bool(getattr(x, "borrowed", 0))}
                                for x in free_screens(b.kind, b.item, b.players, b.start_at, b.end_at, exclude_id=b.id)]
    return Response(data)


@api_view(["POST"])
@permission_classes([feature("bookings")])
def booking_action(request, code, op):
    b = get_object_or_404(_bookings_qs(), code=code)
    if op == "whatsapp":
        # Build the confirmation message (+ ticket link) to send from the venue's WhatsApp.
        if (request.data.get("whatsapp_phone") or "").strip():
            _set_whatsapp_number(b, request.data["whatsapp_phone"])
            b.refresh_from_db()
        if not b.customer_phone:
            raise ValidationError({"whatsapp_phone": "Add the customer's WhatsApp number first."})
        log(request, "booking_whatsapp_sent", "booking", b.code, phone=b.customer_phone)
        return Response(_whatsapp_payload(b))
    b.updated_by = request.user
    S = m.Booking.Status
    note = (request.data.get("note") or "").strip()
    if note:
        b.admin_note = note[:1000]
    if op == "approve":
        if b.status != S.PENDING:
            raise ValidationError({"status": "Only pending bookings can be approved."})
        b.status, b.approved_by, b.approved_at = S.APPROVED, request.user, timezone.now()
        b.save()
        notify.booking_approved(b)
    elif op == "reject":
        if b.status not in (S.PENDING, S.APPROVED):
            raise ValidationError({"status": "This booking can't be rejected now."})
        b.status = S.REJECTED
        b.save()
        points.reverse(b, request.user, "rejected")
        notify.booking_status(b, "rejected")
    elif op == "cancel":
        if b.status in (S.CANCELLED, S.REJECTED, S.COMPLETED):
            raise ValidationError({"status": "Already closed."})
        b.status = S.CANCELLED
        b.save()
        points.reverse(b, request.user, "cancelled")
        notify.booking_status(b, "cancelled")
    elif op == "check-in":
        if b.status not in (S.APPROVED, S.PENDING):
            raise ValidationError({"status": f"Can't check in a {b.get_status_display().lower()} booking."})
        notify.check_in(b, request.user)
    elif op == "complete":
        if b.status not in (S.APPROVED, S.CHECKED_IN):
            raise ValidationError({"status": "Only active bookings can be completed."})
        b.status = S.COMPLETED
        b.save()
        notify.award_points(b, request.user)
    elif op == "paid":
        raw = request.data.get("amount")
        b.amount_paid = _money(raw, "amount") if raw not in (None, "") else b.total
        b.payment_status = m.Booking.Payment.PAID
        b.payment_method = (request.data.get("method") or "cash")[:30]
        b.save()
    elif op == "unpaid":
        b.payment_status = m.Booking.Payment.UNPAID
        b.amount_paid = None
        b.save()
    elif op == "resend":
        if b.status in (S.APPROVED, S.CHECKED_IN):
            notify.booking_approved(b)
    else:
        raise ValidationError({"detail": "Unknown action."})
    log(request, f"booking_{op.replace('-', '_')}", "booking", b.code, note=note or None)
    b.refresh_from_db()
    return Response(s.BookingSerializer(b).data)


@api_view(["POST"])
@permission_classes([feature("scanner")])
def scan(request):
    """Validate any ticket QR (game / event / combo) from one camera."""
    token = (request.data.get("token") or "").strip()
    try:
        bid = read_token(token)
        b = _bookings_qs().get(pk=bid)
    except (signing.BadSignature, m.Booking.DoesNotExist, ValueError, KeyError):
        code = token.upper()
        b = _bookings_qs().filter(code=code).first() if code.startswith("DQD-") else None
        if not b:
            log(request, "ticket_scan_invalid", "scanner", token[:40], level="warning")
            return Response({"valid": False, "reason": "Not a valid DQD ticket."}, status=200)
    today = timezone.localdate()
    local_day = timezone.localtime(b.start_at).date()
    reason, ok = "", True
    if b.status == m.Booking.Status.CHECKED_IN:
        ok, reason = False, f"Already checked in at {timezone.localtime(b.checked_in_at):%I:%M %p}."
    elif b.status not in (m.Booking.Status.APPROVED, m.Booking.Status.PENDING):
        ok, reason = False, f"Booking is {b.get_status_display().lower()}."
    elif local_day != today:
        ok, reason = False, f"This ticket is for {local_day:%d %b %Y}."
    elif b.status == m.Booking.Status.PENDING:
        reason = "Booking still pending approval — approve and check in?"
    log(request, "ticket_scanned", "scanner", b.code, valid=ok)
    return Response({"valid": ok, "reason": reason, "booking": s.BookingSerializer(b).data})


# ───────────────────────── loyalty ─────────────────────────
def _player_whatsapp(user, raw):
    """WhatsApp number for a points message: the player's mobile, or a number staff typed (saved when free)."""
    if (raw or "").strip():
        phone = normalize_phone(raw)
        if not phone:
            raise ValidationError({"whatsapp_phone": "That WhatsApp number doesn't look right."})
        if not user.phone and not m.User.objects.filter(phone=phone).exclude(pk=user.pk).exists():
            user.phone = phone
            user.save(update_fields=["phone"])
        return phone
    return user.phone or ""


def _loyalty_whatsapp_payload(user, points, reason, phone):
    if not phone:
        return {"whatsapp_url": None, "whatsapp_phone": None}
    return {"whatsapp_url": whatsapp_to(phone, loyalty_whatsapp_text(user, points, reason)), "whatsapp_phone": phone}


@api_view(["GET", "POST"])
@permission_classes([feature("loyalty")])
def loyalty(request):
    if request.method == "GET":
        qs = m.LoyaltyTransaction.objects.select_related("user", "created_by")
        if request.query_params.get("user"):
            qs = qs.filter(user_id=request.query_params["user"])
        data = paginate(request, qs, s.LoyaltySerializer).data
        data["leaders"] = s.UserMiniSerializer(m.User.objects.filter(role="user").order_by("-loyalty_points")[:10], many=True).data
        data["outstanding"] = m.User.objects.filter(role="user").aggregate(t=Sum("loyalty_points"))["t"] or 0
        return Response(data)
    user = get_object_or_404(m.User, pk=request.data.get("user_id"), role="user")
    try:
        points = int(request.data.get("points"))
    except (TypeError, ValueError):
        raise ValidationError({"points": "Enter a whole number (use minus to deduct)."})
    if points == 0:
        raise ValidationError({"points": "Points can't be zero."})
    if user.loyalty_points + points < 0:
        raise ValidationError({"points": f"{user.full_name} only has {user.loyalty_points} points."})
    reason = (request.data.get("reason") or "").strip() or ("Bonus points" if points > 0 else "Points redeemed")
    want_whatsapp = bool(request.data.get("whatsapp"))
    phone = _player_whatsapp(user, request.data.get("whatsapp_phone")) if want_whatsapp else ""
    if want_whatsapp and not phone:
        raise ValidationError({"whatsapp_phone": "Add the player's WhatsApp number, or turn off \"Send on WhatsApp\"."})
    with transaction.atomic():
        t = m.LoyaltyTransaction.objects.create(user=user, points=points, reason=reason[:200], created_by=request.user)
        user.loyalty_points += points
        user.save(update_fields=["loyalty_points"])
    log(request, "loyalty_adjusted", "loyalty", user, points=points, reason=reason, balance=user.loyalty_points)
    out = {**s.LoyaltySerializer(t).data, "balance": user.loyalty_points}
    if want_whatsapp:
        out.update(_loyalty_whatsapp_payload(user, points, reason, phone))
        log(request, "loyalty_whatsapp_sent", "loyalty", user, points=points, phone=phone)
    return Response(out, status=201)


@api_view(["POST"])
@permission_classes([feature("loyalty")])
def loyalty_whatsapp(request, pk):
    """WhatsApp link telling the player about one points entry (manual, birthday gift or booking reward)."""
    t = get_object_or_404(m.LoyaltyTransaction.objects.select_related("user"), uid=pk)
    phone = _player_whatsapp(t.user, request.data.get("whatsapp_phone"))
    if not phone:
        raise ValidationError({"whatsapp_phone": "Add the player's WhatsApp number first."})
    log(request, "loyalty_whatsapp_sent", "loyalty", t.user, points=t.points, phone=phone, entry=str(t.uid))
    return Response(_loyalty_whatsapp_payload(t.user, t.points, t.reason, phone))


# ───────────────────────── leads, visitors, logs ─────────────────────────
# Lead stage → stored fields. "converted" only happens through lead_confirm (it needs a booking).
LEAD_STAGE_FILTER = {
    "new": Q(status="pending", contacted=False),
    "contacted": Q(status="pending", contacted=True),
    "converted": Q(status="confirmed"),
    "lost": Q(status="rejected"),
}


@api_view(["GET"])
@permission_classes([feature("leads")])
def leads(request):
    """WhatsApp booking requests, newest first. ?stage=new|contacted|converted|lost, ?q= name, phone, email, item or ref (L12)."""
    qs = m.GuestLead.objects.select_related("booking", "user", "handled_by")
    p = request.query_params
    stage = p.get("stage") or {"pending": "new", "confirmed": "converted", "rejected": "lost"}.get(p.get("status") or "")
    if stage in LEAD_STAGE_FILTER:
        qs = qs.filter(LEAD_STAGE_FILTER[stage])
    q = (p.get("q") or "").strip()
    if q:
        cond = (Q(name__icontains=q) | Q(phone__icontains=q) | Q(email__icontains=q) | Q(browser_email__icontains=q)
                | Q(item_title__icontains=q) | Q(notes__icontains=q) | Q(user__first_name__icontains=q) | Q(user__last_name__icontains=q))
        digits = "".join(ch for ch in q if ch.isdigit())
        if len(digits) >= 4:
            cond |= Q(phone__contains=digits)
        if q[:1] in "lL" and q[1:].isdigit():
            cond |= Q(id=int(q[1:]))
        qs = qs.filter(cond)
    data = paginate(request, qs, s.GuestLeadSerializer).data
    data["counts"] = {k: m.GuestLead.objects.filter(v).count() for k, v in LEAD_STAGE_FILTER.items()}
    return Response(data)


def _set_lead_stage(request, lead, stage):
    """Move a lead to new / contacted / lost and log it (from → to). Converting needs lead_confirm."""
    before = lead.stage
    if stage == before:
        return
    if before == "converted":
        raise ValidationError({"stage": "This request is already a booking. Cancel the booking instead."})
    if stage == "new":
        lead.status, lead.contacted = "pending", False
    elif stage == "contacted":
        lead.status, lead.contacted = "pending", True
    elif stage == "lost":
        lead.status = "rejected"
    else:
        raise ValidationError({"stage": "Choose new, contacted or lost. Use “Convert to booking” to make a booking."})
    lead.handled_by = request.user
    lead.save(update_fields=["status", "contacted", "handled_by", "updated_at"])
    log(request, "lead_status_changed", "lead", f"L{lead.id}", lead=str(lead.uid), before=before, after=stage)


@api_view(["POST"])
@permission_classes([feature("leads")])
def lead_contacted(request, pk):
    """Older toggle kept for compatibility: new ⇄ contacted."""
    lead = get_object_or_404(m.GuestLead, uid=pk)
    _set_lead_stage(request, lead, "new" if lead.stage == "contacted" else "contacted")
    return Response(s.GuestLeadSerializer(lead).data)


@api_view(["PATCH"])
@permission_classes([feature("leads")])
def lead_update(request, pk):
    """Change a lead's stage (new / contacted / lost), its staff notes or the name staff know them by."""
    lead = get_object_or_404(m.GuestLead.objects.select_related("booking", "user"), uid=pk)
    d = request.data
    if "notes" in d:
        notes = str(d.get("notes") or "").strip()
        if len(notes) > 2000:
            raise ValidationError({"notes": "Keep notes under 2,000 characters."})
        if notes != lead.notes:
            lead.notes = notes
            lead.save(update_fields=["notes", "updated_at"])
            log(request, "lead_note_updated", "lead", f"L{lead.id}", lead=str(lead.uid), length=len(notes))
    if "name" in d:
        name = " ".join(str(d.get("name") or "").split())[:120]
        if name != lead.name:
            lead.name = name
            lead.save(update_fields=["name", "updated_at"])
            log(request, "lead_updated", "lead", f"L{lead.id}", lead=str(lead.uid), fields=["name"])
    if d.get("stage"):
        _set_lead_stage(request, lead, d["stage"])
    return Response(s.GuestLeadSerializer(lead).data)


@api_view(["POST"])
@permission_classes([feature("leads")])
def lead_whatsapp(request, pk):
    """One-tap WhatsApp reply: builds the message from a template and marks a new lead as contacted."""
    from hub.services import leads as lead_service
    from hub.services.phone import whatsapp_links

    lead = get_object_or_404(m.GuestLead.objects.select_related("user", "booking"), uid=pk)
    phone = lead_service.reply_phone(lead)
    if not phone:
        raise ValidationError({"phone": "This request has no mobile number. Reply by email or call instead."})
    template = request.data.get("template") or "received"
    if template not in lead_service.TEMPLATES:
        raise ValidationError({"template": "Unknown message template."})
    text = lead_service.message(lead, template)
    log(request, "lead_whatsapp_reply", "lead", f"L{lead.id}", lead=str(lead.uid), template=template)
    if lead.stage == "new":
        _set_lead_stage(request, lead, "contacted")
    return Response({**whatsapp_links(text, phone), "message": text, "lead": s.GuestLeadSerializer(lead).data})


@api_view(["GET"])
@permission_classes([feature("visitors") | feature("leads")])
def visitors(request):
    """Website visitors (newest first) with search, plus totals, a 14-day chart and the public counters."""
    from django.db.models import Prefetch

    from hub.services import visits

    qs = m.Visitor.objects.select_related("user").prefetch_related(
        Prefetch("leads", queryset=m.GuestLead.objects.order_by("-created_at"), to_attr="_prefetched_leads"))
    q = (request.query_params.get("q") or "").strip()
    if q:
        qs = qs.filter(Q(ip__icontains=q) | Q(visitor_id__icontains=q) | Q(browser_email__icontains=q) | Q(user__email__icontains=q)
                       | Q(user__first_name__icontains=q) | Q(user__last_name__icontains=q) | Q(user__phone__icontains=q) | Q(leads__email__icontains=q)
                       | Q(leads__phone__icontains=q)).distinct()
    device = request.query_params.get("device")
    if device:
        qs = qs.filter(device_type=device)
    show = request.query_params.get("show")
    if show == "online":
        qs = qs.filter(updated_at__gte=timezone.now() - visits.ONLINE_WINDOW)
    elif show == "signed_in":
        qs = qs.exclude(user=None)
    elif show == "email":
        qs = qs.filter(Q(user__isnull=False, user__email__gt="") | Q(browser_email__gt="") | Q(leads__email__gt="")).distinct()
    data = paginate(request, qs, s.VisitorSerializer).data
    if request.query_params.get("summary", "1") != "0":
        data.update(visits.admin_summary())
    return Response(data)


@api_view(["GET"])
@permission_classes([feature("logs")])
def logs(request):
    """Everything that happened: signed-in players and staff, visitors without an account, and the system."""
    qs = m.ActivityLog.objects.all()
    p = request.query_params
    if p.get("category"):
        qs = qs.filter(category=p["category"])
    if p.get("level"):
        qs = qs.filter(level=p["level"])
    who = p.get("who")
    if who == "staff":
        qs = qs.filter(actor__role__in=["admin", "super_admin"])
    elif who == "players":
        qs = qs.filter(actor__role="user")
    elif who == "visitors":
        qs = qs.filter(actor=None).exclude(actor_label="System")
    elif who == "system":
        qs = qs.filter(actor=None, actor_label="System")
    if p.get("actor"):
        qs = qs.filter(actor_id=p["actor"])
    if p.get("visitor"):
        qs = qs.filter(meta__visitor_id=p["visitor"])
    if p.get("from"):
        qs = qs.filter(created_at__date__gte=parse_date(p["from"], "from"))
    if p.get("to"):
        qs = qs.filter(created_at__date__lte=parse_date(p["to"], "to"))
    if p.get("q"):
        q = p["q"]
        qs = qs.filter(Q(action__icontains=q) | Q(target__icontains=q) | Q(actor_label__icontains=q) | Q(ip__icontains=q))
    data = paginate(request, qs, s.ActivityLogSerializer, 100).data
    data["categories"] = list(m.ActivityLog.objects.values_list("category", flat=True).distinct().order_by("category"))
    return Response(data)


# ───────────────────────── finance ─────────────────────────
class FinanceViewSet(viewsets.ModelViewSet):
    serializer_class = s.FinanceSerializer
    permission_classes = [feature("finance")]
    lookup_field = "uid"
    lookup_value_regex = "[0-9a-f-]{36}"

    def get_queryset(self):
        qs = m.FinanceEntry.objects.select_related("created_by", "updated_by")
        p = self.request.query_params
        if p.get("from"):
            qs = qs.filter(date__gte=parse_date(p["from"], "from"))
        if p.get("to"):
            qs = qs.filter(date__lte=parse_date(p["to"], "to"))
        if p.get("kind") in ("income", "expense"):
            qs = qs.filter(kind=p["kind"])
        return qs

    @action(detail=False, methods=["get"])
    def categories(self, request):
        """Every category used so far, per kind, most used first (for the type-or-pick category field)."""
        rows = (m.FinanceEntry.objects.exclude(category="").values("kind", "category")
                .annotate(n=Count("id")).order_by("kind", "-n", "category"))
        out = {"income": [], "expense": []}
        for r in rows:
            out.setdefault(r["kind"], []).append(r["category"])
        return Response(out)

    def perform_create(self, serializer):
        e = serializer.save(created_by=self.request.user, updated_by=self.request.user)
        log(self.request, "finance_entry_added", "finance", e.title, kind=e.kind, amount=str(e.amount))

    def perform_update(self, serializer):
        before = audit_snapshot(serializer.instance, serializer.validated_data)
        e = serializer.save(updated_by=self.request.user)
        log(self.request, "finance_entry_updated", "finance", e.title, changes=audit_diff(before, e))

    def perform_destroy(self, instance):
        log(self.request, "finance_entry_deleted", "finance", instance.title, amount=str(instance.amount), level="warning")
        instance.delete()


@api_view(["GET"])
@permission_classes([feature("finance")])
def finance_summary(request):
    today = timezone.localdate()
    start = parse_date(request.query_params.get("from"), "from") or today.replace(day=1)
    end = parse_date(request.query_params.get("to"), "to") or today
    paid = m.Booking.objects.filter(payment_status="paid", start_at__date__gte=start, start_at__date__lte=end)
    entries = m.FinanceEntry.objects.filter(date__gte=start, date__lte=end)
    booking_rev = paid.aggregate(t=PAID_SUM)["t"] or Decimal(0)
    other_income = entries.filter(kind="income").aggregate(t=Sum("amount"))["t"] or Decimal(0)
    expenses = entries.filter(kind="expense").aggregate(t=Sum("amount"))["t"] or Decimal(0)
    unpaid = m.Booking.objects.filter(payment_status="unpaid", status__in=["approved", "checked_in", "completed"],
                                      start_at__date__gte=start, start_at__date__lte=end).aggregate(t=Sum("total"))["t"] or 0
    # monthly series for the last 12 months
    since = (today.replace(day=1) - timedelta(days=330)).replace(day=1)
    series = {}
    for row in m.Booking.objects.filter(payment_status="paid", start_at__date__gte=since).annotate(mo=TruncMonth("start_at")).values("mo").annotate(t=PAID_SUM):
        series.setdefault(row["mo"].strftime("%Y-%m"), {"bookings": 0, "income": 0, "expense": 0})["bookings"] = float(row["t"])
    for row in m.FinanceEntry.objects.filter(date__gte=since).annotate(mo=TruncMonth("date")).values("mo", "kind").annotate(t=Sum("amount")):
        series.setdefault(row["mo"].strftime("%Y-%m"), {"bookings": 0, "income": 0, "expense": 0})[row["kind"]] = float(row["t"])
    by_category = list(entries.values("kind", "category").annotate(total=Sum("amount")).order_by("-total"))
    revenue = booking_rev + other_income
    return Response({
        "from": start, "to": end, "booking_revenue": booking_rev, "other_income": other_income, "revenue": revenue,
        "expenses": expenses, "profit": revenue - expenses, "unpaid_due": unpaid,
        "margin": round(float((revenue - expenses) / revenue * 100), 1) if revenue else 0,
        "monthly": [{"month": k, **v, "profit": v["bookings"] + v["income"] - v["expense"]} for k, v in sorted(series.items())],
        "by_category": by_category,
    })


# ───────────────────────── dashboard ─────────────────────────
def _daily(qs, field, start, days, agg=None, key="n"):
    """[{date, <key>}] for `days` days from `start`, counting (or summing `agg`) rows of qs by the date of `field`."""
    rows = qs.filter(**{f"{field}__date__gte": start}).annotate(d=TruncDate(field)).values("d").annotate(v=agg or Count("id"))
    by_day = {r["d"]: r["v"] for r in rows}
    return [{"date": (start + timedelta(days=i)).isoformat(), key: float(by_day.get(start + timedelta(days=i)) or 0) if agg else
             by_day.get(start + timedelta(days=i), 0)} for i in range(days)]


@api_view(["GET"])
@permission_classes([feature("dashboard")])
def dashboard(request):
    """Business overview. Sections that belong to another admin section (revenue, visitors, leads, loyalty, feedback,
    messages, activity logs, crash reports) are only included for staff who can open that section."""
    can = request.user.has_feature
    now = timezone.now()
    today = timezone.localdate()
    B = m.Booking.objects
    active = ["pending", "approved", "checked_in", "completed"]
    d30 = today - timedelta(days=29)
    since7 = now - timedelta(days=7)
    since30 = now - timedelta(days=30)
    per_day = {r["d"]: r for r in B.filter(start_at__date__gte=d30, status__in=active).annotate(d=TruncDate("start_at"))
               .values("d").annotate(n=Count("id"), rev=Sum("total"))}
    trend = [{"date": (d30 + timedelta(days=i)).isoformat(), "bookings": per_day.get(d30 + timedelta(days=i), {}).get("n", 0),
              **({"revenue": float(per_day.get(d30 + timedelta(days=i), {}).get("rev") or 0)} if can("finance") else {})} for i in range(30)]
    today_qs = B.filter(start_at__date=today, status__in=active)
    screens = m.Screen.objects.filter(status="active").count()
    from hub.services import visits
    from hub.services.booking import opening_hours

    oh, ch = opening_hours()
    open_hours = ch - oh
    booked_hours = sum(b.hours for b in today_qs.exclude(screen=None))
    month_start = today.replace(day=1)
    kpis = {
        "today_bookings": today_qs.count(),
        "pending": B.filter(status="pending").count(),
        "checked_in_today": B.filter(checked_in_at__date=today).count(),
        "month_bookings": B.filter(start_at__date__gte=month_start, status__in=active).count(),
        "occupancy_today": round(booked_hours / (screens * open_hours) * 100, 1) if screens and open_hours else 0,
        "active_screens": screens,
        "games": m.Game.objects.filter(status="active").count(),
        "upcoming_events": m.Event.objects.filter(status="active", date__gte=today).count(),
    }
    made = B.all()
    data = {
        "generated_at": now,
        "kpis": kpis,
        "trend": trend,
        "by_kind": list(B.filter(start_at__date__gte=d30, status__in=active).values("kind").annotate(n=Count("id"))),
        "by_status": list(B.filter(start_at__date__gte=d30).values("status").annotate(n=Count("id"))),
        "top_games": list(B.filter(kind="game", status__in=active).values("game__title").annotate(n=Count("id")).order_by("-n")[:6]),
        "peak_hours": list(B.filter(start_at__date__gte=d30, status__in=active).annotate(h=ExtractHour("start_at")).values("h").annotate(n=Count("id")).order_by("h")),
        # Bookings made (by the day they were made, any status): today, last 7 days and the 7 days before.
        "bookings": {
            "made_today": made.filter(created_at__date=today).count(),
            "made_7d": made.filter(created_at__gte=since7).count(),
            "made_prev_7d": made.filter(created_at__gte=since7 - timedelta(days=7), created_at__lt=since7).count(),
            "by_status_7d": list(made.filter(created_at__gte=since7).values("status").annotate(n=Count("id")).order_by("-n")),
            "by_kind_7d": list(made.filter(created_at__gte=since7).values("kind").annotate(n=Count("id")).order_by("-n")),
        },
    }
    if can("bookings"):
        data["upcoming"] = s.BookingSerializer(_bookings_qs().filter(start_at__gte=now, status__in=["pending", "approved"]).order_by("start_at")[:8], many=True).data
    if can("finance"):
        paid = B.filter(payment_status="paid")
        kpis["month_revenue"] = paid.filter(start_at__date__gte=month_start).aggregate(t=PAID_SUM)["t"] or 0
        data["revenue"] = {
            "today": paid.filter(start_at__date=today).aggregate(t=PAID_SUM)["t"] or 0,
            "d7": paid.filter(start_at__date__gte=today - timedelta(days=6), start_at__date__lte=today).aggregate(t=PAID_SUM)["t"] or 0,
            "d30": paid.filter(start_at__date__gte=d30, start_at__date__lte=today).aggregate(t=PAID_SUM)["t"] or 0,
            "month": kpis["month_revenue"],
            "unpaid_due": B.filter(payment_status="unpaid", status__in=["approved", "checked_in", "completed"],
                                   start_at__date__lte=today).aggregate(t=Sum("total"))["t"] or 0,
            "daily": _daily(paid, "start_at", d30, 30, agg=PAID_SUM, key="revenue"),
        }
    if can("users"):
        players = m.User.objects.filter(role="user")
        kpis["customers"] = players.count()
        kpis["new_customers_7d"] = players.filter(created_at__gte=since7).count()
        data["signups"] = {
            "today": players.filter(created_at__date=today).count(), "d7": kpis["new_customers_7d"],
            "d30": players.filter(created_at__gte=since30).count(), "total": kpis["customers"],
            "google_30d": players.filter(created_at__gte=since30, login_provider="google").count(),
            "daily": _daily(players, "created_at", d30, 30),
        }
    if can("visitors"):
        from hub.services import viewcounts

        vq = m.Visitor.objects
        t = m.VisitStat.objects.filter(date=today).first()
        kpis["visitors_7d"] = vq.filter(updated_at__gte=since7).count()
        data["traffic"] = {
            "online_now": vq.filter(updated_at__gte=now - visits.ONLINE_WINDOW).count(),
            "online_window_minutes": int(visits.ONLINE_WINDOW.total_seconds() // 60),
            "visitors_today": t.visitors if t else 0, "new_today": t.new_visitors if t else 0,
            "visitors_7d": kpis["visitors_7d"],
        }
        data["views"] = viewcounts.summary(days=30, limit=6)
        data["devices"] = list(vq.values("device_type").annotate(n=Count("id")).order_by("-n"))
    if can("leads"):
        L = m.GuestLead.objects
        l30 = L.filter(created_at__gte=since30)
        confirmed = l30.filter(status="confirmed").count()
        total30 = l30.count()
        kpis["leads_7d"] = L.filter(created_at__gte=since7).count()
        data["leads"] = {
            "d7": kpis["leads_7d"], "d30": total30, "waiting": L.filter(status="pending").count(),
            "confirmed_30d": confirmed, "rejected_30d": l30.filter(status="rejected").count(),
            "conversion_30d": round(confirmed / total30 * 100, 1) if total30 else 0,
            "daily": _daily(L, "created_at", today - timedelta(days=13), 14),
        }
    if can("loyalty"):
        T = m.LoyaltyTransaction.objects

        def pts(qs):
            return {"issued": qs.filter(points__gt=0).aggregate(t=Sum("points"))["t"] or 0,
                    "redeemed": -(qs.filter(points__lt=0).aggregate(t=Sum("points"))["t"] or 0)}
        data["loyalty"] = {"d7": pts(T.filter(created_at__gte=since7)), "d30": pts(T.filter(created_at__gte=since30)),
                           "outstanding": m.User.objects.filter(role="user").aggregate(t=Sum("loyalty_points"))["t"] or 0}
    if can("feedback"):
        from django.db.models import Avg

        F = m.Feedback.objects.exclude(rating=None)
        f30 = F.filter(created_at__gte=since30)
        avg30 = f30.aggregate(a=Avg("rating"))["a"]
        avg_all = F.aggregate(a=Avg("rating"))["a"]
        data["feedback"] = {
            "avg_30d": round(avg30, 2) if avg30 else None, "count_30d": f30.count(),
            "avg_all": round(avg_all, 2) if avg_all else None, "count_all": F.count(),
            "new": m.Feedback.objects.filter(status="new").count(),
            "distribution": [{"rating": r, "n": f30.filter(rating=r).count()} for r in range(5, 0, -1)],
        }
    if can("notify"):
        E = m.EmailLog.objects
        e7 = E.filter(created_at__gte=since7)
        n7 = m.Notification.objects.filter(created_at__gte=since7)
        n7_count = n7.count()
        data["messages"] = {
            "emails_today": E.filter(created_at__date=today, status="sent").count(),
            "emails_7d": e7.filter(status="sent").count(), "emails_failed_7d": e7.filter(status__in=["failed", "blocked"]).count(),
            "notifications_7d": n7_count,
            "notifications_read_7d": round(n7.exclude(read_at=None).count() / n7_count * 100, 1) if n7_count else 0,
            "broadcasts_30d": m.Broadcast.objects.filter(created_at__gte=since30).count(),
            "daily": _daily(E.filter(status="sent"), "created_at", today - timedelta(days=13), 14),
        }
    if can("logs"):
        data["recent_activity"] = s.ActivityLogSerializer(m.ActivityLog.objects.all()[:15], many=True).data
    if can("vitals") or can("logs"):
        day_ago = now - timedelta(hours=24)
        errors = {"log_errors_24h": m.ActivityLog.objects.filter(level="error", created_at__gte=day_ago).count(),
                  "log_warnings_24h": m.ActivityLog.objects.filter(level="warning", created_at__gte=day_ago).count()}
        if can("vitals"):
            C = m.ErrorReport.objects
            errors.update({
                "server_24h": C.filter(source="server", last_seen_at__gte=day_ago).count(),
                "browser_24h": C.filter(source="browser", last_seen_at__gte=day_ago).count(),
                "open": C.filter(resolved=False).count(),
                "latest": s.ErrorReportSerializer(C.filter(resolved=False).select_related("user")[:4], many=True).data,
            })
        data["errors"] = errors
    return Response(data)


# ───────────────────────── vitals ─────────────────────────
@api_view(["GET"])
@permission_classes([feature("vitals")])
def vitals(request):
    from hub.views.health import readiness

    _, ready = readiness(include_workers=True)
    labels = {"database": "Database", "cache": "Cache / rate-limit store", "task_queue": "Celery broker (Redis)", "workers": "Celery workers"}
    checks = [
        {"name": labels[k], "status": ("ok" if v["ms"] < 300 else "warn") if v["status"] == "ok" else ("down" if k == "database" else "warn"),
         "detail": f"{v['detail']} · {v['ms']} ms"}
        for k, v in ready.items()
    ]
    db_ms = ready["database"]["ms"] if ready["database"]["status"] == "ok" else None

    email_ok = "smtp" in settings.EMAIL_BACKEND and bool(settings.EMAIL_HOST)
    checks.append({"name": "Email (SMTP)", "status": "ok" if email_ok else "warn",
                   "detail": f"SMTP via {settings.EMAIL_HOST.split('.', 1)[-1]}" if email_ok else "Console backend — emails are not delivered"})
    checks.append({"name": "Google sign-in", "status": "ok" if settings.GOOGLE_CLIENT_ID else "warn",
                   "detail": "Configured" if settings.GOOGLE_CLIENT_ID else "GOOGLE_CLIENT_ID missing"})
    checks.append({"name": "Backup passphrase", "status": "ok" if settings.BACKUP_PASSPHRASE else "warn",
                   "detail": "Set" if settings.BACKUP_PASSPHRASE else "Using SECRET_KEY fallback — set BACKUP_PASSPHRASE"})
    checks.append({"name": "File encryption key", "status": "ok" if settings.FILE_ENCRYPTION_KEY else "warn",
                   "detail": "Set" if settings.FILE_ENCRYPTION_KEY else "Using SECRET_KEY fallback — set FILE_ENCRYPTION_KEY"})
    last_monthly = m.BackupRecord.objects.filter(kind="monthly").first()
    checks.append({"name": "Monthly backup", "status": "ok" if last_monthly and last_monthly.status == "ok" else "warn",
                   "detail": f"{last_monthly.period} · {last_monthly.status}" if last_monthly else "Not run yet"})
    checks.append({"name": "Debug mode", "status": "warn" if settings.DEBUG else "ok", "detail": "ON (dev only)" if settings.DEBUG else "Off"})

    disk = shutil.disk_usage(settings.BASE_DIR)
    db_size = None
    if connection.vendor == "sqlite":
        try:
            db_size = settings.DATABASES["default"]["NAME"].stat().st_size
        except Exception:
            pass
    cutoff = time.time() - 300
    recent = [r for r in middleware.RECENT if r[0] >= cutoff]
    durations = sorted(r[1] for r in recent)

    def pct(p):
        return round(durations[min(len(durations) - 1, int(len(durations) * p))], 1) if durations else 0

    errors = [r for r in recent if r[2] >= 500]
    from hub.services import sysinfo

    workers = None
    if "workers" in ready:
        w = ready["workers"]
        workers = int(str(w["detail"]).split()[0]) if w["status"] == "ok" and str(w["detail"]).split()[0].isdigit() else 0
    day_ago = timezone.now() - timedelta(hours=24)
    crash_qs = m.ErrorReport.objects
    return Response({
        "checks": checks,
        "system": sysinfo.snapshot(workers),
        "crashes": {
            "open": crash_qs.filter(resolved=False).count(),
            "server_24h": crash_qs.filter(source="server", last_seen_at__gte=day_ago).count(),
            "browser_24h": crash_qs.filter(source="browser", last_seen_at__gte=day_ago).count(),
        },
        "server": {
            "uptime_seconds": int(time.time() - middleware.STARTED_AT), "python": platform.python_version(),
            "django": django.get_version(), "os": f"{platform.system()} {platform.release()}", "debug": settings.DEBUG,
            "time": timezone.localtime().isoformat(), "timezone": settings.TIME_ZONE,
        },
        "requests": {
            "last_5_min": len(recent), "p50_ms": pct(0.5), "p95_ms": pct(0.95), "errors_5xx": len(errors),
            "client_errors": len([r for r in recent if 400 <= r[2] < 500]),
            "series": [{"t": int(r[0]), "ms": round(r[1], 1), "status": r[2]} for r in list(middleware.RECENT)[-60:]],
        },
        "storage": {"disk_total": disk.total, "disk_free": disk.free, "db_bytes": db_size,
                    "files": m.StoredFile.objects.count(),
                    "files_bytes": m.StoredFile.objects.aggregate(t=Sum("size"))["t"] or 0},
        "counts": {"users": m.User.objects.count(), "bookings": m.Booking.objects.count(),
                   "logs": m.ActivityLog.objects.count(), "visitors": m.Visitor.objects.count()},
        "warnings_24h": m.ActivityLog.objects.filter(level__in=["warning", "error"], created_at__gte=timezone.now() - timedelta(hours=24)).count(),
        "db_ms": round(db_ms, 1) if db_ms is not None else None,
    })


# ───────────────────────── crash reports (Vitals) ─────────────────────────
@api_view(["GET"])
@permission_classes([feature("vitals")])
def error_reports(request):
    """Crash reports, newest first. Filters: source (server|browser), status (open|resolved|all), q (text)."""
    qs = m.ErrorReport.objects.select_related("user", "resolved_by")
    p = request.query_params
    if p.get("source") in ("server", "browser"):
        qs = qs.filter(source=p["source"])
    status = p.get("status", "open")
    if status == "open":
        qs = qs.filter(resolved=False)
    elif status == "resolved":
        qs = qs.filter(resolved=True)
    if p.get("q"):
        q = p["q"]
        qs = qs.filter(Q(message__icontains=q) | Q(exc_type__icontains=q) | Q(path__icontains=q))
    data = paginate(request, qs, s.ErrorReportSerializer).data
    all_qs = m.ErrorReport.objects
    data["counts"] = {
        "open": all_qs.filter(resolved=False).count(), "resolved": all_qs.filter(resolved=True).count(),
        "server_open": all_qs.filter(resolved=False, source="server").count(),
        "browser_open": all_qs.filter(resolved=False, source="browser").count(),
        "last_24h": all_qs.filter(last_seen_at__gte=timezone.now() - timedelta(hours=24)).count(),
    }
    return Response(data)


@api_view(["GET", "POST"])
@permission_classes([feature("vitals")])
def error_report_detail(request, pk):
    """GET: one crash with its traceback. POST {"resolved": true|false}: mark it resolved (or open it again)."""
    r = get_object_or_404(m.ErrorReport.objects.select_related("user", "resolved_by"), pk=pk)
    if request.method == "POST":
        resolved = request.data.get("resolved", True)
        resolved = resolved if isinstance(resolved, bool) else str(resolved).lower() in ("1", "true", "yes")
        r.resolved = resolved
        r.resolved_at = timezone.now() if resolved else None
        r.resolved_by = request.user if resolved else None
        r.save(update_fields=["resolved", "resolved_at", "resolved_by"])
        log(request, "crash_resolved" if resolved else "crash_reopened", "vitals", f"{r.exc_type}: {r.message}"[:200],
            source=r.source, report=r.pk)
    return Response(s.ErrorReportDetailSerializer(r).data)


# ───────────────────────── view counts ─────────────────────────
@api_view(["GET"])
@permission_classes([feature("visitors")])
def view_counts(request):
    """Daily page views per path and opens per game / event: totals, 7/30-day trend and the top lists."""
    from hub.services import viewcounts

    try:
        days = min(max(int(request.query_params.get("days", 30)), 7), 365)
    except ValueError:
        days = 30
    return Response(viewcounts.summary(days=days, limit=10))


# ───────────────────────── backups ─────────────────────────
@api_view(["GET", "POST"])
@permission_classes([feature("backups")])
def backups(request):
    if request.method == "GET":
        return Response({
            "records": s.BackupRecordSerializer(m.BackupRecord.objects.select_related("created_by")[:50], many=True).data,
            "passphrase_set": bool(settings.BACKUP_PASSPHRASE),
        })
    scope = request.data.get("scope", "full")
    start = end = None
    if scope == "range":
        start, end = parse_date(request.data.get("from"), "from"), parse_date(request.data.get("to"), "to")
        if not start or not end or start > end:
            raise ValidationError({"from": "Choose a valid date range."})
    name, blob, manifest = build_backup(start, end)
    stored = save_local_copy(name, blob, request.user)
    m.BackupRecord.objects.create(kind="manual", period=f"{start}→{end}" if start else "full", file_name=name, file=stored,
                                  size=len(blob), created_by=request.user, detail=str(manifest["counts"])[:1000])
    log(request, "backup_downloaded", "backup", name, scope=scope, size=len(blob), level="warning")
    resp = HttpResponse(blob, content_type="application/octet-stream")
    resp["Content-Disposition"] = f'attachment; filename="{name}"'
    resp["Access-Control-Expose-Headers"] = "Content-Disposition"
    return resp


@api_view(["POST"])
@permission_classes([IsSuperAdmin])
@parser_classes([MultiPartParser])
def restore(request):
    f = request.FILES.get("file")
    if not f:
        raise ValidationError({"file": "Choose a .dqdbak file."})
    if request.data.get("confirm") != "RESTORE":
        raise ValidationError({"confirm": "Type RESTORE to confirm."})
    blob = f.read()  # kept in memory only — the uploaded file is never written to disk or the database
    # Safety net: snapshot current data first (our own backup, stored encrypted in the database).
    safety_name, safety_blob, _ = build_backup()
    safety = save_local_copy("pre-restore-" + safety_name, safety_blob, request.user)
    m.BackupRecord.objects.create(kind="safety", period="before restore", file_name="pre-restore-" + safety_name, file=safety,
                                  size=len(safety_blob), created_by=request.user, detail="Automatic snapshot taken before a restore")
    actor_label = str(request.user)
    try:
        manifest, restored = restore_backup(blob)
    except BackupError as exc:
        raise ValidationError({"file": str(exc)})
    finally:
        del blob
    m.BackupRecord.objects.create(kind="restore", period=manifest.get("scope", ""), file_name=f.name[:200], size=f.size,
                                  detail=f"{restored} records restored by {actor_label}. Safety copy: pre-restore-{safety_name}")
    log(request, "backup_restored", "backup", f.name, scope=manifest.get("scope"), records=restored, level="warning",
        actor=m.User.objects.filter(pk=request.user.pk).first())
    return Response({"ok": True, "restored": restored, "manifest": manifest, "safety_copy": "pre-restore-" + safety_name})


@api_view(["POST"])
@permission_classes([IsSuperAdmin])
def run_monthly(request):
    from hub.services.scheduler import run_monthly_backup

    rec = run_monthly_backup(force=True)
    log(request, "monthly_backup_triggered", "backup", rec.file_name if rec else "")
    return Response(s.BackupRecordSerializer(rec).data if rec else {"detail": "Already running"})


# ───────────────────────── site settings (super admin) ─────────────────────────
@api_view(["GET", "PATCH"])
@permission_classes([feature("settings")])
def site_settings(request):
    from hub.services import seasons, timings

    st = m.SiteSetting.get()
    if request.method == "PATCH":
        d = normalized_data(request)
        for key in ("open_hour", "close_hour"):
            if key in d:
                try:
                    v = int(d[key])
                except (TypeError, ValueError):
                    raise ValidationError({key: "Choose an hour."})
                if not 0 <= v <= 23:
                    raise ValidationError({key: "Hours run from 0 to 23."})
                setattr(st, key, v)
        if st.open_hour == st.close_hour:
            raise ValidationError({"close_hour": "Opening and closing hour can't be the same."})
        if "slot_minutes" in d:
            try:
                st.slot_minutes = m.SiteSetting.SlotGap(int(d["slot_minutes"]))
            except (TypeError, ValueError):
                raise ValidationError({"slot_minutes": "Choose how often a booking can start."})
        if "custom_times" in d:
            st.custom_times = timings.clean_times(d["custom_times"], st)
        if "any_time" in d:
            st.any_time = str(d["any_time"]).lower() in ("true", "1")
        if not st.slot_minutes and not st.custom_times:
            raise ValidationError({"slot_minutes": "Add at least one of your own times first, or customers would have none to pick."})
        if "loyalty_claim_min" in d:
            try:
                st.loyalty_claim_min = max(1, int(d["loyalty_claim_min"]))
            except (TypeError, ValueError):
                raise ValidationError({"loyalty_claim_min": "Enter a whole number."})
        if "loyalty_point_value" in d:
            try:
                st.loyalty_point_value = max(Decimal("0"), Decimal(str(d["loyalty_point_value"])))
            except ArithmeticError:
                raise ValidationError({"loyalty_point_value": "Enter an amount, e.g. 1 or 0.5."})
        if "google_review_url" in d:
            url = (d["google_review_url"] or "").strip()
            if url and not url.startswith("https://"):
                raise ValidationError({"google_review_url": "Paste the full https:// link."})
            st.google_review_url = url
        season_keys = {"season_mode", "manual_season", "season_dates", "disabled_seasons", "annual_function_date", "birthday_wishes"}
        if season_keys & set(d) and not request.user.is_super_admin:
            raise ValidationError({"detail": "Only the super admin can change season mode and birthday wishes."})
        if "season_mode" in d:
            if d["season_mode"] not in dict(m.SiteSetting.SeasonMode.choices):
                raise ValidationError({"season_mode": "Unknown mode."})
            st.season_mode = d["season_mode"]
        if "manual_season" in d:
            if d["manual_season"] and d["manual_season"] not in seasons.SEASONS:
                raise ValidationError({"manual_season": "Unknown season."})
            st.manual_season = d["manual_season"] or ""
        if "season_dates" in d:
            clean, before = {}, st.season_dates or {}
            for k, v in (d["season_dates"] or {}).items():
                if not v:
                    continue  # cleared
                problem = seasons.override_problem(k, v, st)
                if problem and before.get(k) != v:  # the date the admin just entered: say what's wrong
                    raise ValidationError({"season_dates": problem})
                if not problem:  # stray old values (fixed festivals, months off) are quietly dropped
                    clean[k] = v
            st.season_dates = clean
        if "disabled_seasons" in d:
            st.disabled_seasons = [k for k in d["disabled_seasons"] or [] if k in seasons.SEASONS]
        if "annual_function_date" in d:
            st.annual_function_date = parse_date(d["annual_function_date"], "annual_function_date")
        if "birthday_wishes" in d:
            st.birthday_wishes = bool(d["birthday_wishes"])
        if "closed_today" in d:
            st.closed_on = timezone.localdate() if str(d["closed_today"]).lower() in ("true", "1") else None
            log(request, "closed_today" if st.closed_on else "reopened_today", "settings", "site", level="warning")
        if "closed_note" in d:
            st.closed_note = str(d["closed_note"] or "").strip()[:160]
        if "show_stats" in d:
            st.show_stats = str(d["show_stats"]).lower() in ("true", "1")
        for key in ("stats_base_visitors", "stats_base_bookings", "stats_base_customers"):
            if key in d:
                try:
                    setattr(st, key, max(0, int(d[key] or 0)))
                except (TypeError, ValueError):
                    raise ValidationError({key: "Enter a whole number (0 or more)."})
        st.updated_by = request.user
        st.save()
        log(request, "site_settings_updated", "settings", "site", fields=list(d.keys()), level="warning")
        from hub.services import visits

        visits.forget_stats()
        if {"closed_today", "open_hour", "close_hour"} & set(d):
            from hub.services import live

            transaction.on_commit(lambda: live.broadcast("cafe.status_changed"))
    return Response({
        "open_hour": st.open_hour, "close_hour": st.close_hour, "is_super_admin": request.user.is_super_admin,
        "slot_minutes": st.slot_minutes, "custom_times": st.custom_times, "any_time": st.any_time,
        "loyalty_claim_min": st.loyalty_claim_min, "loyalty_point_value": st.loyalty_point_value,
        "google_review_url": st.google_review_url,
        "show_stats": st.show_stats, "stats_base_visitors": st.stats_base_visitors, "stats_base_bookings": st.stats_base_bookings,
        "stats_base_customers": st.stats_base_customers,
        "closed_today": st.closed_on == timezone.localdate(), "closed_note": st.closed_note,
        "season_mode": st.season_mode, "manual_season": st.manual_season, "season_dates": seasons.valid_overrides(st),
        "disabled_seasons": st.disabled_seasons, "annual_function_date": st.annual_function_date,
        "birthday_wishes": st.birthday_wishes, "current_season": seasons.current(st), "calendar": seasons.calendar(st),
        "festival_check": st.festival_check, "festival_api_configured": bool(settings.CALENDARIFIC_API_KEY),
        "seasons": [{"key": k, **v, "fixed": k in seasons.FIXED} for k, v in seasons.SEASONS.items()], "lead_days": seasons.LEAD_DAYS,
        "staff_birthdays": [
            {"name": u.full_name, "role": u.role, "dob": u.dob}
            for u in m.User.objects.filter(role__in=["admin", "super_admin"], status="active").exclude(dob=None).order_by("dob__month", "dob__day")
        ],
    })


# ───────────────────────── WhatsApp bookings (guest leads) ─────────────────────────
@api_view(["POST"])
@permission_classes([feature("leads")])
def lead_confirm(request, pk):
    """Convert a WhatsApp request into a real booking once it's agreed in the chat (pre-filled from the lead)."""
    lead = get_object_or_404(m.GuestLead.objects.select_related("user"), uid=pk)
    if lead.status == "confirmed":
        raise ValidationError({"detail": "Already converted to a booking."})
    d = request.data
    item = get_item(lead.kind, lead.item_id, include_suspended=True)
    try:
        hours = float(d.get("hours") or lead.hours or 1)
    except (TypeError, ValueError):
        raise ValidationError({"hours": "Enter the number of hours, e.g. 2 or 1.5."})
    try:
        players = max(1, int(d.get("players") or lead.players or 1))
    except (TypeError, ValueError):
        raise ValidationError({"players": "Enter the number of people, e.g. 4."})
    day = parse_date(d.get("date"), "date") or lead.date
    time_str = (d.get("time") or lead.time or "")[:5]
    try:
        start = datetime.strptime(time_str, "%H:%M").time() if lead.kind != "event" else None
    except ValueError:
        raise ValidationError({"time": "Enter the start time as HH:MM."})
    email = (d.get("email") or lead.email or lead.browser_email or "").strip()[:254]
    phone = normalize_phone(d.get("phone") or lead.phone)
    name = (d.get("name") or lead.name or "").strip()[:120]
    guest = {"name": name or "WhatsApp guest", "phone": phone, "email": email}
    # Signed-in requests go straight to that account; otherwise match a registered player by mobile or email.
    user = lead.user if lead.user_id and lead.user.role == "user" and lead.user.status == "active" else points.match_user(phone, email)
    b = create_booking(kind=lead.kind, item=item, day=day, start=start, hours=hours, players=players,
                       player_list=[{"name": user.full_name if user else guest["name"]}], user=user,
                       guest={} if user else guest, source="whatsapp", created_by=request.user,
                       notes=f"From WhatsApp request L{lead.id}", staff=True, screen_id=d.get("screen_id") or None)
    b.status, b.approved_by, b.approved_at = m.Booking.Status.APPROVED, request.user, timezone.now()
    b.updated_by = request.user
    b.save(update_fields=["status", "approved_by", "approved_at", "updated_by"])
    notify.booking_approved(b)
    before = lead.stage
    lead.status, lead.booking, lead.handled_by, lead.contacted = "confirmed", b, request.user, True
    if name and not lead.name:
        lead.name = name
    lead.save(update_fields=["status", "booking", "handled_by", "contacted", "name", "updated_at"])
    log(request, "whatsapp_booking_confirmed", "booking", b.code, lead=str(lead.uid), customer=b.customer_name)
    log(request, "lead_status_changed", "lead", f"L{lead.id}", lead=str(lead.uid), before=before, after="converted", booking=b.code)
    return Response({"lead": s.GuestLeadSerializer(lead).data, "booking": s.BookingSerializer(b).data}, status=201)


@api_view(["POST"])
@permission_classes([feature("leads")])
def lead_reject(request, pk):
    """Mark as lost (not going ahead)."""
    lead = get_object_or_404(m.GuestLead, uid=pk)
    _set_lead_stage(request, lead, "lost")
    return Response(s.GuestLeadSerializer(lead).data)


# ───────────────────────── feedback inbox ─────────────────────────
@api_view(["GET"])
@permission_classes([feature("feedback")])
def feedback_list(request):
    qs = m.Feedback.objects.select_related("user")
    if request.query_params.get("status"):
        qs = qs.filter(status=request.query_params["status"])
    data = paginate(request, qs, s.FeedbackSerializer).data
    agg = m.Feedback.objects.exclude(rating=None)
    data["average"] = round(sum(agg.values_list("rating", flat=True)) / agg.count(), 2) if agg.exists() else None
    data["unread"] = m.Feedback.objects.filter(status="new").count()
    return Response(data)


@api_view(["PATCH"])
@permission_classes([feature("feedback")])
def feedback_update(request, pk):
    fb = get_object_or_404(m.Feedback, uid=pk)
    if request.data.get("status") in dict(m.Feedback.Status.choices):
        fb.status = request.data["status"]
    if "admin_note" in request.data:
        fb.admin_note = str(request.data["admin_note"])[:500]
    if "published" in request.data:
        fb.published = str(request.data["published"]).lower() in ("true", "1")
        if fb.published and not (fb.message or "").strip():
            raise ValidationError({"published": "Only reviews with a written message can be shown on the website."})
    fb.save()
    log(request, "feedback_updated", "feedback", str(fb.uid), status=fb.status)
    return Response(s.FeedbackSerializer(fb).data)


# ───────────────────────── birthdays ─────────────────────────
def _birthday_row(u, today, st):
    from hub.services import birthday_offer

    nxt = birthday_offer.next_birthday(u.dob, today)
    last = birthday_offer.birthday_in(today.year, u.dob)
    if last > today:
        last = birthday_offer.birthday_in(today.year - 1, u.dob)
    recent = (today - last).days
    used = birthday_offer._used(u, birthday_offer.nearest_birthday(u.dob, today)) if u.role == "user" else False
    return {
        "id": str(u.id), "name": u.full_name, "first_name": u.first_name, "role": u.role, "email": u.email,
        "phone": u.phone, "dob": u.dob, "next": nxt, "days_to_go": (nxt - today).days, "days_since": recent,
        "turning": nxt.year - u.dob.year, "loyalty_points": u.loyalty_points, "treat_used": used,
        "avatar_url": s.file_url(u.avatar_id), "avatar_preset": u.avatar_preset,
    }


@api_view(["GET", "PATCH"])
@permission_classes([feature("birthdays")])
def birthdays(request):
    """Birthday tracker: today, the next 60 days, the last week, plus the player birthday-treat settings."""
    st = m.SiteSetting.get()
    if request.method == "PATCH":
        d = request.data
        for key, lo, hi in (("birthday_discount_percent", 0, 90), ("birthday_discount_window", 0, 30)):
            if key in d:
                try:
                    v = int(d[key])
                except (TypeError, ValueError):
                    raise ValidationError({key: "Enter a whole number."})
                if not lo <= v <= hi:
                    raise ValidationError({key: f"Choose a value from {lo} to {hi}."})
                setattr(st, key, v)
        st.save(update_fields=["birthday_discount_percent", "birthday_discount_window"])
        log(request, "birthday_treat_updated", "settings", "birthdays", percent=st.birthday_discount_percent,
            window=st.birthday_discount_window)
    today = timezone.localdate()
    people = m.User.objects.filter(status="active").exclude(dob=None)
    audience = request.query_params.get("audience")
    if audience in ("user", "staff"):
        people = people.filter(role="user") if audience == "user" else people.exclude(role="user")
    rows = [_birthday_row(u, today, st) for u in people]
    rows.sort(key=lambda r: r["days_to_go"])
    return Response({
        "settings": {"percent": st.birthday_discount_percent, "window": st.birthday_discount_window,
                     "wishes": st.birthday_wishes},
        "today": [r for r in rows if r["days_to_go"] == 0],
        "upcoming": [r for r in rows if 0 < r["days_to_go"] <= 60],
        "recent": sorted([r for r in rows if 0 < r["days_since"] <= 7 and r["days_to_go"] != 0], key=lambda r: r["days_since"]),
        "counts": {
            "with_dob": len(rows),
            "players_with_dob": sum(1 for r in rows if r["role"] == "user"),
            "players_without_dob": m.User.objects.filter(role="user", status="active", dob=None).count(),
            "this_month": sum(1 for r in rows if r["next"].month == today.month and r["next"].year == today.year),
            "treats_used": sum(1 for r in rows if r["treat_used"]),
        },
    })


@api_view(["GET"])
@permission_classes([IsStaff])
def staff_birthdays(request):
    """Staff/admin birthdays today (for the on-screen pop-up) and in the next 7 days."""
    today = timezone.localdate()
    st = m.SiteSetting.get()
    staff = m.User.objects.filter(role__in=["admin", "super_admin"], status="active").exclude(dob=None)
    rows = sorted((_birthday_row(u, today, st) for u in staff), key=lambda r: r["days_to_go"])
    me = str(request.user.id)
    return Response({
        "today": [r for r in rows if r["days_to_go"] == 0 and r["id"] != me],
        "me_today": any(r["days_to_go"] == 0 and r["id"] == me for r in rows),
        "soon": [r for r in rows if 0 < r["days_to_go"] <= 7],
    })


# ───────────────────────── live café console ─────────────────────────
@api_view(["GET"])
@permission_classes([feature("live")])
def live_admin(request):
    """All stations with staff-only fields, plus recent history (who changed what)."""
    from hub.services import live

    stations = m.LiveStation.objects.select_related("updated_by")
    events = m.LiveStatusEvent.objects.select_related("station").order_by("-created_at")
    if request.query_params.get("station"):
        events = events.filter(station__code=request.query_params["station"])
    return Response({
        "cafe": live.cafe_state(),
        "stations": [live.admin_station(s) for s in stations],
        "history": [{
            "id": e.id, "station": e.station.code, "station_name": e.station.name, "event": e.event,
            "from_status": e.from_status, "to_status": e.to_status, "data": e.data, "duration_seconds": e.duration_seconds,
            "actor": e.actor_label or "System", "created_at": e.created_at,
        } for e in events[:80]],
    })


@api_view(["POST"])
@permission_classes([feature("live")])
def live_action(request, code, action):
    """start | update | end | reserve | available | maintenance | close (busy for counter/kitchen)."""
    from hub.services import live

    s = live.apply(code, action, request.data, request.user)
    log(request, "live_status_changed", "live", s.code, live_action=action, status=s.status)
    s.refresh_from_db()
    return Response(live.admin_station(s))



# ───────────────────────── people: profile + who's online ─────────────────────────
def _log_row(a):
    return {"id": a.id, "action": a.action, "category": a.category, "target": a.target, "meta": a.meta, "ip": a.ip,
            "level": a.level, "actor": a.actor_label, "created_at": a.created_at,
            "device": (a.user_agent or "")[:120]}


def person_profile(u):
    from hub.services import sessions

    bookings = m.Booking.objects.filter(user=u).select_related("game", "event", "combo", "screen")
    by_status = {row["status"]: row["n"] for row in bookings.values("status").annotate(n=Count("id"))}
    paid = bookings.filter(status__in=["approved", "checked_in", "completed"])
    last_visit = bookings.exclude(checked_in_at=None).order_by("-checked_in_at").values_list("checked_in_at", flat=True).first()
    cond = Q(user=u)
    if u.phone or u.email:
        if u.phone:
            cond |= Q(phone__endswith=u.phone[-10:])
        if u.email:
            cond |= Q(email__iexact=u.email) | Q(browser_email__iexact=u.email)
    leads = m.GuestLead.objects.filter(cond)
    targets = [t for t in {str(u), u.email or "", u.phone or "", str(u.id)} if t]
    sess = list(u.login_sessions.all()[:25])
    return {
        "user": {**s.AdminUserSerializer(u).data, "gender": u.gender, "dob": u.dob, "avatar_preset": u.avatar_preset,
                 "failed_logins": u.failed_logins, "total_failed_logins": u.total_failed_logins},
        "online": any(x.ended_at is None and x.last_seen_at >= timezone.now() - timedelta(minutes=sessions.ONLINE_MINUTES) for x in sess),
        "stats": {
            "bookings": bookings.count(), "by_status": by_status,
            "spent": paid.aggregate(t=PAID_SUM)["t"] or 0, "discounts": paid.aggregate(t=Sum("discount"))["t"] or 0,
            "points": u.loyalty_points, "last_visit": last_visit,
            "first_booking": bookings.order_by("created_at").values_list("created_at", flat=True).first(),
            "last_seen": sess[0].last_seen_at if sess else u.last_login,
        },
        "bookings": [{"code": b.code, "item": b.item_title, "kind": b.kind, "status": b.status, "start_at": b.start_at,
                      "players": b.players, "total": b.total, "source": b.source, "created_at": b.created_at} for b in bookings.order_by("-start_at")[:25]],
        "loyalty": s.LoyaltySerializer(m.LoyaltyTransaction.objects.filter(user=u).select_related("created_by")[:25], many=True).data,
        "activity": [_log_row(a) for a in m.ActivityLog.objects.filter(actor=u)[:80]],
        "staff_actions": [_log_row(a) for a in m.ActivityLog.objects.filter(target__in=targets).exclude(actor=u).select_related("actor")[:40]],
        "sessions": [sessions.row(x, with_user=False) for x in sess],
        "devices": [{"device_type": v.device_type, "device": v.device, "os": v.os, "browser": v.browser, "ip": v.ip, "visits": v.visits,
                     "last_path": v.last_path, "first_seen": v.created_at, "last_seen": v.updated_at} for v in m.Visitor.objects.filter(user=u)[:10]],
        "feedback": [{"id": str(f.uid), "rating": f.rating, "message": f.message, "status": f.status, "created_at": f.created_at} for f in m.Feedback.objects.filter(user=u)[:10]],
        "leads": [{"id": str(x.uid), "item": x.item_title, "kind": x.kind, "date": x.date, "time": x.time, "status": x.status, "created_at": x.created_at} for x in leads[:10]],
    }


@api_view(["GET"])
@permission_classes([feature("users") | feature("visitors")])
def online_now(request):
    """Who is signed in right now (active in the last few minutes), with device, IP and sign-in time."""
    from hub.services import sessions

    rows = [sessions.row(x) for x in sessions.online_qs().select_related("user")]
    people = {}
    for r in rows:  # newest session per person; count their devices
        uid = r["user"]["id"]
        if uid not in people:
            people[uid] = {**r, "devices": 0}
        people[uid]["devices"] += 1
    online = sorted(people.values(), key=lambda r: (r["user"]["role"] == "user", -r["last_seen_at"].timestamp()))
    recent = m.LoginSession.objects.filter(created_at__gte=timezone.now() - timedelta(hours=24)).select_related("user")[:30]
    return Response({
        "window_minutes": sessions.ONLINE_MINUTES,
        "counts": {"total": len(online), "staff": sum(1 for r in online if r["user"]["role"] != "user"),
                   "players": sum(1 for r in online if r["user"]["role"] == "user")},
        "online": online,
        "recent_signins": [sessions.row(x) for x in recent],
    })



@api_view(["GET"])
@permission_classes([feature("users") | feature("visitors") | feature("birthdays")])
def person_detail(request, pk):
    """Profile for anyone (opened from the online list). Staff profiles are super-admin only."""
    u = get_object_or_404(m.User, pk=pk)
    if u.role != "user" and not request.user.is_super_admin and u.pk != request.user.pk:
        raise ValidationError({"detail": "Only the super admin can view staff profiles."})
    log(request, "person_viewed", "users", u, role=u.role)
    return Response(person_profile(u))



# ───────────────────────── firewall (super admin) ─────────────────────────
def _rule_row(r):
    from django.core.cache import cache

    return {"id": str(r.uid), "ip": r.ip, "action": r.action, "reason": r.reason, "source": r.source, "active": r.active,
            "expires_at": r.expires_at, "expired": bool(r.expires_at and r.expires_at < timezone.now()),
            "hits": cache.get(f"fw:hit:{r.id}") or 0, "created_by_name": r.created_by.full_name if r.created_by else ("Firewall" if r.source == "auto" else None),
            "updated_by_name": r.updated_by.full_name if r.updated_by else None, "created_at": r.created_at, "updated_at": r.updated_at}


@api_view(["GET", "POST"])
@permission_classes([IsSuperAdmin])
def firewall_rules(request):
    import ipaddress

    from hub import firewall

    if request.method == "POST":
        d = request.data
        ip = (d.get("ip") or "").strip()
        try:
            ipaddress.ip_network(ip, strict=False)
        except ValueError:
            raise ValidationError({"ip": "Enter an IP address (203.0.113.7) or a range (203.0.113.0/24)."})
        action = d.get("action") if d.get("action") in ("block", "allow") else "block"
        if action == "block" and ip in ("0.0.0.0/0", "::/0"):
            raise ValidationError({"ip": "That would block everyone."})
        minutes = int(d.get("minutes") or 0) or None
        r = m.FirewallRule.objects.create(ip=ip, action=action, reason=(d.get("reason") or "")[:200], created_by=request.user,
                                          updated_by=request.user, expires_at=timezone.now() + timedelta(minutes=minutes) if minutes else None)
        firewall.invalidate()
        log(request, f"firewall_{action}_added", "firewall", ip, reason=r.reason, minutes=minutes, level="warning")
        return Response(_rule_row(r), status=201)
    rules = m.FirewallRule.objects.select_related("created_by", "updated_by")[:300]
    events = m.ActivityLog.objects.filter(category="firewall")[:60]
    since = timezone.now() - timedelta(hours=24)
    return Response({
        "settings": {"enabled": settings.FIREWALL_ENABLED, "rate_per_min": settings.FIREWALL_RATE_PER_MIN, "strikes": settings.FIREWALL_STRIKES,
                     "ban_minutes": settings.FIREWALL_BAN_MINUTES, "trusted": settings.FIREWALL_TRUSTED_IPS, "your_ip": firewall._client_ip(request)},
        "stats": {"active_blocks": m.FirewallRule.objects.filter(action="block", active=True).exclude(expires_at__lt=timezone.now()).count(),
                  "auto_bans_24h": m.FirewallRule.objects.filter(source="auto", created_at__gte=since).count(),
                  "events_24h": m.ActivityLog.objects.filter(category="firewall", created_at__gte=since).count(),
                  "failed_logins_24h": m.ActivityLog.objects.filter(action="login_failed", created_at__gte=since).count()},
        "rules": [_rule_row(r) for r in rules],
        "events": [{"id": e.id, "action": e.action, "target": e.target, "meta": e.meta, "created_at": e.created_at} for e in events],
    })


@api_view(["PATCH", "DELETE"])
@permission_classes([IsSuperAdmin])
def firewall_rule(request, pk):
    from hub import firewall

    r = get_object_or_404(m.FirewallRule, uid=pk)
    if request.method == "DELETE":
        log(request, "firewall_rule_removed", "firewall", r.ip, action_was=r.action, level="warning")
        r.delete()
    else:
        if "active" in request.data:
            r.active = str(request.data["active"]).lower() in ("true", "1")
        if "reason" in request.data:
            r.reason = str(request.data["reason"])[:200]
        r.updated_by = request.user
        r.save()
        log(request, "firewall_rule_updated", "firewall", r.ip, active=r.active, level="warning")
    firewall.invalidate()
    return Response(_rule_row(r) if request.method == "PATCH" else {"ok": True})



@api_view(["GET"])
@permission_classes([feature("backups")])
def backup_download(request, pk):
    """Download a backup kept (encrypted) in the database."""
    from hub.services import files

    rec = get_object_or_404(m.BackupRecord.objects.select_related("file").defer("file__data"), uid=pk)
    if not rec.file:
        raise ValidationError({"detail": "This backup's file isn't stored (restore uploads are never kept)."})
    log(request, "backup_downloaded", "backup", rec.file_name, level="warning")
    resp = files.respond(request._request, rec.file, attachment=True, filename=rec.file_name)
    resp["Content-Type"] = "application/octet-stream"
    resp["Cache-Control"] = "private, no-store"  # backups never sit in a browser cache
    return resp



# ───────────────────────── notifications & emails to players ─────────────────────────
def _broadcast_spec(request):
    import json

    raw = request.data.get("audience")
    if isinstance(raw, str):
        try:
            raw = json.loads(raw or "{}")
        except ValueError:
            raise ValidationError({"audience": "Invalid audience."})
    return raw or {"scope": "all"}


def _channels(request):
    raw = request.data.get("channels")
    if hasattr(request.data, "getlist") and request.data.getlist("channels"):
        raw = request.data.getlist("channels")
    if isinstance(raw, str):
        raw = [c.strip() for c in raw.split(",")]
    chans = [c for c in (raw or []) if c in ("in_app", "email")]
    if not chans:
        raise ValidationError({"channels": "Choose in-app, email or both."})
    return chans


@api_view(["POST"])
@permission_classes([feature("notify")])
def broadcast_preview(request):
    from hub.services import broadcasts

    return Response(broadcasts.preview(_broadcast_spec(request)))


@api_view(["GET", "POST"])
@permission_classes([feature("notify")])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def broadcasts_view(request):
    from hub.services import broadcasts, files

    if request.method == "GET":
        qs = m.Broadcast.objects.select_related("attachment", "created_by").defer("attachment__data").prefetch_related("items")
        try:
            limit = min(int(request.query_params.get("limit", 20)), 100)
            offset = max(int(request.query_params.get("offset", 0)), 0)
        except ValueError:
            limit, offset = 20, 0
        return Response({"count": qs.count(), "results": [broadcasts.row(b) for b in qs[offset: offset + limit]]})
    subject = (request.data.get("subject") or "").strip()
    message = (request.data.get("message") or "").strip()
    if not subject:
        raise ValidationError({"subject": "Add a subject."})
    if not message:
        raise ValidationError({"message": "Write the message."})
    if len(subject) > 150:
        raise ValidationError({"subject": "Keep the subject under 150 characters."})
    if len(message) > 5000:
        raise ValidationError({"message": "Keep the message under 5,000 characters."})
    spec = _broadcast_spec(request)
    channels = _channels(request)
    users = list(broadcasts.audience_qs(spec))
    if not users:
        raise ValidationError({"audience": "No players match — change the filters."})
    upload = broadcasts.check_attachment(request.FILES.get("attachment"))
    att = files.save_file(upload, request.user, field="attachment", max_size=broadcasts.MAX_ATTACHMENT) if upload else None
    b = broadcasts.deliver_to(users, subject=subject, message=message, channels=channels, attachment=att, by=request.user,
                              link=(request.data.get("link") or "").strip()[:255], audience=spec)
    log(request, "broadcast_sent", "notify", subject, recipients=len(users), channels=channels, attachment=bool(att))
    return Response(broadcasts.row(b), status=201)


@api_view(["GET"])
@permission_classes([feature("notify")])
def broadcast_attachment(request, pk):
    from hub.services import files

    b = get_object_or_404(m.Broadcast.objects.select_related("attachment").defer("attachment__data"), uid=pk)
    if not b.attachment_id:
        raise ValidationError({"detail": "No attachment."})
    return files.respond(request._request, b.attachment, attachment=True)


@api_view(["POST"])
@permission_classes([feature("notify")])
def broadcast_retry(request, pk):
    """Send a failed broadcast's emails again — only to recipients who didn't get one yet."""
    from hub.services import broadcasts

    b = get_object_or_404(m.Broadcast, uid=pk)
    broadcasts.retry(b)
    log(request, "broadcast emails retried", "system", b.subject)
    return Response(broadcasts.row(b))


@api_view(["POST"])
@permission_classes([IsSuperAdmin])
def season_greetings_now(request):
    """Super admin: send (or preview with dry_run) the festival greetings for a season right now."""
    from hub.services import festival_mail, seasons

    key = request.data.get("season") or (seasons.current() or {}).get("key")
    if key not in seasons.SEASONS:
        raise ValidationError({"season": "Choose a festival."})
    dry = str(request.data.get("dry_run", "true")).lower() in ("true", "1")
    out = festival_mail.send_season_greetings(key, dry_run=dry)
    log(request, "season_greetings_preview" if dry else "season_greetings_sent", "settings", key, **out)
    return Response({"season": key, "dry_run": dry, **out})


@api_view(["GET"])
@permission_classes([IsSuperAdmin])
def season_greetings_counts(request):
    """Super admin: who would get each festival's greetings right now (read only, shown in the Season mode table)."""
    from hub.services import festival_mail, seasons

    return Response({k: festival_mail.send_season_greetings(k, dry_run=True) for k in seasons.SEASONS})



@api_view(["POST"])
@permission_classes([IsSuperAdmin])
def season_dates_verify(request):
    """Super admin: compare the festival dates with Calendarific right now (also runs on 1 Jan and 1 Jun)."""
    from hub.services import festival_check

    if not festival_check.configured():
        raise ValidationError({"detail": "Add CALENDARIFIC_API_KEY to the server's .env to turn on the date check."})
    out = festival_check.run()
    log(request, "festival dates check run", "settings", "calendarific", error=bool(out.get("error")))
    return Response(out)


@api_view(["GET"])
@permission_classes([IsStaff])
def email_usage(request):
    """Emails sent today / this month against the Resend plan limits."""
    from hub.services import mail_quota

    return Response(mail_quota.summary())
