import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, Throttled, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from hub import constants as K
from hub.auth_backend import find_user
from hub.models import OTP, User
from hub.permissions import IsMember
from hub.serializers import MeSerializer
from hub.services import emails
from hub.services.files import save_upload
from hub.services.logs import log
from hub.services.phone import normalize_phone
from hub.views.common import auth_payload

logger = logging.getLogger("hub")


def _mins_left(until):
    return int((until - timezone.now()).total_seconds() // 60) + 1


def _otp_guard(target):
    """Refuse while this email is in an OTP timeout (3 wrong codes -> 5 min)."""
    lock = OTP.objects.filter(target=target, locked_until__gt=timezone.now()).order_by("-locked_until").first()
    if lock:
        raise Throttled(detail=f"Too many wrong codes. Try again in {_mins_left(lock.locked_until)} min.")


def _hash(code, otp_target):
    return salted_hmac("dqd-otp", f"{otp_target}:{code}").hexdigest()


def _target_quota(target):
    """At most OTP_PER_TARGET_HOUR codes per address per hour, whichever IPs ask (inbox flooding, email quota)."""
    import hashlib

    from django.core.cache import cache

    key = "otp:target:" + hashlib.sha256(target.lower().encode()).hexdigest()[:32]
    cache.add(key, 0, 3600)
    try:
        n = cache.incr(key)
    except ValueError:
        cache.set(key, 1, 3600)
        n = 1
    if n > settings.OTP_PER_TARGET_HOUR:
        raise Throttled(detail="Too many codes were sent to this address. Please try again in an hour.")


def _issue_otp(purpose, target, payload, name):
    _otp_guard(target)
    _target_quota(target)
    OTP.objects.filter(purpose=purpose, target=target, used=False).update(used=True)
    code = f"{secrets.randbelow(1_000_000):06d}"
    otp = OTP.objects.create(purpose=purpose, target=target, code_hash=_hash(code, target), payload=payload,
                             expires_at=timezone.now() + timedelta(minutes=settings.OTP_TTL_MINUTES))
    heading, text = {
        OTP.Purpose.SIGNUP: ("Confirm your account", "finish creating your DQD Gaming account"),
        OTP.Purpose.RESET: ("Reset your password", "reset your password"),
        OTP.Purpose.LOGIN: ("Confirm it's you", "finish signing in to the DQD admin console"),
        OTP.Purpose.EMAIL: ("Confirm your new email", "make this the email address of your DQD Gaming account"),
    }[purpose]
    queued = emails.send_async("otp", target, f"{code} is your DQD Gaming code",
                               {"code": code, "heading": heading, "purpose_text": text, "name": name, "ttl": settings.OTP_TTL_MINUTES})
    console = "console" in settings.EMAIL_BACKEND or "locmem" in settings.EMAIL_BACKEND
    if settings.DEBUG:
        logger.warning("DEV OTP for %s: %s", target, code)
    # The code is shown on screen only in DEBUG when email isn't really delivered.
    return otp, bool(queued) and not (settings.DEBUG and console), code


def _check_otp(otp_id, code, purpose):
    otp = OTP.objects.filter(pk=otp_id, purpose=purpose, used=False).first()
    if not otp or otp.expired:
        raise ValidationError({"code": "This code has expired. Request a new one."})
    _otp_guard(otp.target)
    if not constant_time_compare(otp.code_hash, _hash(str(code).strip(), otp.target)):
        otp.attempts += 1
        if otp.attempts >= K.OTP_MAX_FAILS:
            otp.attempts = 0
            otp.locked_until = timezone.now() + timedelta(minutes=K.OTP_TIMEOUT_MINUTES)
            otp.save(update_fields=["attempts", "locked_until"])
            raise Throttled(detail=f"{K.OTP_MAX_FAILS} wrong codes. Please wait {K.OTP_TIMEOUT_MINUTES} minutes and try again.")
        otp.save(update_fields=["attempts"])
        left = K.OTP_MAX_FAILS - otp.attempts
        raise ValidationError({"code": f"That code isn't right. {left} {'try' if left == 1 else 'tries'} left."})
    otp.used = True
    otp.save(update_fields=["used"])
    return otp


def _mask(email):
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'•' * max(1, len(name) - 2)}@{domain}"


