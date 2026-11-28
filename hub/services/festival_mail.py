"""Festival greetings by email, sent on the festival day (after the daily season check at 12:05 AM).

1. Staff & admins first — a personal wish + a quote, never about games, and no two people get the same pair.
   Some lines are in Malayalam.
2. Then players — registered users with a completed booking in the last 60 days. Everyone gets the same
   festive message (with Malayalam slang the crowd uses today) that nudges them to book a slot. They also see it
   as an in-app notification.

Every send is logged (SeasonGreeting), so re-running never mails anyone twice for the same festival and year.
"""
import hashlib
import logging
import random
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError
from django.utils import timezone

logger = logging.getLogger("hub")

CUSTOMER_WINDOW_DAYS = 60

# festival → (English greeting, Malayalam greeting, emoji)
TITLES = {
    "new_year": ("Happy New Year", "പുതുവത്സരാശംസകൾ", "✨"),
    "republic_day": ("Happy Republic Day", "റിപ്പബ്ലിക് ദിനാശംസകൾ", "🇮🇳"),
    "ramadan": ("Ramadan Kareem", "റമദാൻ കരീം", "🌙"),
    "eid_ul_fitr": ("Eid Mubarak", "ഈദ് മുബാറക്", "🌙"),
    "vishu": ("Happy Vishu", "വിഷു ആശംസകൾ", "🌼"),
    "easter": ("Happy Easter", "ഈസ്റ്റർ ആശംസകൾ", "🕊️"),
    "eid_al_adha": ("Eid Mubarak", "ബക്രീദ് ആശംസകൾ", "🌙"),
    "independence_day": ("Happy Independence Day", "സ്വാതന്ത്ര്യദിനാശംസകൾ", "🇮🇳"),
    "onam": ("Happy Onam", "ഓണാശംസകൾ", "🌸"),
    "diwali": ("Happy Diwali", "ദീപാവലി ആശംസകൾ", "🪔"),
    "kerala_piravi": ("Happy Kerala Piravi", "കേരളപ്പിറവി ആശംസകൾ", "🌴"),
    "christmas": ("Merry Christmas", "ക്രിസ്മസ് ആശംസകൾ", "🎄"),
    "annual_function": ("Happy DQD Fest", "ആഘോഷാശംസകൾ", "🎉"),
}

# A line that belongs to the festival itself (staff mails open with one of these).
FESTIVAL_LINES = {
    "new_year": ["May the new year bring you calm mornings, kind people and dreams that finally come true.",
                 "പുതിയ വർഷം നിങ്ങൾക്കും കുടുംബത്തിനും ആരോഗ്യവും സന്തോഷവും നിറഞ്ഞതാകട്ടെ."],
    "republic_day": ["Here's to the freedom to think, speak and build the life we choose — together.",
                     "ഐക്യത്തിലും സ്നേഹത്തിലും മുന്നേറുന്ന ഇന്ത്യയ്ക്ക് അഭിമാനത്തോടെ ആശംസകൾ."],
    "ramadan": ["May this blessed month bring you peace, patience and many quiet moments of gratitude.",
                "ഈ പുണ്യമാസം നിങ്ങൾക്ക് ശാന്തിയും അനുഗ്രഹവും നൽകട്ടെ."],
    "eid_ul_fitr": ["May your table be full, your heart be light and your home be filled with loved ones.",
                    "പെരുന്നാളിന്റെ സന്തോഷം നിങ്ങളുടെ വീട്ടിൽ എന്നും നിറഞ്ഞുനിൽക്കട്ടെ."],
    "vishu": ["May your Vishukkani be bright with gold, konna flowers and a year full of good fortune.",
              "കണിക്കൊന്ന പോലെ പൊന്നിൻ തിളക്കമുള്ള ഒരു വർഷം നിങ്ങൾക്ക് ലഭിക്കട്ടെ."],
    "easter": ["May the hope of Easter fill your home with new beginnings, peace and gentle joy.",
               "ഉയിർപ്പിന്റെ പ്രത്യാശ നിങ്ങളുടെ ജീവിതത്തിൽ പുതിയ വെളിച്ചം നിറയ്ക്കട്ടെ."],
    "eid_al_adha": ["May the spirit of sacrifice and sharing bring blessings to you and your family.",
                    "ത്യാഗത്തിന്റെയും സ്നേഹത്തിന്റെയും ഈ ദിനം നിങ്ങൾക്ക് അനുഗ്രഹമാകട്ടെ."],
    "independence_day": ["Grateful for the freedom we share and for people like you who make every day better.",
                         "സ്വാതന്ത്ര്യത്തിന്റെ മധുരം എന്നും നമ്മോടൊപ്പം ഉണ്ടാകട്ടെ. ജയ് ഹിന്ദ്!"],
    "onam": ["May this Onam bring a full sadya, a bright pookkalam and the warmth of family around you.",
             "മാവേലി നാടുവാണീടും കാലം പോലെ സമൃദ്ധിയും സന്തോഷവും നിങ്ങളുടെ വീട്ടിൽ നിറയട്ടെ."],
    "diwali": ["May a thousand diyas light up your home and every corner of your life this Diwali.",
               "ദീപങ്ങളുടെ വെളിച്ചം നിങ്ങളുടെ ജീവിതത്തിൽ എന്നും പ്രകാശം പരത്തട്ടെ."],
    "kerala_piravi": ["Proud of our green, golden Kerala and of the people who make it home.",
                      "നമ്മുടെ കേരളം, നമ്മുടെ അഭിമാനം — പിറന്നാൾ ആശംസകൾ, ദൈവത്തിന്റെ സ്വന്തം നാടിന്."],
    "christmas": ["May the peace of Christmas stay with you long after the stars and carols are packed away.",
                  "സ്നേഹവും സമാധാനവും നിറഞ്ഞ ഒരു ക്രിസ്മസ് നിങ്ങൾക്കും കുടുംബത്തിനും നേരുന്നു."],
    "annual_function": ["Thank you for being part of the DQD family — today is as much yours as ours.",
                        "നമ്മുടെ ഈ യാത്രയിൽ ഒപ്പം നിന്നതിന് ഹൃദയം നിറഞ്ഞ നന്ദി."],
}

