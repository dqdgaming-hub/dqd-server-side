# DQD Gaming Hub — v2

Booking platform for a gaming lounge in Kochi: PS5 stations, racing simulator, pool table and a private mini theatre,
with guest bookings over WhatsApp, player accounts with QR tickets and loyalty points, a live 3D view of the café,
an admin console, festival seasons with greeting emails, notifications and encrypted storage.

| Part | Folder | Stack |
|---|---|---|
| API | `backend/` (this repo) | Django 6, DRF, SimpleJWT, Channels (WebSockets), Celery + Redis, PostgreSQL |
| Website | `frontend/` | React 19, Vite, Framer Motion, Three.js, Recharts |

**Going live:** [DEPLOYMENT.md](DEPLOYMENT.md) — one-command Oracle Cloud setup, Netlify option, SSL, Resend email,
updates, backups and every server command.

---

## 1. How the website works

### Visitors (no account)
- **Home** — hero, featured slides, live counters (*website visitors · bookings made · happy customers*, real numbers
  with a `+`), games, events, happy hours, combos, food menu, the private theatre and reviews. Phones get their own layout.
- **Games** — grouped by category in collapsible rows; open a row to see its games. Every card has **Book** and
  **Share**. A game opens its details page.
- **Book** (`/book`) — one page made for phones, in three steps: what to play, when (day, start time, how long), who is
  coming. Every Book button on the site leads here. No account needed: a guest's request is saved (device info, optional
  Google email) and WhatsApp opens with the details; staff turn it into a real booking with *Confirm*. Signed-in players
  get a real booking. The theatre is always confirmed over WhatsApp.
- **Live café** (`/live`) — the café and its street in 3D. From above it shows what is free, busy, reserved or under
  maintenance, updated in real time over WebSockets, with player counts and timings. **4D walk** lets visitors go inside
  on foot: arrow buttons on phones, arrow keys on a computer. They can sit down, pick up a controller or a cue, play four
  small made-up games, take a drink from the fridge and wash their hands. The time of day follows the clock in Kochi. Busy
  places show people and the booked game's cover on the TV; no customer names are ever shown. There is an illustrated 2D
  plan for browsers without WebGL. The floor plan lives in `frontend/src/live/layout.js`.
- **Menu**, **Reviews** (Google reviews + write your own), **Feedback**, **Arcade** (six free canvas games:
  Vallam Kali, Munnar Glide, Coconut Climb, Rooftop Rush, Net Haul, Firework Frenzy, Kochi Night Drift, Six Machine cricket), info pages.
- **Install as an app** — Chrome/Edge/Android "Install app" and iPhone "Add to Home Screen" open with a logo
  splash screen (icons in every size, iOS launch images, offline-capable service worker).

### Players (account)
- Sign up with email OTP, sign in with email/mobile + password or Google.
- Book games, combos, events and the theatre; bookings stay *pending* until staff approve; e-ticket PDF with QR.
- **Loyalty points** are added automatically when an approved booking is **completed** (staff press Complete, or it
  completes itself 30 minutes after its end time). Claim them on a booking once you reach the threshold.
- **Birthday treat** (discount within a few days of the birthday) and a birthday greeting on the dashboard.
- **Notifications bell** — offers and festival wishes from the team, with attachments.
- Profile with 20 cartoon avatars or your own photo, theme switch, mobile bottom bar.