def _staff_otp_step(request, user, method):
    """Staff/admin sign-ins stop here: email a one-time code instead of handing out tokens."""
    if not user.email:
        raise PermissionDenied("Staff accounts need an email address for the sign-in code. Ask your super admin.")
    otp, sent, code = _issue_otp(OTP.Purpose.LOGIN, user.email, {"user_id": str(user.id), "method": method, "first_name": user.first_name}, user.first_name)
    log(request, "login_otp_sent", "auth", user, actor=user, method=method)
    resp = {"otp_required": True, "otp_id": otp.id, "sent_to": _mask(user.email), "email_sent": sent}
    if settings.DEBUG and not sent:
        resp["dev_code"] = code
    return resp


def _needs_staff_otp(user):
    return settings.ADMIN_LOGIN_OTP and user.role in (User.Role.ADMIN, User.Role.SUPER_ADMIN)


# ───────────────────────── login ─────────────────────────
@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    identifier = (request.data.get("identifier") or "").strip()
    password = request.data.get("password") or ""
    # One sign-in for everyone — the account itself decides Player / Admin / Super Admin.
    if not identifier or not password:
        raise ValidationError({"identifier": "Enter your email or mobile number and password."})
    user = find_user(identifier)
    if user and user.hard_locked:
        raise PermissionDenied("This account is locked after too many wrong passwords. Reset your password or contact us.")
    if user and user.locked_until and user.locked_until > timezone.now():
        raise Throttled(detail=f"Too many wrong passwords. Try again in {_mins_left(user.locked_until)} min or reset your password.")
    if not user or not user.has_usable_password() or not user.check_password(password):
        if not user:
            log(request, "login_failed", "auth", identifier, level= "warning")
            raise AuthenticationFailed("Email/mobile or password is incorrect.")
        user.failed_logins += 1
        user.total_failed_logins += 1
        fields = ["failed_logins", "total_failed_logins", "locked_until", "hard_locked"]
        if user.total_failed_logins >= K.LOGIN_LOCK_AFTER:
            user.hard_locked = True
            user.save(update_fields=fields)
            log(request, "account_locked", "auth", user, level= "error", actor=user, attempts=user.total_failed_logins)
            raise PermissionDenied("Too many wrong passwords. This account is now locked; reset your password or contact us.")
        if user.failed_logins >= K.LOGIN_TIMEOUT_AFTER:
            user.failed_logins = 0
            user.locked_until = timezone.now() + timedelta(minutes=K.LOGIN_TIMEOUT_MINUTES)
            user.save(update_fields=fields)
            log(request, "login_timeout", "auth", user, level= "warning", actor=user)
            raise Throttled(detail=f"{K.LOGIN_TIMEOUT_AFTER} wrong passwords. Please wait {K.LOGIN_TIMEOUT_MINUTES} minutes or reset your password.")
        user.save(update_fields=fields)
        log(request, "login_failed", "auth", identifier, level= "warning", actor=user)
        if not user.has_usable_password() and user.login_provider == "google":
            raise AuthenticationFailed("This account uses Google sign-in. Tap Continue with Google.")
        left = K.LOGIN_TIMEOUT_AFTER - user.failed_logins
        raise AuthenticationFailed(f"Email/mobile or password is incorrect. {left} {'try' if left == 1 else 'tries'} left before a short timeout.")
    if user.status != User.Status.ACTIVE:
        raise PermissionDenied("This account is suspended. Please contact us.")
    user.failed_logins, user.total_failed_logins, user.locked_until, user.last_login = 0, 0, None, timezone.now()
    user.save(update_fields=["failed_logins", "total_failed_logins", "locked_until", "last_login"])
    if _needs_staff_otp(user):
        return Response(_staff_otp_step(request, user, "password"))
    log(request, "login", "auth", user, actor=user, role=user.role)
    return Response(auth_payload(user, request, "password"))


