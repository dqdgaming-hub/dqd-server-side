"""Festival greetings by email, sent on the festival day (after the daily season check at 12:05 AM).

1. Staff & admins first — a wish + a quote picked for that festival, never about games; no two people get the same pair while pairs last.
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
    "valentines_day": ("Happy Valentine's Day", "പ്രണയദിനാശംസകൾ", "💖"),
    "ramadan": ("Ramadan Kareem", "റമദാൻ കരീം", "🌙"),
    "eid_ul_fitr": ("Eid Mubarak", "ഈദ് മുബാറക്", "🌙"),
    "vishu": ("Happy Vishu", "വിഷു ആശംസകൾ", "🌼"),
    "easter": ("Happy Easter", "ഈസ്റ്റർ ആശംസകൾ", "🕊️"),
    "eid_al_adha": ("Eid Mubarak", "ബക്രീദ് ആശംസകൾ", "🌙"),
    "independence_day": ("Happy Independence Day", "സ്വാതന്ത്ര്യദിനാശംസകൾ", "🇮🇳"),
    "onam": ("Happy Onam", "ഓണാശംസകൾ", "🌸"),
    "vijayadashami": ("Happy Navaratri & Vijayadashami", "നവരാത്രി, വിജയദശമി ആശംസകൾ", "📚"),
    "diwali": ("Happy Diwali", "ദീപാവലി ആശംസകൾ", "🪔"),
    "halloween": ("Happy Halloween", "ഹാലോവീൻ ആശംസകൾ", "🎃"),
    "kerala_piravi": ("Happy Kerala Piravi", "കേരളപ്പിറവി ആശംസകൾ", "🌴"),
    "christmas": ("Merry Christmas", "ക്രിസ്മസ് ആശംസകൾ", "🎄"),
    "annual_function": ("Happy DQD Fest", "ആഘോഷാശംസകൾ", "🎉"),
}

# Mail theme per festival: page, card, accent, second accent, ink on accent, ornament row (text only — no images,
# so the mail reads like a personal card and stays out of Gmail's Promotions tab).
THEMES = {
    "new_year": ("#0d1030", "#161a45", "#f2c14e", "#8ad1f0", "#0d1030", "✦ ✧ ✦ ✧ ✦"),
    "republic_day": ("#f6f2ea", "#ffffff", "#ff9933", "#138808", "#ffffff", "◆ ◇ ◆ ◇ ◆"),
    "valentines_day": ("#2a0d17", "#3a1220", "#ff5e7e", "#ffb3c6", "#2a0d17", "♥ ♡ ♥ ♡ ♥"),
    "ramadan": ("#0b1f2a", "#11303f", "#f4d98f", "#7fc8b6", "#0b1f2a", "☾ ✦ ☾ ✦ ☾"),
    "eid_ul_fitr": ("#0b2a24", "#113b33", "#f4d98f", "#7fd0b0", "#0b2a24", "☾ ✦ ☾ ✦ ☾"),
    "vishu": ("#fff8dc", "#ffffff", "#e0a800", "#3f9b3a", "#ffffff", "❀ ✿ ❀ ✿ ❀"),
    "easter": ("#fdf3f8", "#ffffff", "#c86fa8", "#7cc4e8", "#ffffff", "✿ ❀ ✿ ❀ ✿"),
    "eid_al_adha": ("#0b2a24", "#113b33", "#f4d98f", "#7fd0b0", "#0b2a24", "☾ ✦ ☾ ✦ ☾"),
    "independence_day": ("#f6f2ea", "#ffffff", "#ff9933", "#138808", "#ffffff", "◆ ◇ ◆ ◇ ◆"),
    "onam": ("#fff6e6", "#ffffff", "#e8742c", "#3f9b3a", "#ffffff", "❀ ✿ ❀ ✿ ❀"),
    "vijayadashami": ("#fff4e0", "#ffffff", "#e8742c", "#b8860b", "#ffffff", "✺ ❀ ✺ ❀ ✺"),
    "diwali": ("#1e0f05", "#2c1708", "#ffb347", "#ff6f3c", "#1e0f05", "✦ ✺ ✦ ✺ ✦"),
    "halloween": ("#140c1c", "#1f1329", "#ff7a1a", "#a78bfa", "#140c1c", "✦ ☾ ✦ ☾ ✦"),
    "kerala_piravi": ("#effaf0", "#ffffff", "#2e8b57", "#e0a800", "#ffffff", "❦ ✿ ❦ ✿ ❦"),
    "christmas": ("#0e2418", "#14331f", "#e5484d", "#f2c14e", "#ffffff", "❄ ✦ ❄ ✦ ❄"),
    "annual_function": ("#0b1e28", "#12303f", "#29aae4", "#f2c14e", "#0b1e28", "✦ ✧ ✦ ✧ ✦"),
}
DEFAULT_THEME = THEMES["annual_function"]


def theme(season):
    page, card, accent, accent2, on_accent, ornament = THEMES.get(season, DEFAULT_THEME)
    light = page.startswith("#f") or page.startswith("#e")
    return {"page": page, "card": card, "accent": accent, "accent2": accent2, "on_accent": on_accent, "ornament": ornament,
            "ink": "#2a2522" if light else "#f5f1ea", "soft": "#5f5650" if light else "#cfc7bb", "line": "#eadfce" if light else "#ffffff22"}


# A line that belongs to the festival itself (staff mails open with one of these).
FESTIVAL_LINES = {
    "valentines_day": ["May your day be full of the people who make your heart light — partners, friends, family, all of them.",
                       "സ്നേഹം പങ്കുവെക്കുന്ന ഓരോ നിമിഷവും നിങ്ങളുടെ ജീവിതം കൂടുതൽ മനോഹരമാക്കട്ടെ."],
    "vijayadashami": ["Nine nights of light end in a day of new beginnings — may every first letter you write today lead to wisdom and success.",
                      "ഹരിശ്രീ കുറിക്കുന്ന ഈ പുണ്യദിനം അറിവിന്റെയും വിജയത്തിന്റെയും പുതിയ വാതിലുകൾ തുറക്കട്ടെ."],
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
    "halloween": ["May your night be full of good scares, better company and more treats than tricks.",
                  "പേടിയെക്കാൾ കൂടുതൽ ചിരിയും സന്തോഷവും നിറഞ്ഞ ഒരു ഹാലോവീൻ രാത്രി ആശംസിക്കുന്നു."],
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


# Wishes and quotes that belong to each festival, so every line in the mail fits the day it is for.
# STAFF_WISHES / QUOTES above are only the fallback for a festival missing here.
FESTIVAL_WISHES = {
    "new_year": ["May this year bring you good health, steady plans and plenty of reasons to celebrate.",
                 "Here's to a fresh start — new goals, old friends and the courage to try something new.",
                 "May every month of the new year give you one happy memory worth keeping.",
                 "Thank you for everything you gave last year. May this one give a lot back to you."],
    "republic_day": ["Proud to celebrate our Constitution and the freedom it gives each of us to grow.",
                     "May the spirit of unity we celebrate today stay with us all year.",
                     "Here's to a nation built by ordinary people doing their work with care — people like you.",
                     "Wishing you and your family a proud and peaceful Republic Day."],
    "valentines_day": ["May today remind you how loved you are — by family, friends and everyone you've been kind to.",
                       "Wishing you a day full of warm messages, sweet surprises and good company.",
                       "Love isn't only for couples — here's to all the people who make your life brighter.",
                       "May your heart be full today and every day after."],
    "ramadan": ["May the fasts be easy, the iftars joyful and the nights full of peace.",
                "Wishing you a month of patience, prayer and quiet gratitude.",
                "May every iftar bring your family closer and your heart lighter.",
                "May this Ramadan bring you strength, calm and many blessings."],
    "eid_ul_fitr": ["After a month of fasting, may your Eid be full of biriyani, laughter and family.",
                    "May Allah accept your fasts and prayers and fill your home with happiness.",
                    "Wishing you a sweet Eid with new clothes, warm hugs and long visits.",
                    "May the joy of Perunnal stay with you long after the celebrations end."],
    "vishu": ["May the first sight of your Vishukkani bring a year of plenty and good fortune.",
              "Wishing you golden konna flowers, a happy sadya and a generous kaineettam.",
              "May this Vishu bring new beginnings, good harvests and peace at home.",
              "Here's to a bright new year for you and your family — Vishu ashamsakal!"],
    "easter": ["May the joy of the risen Christ fill your heart and home with hope.",
               "Wishing you a peaceful Easter with family, good food and new beginnings.",
               "May Easter bring light after every dark day and hope for every tomorrow.",
               "Here's to new life, new hope and a happy Easter Sunday with your loved ones."],
    "eid_al_adha": ["May the spirit of sacrifice and sharing bring you peace and blessings this Bakrid.",
                    "Wishing you a blessed Eid al-Adha with family, prayers and a full table.",
                    "May Allah accept your prayers and reward your kindness many times over.",
                    "May this Bakrid bring your family closer and your home more joy."],
    "independence_day": ["Grateful for the freedom we enjoy and for everyone who fought for it.",
                         "May we always value our freedom and use it to make life better for others.",
                         "Here's to a free, proud and united India — and to you for being part of it.",
                         "Wishing you a happy Independence Day full of pride and hope."],
    "onam": ["May Maveli visit your home with prosperity, and may your sadya be the best one yet.",
             "Wishing you a bright pookkalam, a full sadya and lots of family time this Onam.",
             "May this Onam bring the equality and happiness of Maveli's land to your home.",
             "Here's to payasam, pookkalam and ponnonam memories with the people you love."],
    "vijayadashami": ["May Goddess Saraswati bless you with wisdom and every new beginning with success.",
                      "Wishing you a happy Vidyarambham — may today start something wonderful for you.",
                      "May good always win over evil, in the world and in our own hearts.",
                      "May the light of Navaratri guide every step you take this year."],
    "diwali": ["May the lights of Diwali fill your home with happiness and your year with success.",
               "Wishing you a bright Diwali full of sweets, family and joyful moments.",
               "May every diya you light today brighten the days ahead.",
               "Here's to light over darkness and hope over worry — Happy Diwali."],
    "halloween": ["May your Halloween be full of treats, laughter and only the friendly kind of fright.",
                  "Wishing you a cosy night of costumes, candy and the people who make you laugh the loudest.",
                  "Here's to facing every fear with a smile — and a torch, just in case.",
                  "May the only ghosts you meet tonight be the ones in a good story."],
    "kerala_piravi": ["Happy birthday to our Kerala — proud of our land, our language and our people.",
                      "May God's Own Country stay green, kind and full of good people like you.",
                      "Wishing you a proud Kerala Piravi with family, good food and Malayalam songs.",
                      "Here's to our backwaters, hills and the warmth that makes Kerala home."],
    "christmas": ["May the peace and joy of Christmas fill your home tonight and all year.",
                  "Wishing you carols, cake and a cosy Christmas with the people you love.",
                  "May the star of Christmas guide you to a happy and peaceful new year.",
                  "Here's to giving, sharing and a warm Christmas full of love."],
    "annual_function": ["Thank you for being part of our story — today we celebrate you as much as DQD.",
                        "May this fest be full of fun, laughter and new memories with the team.",
                        "Here's to how far we've come together, and to everything still ahead.",
                        "Wishing you a great fest day — you helped build everything we're celebrating."],
}

FESTIVAL_QUOTES = {
    "new_year": [("And now we welcome the new year, full of things that have never been.", "Rainer Maria Rilke"),
                 ("Tomorrow is the first blank page of a 365-page book. Write a good one.", "Brad Paisley"),
                 ("Well begun is half done.", "Aristotle")],
    "republic_day": [("Constitution is not a mere lawyers' document; it is a vehicle of life, and its spirit is always the spirit of age.", "B. R. Ambedkar"),
                     ("Together, we can move even a mountain.", "Malayalam proverb"),
                     ("Excellence is a continuous process and not an accident.", "A. P. J. Abdul Kalam")],
    "valentines_day": [("Where there is love there is life.", "Mahatma Gandhi"),
                       ("Let us always meet each other with a smile, for the smile is the beginning of love.", "Mother Teresa"),
                       ("Love is composed of a single soul inhabiting two bodies.", "Aristotle")],
    "ramadan": [("The best of you are those who are best to their families.", "Prophet Muhammad"),
                ("Patience is the key to relief.", "Arabic proverb"),
                ("Gratitude turns what we have into enough.", "Proverb")],
    "eid_ul_fitr": [("The best of people are those who bring the most benefit to others.", "Prophet Muhammad"),
                    ("Gratitude turns what we have into enough.", "Proverb"),
                    ("Where there is love there is life.", "Mahatma Gandhi")],
    "vishu": [("Well begun is half done.", "Aristotle"),
              ("Every new beginning comes from some other beginning's end.", "Seneca"),
              ("Gratitude turns what we have into enough.", "Proverb")],
    "easter": [("He is not here; he has risen.", "Luke 24:6"),
               ("Easter says you can put truth in a grave, but it won't stay there.", "Clarence W. Hall"),
               ("Do small things with great love.", "Mother Teresa")],
    "eid_al_adha": [("Whoever is not grateful to people is not grateful to God.", "Prophet Muhammad"),
                    ("The best way to find yourself is to lose yourself in the service of others.", "Mahatma Gandhi"),
                    ("Gratitude turns what we have into enough.", "Proverb")],
    "independence_day": [("At the stroke of the midnight hour, when the world sleeps, India will awake to life and freedom.", "Jawaharlal Nehru"),
                         ("Arise, awake, and stop not till the goal is reached.", "Swami Vivekananda"),
                         ("Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.", "A. P. J. Abdul Kalam")],
    "onam": [("When Maveli ruled the land, all the people were equal.", "Onam folk song"),
             ("Sell even your land, but celebrate Onam with a feast.", "Malayalam proverb"),
             ("Together, we can move even a mountain.", "Malayalam proverb")],
    "vijayadashami": [("Be enlightened through education, strong through unity.", "Sree Narayana Guru"),
                      ("Education is the most powerful weapon which you can use to change the world.", "Nelson Mandela"),
                      ("Arise, awake, and stop not till the goal is reached.", "Swami Vivekananda")],
    "diwali": [("Darkness cannot drive out darkness; only light can do that.", "Martin Luther King Jr."),
               ("Thousands of candles can be lit from a single candle, and the life of the candle will not be shortened.", "Buddhist saying"),
               ("Happiness is a direction, not a place.", "Sydney J. Harris")],
    "halloween": [("The only thing we have to fear is fear itself.", "Franklin D. Roosevelt"),
                  ("Laughter is the shortest distance between two people.", "Victor Borge"),
                  ("A joy that's shared is a joy made double.", "English proverb")],
    "kerala_piravi": [("One caste, one religion, one God for humankind.", "Sree Narayana Guru"),
                      ("Together, we can move even a mountain.", "Malayalam proverb"),
                      ("A full pot never spills — the wise stay humble.", "Malayalam proverb")],
    "christmas": [("Glory to God in the highest, and on earth peace, good will toward men.", "Luke 2:14"),
                  ("Peace on earth will come to stay, when we live Christmas every day.", "Helen Steiner Rice"),
                  ("Do small things with great love.", "Mother Teresa")],
    "annual_function": [("Alone we can do so little; together we can do so much.", "Helen Keller"),
                        ("Coming together is a beginning, staying together is progress, and working together is success.", "Henry Ford"),
                        ("Together, we can move even a mountain.", "Malayalam proverb")],
}

# Players: one message per festival (same for everyone), Malayalam slang + a nudge to book.
CUSTOMER_COPY = {
    "valentines_day": ("Player 2 has entered the game 💖",
                       "Dinner date classic aanu — pakshe co-op date aanu ippo trend! Ningalude favourite person-ine kootti DQD-il vaa: "
                       "racing sim-il oru friendly race, PS5-il oru team-up, illengil oru pool challenge — tholkkunnavar dessert vaangikkanam. "
                       "Couples-um best friends-um ellarum welcome. Slot munkoottí book cheyyu, evening slots pettennu theerum!"),
    "vijayadashami": ("Harisree kurichu, ini puthiya high score! 📚",
                      "Navaratri-yude ombathu raathrikalum kazhinju, Vijayadashami — ellam puthiyathayi thudangan pattiya divasam! "
                      "Pooja holidays-il books-inu oru break kodukku, squad-ine kootti DQD-il vaa. Puthiya game padikkam, "
                      "pazhaya record thakarkkam — slot ippo thanne book cheyyu!"),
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
    "halloween": ("Trick or treat? DQD-il treat maathram! 🎃",
                  "Pretham-um bhootham-um okke pedi aano? Game-ile boss fight-ine pedikkanda! Halloween night-il squad-ine kootti "
                  "DQD-il vaa — horror game marathon, PS5, VR, racing sim — ellam ready. Slot ippo thanne book cheyyu, machane!"),
    "kerala_piravi": ("Nammude Keralam, nammude game zone! 🌴",
                      "Kerala Piravi-kku oru local adipoli celebration — friends-ine kootti DQD-il vaa. Slot book cheyyu, machane!"),
    "ramadan": ("Nombu thurannittu oru chill evening? 🌙",
                "Nombu thurannittu oru relaxed evening venel DQD open aanu. Late night slots book cheyyam — pwoli vibe guaranteed."),
    "annual_function": ("DQD Fest is here! 🎉",
                        "Nammude fest aanu — special events, fun, prizes! Slot book cheyyu, gang-ine kootti vaa!"),
}
DEFAULT_COPY = ("Festival vibes at DQD ✨", "Holiday aanu — squad-ine vilichu oru adipoli session book cheyyu!")


def _lists(season):
    return FESTIVAL_WISHES.get(season, STAFF_WISHES), FESTIVAL_QUOTES.get(season, QUOTES)


def _pick_pairs(season, year, n):
    """n (wish, quote) index pairs for this festival, distinct while they last, shuffled the same way for this festival/year."""
    wishes, quotes = _lists(season)
    pairs = [(w, q) for w in range(len(wishes)) for q in range(len(quotes))]
    rng = random.Random(int(hashlib.sha1(f"{season}-{year}".encode()).hexdigest()[:8], 16))
    rng.shuffle(pairs)
    # spread them so neighbours don't share a wish or a quote when possible
    out, used_w, used_q = [], set(), set()
    for p in pairs:
        if len(out) >= n:
            break
        if (p[0] in used_w or p[1] in used_q) and len(used_w) < len(wishes) and len(used_q) < len(quotes):
            continue
        out.append(p); used_w.add(p[0]); used_q.add(p[1])
    for p in pairs:  # top up with the remaining pairs
        if len(out) >= n:
            break
        if p not in out:
            out.append(p)
    while len(out) < n:  # more people than pairs: start again from the top
        out.append(out[len(out) % len(pairs)])
    return out


def staff_message(season, year, index):
    title, title_ml, emoji = TITLES.get(season, ("Season's greetings", "ആശംസകൾ", "✨"))
    wishes, quotes = _lists(season)
    w, q = _pick_pairs(season, year, index + 1)[index]
    lines = FESTIVAL_LINES.get(season, ["Wishing you joy and peace this festive season."])
    return {
        "title": title, "title_ml": title_ml, "emoji": emoji,
        "festival_line": lines[index % len(lines)],
        "festival_line_ml": lines[1] if len(lines) > 1 and index % len(lines) == 0 else "",
        "wish": wishes[w], "quote": quotes[q][0], "quote_by": quotes[q][1], "key": f"w{w}-q{q}",
        "theme": theme(season),
    }


def customer_message(season):
    title, title_ml, emoji = TITLES.get(season, ("Season's greetings", "ആശംസകൾ", "✨"))
    head, body = CUSTOMER_COPY.get(season, DEFAULT_COPY)
    return {"title": title, "title_ml": title_ml, "emoji": emoji, "headline": head, "body": body, "theme": theme(season)}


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
            ok = emails.send("season_staff", u.email, msg["title"], {"name": emails.friendly_name(u), **msg})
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
                fresh, subject=msg["title"], message=f"{msg['title']}! {msg['title_ml']}\n\n{msg['body']}",
                link=f"{settings.FRONTEND_URL}/games", template="season_customer", context=msg, source="season",
                audience={"season": season, "completed_within_days": CUSTOMER_WINDOW_DAYS})
        out["customers"] = len(fresh)
    logger.info("season greetings %s %s: %s", season, year, out)
    return out
