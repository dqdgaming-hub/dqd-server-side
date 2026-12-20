from django.contrib.auth.backends import BaseBackend

from hub.models import User
from hub.services.phone import normalize_phone


def find_user(identifier):
    identifier = (identifier or "").strip()
    if not identifier:
        return None
    if "@" in identifier:
        return User.objects.filter(email__iexact=identifier).first()
    phone = normalize_phone(identifier)
    return User.objects.filter(phone=phone).first() if phone else None


class IdentifierBackend(BaseBackend):
    """Sign in with email OR mobile number + password."""

    def authenticate(self, request, username=None, password=None, identifier=None, **kwargs):
        user = find_user(identifier or username or kwargs.get("email"))
        if user and password and user.check_password(password) and user.is_active:
            return user
        return None

    def get_user(self, user_id):
        return User.objects.filter(pk=user_id).first()
