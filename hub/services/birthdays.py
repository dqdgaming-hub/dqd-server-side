"""Automatic birthday wishes for staff & admins (by date of birth).

Each person gets a different message: the pick is seeded by user + year, and the text weaves in
their role, how long they've been with the team, and a line that varies by month.
"""
import logging
import random

from django.db import IntegrityError
from django.utils import timezone

logger = logging.getLogger("hub")

OPENERS = [
    ("level_up", "Happy birthday, {name}! Another year, another level unlocked.",
     "Today the whole DQD squad is cheering for you. You've collected more XP this year than any of us can count — in patience, in smiles at the counter, and in the hundred little things that make our players feel at home."),
    ("player_one", "Happy birthday, {name} — you're Player One today!",
     "No queue, no waiting, no rules about screen time. Today is entirely yours. Thank you for the energy you bring in every shift; it's the kind that turns a gaming hub into a place people come back to."),
    ("respawn", "{name}, happy birthday! Fresh spawn, full health bar.",
     "Birthdays are the one checkpoint where everything resets in the best way. Take a breath, enjoy the people who love you, and know that this team is genuinely better because you're on it."),
    ("high_score", "Happy birthday, {name}! New high score: one more amazing year.",
     "We don't say it often enough between bookings and busy weekends, so here it is: thank you. The calm you bring when things get hectic is something every one of us notices."),
    ("legendary", "Happy birthday, {name} — rarity: Legendary.",
     "Some teammates are common drops. You're not. Thank you for showing up, for caring about the small details, and for making the hard days lighter for everyone around you."),
    ("co_op", "Happy birthday, {name}! Best co-op partner we could ask for.",
     "Great games are never single player, and neither is DQD. Today we just want you to know how much we value having you in the party. Go celebrate — you've earned every bit of it."),
]

TENURE = [
    (0, "You're new to the team, but it already feels like you've always been here."),
    (1, "It's been over a year together now — and we're grateful for every shift of it."),
    (2, "Two-plus years in, you're part of the foundation this place stands on."),
    (4, "Years of loyalty like yours are rare. Thank you for growing with us."),
]

ROLE_LINE = {
    "super_admin": "Leading a team is a quiet kind of hard work — today, let someone else carry the controller.",
    "admin": "Our players never see half of what you do behind the scenes. We do — and we appreciate it.",
}

MONTH_LINES = {
    1: "A January birthday means you start every year with a celebration — what a way to begin.",
    2: "February may be short, but it gave us you — that's a good trade.",
    3: "March birthdays bring spring energy, and you bring it all year round.",
    4: "An April birthday — Vishu season luck is on your side.",
    5: "May your summer be as bright as your smile at the front desk.",
    6: "June rain outside, birthday sunshine inside.",
    7: "Monsoon birthday vibes: cosy, warm, and full of good company.",
    8: "An August birthday — Onam season blessings, doubled.",
    9: "September stars are lining up for a great year for you.",
    10: "October birthdays are festival-season birthdays — light it up!",
    11: "November birthday? The year saved the best for near-last.",
    12: "A December birthday — you get the festive season and your own celebration. Lucky!",
}

CLOSERS = [
    "Have the best day — cake first, games later.",
    "Wishing you health, joy and a year full of wins.",
    "May this year bring you everything you've been grinding for.",
    "Go enjoy it — you deserve a day off the leaderboard.",
]


# Birthday letter colours (email clients need plain hex values inline).
BIRTHDAY_THEME = {"accent": "#d6457a", "ink": "#24212b", "soft": "#6b6474"}
SIGN_OFF = "Team DQD Gaming Cafe"


def birthday_people(today):
    """Staff whose birthday is today. In a non-leap year, 29 February birthdays are celebrated on 28 February."""
    import calendar

    from django.db.models import Q

    from hub.models import User

    cond = Q(dob__month=today.month, dob__day=today.day)
    if today.month == 2 and today.day == 28 and not calendar.isleap(today.year):
        cond |= Q(dob__month=2, dob__day=29)
    return User.objects.filter(cond, role__in=["admin", "super_admin"], status="active").exclude(email=None).exclude(email="")


