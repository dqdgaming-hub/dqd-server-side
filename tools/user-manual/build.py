"""Build the DQD Gaming Hub user manual PDF (players + admin) from the screenshots in ./shots."""
import sys
from pathlib import Path

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Frame, Image as RLImage, KeepTogether, NextPageTemplate,
                                PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

HERE = Path(__file__).parent
SHOTS = HERE / "shots"
JPG = HERE / "jpg"
JPG.mkdir(exist_ok=True)
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "manual.pdf"

pdfmetrics.registerFont(TTFont("UI", "C:/Windows/Fonts/segoeui.ttf"))
pdfmetrics.registerFont(TTFont("UI-Bold", "C:/Windows/Fonts/segoeuib.ttf"))
pdfmetrics.registerFont(TTFont("UI-Semi", "C:/Windows/Fonts/seguisb.ttf"))
from reportlab.pdfbase.pdfmetrics import registerFontFamily  # noqa: E402

registerFontFamily("UI", normal="UI", bold="UI-Bold", italic="UI", boldItalic="UI-Bold")

INK = colors.HexColor("#1d2226")
MUTED = colors.HexColor("#5C6368")
BLUE = colors.HexColor("#1B87B8")   # darker than the site's #29AAE4 so text passes contrast on white
SOFT = colors.HexColor("#EAF6FC")
LINE = colors.HexColor("#D5DADD")
GREEN = colors.HexColor("#1E8E4F")
AMBER = colors.HexColor("#FFF6DD")

S = {
    "h1": ParagraphStyle("h1", fontName="UI-Bold", fontSize=24, leading=29, textColor=INK, spaceAfter=6),
    "h2": ParagraphStyle("h2", fontName="UI-Bold", fontSize=16, leading=21, textColor=INK, spaceBefore=4, spaceAfter=4),
    "h3": ParagraphStyle("h3", fontName="UI-Semi", fontSize=12.5, leading=17, textColor=BLUE, spaceBefore=6, spaceAfter=2),
    "body": ParagraphStyle("body", fontName="UI", fontSize=11, leading=16, textColor=INK, spaceAfter=5),
    "lead": ParagraphStyle("lead", fontName="UI", fontSize=12.5, leading=18, textColor=MUTED, spaceAfter=8),
    "bullet": ParagraphStyle("bullet", fontName="UI", fontSize=11, leading=15.5, textColor=INK, leftIndent=14, bulletIndent=3, spaceAfter=2.5),
    "cap": ParagraphStyle("cap", fontName="UI", fontSize=9, leading=12, textColor=MUTED, alignment=TA_CENTER, spaceAfter=8),
    "tip": ParagraphStyle("tip", fontName="UI", fontSize=10.5, leading=15, textColor=INK),
    "cell": ParagraphStyle("cell", fontName="UI", fontSize=9.8, leading=13, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="UI-Semi", fontSize=9.8, leading=13, textColor=INK),
    "kicker": ParagraphStyle("kicker", fontName="UI-Semi", fontSize=10, leading=13, textColor=BLUE, spaceAfter=2),
}

W, H = A4
M = 18 * mm
CW = W - 2 * M


class Doc(BaseDocTemplate):
    def __init__(self, path):
        super().__init__(str(path), pagesize=A4, leftMargin=M, rightMargin=M, topMargin=M + 4, bottomMargin=M,
                         title="DQD Gaming Hub — User Manual", author="DQD Gaming Hub",
                         subject="How to use the DQD Gaming Hub website, player dashboard and admin console",
                         keywords="DQD Gaming Hub, user manual, booking, loyalty points, admin, staff", lang="en-IN")
        frame = Frame(M, M, CW, H - 2 * M - 4, id="f")
        self.addPageTemplates([PageTemplate("cover", [frame], onPage=self.cover_bg),
                               PageTemplate("page", [frame], onPage=self.chrome)])
        self.part_starts = {}  # page -> part title, carried between multiBuild passes

    def cover_bg(self, c, d):
        c.saveState()
        c.setFillColor(colors.HexColor("#1d2226"))
        c.rect(0, 0, W, H, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#29AAE4"))
        c.rect(0, H - 9 * mm, W, 9 * mm, fill=1, stroke=0)
        c.restoreState()

    def chrome(self, c, d):
        c.saveState()
        c.setStrokeColor(LINE)
        c.line(M, H - M + 2, W - M, H - M + 2)
        c.setFont("UI", 8.5)
        c.setFillColor(MUTED)
        c.drawString(M, H - M + 6, "DQD Gaming Hub — User Manual")
        starts = [pg for pg in self.part_starts if pg <= d.page]
        c.drawRightString(W - M, H - M + 6, self.part_starts[max(starts)] if starts else "")
        c.drawCentredString(W / 2, M - 10, f"Page {d.page}")
        c.restoreState()

    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and getattr(f, "_toc", None):
            level, text, key = f._toc
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=level > 0)
            self.notify("TOCEntry", (level, text, self.page, key))
            if level == 0:
                self.part_starts[self.page] = text


_n = [0]


def heading(text, level=1, style=None):
    _n[0] += 1
    p = Paragraph(text, style or (S["h1"] if level == 0 else S["h2"]))
    p._toc = (level, text, f"h{_n[0]}")
    return p