@api_view(["POST"])
@permission_classes([AllowAny])
def login_verify(request):
    """Second step of a staff sign-in: the emailed 6-digit code (3 wrong codes -> 15-minute timeout)."""
    otp = _check_otp(request.data.get("otp_id"), request.data.get("code") or "", OTP.Purpose.LOGIN)
    user = User.objects.filter(pk=otp.payload.get("user_id")).first()
    if not user or user.status != User.Status.ACTIVE or user.hard_locked:
        raise PermissionDenied("This account can't sign in right now. Contact your super admin.")
    user.last_login = timezone.now()
    user.save(update_fields=["last_login"])
    method = f"{otp.payload.get('method', 'password')}+otp"
    log(request, "login", "auth", user, actor=user, role=user.role, method=method)
    return Response(auth_payload(user, request, method))


@api_view(["POST"])
@permission_classes([AllowAny])
def google_login(request):
    credential = request.data.get("credential")
    if not settings.GOOGLE_CLIENT_ID:
        raise ValidationError({"credential": "Google sign-in isn't configured yet."})
    if not credential:
        raise ValidationError({"credential": "Missing Google credential."})
    try:
        info = google_id_token.verify_oauth2_token(credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except ValueError:
        raise AuthenticationFailed("Google sign-in failed. Please try again.")
    email = (info.get("email") or "").lower()
    if not email or not info.get("email_verified"):
        raise AuthenticationFailed("Your Google email isn't verified.")
    user = User.objects.filter(email__iexact=email).first()
    created = False
    if not user:
        user = User.objects.create_user(email=email, first_name=info.get("given_name", "")[:100],
                                        last_name=info.get("family_name", "")[:100], login_provider= "google",
                                        is_verified=True)
        created = True
    if user.status != User.Status.ACTIVE:
        raise PermissionDenied("This account is suspended. Please contact us.")
    if _needs_staff_otp(user):
        return Response(_staff_otp_step(request, user, "google"))
    user.last_login = timezone.now()
    user.is_verified = True
    user.save(update_fields=["last_login", "is_verified"])
    log(request, "signup_google" if created else "login_google", "auth", user, actor=user)
    if created:
        emails.send_async("welcome", user.email, "Welcome to DQD Gaming", {"name": user.first_name or "player"})
    return Response({**auth_payload(user, request, "google"), "created": created})


# ───────────────────────── signup ─────────────────────────
@api_view(["POST"])
@permission_classes([AllowAny])
def signup_start(request):
    d = request.data
    errors = {}
    first, last = (d.get("first_name") or "").strip(), (d.get("last_name") or "").strip()
    email = (d.get("email") or "").strip().lower()
    phone = normalize_phone(d.get("phone"))
    password = d.get("password") or ""
    if not first:
        errors["first_name"] = "First name is required."
    if "@" not in email:
        errors["email"] = "Enter a valid email."
    elif User.objects.filter(email__iexact=email).exists():
        errors["email"] = "An account with this email already exists. Try signing in."
    if not phone:
        errors["phone"] = "Enter a valid mobile number."
    elif User.objects.filter(phone=phone).exists():
        errors["phone"] = "This mobile number is already registered."
    try:
        validate_password(password)
    except DjangoValidationError as e:
        errors["password"] = "".join(e.messages)
    if d.get("gender") not in ("male", "female", "other", "prefer_not"):
        errors["gender"] = "Choose an option."
    dob = d.get("dob")
    if not dob:
        errors["dob"] = "Date of birth is required."
    else:
        try:
            from datetime import date
            dob_d = date.fromisoformat(dob)
            if dob_d > timezone.localdate() - timedelta(days=365 * 5):
                errors["dob"] = "Please enter a real date of birth."
        except ValueError:
            errors["dob"] = "Invalid date."
    if errors:
        raise ValidationError(errors)
    payload = {"first_name": first[:100], "last_name": last[:100], "email": email, "phone": phone,
               "password": make_password(password), "gender": d["gender"], "dob": dob}
    otp, sent, code = _issue_otp(OTP.Purpose.SIGNUP, email, payload, first)
    log(request, "signup_code_sent", "auth", _mask(email), email_sent=sent)
    resp = {"otp_id": otp.id, "sent_to": _mask(email), "email_sent": sent}
    if settings.DEBUG and not sent:
        resp["dev_code"] = code
    return Response(resp)


@api_view(["POST"])
@permission_classes([AllowAny])
def signup_verify(request):
    otp = _check_otp(request.data.get("otp_id"), request.data.get("code"), OTP.Purpose.SIGNUP)
    p = otp.payload
    if User.objects.filter(email__iexact=p["email"]).exists() or User.objects.filter(phone=p["phone"]).exists():
        raise ValidationError({"code": "This account was already created. Please sign in."})
    user = User(email=p["email"], phone=p["phone"], first_name=p["first_name"], last_name=p["last_name"],
                gender=p["gender"], dob=p["dob"], password=p["password"], is_verified=True, last_login=timezone.now())
    user.save()
    log(request, "signup", "auth", user, actor=user)
    emails.send_async("welcome", user.email, "Welcome to DQD Gaming", {"name": user.first_name})
    return Response(auth_payload(user, request, "signup"))


@api_view(["POST"])
@permission_classes([AllowAny])
def otp_resend(request):
    old = OTP.objects.filter(pk=request.data.get("otp_id")).first()
    if not old or old.created_at < timezone.now() - timedelta(hours=K.OTP_REQUEST_MAX_AGE_HOURS):
        raise ValidationError({"code": "Start again — this request is too old."})
    _otp_guard(old.target)
    if old.created_at > timezone.now() - timedelta(seconds=K.OTP_RESEND_COOLDOWN_SECONDS):
        raise ValidationError({"code": f"Please wait {K.OTP_RESEND_COOLDOWN_SECONDS} seconds before asking for another code."})
    otp, sent, code = _issue_otp(old.purpose, old.target, old.payload, old.payload.get("first_name", ""))
    log(request, "code_resent", "auth", _mask(old.target), purpose=old.purpose, email_sent=sent)
    resp = {"otp_id": otp.id, "sent_to": _mask(old.target), "email_sent": sent}
    if settings.DEBUG and not sent:
        resp["dev_code"] = code
    return Response(resp)


# ───────────────────────── password reset ─────────────────────────
@api_view(["POST"])
@permission_classes([AllowAny])
def forgot_password(request):
    user = find_user(request.data.get("identifier"))
    if not user or not user.email:
        # Same shape either way so we don't reveal which accounts exist.
        return Response({"otp_id": None, "sent_to": "your email if the account exists"})
    try:
        otp, sent, code = _issue_otp(OTP.Purpose.RESET, user.email, {"user_id": str(user.id)}, user.first_name)
    except Throttled:
        # Same answer as an unknown account, so the per-address limit can't be used to find out who has one.
        log(request, "password_reset_throttled", "auth", user, actor=user, level="warning")
        return Response({"otp_id": None, "sent_to": "your email if the account exists"})
    log(request, "password_reset_requested", "auth", user, actor=user)
    resp = {"otp_id": otp.id, "sent_to": _mask(user.email)}
    if settings.DEBUG and not sent:
        resp["dev_code"] = code
    return Response(resp)


@api_view(["POST"])
@permission_classes([AllowAny])
def reset_password(request):
    password = request.data.get("password") or ""
    try:
        validate_password(password)
    except DjangoValidationError as e:
        raise ValidationError({"password": "".join(e.messages)})
    otp = _check_otp(request.data.get("otp_id"), request.data.get("code"), OTP.Purpose.RESET)
    user = User.objects.get(pk=otp.payload["user_id"])
    user.set_password(password)
    user.failed_logins, user.total_failed_logins, user.locked_until, user.hard_locked = 0, 0, None, False
    user.save()
    log(request, "password_reset", "auth", user, actor=user)
    return Response({"ok": True})


# ───────────────────────── session / profile ─────────────────────────
@api_view(["POST"])
@permission_classes([AllowAny])
def refresh(request):
    try:
        token = RefreshToken(request.data.get("refresh"))
        user = User.objects.get(pk=token["user_id"])
        if user.status != "active":
            raise AuthenticationFailed("Account suspended.")
        sid = token.get("sid")
        token.blacklist()
    except (TokenError, User.DoesNotExist, KeyError):
        raise AuthenticationFailed("Session expired. Please sign in again.")
    return Response(auth_payload(user, request, "refresh", sid=sid))


@api_view(["POST"])
@permission_classes([IsMember])
def logout(request):
    from hub.services import sessions

    try:
        token = RefreshToken(request.data.get("refresh"))
        sessions.end(token.get("sid"))
        token.blacklist()
    except TokenError:
        pass
    log(request, "logout", "auth", request.user)
    return Response({"ok": True})


@api_view(["GET", "PATCH"])
@permission_classes([IsMember])
def me(request):
    if request.method == "PATCH":
        s = MeSerializer(request.user, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        log(request, "profile_updated", "account", request.user, fields=list(request.data.keys()))
    return Response(MeSerializer(request.user).data)


@api_view(["POST", "DELETE"])
@permission_classes([IsMember])
def avatar(request):
    if request.method == "DELETE":
        # Remove the uploaded photo; the account falls back to its cartoon avatar.
        old = request.user.avatar
        request.user.avatar = None
        request.user.save(update_fields=["avatar"])
        if old:
            old.delete()
        log(request, "avatar_removed", "account", request.user)
        return Response(MeSerializer(request.user).data)
    f = request.FILES.get("image")
    if not f:
        raise ValidationError({"image": "Choose an image."})
    old = request.user.avatar
    request.user.avatar = save_upload(f, request.user, max_side=512)
    request.user.save(update_fields=["avatar"])
    if old:
        old.delete()
    log(request, "avatar_updated", "account", request.user)
    return Response(MeSerializer(request.user).data)


@api_view(["POST"])
@permission_classes([IsMember])
def change_password(request):
    user = request.user
    if user.has_usable_password() and not user.check_password(request.data.get("current_password") or ""):
        raise ValidationError({"current_password": "Current password is incorrect."})
    new = request.data.get("new_password") or ""
    try:
        validate_password(new, user)
    except DjangoValidationError as e:
        raise ValidationError({"new_password": "".join(e.messages)})
    user.set_password(new)
    user.save()
    log(request, "password_changed", "account", user)
    return Response({"ok": True})


# ───────────────────────── change email (profile) ─────────────────────────
@api_view(["POST"])
@permission_classes([IsMember])
def email_change_start(request):
    """Step 1: check the password and the new address, then email a code to the NEW address."""
    from django.core.validators import validate_email

    user = request.user
    new = (request.data.get("email") or "").strip().lower()
    try:
        validate_email(new)
    except DjangoValidationError:
        raise ValidationError({"email": "Enter a valid email address, like name@gmail.com."})
    if new == (user.email or "").lower():
        raise ValidationError({"email": "That's already your email address."})
    if User.objects.filter(email__iexact=new).exclude(pk=user.pk).exists():
        raise ValidationError({"email": "Another account already uses this email."})
    if user.has_usable_password() and not user.check_password(request.data.get("current_password") or ""):
        raise ValidationError({"current_password": "Current password is incorrect."})
    otp, sent, code = _issue_otp(OTP.Purpose.EMAIL, new, {"user_id": str(user.id), "email": new}, user.first_name)
    log(request, "email_change_code_sent", "account", user, new_email=_mask(new), email_sent=sent)
    resp = {"otp_id": otp.id, "sent_to": _mask(new), "email_sent": sent}
    if settings.DEBUG and not sent:
        resp["dev_code"] = code
    return Response(resp)


@api_view(["POST"])
@permission_classes([IsMember])
def email_change_verify(request):
    """Step 2: the code from the new inbox switches the account over, and the old address gets a heads-up."""
    otp = _check_otp(request.data.get("otp_id"), request.data.get("code") or "", OTP.Purpose.EMAIL)
    user = request.user
    if otp.payload.get("user_id") != str(user.id):
        raise ValidationError({"code": "This code is for a different account."})
    new = otp.payload["email"]
    if User.objects.filter(email__iexact=new).exclude(pk=user.pk).exists():
        raise ValidationError({"email": "Another account already uses this email."})
    old = user.email
    user.email = new
    user.save(update_fields=["email"])
    log(request, "email_changed", "account", user, old_email=_mask(old) if old else "", new_email=_mask(new))
    if old:
        emails.send_async("email_changed", old, "Your DQD Gaming email was changed",
                          {"name": user.first_name, "old_email": _mask(old), "new_email": _mask(new)})
    return Response(MeSerializer(user).data)