### Staff
- Roles: **Super Admin** and **Admin/staff** with per-feature permissions. Staff sign-ins need an emailed one-time code.
- Collapsible sidebar (the section you're in opens itself), quick search (Ctrl K), themed dropdowns everywhere.
- **Dashboard**: charts, online-now (who is signed in: name, time, IP, device), recent activity.
- **Bookings**, QR **scanner**, WhatsApp requests, walk-in bookings. Staff can book any minute, and outside opening hours
  if they tick the box for it.
- **Booking times** (in Settings): the gap between start times customers can pick (15, 30 or 60 minutes, or only your own
  times), your own extra times (every day, some weekdays or one date), and whether customers may type any time themselves.
- **Live café console**: start/end sessions, reserve, maintenance; booking-driven places update themselves.
- **Screens & spaces**: PS5 Station 1–3, Mini Theatre and Pool Table are linked to the live floor. Rename them, change
  seats, add more; the *In service / Maintenance* switch freezes a place on the live view with a maintenance badge.
- Catalogue: games (hourly rates, loyalty points), events, combos, happy hours, food & drinks (with original/offer price).
- **Customers** (add without a password → emailed temporary password; update / suspend / delete; full profile with
  bookings, activity, sign-ins and points), **Staff**, **Loyalty**, **Birthdays**, **Feedback & reviews**.
- **Notifications & emails**: write a subject and note, attach a document if needed, send in-app and/or by email to
  all players, a filtered group (booked/played in N days, inactive for N days, points, birthday month, joined…) or
  hand-picked players. History shows reads and emails sent.
- **Website visitors**: online now, today, 14-day chart, every browser with IP, device, pages and email (when known).
- **Revenue & expenses**, **Activity logs** (who changed what, field by field), **Vitals**, **Backups**, **Firewall**,
  **Settings** (opening hours, *closed today* switch, loyalty rules, Google review link, home counters, seasons,
  festival greetings).

### Festivals (season mode)
- Dates are found automatically for every year: fixed dates, Easter by the Computus, and Diwali / Onam / Ramadan /
  Eid / Bakrid from the sun and moon (published table where available, overridable in Settings).
- Every festival follows one rule: effects and the greeting start **5 days before** it and stop when its day is over
  (the "Happy New Year" line itself waits for 12:00 AM on 1 Jan). Christmas also gets still decorations from 1 Dec,
  and Ramadan keeps them for the rest of the month.
- Look at any festival early: add `?season=onam` (any key) to a page address, or use Preview in Settings. Only your own
  tab changes; `?season=off` goes back.
- On the festival day (00:05): every staff member gets a **different** personal wish + quote (some in Malayalam,
  never about games); then players who **completed a booking in the last 2 months** get one festive message with
  Malayalam slang that invites them to book (also in their notifications bell). Nobody is mailed twice.

### Automatic jobs (Celery)

| Job | When |
|---|---|
| Live café follows the booking calendar | every minute |
| Complete finished bookings + add loyalty points | every 10 minutes |
| Festival check + greeting emails on the day | daily 00:05 |
| Birthday wishes (staff mail with photo, player greeting) | daily 08:00 |
| Encrypted monthly backup emailed to super admins | 1st of the month, 03:15 |
| Cleanup (expired codes, old anonymous visitors) | Mondays 04:30 |

Run any of them by hand with `python manage.py trigger …` (section 4).

### Security & performance
- Built-in firewall (allow/block lists, automatic bans for scanners, probes, injection attempts, floods and honeypot
  hits), security headers, rate limits on every public endpoint.
- 15-minute lockout after repeated wrong passwords **or** wrong OTPs; staff sign-in needs an emailed code.
- Every image and file is stored **encrypted in the database** (images re-encoded to WebP, HEIC accepted) and
  decrypted on the fly with Redis caching and long browser caching. Backups are encrypted; restore uploads are never kept.
- Public UUIDs in every URL and API (numeric ids never leave the server). Full audit trail: created/updated by and when.
- Made for a server with 1 GB of RAM: what everybody opens is answered from memory, page views are saved together, every
  container is sized to the machine, and updates switch over without a gap. A second server can share the work
  ([DEPLOYMENT.md](DEPLOYMENT.md) → *A small server*, *Two servers*).
- Redis caches the public pages; Celery handles email and background work; gunicorn + uvicorn workers (ASGI).
- **Email limits** (Resend plan): 100 a day, 3,000 a month — every email is counted; sign-in codes, passwords and tickets keep
  20 a day for themselves; offers and festival mails pause at the limit and continue automatically the next day. The admin
  dashboard shows *Email usage*, and the website shows a "come back tomorrow" popup when an email couldn't be sent.

---

## 2. Run it locally

Requirements: Docker Desktop (recommended) — or Python 3.12+, Node 20+ and **PostgreSQL** (the only database; no SQLite).
Redis is optional in development.

```bash
# API in Docker (Postgres + Redis + API + worker + beat). The frontend is not in Docker.
cd backend
docker compose up -d --build         # API http://localhost:8000/api
docker compose exec backend python manage.py createsuperuser

# Website (second terminal)
cd frontend
npm install
npm run dev                          # http://localhost:5173
```

Without Docker: create a PostgreSQL database and user (or start only the database: `docker compose up -d db` —
it listens on `localhost:5432`, matching `.env`), then `python -m venv .venv`, `pip install -r requirements.txt`,
`python manage.py migrate`, `python manage.py runserver 8000` (keep `CELERY_TASK_ALWAYS_EAGER=True` when there's no Redis).

Settings live in exactly two files: **`.env`** (development) and **`.env.production`** (server) — see
[DEPLOYMENT.md § 8](DEPLOYMENT.md#8-environment-variables-envproduction) for every variable. Leave `RESEND_API_KEY`
empty in development and emails are printed in the console.

Sample data: `python manage.py seed_demo` (catalogue) · `python manage.py seed_qa` (QA accounts, DEBUG only).

---

## 3. Tests

```bash
docker compose exec backend python manage.py test hub    # API test suite
cd ../frontend && npm test                               # website tests (booking times, live café, seasons, SEO)
npm run build                                            # production build check
```

---

## 4. Management commands

```bash
python manage.py trigger list                                   # everything below, with descriptions
python manage.py trigger test-email you@example.com            # check Resend delivery
python manage.py trigger season-check                          # festival check now
python manage.py trigger season-greetings onam --dry-run       # who would get the festival mails
python manage.py trigger season-greetings onam [--staff-only|--customers-only]
python manage.py trigger birthdays | live-sync | auto-complete | cleanup
python manage.py trigger monthly-backup --force
python manage.py trigger notify "Subject" "Message" --email --to recent
# add --async to queue a job on Celery instead of running it in the terminal

python manage.py season status | list | on <key> | auto | off | preview <date> | date <key> <date>
python manage.py firewall list | ban <ip> --minutes 120 | unban <ip> | clear-auto
python manage.py send_monthly_backup [--force]
python manage.py import_legacy_users <v1-database-file>        # one-time: read accounts from the old v1 site into PostgreSQL
```

---

## 5. Health checks

| Endpoint | Meaning |
|---|---|
| `GET /api/health` | Liveness |
| `GET /api/health/ready` | Database, cache and task queue reachable (503 if not) |

---

## 6. Project layout

```
backend/
  config/settings/{base,development,production}.py   settings (+ scheduled jobs, Channels)
  hub/models.py              data model
  hub/views/                 public, auth, member, admin, health APIs
  hub/services/              booking, booking times & pricing, loyalty, live café, seasons + astro dates, festival mail,
                             broadcasts, visits, files (encryption), backups, firewall helpers, emails
  hub/mail_backends.py       Resend email backend
  hub/firewall.py            firewall + security-header middleware
  hub/express.py             answers from memory for what everybody opens (production)
  hub/consumers.py           live café WebSocket
  hub/management/commands/   trigger, season, firewall, seeds, backups
  hub/templates/emails/      branded HTML emails
  deploy/                    oracle-setup.sh, update.sh, backup-db.sh, size-host.sh, tune-host.sh, Caddyfile.api
  docker-compose.yml         development · docker-compose.prod.yml production (API + Caddy HTTPS)
frontend/
  src/pages/                 public site, player dashboard, admin console
  src/booking/               /book for guests and players, the staff booking form
  src/live/                  live café: 3D engine, 4D walk, 2D plan, live data hook
  src/arcade/                canvas games + drawn sprites
  src/fx/                    festival effects (drawn in a worker)
  src/components/            layout, cards, festival greeting, first-visit tours, themed Select
  public/                    logo, icons/, splash/, manifest.webmanifest, sw.js
  netlify.toml               Netlify build + redirects
```