def shot(name, caption, width=CW, max_h=118 * mm):
    src = SHOTS / f"{name}.png"
    dst = JPG / f"{name}.jpg"
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        im = Image.open(src).convert("RGB")
        im.thumbnail((1500, 1500))
        im.save(dst, "JPEG", quality=78, optimize=True)
    iw, ih = Image.open(dst).size
    w = width
    h = w * ih / iw
    if h > max_h:
        h = max_h
        w = h * iw / ih
    img = RLImage(str(dst), width=w, height=h)
    frame = Table([[img]], colWidths=[w + 2])
    frame.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, LINE), ("LEFTPADDING", (0, 0), (-1, -1), 1), ("RIGHTPADDING", (0, 0), (-1, -1), 1),
                               ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    return [frame, Paragraph(caption, S["cap"])]


def phones(names_caps):
    cells = []
    for name, cap in names_caps:
        cells.append(shot(name, cap, width=CW / len(names_caps) - 10, max_h=105 * mm))
    t = Table([cells], colWidths=[CW / len(names_caps)] * len(names_caps))
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    return [t]


def p(text, style="body"):
    return Paragraph(text, S[style])


def bullets(items):
    return [Paragraph(i, S["bullet"], bulletText="•") for i in items]


def steps(items):
    return [Paragraph(i, S["bullet"], bulletText=f"{n}.") for n, i in enumerate(items, 1)]


def tip(text, kind="Tip"):
    bg = AMBER if kind in ("Good to know", "Important") else SOFT
    t = Table([[Paragraph(f"<b>{kind}:</b> {text}", S["tip"])]], colWidths=[CW])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), bg), ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    return [Spacer(1, 3), t, Spacer(1, 6)]