# Personal wishes for the team — warm, everyday, nothing about games or work targets.
STAFF_WISHES = [
    "Take a slow breath today and enjoy every moment with the people who matter most.",
    "Thank you for the care you bring every single day — it never goes unnoticed.",
    "Wishing you good health, a peaceful mind and many reasons to smile.",
    "May your home be loud with laughter and your plate full of your favourite food.",
    "Here's to rest, family time and a long, happy chat with someone you love.",
    "May every small effort you make turn into something beautiful this year.",
    "Wishing you a day as kind and bright as the way you treat others.",
    "May you find time for yourself today — a good meal, a nap, a walk in the evening breeze.",
    "Sending you warm wishes for the festival and for every season after it.",
    "May the coming days bring you calm, courage and good news.",
    "നിങ്ങൾക്കും കുടുംബത്തിനും സന്തോഷവും സമാധാനവും നിറഞ്ഞ ദിനങ്ങൾ നേരുന്നു.",
    "എന്നും ചിരിയും സ്നേഹവും നിറഞ്ഞ ഒരു ജീവിതം ആശംസിക്കുന്നു.",
    "ആരോഗ്യവും ഐശ്വര്യവും എന്നും കൂടെയുണ്ടാകട്ടെ.",
    "നിങ്ങളുടെ ഓരോ സ്വപ്നവും പൂവണിയട്ടെ.",
]

# Quotes — (text, who). Short, well known, uplifting; Malayalam proverbs included.
QUOTES = [
    ("Arise, awake, and stop not till the goal is reached.", "Swami Vivekananda"),
    ("Excellence is a continuous process and not an accident.", "A. P. J. Abdul Kalam"),
    ("Where there is love there is life.", "Mahatma Gandhi"),
    ("Let us always meet each other with a smile, for the smile is the beginning of love.", "Mother Teresa"),
    ("Kindness is the language which the deaf can hear and the blind can see.", "Mark Twain"),
    ("Gratitude turns what we have into enough.", "Proverb"),
    ("The best way to find yourself is to lose yourself in the service of others.", "Mahatma Gandhi"),
    ("Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.", "A. P. J. Abdul Kalam"),
    ("Happiness is a direction, not a place.", "Sydney J. Harris"),
    ("Do small things with great love.", "Mother Teresa"),
    ("ഒത്തുപിടിച്ചാൽ മലയും പോരും. (Together, we can move even a mountain.)", "Malayalam proverb"),
    ("നിറകുടം തുളുമ്പില്ല. (A full pot never spills — the wise stay humble.)", "Malayalam proverb"),
    ("ഒരു ജാതി, ഒരു മതം, ഒരു ദൈവം മനുഷ്യന്. (One caste, one religion, one God for humankind.)", "Sree Narayana Guru"),
    ("വിദ്യകൊണ്ട് പ്രബുദ്ധരാകുക, സംഘടനകൊണ്ട് ശക്തരാകുക. (Be enlightened through education, strong through unity.)", "Sree Narayana Guru"),
    ("പതുക്കെ തിന്നാൽ പനയും തിന്നാം. (Slow and steady can eat even a palm tree.)", "Malayalam proverb"),
]