def co_staff_emails(user):
    """Everyone else on the team (active staff and admins with an email), CC'd so they know it's their birthday."""
    from hub.models import User

    return list(User.objects.filter(role__in=["admin", "super_admin"], status="active").exclude(pk=user.pk)
                .exclude(email=None).exclude(email="").exclude(email__iexact=user.email).order_by("created_at")
                .values_list("email", flat=True))


def card_context(user, year):
    """Everything the birthday template shows (the template itself has no logic beyond loops and ifs)."""
    import re

    from hub.services import emails

    key, headline, paragraphs, closer = compose(user, year)
    # The card's title already says "Happy Birthday, Name!" — under it show only the playful part of the headline.
    tagline = re.sub(r"^(happy birthday,?\s*[^!—]*?\s*[!—]\s*|[^,!]+,\s*happy birthday!\s*)", "", headline, flags=re.I).strip() or headline
    tagline = tagline[:1].upper() + tagline[1:]
    name = emails.friendly_name(user)
    return key, {
        "headline": headline, "tagline": tagline, "paragraphs": paragraphs, "closer": closer, "name": name,
        "initial": name[:1].upper(),  # empty when there's no name: the letter shows a cake instead
        "sign_off": SIGN_OFF, "theme": BIRTHDAY_THEME,
    }


def compose(user, year):
    rnd = random.Random(f"{user.pk}-{year}")
    key, headline, body = rnd.choice(OPENERS)
    from hub.services.emails import friendly_name

    name = friendly_name(user) or "friend"  # same name as the title and subject (first name, else last name)
    years = (timezone.localdate() - user.created_at.date()).days // 365 if user.created_at else 0
    tenure = [line for y, line in TENURE if years >= y][-1]
    paragraphs = [body, tenure, ROLE_LINE.get(user.role, ""), MONTH_LINES.get(user.dob.month, "") if user.dob else ""]
    return key, headline.format(name=name), [p for p in paragraphs if p], rnd.choice(CLOSERS)


def _photo(user):
    """The person's own uploaded profile photo as (cid, bytes, mimetype, filename) — None if they haven't added one."""
    if not user.avatar_id:
        return None
    try:
        from io import BytesIO

        from PIL import Image

        from hub.services.files import read_file

        # Uploads are stored as WebP, which Outlook and some phone mail apps can't show: send a JPEG instead.
        img = Image.open(BytesIO(read_file(user.avatar))).convert("RGB")
        buf = BytesIO()
        img.save(buf, "JPEG", quality=88)
        return ("bdayphoto", buf.getvalue(), "image/jpeg", f"{(user.first_name or 'you').lower()}-birthday.jpg")
    except Exception:  # a broken file must never stop the wish
        logger.exception("could not attach birthday photo for %s", user.pk)
        return None


def run_birthday_wishes(today=None):
    from hub.models import BirthdayWish, SiteSetting
    from hub.services import emails
    from hub.services.logs import log

    if not SiteSetting.get().birthday_wishes:
        return 0
    today = today or timezone.localdate()
    sent = 0
    for u in birthday_people(today):
        try:
            wish = BirthdayWish.objects.create(user=u, year=today.year)  # claims this year's wish (no double sends)
        except IntegrityError:
            continue  # already wished this year
        key, ctx = card_context(u, today.year)
        photo = _photo(u)
        subject = f"Happy Birthday, {ctx['name']}" if ctx["name"] else "Happy Birthday"  # plain, personal subject: no emoji or offers
        # Their own photo: shown at the top of the letter and attached, so they can save it.
        # The rest of the team is CC'd, so everyone knows it's their birthday (and can reply-all with wishes).
        team = co_staff_emails(u)
        ok = emails.send("birthday", u.email, subject, {**ctx, "has_photo": bool(photo)}, cc=team,
                         inline=[photo] if photo else None, attachments=[(photo[3], photo[1], photo[2])] if photo else None)
        log(None, "birthday_wish_sent" if ok else "birthday_wish_failed", "system", u, actor=u, message=key, cc=len(team))
        if not ok:  # email limit reached / provider down: free the claim so the 1 PM catch-up run tries again
            wish.delete()
            continue
        wish.message_key = key
        wish.save(update_fields=["message_key"])
        sent += 1
    return sent
