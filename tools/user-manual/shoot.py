"""Capture screenshots of the DQD Gaming Hub dev site for the user manual (localhost only)."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
HERE = Path(__file__).parent
OUT = HERE / "shots"
OUT.mkdir(exist_ok=True)
TOKENS = json.loads((HERE / "tokens.json").read_text())

PUBLIC = [
    ("pub-home", "/"), ("pub-games", "/games"), ("pub-events", "/events"), ("pub-combos", "/combos"),
    ("pub-spaces", "/spaces"), ("pub-happy", "/happy-hours"), ("pub-menu", "/menu"), ("pub-reviews", "/reviews"),
    ("pub-arcade", "/arcade"), ("pub-about", "/about"), ("pub-contact", "/contact"), ("pub-faq", "/faq"),
    ("pub-rules", "/rules"), ("pub-feedback", "/feedback"), ("pub-login", "/login"), ("pub-signup", "/signup"),
    ("pub-forgot", "/forgot-password"), ("pub-live", "/live"),
]
PLAYER = [
    ("ply-overview", "/dashboard"), ("ply-book", "/dashboard/book"), ("ply-bookings", "/dashboard/bookings"),
    ("ply-loyalty", "/dashboard/loyalty"), ("ply-profile", "/dashboard/profile"),
]
ADMIN = [
    ("adm-dashboard", "/admin"), ("adm-bookings", "/admin/bookings"), ("adm-scanner", "/admin/scanner"),
    ("adm-live", "/admin/live"), ("adm-leads", "/admin/leads"), ("adm-games", "/admin/games"),
    ("adm-screens", "/admin/screens"), ("adm-events", "/admin/events"), ("adm-combos", "/admin/combos"),
    ("adm-happy", "/admin/happy-hours"), ("adm-menu", "/admin/menu"), ("adm-customers", "/admin/customers"),
    ("adm-loyalty", "/admin/loyalty"), ("adm-birthdays", "/admin/birthdays"), ("adm-visitors", "/admin/visitors"),
    ("adm-staff", "/admin/staff"), ("adm-mail", "/admin/mail"), ("adm-notify", "/admin/notifications"),
    ("adm-feedback", "/admin/feedback"), ("adm-finance", "/admin/finance"), ("adm-logs", "/admin/logs"),
    ("adm-firewall", "/admin/firewall"), ("adm-vitals", "/admin/vitals"), ("adm-backups", "/admin/backups"),
    ("adm-settings", "/admin/settings"), ("adm-profile", "/admin/profile"),
]


def context(browser, who=None, mobile=False):
    kw = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True) if mobile \
        else dict(viewport={"width": 1440, "height": 900}, device_scale_factor=1.25)
    ctx = browser.new_context(**kw, permissions=[])
    script = ("try{localStorage.setItem('dqd-theme','dark');"
              "const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){"
              "return String(k).startsWith('dqd-season-hide-')?'1':g.call(this,k)};")
    if who:
        script += f"localStorage.setItem('dqd-tokens', JSON.stringify({json.dumps(TOKENS[who])}));"
    script += "}catch(e){}"
    ctx.add_init_script(script)
    return ctx


def shot(page, name, path, settle=1800, before=None):
    page.goto(BASE + path, wait_until="networkidle", timeout=60000)
    page.wait_for_timeout(settle)
    if before:
        before(page)
        page.wait_for_timeout(900)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("ok", name, flush=True)


def safe(fn, *a, **k):
    try:
        fn(*a, **k)
    except Exception as e:  # keep going; report what failed
        print("FAIL", a[1] if len(a) > 1 else "", str(e).splitlines()[0][:160], flush=True)


def main():
    only = set(sys.argv[1:])
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)

        if not only or "public" in only:
            page = context(browser).new_page()
            for name, path in PUBLIC:
                safe(shot, page, name, path, 2500 if name == "pub-live" else 1800)
            # one item's detail page
            def open_first(pg):
                pg.goto(BASE + "/games", wait_until="networkidle")
                pg.wait_for_timeout(1200)
                link = pg.locator("a[href^='/games/']").first
                href = link.get_attribute("href")
                pg.goto(BASE + href, wait_until="networkidle")
            safe(shot, page, "pub-detail", "/games", 1500, before=lambda pg: (open_first(pg), pg.wait_for_timeout(1200)))
            mpage = context(browser, mobile=True).new_page()
            safe(shot, mpage, "mob-home", "/")
            safe(shot, mpage, "mob-games", "/games")

        if not only or "player" in only:
            page = context(browser, "player").new_page()
            for name, path in PLAYER:
                safe(shot, page, name, path)
            mpage = context(browser, "player", mobile=True).new_page()
            safe(shot, mpage, "mob-dashboard", "/dashboard")
            safe(shot, mpage, "mob-book", "/dashboard/book")

        if not only or "admin" in only:
            page = context(browser, "admin").new_page()
            for name, path in ADMIN:
                safe(shot, page, name, path, 2200)

            def add_staff(pg):
                pg.get_by_role("button", name="Add staff").first.click()
                pg.wait_for_timeout(1200)
            safe(shot, page, "adm-staff-form", "/admin/staff", 2000, before=add_staff)

            def loyalty_wa(pg):
                pg.get_by_placeholder("Find customer").fill("qa")
                pg.wait_for_timeout(1500)
                pg.locator("form button.btn.sm").first.click()
                pg.wait_for_timeout(600)
                pg.get_by_label("Points").fill("100") if pg.get_by_label("Points").count() else None
                pg.get_by_text("Also send on WhatsApp").click()
            safe(shot, page, "adm-loyalty-wa", "/admin/loyalty", 2000, before=loyalty_wa)

            def new_booking(pg):
                btn = pg.get_by_role("button", name="New booking")
                if btn.count():
                    btn.first.click()
            safe(shot, page, "adm-bookings-new", "/admin/bookings", 2000, before=new_booking)

            def add_game(pg):
                btn = pg.get_by_role("button", name="Add game")
                if not btn.count():
                    btn = pg.locator("button.btn.primary").first
                btn.first.click()
            safe(shot, page, "adm-games-form", "/admin/games", 2000, before=add_game)

            mpage = context(browser, "admin", mobile=True).new_page()
            safe(shot, mpage, "mob-admin", "/admin", 2200)
        browser.close()


if __name__ == "__main__":
    main()