# Players: one message per festival (same for everyone), Malayalam slang + a nudge to book.
CUSTOMER_COPY = {
    "onam": ("Sadya kazhinjo? Ini ponnonam game night! 🌸",
             "Pookkalam ready, payasam ready — ini squad-um ready aakkanam! Onam holidays-il friends-ine vilichu oru adipoli session plan cheyyu. "
             "PS5, racing sim, pool — ellam ready. Scene contra aakkanda, slot munkoottí book cheyyu, machane!"),
    "vishu": ("Kani kandu, kaineettam kitti — ini oru kidilan game? 🌼",
              "Vishu vibe on aanu! Kaineettam kittiya paisa engane pwoli aakkam? Squad-ine kootti DQD-il vaa — "
              "oru rakshayumilla level fun guarantee. Slot book cheyyu, late aakkalle!"),
    "christmas": ("Carol kazhinju, ini game-ozhinja raathri illa! 🎄",
                  "Cake um wine um kazhinjal pinne entha plan? Christmas holidays-il gang-ine kootti DQD-il oru kidilan session. "
                  "Ithu vere level aakum — slot ippo thanne book cheyyu!"),
    "new_year": ("New year, new high score — ready aano? ✨",
                 "Puthiya varsham, puthiya resolution: kooduthal fun, kurachu tension! 2-nd week vare wait cheyyanda — "
                 "squad-ine vilikku, DQD-il first session book cheyyu. Adipoli start aakkam!"),
    "diwali": ("Lights on, game on! 🪔",
               "Diwali-kku padakkam mathram alla, screen-ilum fireworks venam! Friends-ine kootti vaa, "
               "oru pwoli session — slot book cheyyan marakkalle."),
    "eid_ul_fitr": ("Perunnal special: biriyani kazhinju game time! 🌙",
                    "Perunnal holidays-il cousins-ne kootti oru adipoli outing plan undo? DQD-il PS5, sim, pool — ellam ready. "
                    "Slot book cheyyu, ini scene contra illa!"),
    "eid_al_adha": ("Bakrid holidays = squad holidays! 🌙",
                    "Holiday kittiyal pinne veetil irikkano? Gang-ine kootti DQD-il vaa — oru kidilan session book cheyyu."),
    "easter": ("Easter holidays, egg-hunt kazhinju game-hunt! 🕊️",
               "Appam-um stew-um kazhinjal oru adipoli game session aayalo? Slot book cheyyu, family-ne um kootti vaa!"),
    "independence_day": ("Freedom to play! 🇮🇳",
                         "Holiday aanu, plan illengil DQD plan aakkam! Squad-ine vilichu oru pwoli session book cheyyu. Jai Hind!"),
    "republic_day": ("Holiday mood on! 🇮🇳",
                     "Long weekend-il veetil bore adikkano? DQD-il vaa — slot book cheyyu, fun guaranteed."),
    "kerala_piravi": ("Nammude Keralam, nammude game zone! 🌴",
                      "Kerala Piravi-kku oru local adipoli celebration — friends-ine kootti DQD-il vaa. Slot book cheyyu, machane!"),
    "ramadan": ("Ramadan Kareem 🌙",
                "Nombu thurannittu oru relaxed evening venel DQD open aanu. Late night slots book cheyyam — pwoli vibe guaranteed."),
    "annual_function": ("DQD Fest is here! 🎉",
                        "Nammude fest aanu — special events, fun, prizes! Slot book cheyyu, gang-ine kootti vaa!"),
}
DEFAULT_COPY = ("Festival vibes at DQD ✨", "Holiday aanu — squad-ine vilichu oru adipoli session book cheyyu!")


