"""Temporary passwords for accounts created by staff (emailed when we have an email, otherwise shown once to the admin)."""
import secrets

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"


def temp_password():
    """Readable but strong, e.g. Dqd-k7Mq-p4Xz-9fRt (passes Django's validators)."""
    part = lambda: "".join(secrets.choice(ALPHABET) for _ in range(4))  # noqa: E731
    return f"Dqd-{part()}-{part()}-{part()}"


def issue(user, request, by, reason="created"):
    """Set a fresh temporary password and email it. Returns (password_or_None, emailed)."""
    from hub.services import emails

    pw = temp_password()
    user.set_password(pw)
    user.save()
    if user.email:
        emails.send_async("temp_password", user.email, "Your DQD Gaming Hub sign-in details", {
            "name": user.first_name or "there", "by": by.full_name if by else "Our team", "email": user.email,
            "password": pw, "reason": reason, "staff": user.role != "user"})
        return None, True
    return pw, False
