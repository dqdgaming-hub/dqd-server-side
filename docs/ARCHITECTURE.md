# Architecture — DQD Gaming Hub

## 1. Stack

| Layer | Tech |
|---|---|
| Website | React 19, Vite 8, React Router 7, Framer Motion, lucide-react, axios, Recharts (admin), three.js (live café), html5-qrcode (scanner), Konva + react-konva and qrcode (poster editor), @react-oauth/google |
| API | Django 6, Django REST Framework, SimpleJWT (custom `TrackingJWTAuthentication`), Channels (WebSocket `/api/ws/live`) |
| Jobs | Celery worker with its own clock (`-B`; in development `beat` is a container of its own): emails, birthdays, seasons, festival date check on 1 Jan / 1 Jun, live sync, auto-complete, weekly cleanup, monthly backup |
| Data | PostgreSQL (the only database supported), Redis (cache, throttles, Celery, channels) |
| Email | Resend (`hub/mail_backends.py`), with daily/monthly quota guards (`services/mail_quota.py`) |
| Hosting | Website on **Netlify** (`frontend/netlify.toml`). API on an **Oracle Cloud VM** with Docker Compose + **Caddy** (Let's Encrypt HTTPS) — see `backend/DEPLOYMENT.md` |

## 2. Project structure

```
backend/
  config/settings/{base,development,production}.py   settings; MIDDLEWARE, CORS, scheduled jobs
  config/{asgi,handler,warmup,sizing}.py, gunicorn.conf.py   how it runs: threads, warm start, worker counts
  hub/models.py          all models; STAFF_PERMISSIONS (one per admin sidebar section)
  hub/urls.py            every API route (prefix /api/)
  hub/views/             public.py · auth.py · member.py (players) · admin.py · mailbox.py · posters.py · common.py
  hub/services/          business logic: booking, loyalty, logs, live, tickets, emails, backup, visits, phone…
  hub/permissions.py     IsMember, IsStaff, IsSuperAdmin, feature(key)
  hub/middleware.py      RequestTimingMiddleware (vitals), ActivityLogMiddleware (logs)
  hub/firewall.py        bans, scanner/probe detection, flood limits, security headers
  hub/express.py         answers from memory for what everybody opens (production only)
  hub/templates/emails/  email layouts (structural only)
  hub/tests*.py          end-to-end API tests, speed (`tests_speed`) and security (`tests_security`)
  deploy/                setup, update, sizing and backup scripts, Caddyfile
frontend/
  index.html             boot screen, theme bootstrap, icons, manifest, fonts
  public/                robots.txt, manifest, icons, splash, og-card.png, images, sw.js
  src/App.jsx            all routes; USER_NAV and ADMIN_NAV (sidebar + permission keys)
  scripts/prerender.mjs  after the build: an HTML file for every public page
  src/lib/               api.js (axios + token refresh), shared.js + home.js (answers that are the same for everybody),
                         context.jsx (auth/site/theme/toast), seo.js (useSeo), visitor.js, view.js (what is on the screen)
  src/components/        ui.jsx (design-system parts), Layout (public shell/footer), DashShell (dashboards)
  src/pages/public|user|admin/   pages; src/booking/ (BookPage's steps, the staff form); src/live/ (3D café); src/arcade/
```

## 3. Data flow

1. **Page load:** Netlify serves an HTML file per public page (`scripts/prerender.mjs`, needs `VITE_API_URL`) with its title
   and with early requests for its code, its answers and its big picture (`lib/staticMeta.js`); `spa.html` for the rest.
   `SiteProvider` loads `/api/site`; `AuthProvider` reads JWTs from `localStorage` (`dqd-tokens`) and loads `/api/auth/me`.
2. **Requests:** `lib/api.js` adds `Authorization: Bearer` and `X-Visitor-Id`. Answers that are the same for everybody
   (`lib/shared.js`) are asked for without both, except by staff. On a 401 it refreshes once through `/api/auth/refresh`,
   otherwise signs the user out. Errors come back as `{ message, errors: { field: msg } }`.
3. **Permissions:** the API checks `feature(key)` per endpoint. The website hides sidebar items and routes with
   `can(key)` (convenience only; the API is the real gate).
4. **Bookings:** `services/booking.create_booking` → status pending/approved → emails through Celery → QR ticket
   (`services/tickets`) → scanner check-in → completed (staff, or automatically 30 min after end) → loyalty points awarded.
   Every Book button leads to `/book` (`lib/booking.js`). Guests without accounts send a request (`GuestLead`) that opens
   WhatsApp and that staff confirm into a booking. Start times come from `services/timings.py`: opening hours, the gap
   between times, and the café's own times (`SiteSetting.slot_minutes`, `custom_times`, `any_time`). A "day" runs from
   opening to closing, so 1 AM belongs to the evening before; times are minutes after that day's midnight (1 AM = 1500).
   A lead's stage (new / contacted / converted / lost) is derived from `status` + `contacted`; reply templates live in
   `services/leads.py`. The email's source (typed / Google One Tap / account) is stored in `email_source`.
   Customers → "Download CSV" (`/api/admin/customers/export`, `services/contacts.py`) streams accounts plus
   de-duplicated guest contacts in one file.
5. **Live café:** stations change by booking schedule (`live_sync_task`) or staff action. Changes go out over the WebSocket.
   The browser draws the café with its own three.js engine (`src/live/engine.js`): one model for the view from above and
   the walk, one mesh per material, light and shadow worked out in a worker (`light/`), and a picture only when something
   moves. It lowers its resolution on slow phones. The four small games run in the browser only; nothing is sent or saved.
6. **Logs:** views call `services.logs.log()`. `ActivityLogMiddleware` records failed requests and unlogged changes.
   `/api/track/visit` logs page views (saved together every 2 seconds) and `/api/track/error` logs browser errors. The admin filters by staff, players, visitors or system.
7. **SEO and sharing:** `useSeo` sets title, meta, OG and canonical **in the browser**. Link previews for items and
   the sitemap are generated by the API (`/share/*`, `/sitemap.xml`, proxied by Netlify redirects).
8. **Posters & invites:** the admin editor (`pages/admin/posters/`) keeps a design as a JSON scene (`scene.js`) plus
   uploaded pictures (`StoredFile`, linked as `Poster.assets`). Publishing renders a PNG **in the browser** and uploads it;
   the API stores it with a 1200px WebP preview (`services/posters.store_render`) and makes the PDF on request.
   `/p/<slug>` shows the published poster, counts views (staff and repeat visits within 30 min don't count), and is in
   the sitemap only while published. The QR element always encodes `/p/<slug>`; the slug never changes, so printed
   codes keep working after a rename.

## 4. Dependency rules

- Views → services → models. Services never import views. Shared helpers live in `services/`.
- The frontend talks to the backend only through `src/lib/api.js`. Pages don't build URLs to other hosts.
- Admin pages import shared parts from `components/` and `pages/admin/AdminCore.jsx` (`Panel`). They don't import from each other's internals.
- Heavy libraries stay lazy: three.js only on `/live`, Recharts and the scanner only in admin chunks (`vite.config.js` manualChunks).
  Konva, react-konva and qrcode load only with the poster editor (`manualChunks` leaves them out of the shared React chunk).
- Festival effects (`src/fx/`, no library) load only while a festival is on and draw in a Web Worker on an OffscreenCanvas, so
  they don't compete with scrolling or typing. They pause while the tab is hidden or a dialog is open, lower their own
  quality on slow devices, and fall back to the page's thread (or to nothing, without WebGL 2). "Reduce motion" shows still
  decorations. The logo's festival hat or emblem is `components/SeasonLogo.jsx`.
- The first-visit tours load only for people who haven't seen them (`components/Tour.jsx`; what they say and where they point:
  `lib/tour.js`). Order on a first visit: cookie choice, tour, festival greeting.
- New npm or pip dependencies need a stated reason (see AGENTS.md).

## 5. What keeps it quick

The API runs on a server with 1 GB of RAM and a slow processor; most visitors have a phone. Keep it that way:

| Rule | Where |
|---|---|
| What everybody opens is answered from memory, a few seconds old at most. A new public GET that is the same for everybody belongs in `PAGES` there and in `SHARED` here | `hub/express.py`, `lib/shared.js` |
| Anything a booking depends on is read fresh when it is made. Free times and price checks may use settings and prices up to 5 seconds old | `services/recent.py`, `services/booking.py` |
| One request runs in one thread from start to end, and only as many at once as there are database connections | `config/handler.py` |
| Web processes are loaded and warmed up once and then copied, so they start fast and share memory | `config/gunicorn.conf.py`, `config/warmup.py` |
| Worker counts, memory and connections follow the size of the machine; nothing is set by hand | `config/sizing.py`, `deploy/size-host.sh` |
| Games and prices from the last visit are on the screen at once, the current ones follow | `lib/home.js` |
| Long pages build their first screen first (`useStages`), what lies below is laid out in quiet moments (`useLaidOut`), and nothing of ours runs while somebody scrolls (`useSeen`, `useOnScreen`) | `lib/view.js` |
| Every font file the page needs is fetched at the start: one that arrives later has the whole page laid out again | `main.jsx` |
| Animate only opacity and transform; things that keep moving pause off the screen | `styles/app.css` |

Several API servers can share the visitors (`API_UPSTREAMS`, DEPLOYMENT.md → *Two servers*). Nothing is kept in one process
that another one needs: answers in memory are copies, limits and jobs live in Redis, everything else in PostgreSQL.

## 6. Failure scenarios

| Failure | What happens | Where |
|---|---|---|
| An API process or server stops | Caddy waits for it or takes another one (up to 15 s); a request that reached a server is sent again only if it just reads | `deploy/Caddyfile.api` |
| An update doesn't start | `deploy/update.sh` keeps the old version running and says why | `deploy/update.sh` |
| API unreachable / 502–504 | `healthBus` "trouble" → `/health` is asked twice; only then "down" → `ServerDown` page (arcade still works) | `lib/api.js`, `lib/context.jsx`, `App.jsx` |
| Visitor's phone offline | A small bar at the top; the page stays | `App.jsx` |
| No WebGL on the device | `/live` shows the 2D plan; festival effects stay off | `LivePage.jsx`, `fx/mount.js` |
| Access token expired | Silent refresh. If refresh fails, signed out; no log noise | `lib/api.js`, `ActivityLogMiddleware` |
| Email quota reached | Bulk mail pauses; critical mail keeps a reserve; admins see a banner (`X-Email-Quota`) | `services/mail_quota.py` |
| Redis down | Throttles fall back to per-process; Celery tasks queue fails. **OPEN QUESTION:** no alerting yet | settings `CACHES` |
| Abuse / scanning | Firewall strikes, then auto-bans; logged under `firewall` | `hub/firewall.py` |
| Logging error | `log()` never raises; the request still succeeds | `services/logs.py` |
| Bad deploy / data loss | Encrypted backups (manual + monthly + pre-restore copies) | `services/backup.py` |
| Analytics | None by decision (2026-12-05); `lib/consent.js` `loadAnalytics()` is the only place one may be added | `lib/consent.js` |
| Crawler sees no meta | Client-side SPA: social crawlers don't run JS, so per-page tags are invisible to them except on `/share/*`. **OPEN QUESTION** for Phase 3 | `lib/seo.js` |
| Poster too big to publish | The editor lowers the export scale until the PNG is under 14.5 MB; the API refuses PNGs over 6000px a side | `PosterEditor.jsx`, `services/posters.py` |