def _pick_pairs(season, year, n):
    """n distinct (wish, quote) index pairs, shuffled the same way for this festival/year."""
    pairs = [(w, q) for w in range(len(STAFF_WISHES)) for q in range(len(QUOTES))]
    rng = random.Random(int(hashlib.sha1(f"{season}-{year}".encode()).hexdigest()[:8], 16))
    rng.shuffle(pairs)
    # spread them so neighbours don't share a wish or a quote when possible
    out, used_w, used_q = [], set(), set()
    for p in pairs:
        if len(out) >= n:
            break
        if (p[0] in used_w or p[1] in used_q) and len(used_w) < len(STAFF_WISHES) and len(used_q) < len(QUOTES):
            continue
        out.append(p); used_w.add(p[0]); used_q.add(p[1])
    for p in pairs:  # top up if we ran out of fresh wishes/quotes
        if len(out) >= n:
            break
        if p not in out:
            out.append(p)
    return out


def staff_message(season, year, index):
    title, title_ml, emoji = TITLES.get(season, ("Season's greetings", "ആശംസകൾ", "✨"))
    w, q = _pick_pairs(season, year, index + 1)[index]
    lines = FESTIVAL_LINES.get(season, ["Wishing you joy and peace this festive season."])
    return {
        "title": title, "title_ml": title_ml, "emoji": emoji,
        "festival_line": lines[index % len(lines)],
        "festival_line_ml": lines[1] if len(lines) > 1 and index % len(lines) == 0 else "",
        "wish": STAFF_WISHES[w], "quote": QUOTES[q][0], "quote_by": QUOTES[q][1], "key": f"w{w}-q{q}",
    }


def customer_message(season):
    title, title_ml, emoji = TITLES.get(season, ("Season's greetings", "ആശംസകൾ", "✨"))
    head, body = CUSTOMER_COPY.get(season, DEFAULT_COPY)
    return {"title": title, "title_ml": title_ml, "emoji": emoji, "headline": head, "body": body}


def staff_recipients():
    from hub.models import User

    return list(User.objects.filter(role__in=["admin", "super_admin"], status="active").exclude(email__isnull=True)
                .exclude(email="").order_by("created_at", "email"))


def customer_recipients(now=None):
    from hub.models import Booking, User

    now = now or timezone.now()
    recent = Booking.objects.filter(status=Booking.Status.COMPLETED, end_at__gte=now - timedelta(days=CUSTOMER_WINDOW_DAYS)).exclude(user=None)
    return list(User.objects.filter(role="user", status="active", pk__in=recent.values("user")).exclude(email__isnull=True)
                .exclude(email="").order_by("email"))


def _log(season, year, user, audience, key):
    from hub.models import SeasonGreeting

    try:
        SeasonGreeting.objects.create(season=season, year=year, user=user, audience=audience, message_key=key[:40])
        return True
    except IntegrityError:
        return False  # already greeted (another worker got there first)


def send_season_greetings(season, year=None, *, staff=True, customers=True, dry_run=False):
    """Send the festival mails. Returns {"staff": n, "customers": n, "skipped": n}."""
    from hub.models import SeasonGreeting
    from hub.services import emails

    year = year or timezone.localdate().year
    done = set(SeasonGreeting.objects.filter(season=season, year=year).values_list("user_id", flat=True))
    out = {"staff": 0, "customers": 0, "skipped": 0}
    if staff:
        people = staff_recipients()
        for i, u in enumerate(people):
            if u.pk in done:
                out["skipped"] += 1
                continue
            msg = staff_message(season, year, i)
            if dry_run:
                out["staff"] += 1
                continue
            if not _log(season, year, u, "staff", msg["key"]):
                out["skipped"] += 1
                continue
            ok = emails.send("season_staff", u.email, f"{msg['title']}, {u.first_name or u.full_name}! {msg['emoji']} — {msg['title_ml']}",
                             {"name": u.first_name or u.full_name, **msg})
            if not ok:  # email limit reached — let a later run try this person again
                SeasonGreeting.objects.filter(season=season, year=year, user=u).delete()
                out["skipped"] += 1
                continue
            out["staff"] += 1
    if customers:
        people = [u for u in customer_recipients() if u.pk not in done]
        msg = customer_message(season)
        if dry_run:
            out["customers"] = len(people)
            return out
        fresh = [u for u in people if _log(season, year, u, "customer", "festival")]
        out["skipped"] += len(people) - len(fresh)
        if fresh:
            from hub.services import broadcasts

            broadcasts.deliver_to(
                fresh, subject=f"{msg['headline']}", message=f"{msg['title']}! {msg['title_ml']}\n\n{msg['body']}",
                link=f"{settings.FRONTEND_URL}/games", template="season_customer", context=msg, source="season",
                audience={"season": season, "completed_within_days": CUSTOMER_WINDOW_DAYS})
        out["customers"] = len(fresh)
    logger.info("season greetings %s %s: %s", season, year, out)
    return out