def table(rows, widths, head=True):
    data = [[Paragraph(str(c), S["cellb"] if (head and r == 0) else S["cell"]) for c in row] for r, row in enumerate(rows)]
    t = Table(data, colWidths=widths, repeatRows=1 if head else 0)
    style = [("GRID", (0, 0), (-1, -1), 0.5, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
             ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
             ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    if head:
        style.append(("BACKGROUND", (0, 0), (-1, 0), SOFT))
    t.setStyle(TableStyle(style))
    return [t, Spacer(1, 8)]


def section(title, intro, image=None, caption="", can=None, perm=None, extra=None, level=1):
    """One screen: heading, what it's for, screenshot, what you can do."""
    top = [heading(title, level)]
    if perm:
        top.append(p(f"<font color='#5C6368'>Sidebar: <b>{perm[0]}</b> · Staff permission needed: <b>{perm[1]}</b></font>"))
    top.append(p(intro))
    if image:
        top += shot(image, caption)
    out = [CondPageBreak(60 * mm), KeepTogether(top)]
    if can:
        out.append(p("<b>What you can do here</b>", "h3"))
        out += bullets(can)
    if extra:
        out += extra
    out.append(Spacer(1, 6))
    return out


# ───────────────────────────────── content ─────────────────────────────────
story = []

# Cover
story += [Spacer(1, 52 * mm),
          Paragraph("<font color='#29AAE4'>DQD GAMING HUB</font>", ParagraphStyle("k", fontName="UI-Semi", fontSize=14, leading=18, textColor=colors.white)),
          Spacer(1, 6),
          Paragraph("User Manual", ParagraphStyle("t", fontName="UI-Bold", fontSize=44, leading=50, textColor=colors.white)),
          Spacer(1, 10),
          Paragraph("Everything you can do on the website, in the player dashboard and in the admin console, explained step by step with screenshots.",
                    ParagraphStyle("s", fontName="UI", fontSize=15, leading=22, textColor=colors.HexColor("#C9D1D6"))),
          Spacer(1, 26),
          Paragraph("Part A — Players and visitors<br/>Part B — Admins and staff<br/>Part C — Quick reference",
                    ParagraphStyle("l", fontName="UI-Semi", fontSize=13, leading=21, textColor=colors.white)),
          Spacer(1, 70 * mm),
          Paragraph("Version 2.0 · December 2026", ParagraphStyle("v", fontName="UI", fontSize=10, leading=14, textColor=colors.HexColor("#9AA4AA"))),
          NextPageTemplate("page"), PageBreak()]

# How to use + contents
story += [p("HOW TO USE THIS MANUAL", "kicker"), p("Start here", "h1"),
          p("This manual is split into three parts. Jump straight to the part that matches you — you don't need to read it all.", "lead")]
story += table([
    ["If you are…", "Read", "You'll learn"],
    ["A visitor or player", "Part A", "Browse games, book with or without an account, use your dashboard, tickets and loyalty points."],
    ["Front-desk staff", "Part B, sections B1–B2 and the pages you have access to", "Sign in, handle bookings, scan tickets, update the live café."],
    ["Manager / super admin", "All of Part B", "Every admin page, staff permissions, logs, backups and settings."],
    ["Anyone in a hurry", "Part C", "One-page cheat sheets, booking statuses, permissions and common questions."],
], [44 * mm, 52 * mm, CW - 96 * mm])
story += [p("<b>Finding things fast</b>", "h3")]
story += bullets([
    "<b>Click any line in the contents</b> on the next page to jump to it. The PDF also has <b>bookmarks</b> — open the bookmarks / outline panel in your PDF reader.",
    "Press <b>Ctrl + F</b> (or <b>Cmd + F</b> on Mac) and type a word you see on screen, for example <i>Loyalty</i> or <i>Approve</i>. Names in this manual match the buttons and menu names on the site exactly.",
    "Each screen has the same layout: <b>what it is for</b>, a <b>screenshot</b>, then <b>what you can do here</b>.",
    "Blue boxes are tips. Yellow boxes are important things to know.",
])
story += tip("Screenshots were taken in the dark theme. If you use the light theme (the sun / moon button at the top), everything is in the same place — only the colours change.")
story += [PageBreak(), p("Contents", "h1")]
toc = TableOfContents()
toc.levelStyles = [ParagraphStyle("t0", fontName="UI-Bold", fontSize=12, leading=18, leftIndent=0, textColor=INK, spaceBefore=6),
                   ParagraphStyle("t1", fontName="UI", fontSize=10.5, leading=14.5, leftIndent=14, textColor=INK)]
toc.dotsMinLevel = 0
story += [toc, PageBreak()]

# ═════════════════ PART A ═════════════════
story += [heading("Part A — Players and visitors", 0), p("For anyone using the public website or the player dashboard.", "lead")]

story += section("A1. The home page", "The home page is the front door. The big buttons near the top are the fastest way to book.",
                 "pub-home", "The home page on a computer.",
                 can=["<b>Book without sign in</b> — pick a game and time, then send the request on WhatsApp. No account needed.",
                      "<b>View live café</b> — see which stations are free right now.",
                      "<b>Join free · earn points</b> — create an account for instant e-tickets and loyalty points.",
                      "Use the top menu: <b>Live café, Games, Events, Combos, Happy Hours, Menu, Reviews, Arcade</b>.",
                      "The green <b>Open now</b> badge shows today's opening hours.",
                      "The sun / moon button switches between dark and light theme. <b>Sign in</b> is at the top right.",
                      "Scroll down for featured games, upcoming events, combo deals, reviews and the footer links (About, Contact, FAQ, House rules, Terms, Privacy, Cancellation policy)."])
story += [CondPageBreak(120 * mm), p("<b>On a phone</b>", "h3"), p("The site works the same on phones. The menu sits in a bar at the bottom of the screen so it is always within reach of your thumb.")]
story += phones([("mob-home", "Home page on a phone."), ("mob-games", "Games list on a phone.")])

story += section("A2. Games", "Every game and setup you can play, grouped by category (PS5, racing sims, VR, PC, board games and more), with the price per player per hour.",
                 "pub-games", "Games, grouped by category.",
                 can=["Filter <b>By category</b>, or press <b>Expand all</b> to see everything.",
                      "Open a game card to see full details, players allowed and hourly rates.",
                      "Press <b>Book</b> (members) or the green <b>WhatsApp</b> button (no account) on any card."])
story += section("A3. A game, event or combo page", "Each item has its own page with photos, price, number of players and the booking buttons.",
                 "pub-detail", "An item page with the booking buttons on the right.",
                 can=["<b>Book without sign in</b> — choose date, time and number of people, then WhatsApp opens with your request already written. Staff confirm it with you.",
                      "<b>Sign in</b> to book instantly and get an e-ticket with a QR code.",
                      "<b>Share</b> the page with friends."])
story += tip("Booking without an account works, but you won't get an e-ticket or loyalty points. If your mobile number later matches an account, staff can still put the points on it.")
story += section("A4. Events", "Tournaments and special nights with a countdown, entry fee and prize details.", "pub-events", "Upcoming events with countdown timers.",
                 can=["See the date, time, entry fee and how many spots are left.", "Open an event to book your place or share it."])
story += section("A5. Combo packs", "Bundles of games, hours and snacks at a better price than buying them separately.", "pub-combos", "Combo packs show what's included and the saving.",
                 can=["Compare what each pack includes and how many players it covers.", "Book a pack, or send it on WhatsApp."])
story += section("A6. Private screening space", "A private room with a big screen and recliners for your group. It is booked only on WhatsApp.", "pub-spaces", "The private screening space.",
                 can=["See capacity, price per hour and what's included.", "Press <b>Book on WhatsApp</b> and fill in date, time and group size."],
                 extra=tip("DQD only rents the room and equipment. Bring your own streaming accounts or content.", "Good to know"))
story += section("A7. Happy hours", "Times of day when games are cheaper. The discount is added automatically when you book in that window.", "pub-happy", "Happy-hour windows on a timeline.",
                 can=["See today's discount windows and which games they apply to.", "Book inside the window — the lower price is applied for you."])
story += section("A8. Food & drinks menu", "Snacks and drinks served to your seat.", "pub-menu", "The food and drinks menu.",
                 can=["Filter by category (burgers, fries, drinks…).", "Order at the counter or from your seat during your session."])
story += section("A9. Live café", "A live 3D map of the café. Each station shows if it is free, booked, in use or under maintenance.", "pub-live", "The live café map and the station list.",
                 can=["Rotate and zoom the map, or switch to the 2D floor plan.", "Filter by area (PS5 zone, theatre, simulators, pool).",
                      "Press <b>Book a slot</b> to book a free station."])
story += section("A10. Reviews and feedback", "Read what other players say and tell us about your visit.", "pub-reviews", "Reviews from Google and from the site.",
                 can=["Read reviews, or press <b>Review us on Google</b>.", "<b>Write a review here</b> — it shows on the page after staff approve it.",
                      "The <b>Feedback</b> page lets you rate your visit and tell us what went wrong or right (name and contact are optional)."])
story += shot("pub-feedback", "The feedback page.")
story += section("A11. Arcade, About, Contact, FAQ and House rules", "Extra pages you can reach from the top menu and the footer.", "pub-arcade", "Arcade: free mini games you can play in the browser.",
                 can=["<b>Arcade</b> — quick browser games to warm up your thumbs.", "<b>About</b> — who we are.",
                      "<b>Contact</b> — call, WhatsApp, email and a map with directions.", "<b>FAQ</b> — answers to common questions (payment, cancelling, age limits).",
                      "<b>House rules</b>, <b>Terms</b>, <b>Privacy</b> and <b>Cancellation policy</b> — in the footer."])
story += shot("pub-contact", "The Contact page.")

# Accounts
story += section("A12. Create an account", "An account gives you instant e-tickets with a QR code, loyalty points, a birthday treat and your booking history.", "pub-signup", "Create your account in three short steps.",
                 extra=[p("<b>Step by step</b>", "h3")] + steps([
                     "Press <b>Sign in</b> at the top, then <b>Create one</b> (or go straight to the Sign-up page).",
                     "<b>About you</b>: first name, last name, gender and date of birth.",
                     "<b>Contact</b>: email and mobile number.",
                     "<b>Password</b>: at least 8 characters. The strength bar shows how strong it is.",
                     "We email you a 6-digit code. Type it in to finish. You're signed in straight away.",
                 ]) + tip("Prefer not to type? Use <b>Continue with Google</b> on the sign-in page."))
story += section("A13. Sign in and forgot password", "Sign in with your email or mobile number and your password.", "pub-login", "The sign-in page.",
                 can=["Type your <b>email or mobile number</b> and password, then <b>Sign in</b>.", "Or press <b>Continue with Google</b>.",
                      "<b>Forgot password?</b> — enter your email or mobile, get a reset code by email, and choose a new password."],
                 extra=tip("After several wrong passwords the account pauses for a short time to keep it safe. Wait a few minutes, or use Forgot password.", "Good to know"))
story += shot("pub-forgot", "Reset your password.")

# Player dashboard
story += section("A14. Your dashboard — Overview", "After signing in you land on your dashboard. The menu on the left (or the bar at the bottom on a phone) has five pages: Overview, Book a session, My bookings, Loyalty points and Profile.",
                 "ply-overview", "Player Overview.",
                 can=["Shortcut tiles: <b>Book</b>, <b>Tickets</b>, <b>Points</b> and <b>Food menu</b>.",
                      "See your <b>loyalty points</b>, how many bookings are coming up and any <b>happy hour</b> live right now.",
                      "Your level (Rookie, Pro…) grows with your points — it's just for fun.",
                      "On your birthday you'll see a special banner and your <b>birthday treat</b> (a discount set by the café).",
                      "The bell shows <b>notifications</b> from the café. <b>Need a hand?</b> opens WhatsApp."])
story += phones([("mob-dashboard", "Dashboard on a phone."), ("mob-book", "Booking on a phone.")])
story += section("A15. Book a session", "Book a game, event or combo pack and get your e-ticket.", "ply-book", "Choose what you'd like to book.",
                 extra=[p("<b>Step by step</b>", "h3")] + steps([
                     "Choose <b>Games</b>, <b>Events</b> or <b>Combos</b>, then tap the one you want.",
                     "<b>Pick a date</b> and <b>a start time</b>. Times that are full are greyed out.",
                     "Choose <b>How long?</b> (hours) and <b>How many players?</b>. Add player names if you like.",
                     "Check the price. Happy-hour and birthday discounts appear automatically.",
                     "If you have enough points, tick <b>Claim my points</b> to take money off.",
                     "Confirm. You'll see <b>Booking placed!</b> Once staff approve it, the e-ticket with QR code is emailed and appears in My bookings.",
                 ]) + tip("Payment is taken at the café (cash, UPI or card)."))
story += section("A16. My bookings", "All your bookings in one place.", "ply-bookings", "My bookings.",
                 can=["Switch between <b>Upcoming</b> and <b>Past &amp; cancelled</b>.",
                      "Open a booking to see the <b>QR ticket</b> — show it at the counter — or download the PDF ticket.",
                      "<b>Cancel</b> a booking that is still <i>Pending</i> or <i>Approved</i> and hasn't started yet. Any points you used come back to you."])
story += section("A17. Loyalty points", "You earn points every time you play. Spend them for money off later.", "ply-loyalty", "Your points balance and history.",
                 can=["See your balance and how many more points you need before you can claim.",
                      "See every point added or used, and why (a booking, a gift, a birthday…)."],
                 extra=[p("<b>How points work</b>", "h3")] + bullets([
                     "Each game gives points <b>per hour played</b>; each combo gives points <b>per booking</b>.",
                     "Points are added when your booking is <b>completed</b> (staff press Complete, or automatically 30 minutes after it ends).",
                     "Once you have the minimum (the café sets this, for example 100 points), you can claim them in blocks on your next booking. Each point is worth a set amount of money off (for example ₹1).",
                     "If a booking is cancelled or rejected, points earned from it are taken back and points you used are returned.",
                     "Staff may also send a WhatsApp message when they add points for you.",
                 ]))
story += section("A18. Profile", "Your personal details, photo and password.", "ply-profile", "Your profile.",
                 can=["Change your <b>profile picture</b> — upload a photo or pick a cartoon avatar.",
                      "Update your name, mobile, gender and <b>date of birth</b> (this unlocks the yearly birthday treat).",
                      "<b>Security</b> tab: change your password.",
                      "The progress ring shows how complete your profile is."])

# ═════════════════ PART B ═════════════════
story += [PageBreak(), heading("Part B — Admins and staff", 0),
          p("For the café team. You only see the pages your super admin has given you, so your menu may be shorter than the one shown here.", "lead")]
story += section("B1. Signing in to the admin console", "Staff and admins use the same Sign-in page as players.", None,
                 extra=steps([
                     "Go to the Sign-in page and enter your <b>work email</b> and password.",
                     "For extra safety, admins get a <b>6-digit code by email</b>. Type it in to finish signing in.",
                     "New staff receive a <b>temporary password</b> by email. Change it under <b>My profile → Security</b> after your first sign-in.",
                 ]) + tip("Locked out after too many wrong tries? Ask the super admin to press <b>Unlock sign-in</b> or <b>Reset password</b> on your staff entry.", "Important"))
story += section("B2. Finding your way around", "The console has a sidebar on the left, grouped into Overview, Catalogue, People, Messages, Business and System.",
                 "adm-dashboard", "The admin console with the sidebar on the left.",
                 can=["Click any sidebar item to open that page. The current page is highlighted.",
                      "Press <b>Ctrl + K</b> (or the <b>Jump to…</b> box) and type a page name to go there instantly.",
                      "The bell shows notifications; the house icon opens the public website; your avatar opens the profile menu, theme and <b>Sign out</b>.",
                      "On a phone, the main pages are in a bar at the bottom. Tap <b>More</b> for the rest."])
story += phones([("mob-admin", "The admin console on a phone.")])

story += [CondPageBreak(170 * mm), p("Overview", "h2")]
story += section("B3. Dashboard", "A live summary of the business today.", None, perm=("Dashboard", "Dashboard"),
                 can=["Today's bookings, bookings <b>waiting approval</b>, revenue this month and occupancy.",
                      "<b>Signed in now</b> — who is using the site right now and on which device (needs Customers or Website visitors permission).",
                      "Charts: <b>Bookings &amp; revenue — last 30 days</b>, <b>Peak hours</b>, <b>Top games</b>, <b>What people book</b> and <b>Visitor devices</b>.",
                      "<b>Coming up next</b> — the next sessions in the café. <b>Recent activity</b> — the latest log entries.",
                      "<b>Email usage</b> — how many emails are left today and this month."])
story += section("B4. Bookings", "Every booking from players, walk-ins and WhatsApp.", "adm-bookings", "The bookings list with status filters.", perm=("Bookings", "Bookings"),
                 can=["Filter by status: <b>All, Pending, Approved, Checked in, Completed, Cancelled</b>. Search by code, name, phone or game, and filter by type and date.",
                      "Open a booking to <b>Approve</b>, <b>Reject</b>, <b>Cancel</b>, <b>Check in</b> or <b>Complete</b> it.",
                      "<b>Mark as paid</b> (Cash, UPI or Card) or mark unpaid. <b>Resend</b> the ticket email.",
                      "<b>Send on WhatsApp</b> — opens WhatsApp with the booking details and e-ticket link ready to send. If the customer has no number, type it once and it's saved.",
                      "<b>New booking</b> — book for a registered customer or a <b>Guest / walk-in</b>. Tick <i>Approve now and email the ticket</i> for walk-ins you've already confirmed."])
story += shot("adm-bookings-new", "New booking: choose the customer, then the game and time.")
story += tip("Completing a booking adds the player's loyalty points. Bookings that are not completed by hand complete themselves 30 minutes after they end.")
story += section("B5. Ticket scanner", "Check players in by scanning the QR code on their e-ticket.", "adm-scanner", "Scan a ticket with the camera, or type the booking code.", perm=("Ticket scanner", "Ticket scanner"),
                 can=["Press <b>Start camera</b> and hold the customer's QR code up to it.",
                      "Or type the booking code (for example DQD-AB12C) and press <b>Check</b>.",
                      "The result shows if the ticket is valid and checks the player in. Invalid or used tickets are clearly flagged."])
story += section("B6. Live café", "Control what the public Live café map shows.", "adm-live", "Every station with its status and quick actions.", perm=("Live café", "Live café"),
                 can=["See every station as <b>Free</b>, <b>Reserved</b>, <b>Occupied</b> or <b>Maintenance</b>.",
                      "<b>Start session</b>, <b>Reserve</b>, <b>Close</b> or set <b>Maintenance</b> on a station.",
                      "Bookings update stations automatically. Staff can take over a booked session when players arrive.",
                      "<b>Change history</b> shows who changed what and when."])
story += section("B7. WhatsApp bookings", "Requests from visitors who booked without an account using the WhatsApp button.", "adm-leads", "WhatsApp booking requests waiting for a decision.", perm=("WhatsApp bookings", "WhatsApp bookings"),
                 can=["Tabs: <b>Waiting</b>, <b>Confirmed</b>, <b>Rejected</b> and <b>Visitors</b>.",
                      "<b>Confirm</b> a request to turn it into a real booking. If the mobile matches a registered player, the booking and points go to their account.",
                      "<b>Reject</b> requests you can't take. Mark a request as <b>contacted</b> once you've replied."])

story += [CondPageBreak(170 * mm), p("Catalogue", "h2")]
story += section("B8. Games", "The games and setups shown on the website and used for bookings.", "adm-games", "Games with their photo, rate and status.", perm=("Games", "Games"),
                 can=["<b>Add game</b> or <b>Edit</b> one: photo, title, category, description, default rate, players allowed.",
                      "<b>Hourly rates</b> — set a different price for each hour of the day.",
                      "<b>Loyalty points per hour</b> — points a player earns per hour played (0 = none).",
                      "<b>Feature</b> a game on the home page, <b>Suspend</b> it to hide it, or delete it."])
story += shot("adm-games-form", "Adding a game.")
story += section("B9. Screens & spaces", "The physical screens, consoles and rooms. They drive the Live café map and how many bookings can run at once.", "adm-screens", "Screens & spaces.", perm=("Screens & spaces", "Screens & spaces"),
                 can=["Add or edit a screen: name, type, capacity, which games run on it, photo.", "<b>Freeze</b> a screen (snowflake button) to stop new bookings on it while it's being repaired. It shows as <i>Frozen</i>.",
                      "Mark a space as a private screening room."])
story += section("B10. Events", "Tournaments and special nights.", "adm-events", "Events.", perm=("Events", "Events"),
                 can=["Add an event with date, start time, entry fee, prize, capacity and cover image.", "Edit, suspend or delete events. Past events drop off the public page automatically."])
story += section("B11. Combo packs", "Bundles of games and snacks.", "adm-combos", "Combo packs.", perm=("Combo packs", "Combo packs"),
                 can=["Set price and original price (shows the saving), duration, players, games included and perks.", "<b>Loyalty points per booking</b> for the pack."])
story += section("B12. Happy hours", "Discount windows that apply automatically.", "adm-happy", "Happy hours.", perm=("Happy hours", "Happy hours"),
                 can=["Add a window with days, start and end time, discount % and which games it applies to.", "<b>Pause</b> a happy hour without deleting it."])
story += section("B13. Food & drinks", "The menu shown on the website.", "adm-menu", "Food & drinks.", perm=("Food & drinks", "Food & drinks"),
                 can=["Add items with photo, category, price and optional original price.", "Hide items that are out of stock."])

story += [CondPageBreak(170 * mm), p("People", "h2")]
story += section("B14. Customers", "Every registered player.", "adm-customers", "Customers.", perm=("Customers", "Customers"),
                 can=["Search by name, email or mobile. Filter active / suspended.", "<b>Add customer</b> — they get a one-time password.",
                      "Open a customer to see their bookings, points, activity, sign-ins and devices.",
                      "<b>Update</b>, <b>Suspend</b>, <b>Unlock sign-in</b>, <b>Reset password</b> or <b>Delete</b>."])
story += section("B15. Loyalty points", "Give or take points by hand, and tell the player on WhatsApp.", "adm-loyalty", "Loyalty points: add or redeem on the left, history on the right.", perm=("Loyalty points", "Loyalty points"),
                 extra=[p("<b>Add or redeem points</b>", "h3")] + steps([
                     "Under <b>Add or redeem points</b>, type in <b>Find customer</b> and pick the player.",
                     "Enter <b>Points</b>: a positive number to give (for example 200), a negative number to take away (for example -500).",
                     "Add a <b>Reason</b> — the player sees it in their history.",
                     "<b>Optional:</b> tick <b>Also send on WhatsApp</b>. If the player has no mobile on file, type their WhatsApp number once — it's saved to their profile.",
                     "Press <b>Save</b>. If WhatsApp was ticked, WhatsApp opens with a ready message (points, reason and new balance). Press send in WhatsApp.",
                 ]) + shot("adm-loyalty-wa", "\"Also send on WhatsApp\" is optional. Leave it off to just save the points.") + [p("<b>Also on this page</b>", "h3")] + bullets([
                     "<b>Points held by customers</b> — total unused points.", "<b>Top members</b> — the players with the most points.",
                     "<b>History</b> — every points change. The green <b>Send</b> button on a row sends that update on WhatsApp later (works for booking rewards and birthday gifts too).",
                 ]) + tip("Players earn points automatically from completed bookings. Use this page for bonuses, apologies, gifts and manual redemptions."))
story += section("B16. Birthdays", "Who is celebrating, plus the automatic birthday treat for players.", "adm-birthdays", "Birthdays.", perm=("Birthdays", "Birthdays"),
                 can=["<b>Celebrating today</b>, <b>Coming up</b> (next 60 days) and <b>Belated wishes</b> (last 7 days). Filter Everyone / Players / Team.",
                      "<b>Wish</b> — opens WhatsApp with a birthday message.",
                      "<b>Gift</b> — give birthday loyalty points. Tick <b>Also send on WhatsApp</b> to tell them (optional).",
                      "<b>Player birthday treat</b> — set the discount % and how many days around the birthday it can be used."])
story += section("B17. Website visitors", "Who visits the website, from which device, and who is online.", "adm-visitors", "Website visitors.", perm=("Website visitors", "Website visitors"),
                 can=["Totals, a <b>Traffic — last 14 days</b> chart and the counters shown on the home page.",
                      "A list of visitors with device, IP, pages and email (if known). Filter by online, signed in, or with email.",
                      "Open a visitor to see their details, or open their activity in Activity logs."])
story += section("B18. Staff & permissions", "Add team members and choose exactly which sidebar pages each person can open. Super admin only.", "adm-staff", "Staff list with how many sections each person can open.", perm=("Staff & permissions", "super admin only"),
                 extra=[p("<b>Add a staff member</b>", "h3")] + steps([
                     "Press <b>Add staff</b>. Enter first name, last name, <b>work email</b> (used to sign in), mobile and date of birth.",
                     "Under <b>What can they access?</b> tick the pages they need. The list uses <b>the same names and groups as the sidebar</b>, so what you tick is exactly what they see.",
                     "Tick a group name (for example <b>Catalogue</b>) to turn on the whole group, or <b>Everything</b> for all pages.",
                     "<b>Staff &amp; permissions</b> and <b>Firewall</b> are shown with a lock — only the super admin can use them. <b>My profile</b> is always available.",
                     "Press <b>Add staff</b>. They get a temporary password by email.",
                 ]) + shot("adm-staff-form", "Permissions are grouped exactly like the sidebar.") + bullets([
                     "Edit someone to change their access — it applies on their next page load.",
                     "<b>Reset password</b>, <b>Suspend</b>, <b>Unlock sign-in</b> or <b>Delete</b> from the list.",
                 ]))

story += [CondPageBreak(170 * mm), p("Messages", "h2")]
story += section("B19. Mail", "A shared inbox to read, reply to and send email from the café's addresses.", "adm-mail", "Mail.", perm=("Mail", "Mail"),
                 can=["<b>Compose</b> a new email, reply or forward.", "Folders: Inbox, Sent, Archive, Spam, Trash. Add <b>labels</b>.",
                      "Super admins can add a <b>New inbox</b> (the address must be on a domain verified with the email provider)."])
story += section("B20. Notifications & emails", "Send a message to players — inside the app, by email, or both.", "adm-notify", "Notifications & emails.", perm=("Notifications & emails", "Notifications & emails"),
                 can=["<b>New message</b>: subject, message, optional button link and attachment.",
                      "<b>Who gets it</b>: all players or a filtered group (for example loyalty points at least 100, or played recently). The count updates as you filter.",
                      "Send <b>In-app notification</b>, <b>Email</b> or both. You'll be asked to confirm before it goes.",
                      "<b>Sent messages</b> shows delivery; retry emails that were paused at the daily email limit."])
story += section("B21. Feedback & reviews", "Feedback from the website and reviews waiting to be shown.", "adm-feedback", "Feedback & reviews.", perm=("Feedback & reviews", "Feedback & reviews"),
                 can=["Filter New / Read / Resolved. Mark feedback as read or resolved.", "<b>Show this review on the public Reviews page</b> to publish a review."])

story += [CondPageBreak(170 * mm), p("Business", "h2")]
story += section("B22. Revenue & expenses", "Money in and out.", "adm-finance", "Revenue & expenses.", perm=("Revenue & expenses", "Revenue & expenses"),
                 can=["Pick a period (this month, last 30 days, this year or custom dates).", "Totals for booking revenue, other income, expenses and profit.",
                      "<b>Add entry</b> for expenses or other income. The <b>Ledger</b> lists every entry; <b>Monthly overview</b> charts the last 12 months."])

story += [CondPageBreak(170 * mm), p("System", "h2")]
story += section("B23. Activity logs", "A full record of what happened on the site — by signed-in players and staff, by visitors without an account, and by the system.", "adm-logs", "Activity logs with the new filters.", perm=("Activity logs", "Activity logs"),
                 can=["Search by action, person or IP. Filter by area (bookings, auth, loyalty…) and by <b>Warnings</b> or <b>Errors</b>.",
                      "<b>Who</b>: Everyone, <b>Staff</b>, <b>Players</b>, <b>Visitors</b> (people without an account) or <b>System</b> (automatic jobs).",
                      "Pick a <b>From</b> and <b>To</b> date.",
                      "Click a visitor's short id to see <b>everything that one visitor did</b>."],
                 extra=[p("<b>What is recorded</b>", "h3")] + bullets([
                     "Sign-ins, failed sign-ins, sign-ups, codes sent, password changes and sign-outs.",
                     "Bookings, approvals, cancellations, check-ins, ticket downloads and WhatsApp messages sent.",
                     "Points earned, claimed, added by staff and points messages sent.",
                     "Page views on the website, form errors (which field was wrong — never what was typed), access denied, rate limits, server errors and browser crashes.",
                     "Every change staff make in the console.",
                 ]) + tip("Page views are kept for 90 days. All other log entries are kept."))
story += section("B24. Firewall", "Built-in protection against attacks. Super admin only.", "adm-firewall", "Firewall.", perm=("Firewall", "super admin only"),
                 can=["See blocked IPs, auto-bans, failed sign-ins in the last 24 hours and recent firewall events.",
                      "<b>Add rule</b> to block or always allow an IP or range. Remove a rule to unban."])
story += section("B25. Vitals", "Health of the server and the website.", "adm-vitals", "Vitals.", perm=("Vitals", "Vitals"),
                 can=["<b>Backend services</b>: database, cache, workers, email and more — green is good.", "<b>API response time</b> and <b>Server requests (last 5 min)</b>.",
                      "<b>This browser</b>: how the site performs on your device."])
story += section("B26. Backups", "Encrypted copies of all data.", "adm-backups", "Backups.", perm=("Backups", "Backups"),
                 can=["<b>Download a backup</b> — <b>Complete</b> (everything) or a <b>Date range</b>.", "<b>Backup history</b> lists past backups to download again.",
                      "A backup is emailed automatically on the 1st of every month.", "<b>Restore</b> is super admin only."],
                 extra=tip("Restoring replaces the current data with the backup. A safety copy is made first, but only restore when you're sure.", "Important"))
story += section("B27. Hours, season & settings", "Opening hours and how the site behaves.", "adm-settings", "Hours, season & settings.", perm=("Hours, season & settings", "Hours, season & settings"),
                 can=["<b>Opening hours</b> — normal hours, special days, and the <b>Open today</b> switch to close for the day.",
                      "<b>Season mode</b> — festival themes and effects (automatic, or pick one / turn off).",
                      "<b>Loyalty &amp; reviews</b> — minimum points to claim and the value of one point; Google review link.",
                      "<b>Home page counters</b>, <b>Festival greetings</b> and <b>Staff birthday wishes</b>."])
story += section("B28. My profile", "Your own details, photo and password.", "adm-profile", "My profile.", perm=("My profile", "always available"),
                 can=["Change your photo, name, mobile and date of birth.", "<b>Security</b>: change your password (do this after your first sign-in)."])

# ═════════════════ PART C ═════════════════
story += [PageBreak(), heading("Part C — Quick reference", 0)]
story += [heading("C1. Cheat sheet: players", 1)]
story += table([["I want to…", "Do this"],
                ["Book quickly without an account", "Home → <b>Book without sign in</b> → choose → send on WhatsApp"],
                ["Get an e-ticket", "Create an account → Dashboard → <b>Book a session</b>"],
                ["Show my ticket", "Dashboard → <b>My bookings</b> → open booking → QR code"],
                ["Cancel", "<b>My bookings</b> → <b>Cancel</b> (before the start time)"],
                ["Use my points", "When booking, tick <b>Claim my points</b> (once you reach the minimum)"],
                ["See free stations", "Top menu → <b>Live café</b>"],
                ["Change password", "Dashboard → <b>Profile</b> → <b>Security</b>"],
                ["Forgot password", "Sign in → <b>Forgot password?</b>"]], [62 * mm, CW - 62 * mm])
story += [heading("C2. Cheat sheet: front desk", 1)]
story += table([["I want to…", "Do this"],
                ["Approve a booking", "<b>Bookings</b> → filter <b>Pending</b> → open → <b>Approve</b>"],
                ["Check a player in", "<b>Ticket scanner</b> → <b>Start camera</b> → scan QR"],
                ["Book a walk-in", "<b>Bookings</b> → <b>New booking</b> → <b>Guest / walk-in</b>"],
                ["Send a ticket on WhatsApp", "Open the booking → <b>Send on WhatsApp</b>"],
                ["Confirm a WhatsApp request", "<b>WhatsApp bookings</b> → <b>Waiting</b> → <b>Confirm</b>"],
                ["Give bonus points + tell them", "<b>Loyalty points</b> → find customer → points → tick <b>Also send on WhatsApp</b> → Save"],
                ["Mark a station in use", "<b>Live café</b> → station → <b>Start session</b>"],
                ["Take payment", "Open the booking → <b>Mark as paid</b> → Cash / UPI / Card"]], [62 * mm, CW - 62 * mm])
story += [heading("C3. Booking statuses", 1)]
story += table([["Status", "Meaning", "What happens next"],
                ["Pending", "Request received, not yet confirmed.", "Staff approve or reject it."],
                ["Approved", "Confirmed. E-ticket emailed.", "Player arrives and is checked in."],
                ["Checked in", "Player has arrived and the session is running.", "Staff press Complete, or it completes itself 30 min after the end."],
                ["Completed", "Session finished.", "Loyalty points are added."],
                ["Cancelled", "Cancelled by the player or staff.", "Any points used are returned."],
                ["Rejected", "Staff couldn't take it.", "The player is notified."]], [30 * mm, 70 * mm, CW - 100 * mm])
story += [PageBreak(), heading("C4. Staff permissions (same names as the sidebar)", 1)]
story += table([["Sidebar group", "Section (permission)", "Lets the person…"],
                ["Overview", "Dashboard", "See the business overview and charts"],
                ["", "Bookings", "View, approve, create and edit bookings"],
                ["", "Ticket scanner", "Scan e-tickets and check players in"],
                ["", "Live café", "Update station status on the live floor"],
                ["", "WhatsApp bookings", "Confirm or reject bookings that came in on WhatsApp"],
                ["Catalogue", "Games", "Add and edit games and hourly rates"],
                ["", "Screens & spaces", "Add and edit screens, seating and private spaces"],
                ["", "Events", "Add and edit events"],
                ["", "Combo packs", "Add and edit combo packs"],
                ["", "Happy hours", "Add and edit happy-hour discounts"],
                ["", "Food & drinks", "Add and edit the menu"],
                ["People", "Customers", "View, add, suspend and reset customer accounts"],
                ["", "Loyalty points", "Add or redeem points and send points messages"],
                ["", "Birthdays", "Birthday list, wishes and the birthday treat"],
                ["", "Website visitors", "Website visitors, devices and who is online"],
                ["", "Staff & permissions", "<i>Super admin only</i>"],
                ["Messages", "Mail", "Read, reply to and send email"],
                ["", "Notifications & emails", "Send notifications and bulk emails to players"],
                ["", "Feedback & reviews", "Read and manage feedback"],
                ["Business", "Revenue & expenses", "Revenue reports and expense entries"],
                ["System", "Activity logs", "See everything players, staff and visitors did"],
                ["", "Firewall", "<i>Super admin only</i>"],
                ["", "Vitals", "Server health and performance"],
                ["", "Backups", "Create and download backups"],
                ["", "Hours, season & settings", "Opening hours, season theme and site settings"],
                ["", "My profile", "Always available to everyone"]], [30 * mm, 50 * mm, CW - 80 * mm])
story += [heading("C5. Common questions", 1)]
for q, a in [
    ("I didn't get the 6-digit code.", "Check spam / junk. Wait a minute and press <b>Resend code</b>. Codes expire after a few minutes."),
    ("My account is locked.", "Wait a few minutes and try again, or use <b>Forgot password?</b>. Staff can ask the super admin to <b>Unlock sign-in</b>."),
    ("The WhatsApp window didn't open.", "Your browser may have blocked the pop-up. Allow pop-ups for the site and try again. On a computer, WhatsApp Web or the WhatsApp app must be signed in."),
    ("A player says their points are missing.", "Check the booking is <b>Completed</b>. Then check <b>Loyalty points → History</b> or the player's profile. Guest bookings only get points if the mobile or email matches their account."),
    ("A staff member can't see a page.", "The super admin opens <b>Staff &amp; permissions</b>, edits the person and ticks that page. It appears on their next page load."),
    ("The site says the server is down.", "The website can't reach the server. Wait a minute and refresh. If it continues, check <b>Vitals</b> or contact your technical support."),
]:
    story += [p(f"<b>{q}</b>"), p(a), Spacer(1, 2)]


def build():
    doc = Doc(OUT)
    doc.multiBuild(story)
    print("wrote", OUT)


if __name__ == "__main__":
    build()
