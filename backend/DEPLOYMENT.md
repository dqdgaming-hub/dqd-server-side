# Deploying DQD Gaming Hub

Everything you need to put the site online: the one-command Oracle Cloud setup for the API, the website on Netlify,
SSL, email (Resend), updates, backups and the management commands you'll actually use on a server.

- **Backend** (this folder): Django 6 API + Celery worker/beat + PostgreSQL + Redis + Caddy (HTTPS), all in Docker.
- **Frontend** (`../frontend`): React build on **Netlify** — it is **not** run in Docker (locally: `npm run dev`).
- **HTTPS**: Caddy gets and renews the Let's Encrypt certificate for `api.dqdgaming.com`; Netlify does the website.
- **Compose files**: exactly two — `docker-compose.yml` (development) and `docker-compose.prod.yml` (production).
- **Settings**: exactly two env files — `.env` (your laptop) and `.env.production` (the server).

---

## 1. Layout

| | Where | DNS |
|---|---|---|
| Website | `https://dqdgaming.com` (Netlify CDN) | `dqdgaming.com`, `www` → Netlify |
| API | `https://api.dqdgaming.com/api` (this server, Caddy → gunicorn) | `api` A record → server IP |

The API runs on an Oracle Cloud **Always Free** VM (Ampere A1 ARM, 2–4 OCPU / 12–24 GB is plenty; the 1 GB AMD
micro works too — the script adds swap). Any Ubuntu 22.04/24.04 VPS (AI Cloud, DigitalOcean, Hetzner…) works the same.

---

## 2. Oracle Cloud: create the VM (once)

1. **Compute → Instances → Create instance** — image *Canonical Ubuntu 24.04*, shape *VM.Standard.A1.Flex*
   (Always Free). Add your SSH public key. Create.
2. **Open the ports in the cloud firewall**: Networking → Virtual Cloud Networks → your VCN → Security Lists →
   *Default Security List* → **Add Ingress Rules**:
   - Source `0.0.0.0/0`, TCP, destination port **80**
   - Source `0.0.0.0/0`, TCP, destination port **443**
   - Source `0.0.0.0/0`, UDP, destination port **443** (HTTP/3, optional)
3. Note the VM's **public IP** and add the DNS record `api.dqdgaming.com → <IP>`. Wait until
   `ping api.dqdgaming.com` shows the IP — the certificate is issued only after DNS is correct.

---

## 3. One-command setup (API server)

Only `backend/` is needed on the server. Copy it, **including `.env.production`** (it is git-ignored):

```bash
# from your computer (Git Bash / WSL / macOS / Linux), in the folder that holds backend/
ssh ubuntu@129.225.70.180 'mkdir -p ~/dqdgaming'
rsync -az --exclude .env --exclude db.sqlite3 --exclude backups --exclude __pycache__ ./backend/ ubuntu@129.225.70.180:~/dqdgaming/backend/
# …or clone the repo on the server and copy only the env file:
#   ssh ubuntu@129.225.70.180 'git clone <your-backend-repo> ~/dqdgaming/backend'
#   scp backend/.env.production ubuntu@129.225.70.180:~/dqdgaming/backend/.env.production
```

Then on the server:

```bash
ssh ubuntu@129.225.70.180
cd ~/dqdgaming
bash backend/deploy/oracle-setup.sh
```

It installs Docker, opens 80/443 in the VM's own firewall (Oracle images block them), adds swap on small VMs, and:

- uses `backend/.env.production` as it is when it is already filled in (as in this repo). If the file is missing, it asks
  for your **domain**, an **email for SSL notices** and your **Resend API key**, and writes it with **random secrets**;
- builds and starts PostgreSQL, Redis, the API, the Celery worker + scheduler and Caddy (HTTPS for `api.<domain>`);
- runs `check --deploy`, asks you to create the **super admin**, and schedules a **daily database backup** (02:30, 14 days kept).

Check: `curl -s https://api.dqdgaming.com/api/health`. The first request triggers the certificate — give it a few seconds.

> **Back up `backend/.env.production`** (password manager / offline). Without `FILE_ENCRYPTION_KEY` and
> `BACKUP_PASSPHRASE`, stored images and backups cannot be decrypted. Re-running the script never rotates them.

---

## 4. The website on Netlify

1. Push `frontend/` to GitHub/GitLab and **Add new site → Import an existing project** on Netlify.
2. `frontend/netlify.toml` already sets the build (`npm run build`, publish `dist`), Node 22,
   `VITE_API_URL=https://api.dqdgaming.com/api`, SPA routing, caching and the proxies for `/share/*` and `/sitemap.xml`.
   (`frontend/.env.production` holds the same `VITE_API_URL` for a local `npm run build`.)
3. *Domain management* → add `dqdgaming.com` + `www` and follow Netlify's DNS instructions. HTTPS is automatic.
4. `.env.production` on the server already allows the site: `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`,
   `WEBSOCKET_ALLOWED_ORIGINS` = `https://dqdgaming.com,https://www.dqdgaming.com`, `FRONTEND_URL=https://dqdgaming.com`,
   `API_PUBLIC_URL=https://api.dqdgaming.com`. To make the Netlify preview URL work too, add `https://<site>.netlify.app`
   to those three lists, then run `bash ~/dqdgaming/backend/deploy/update.sh`.

---

## 5. Email with Resend

1. <https://resend.com> → **Domains → Add domain** (e.g. `dqdgaming.com`) and add the DNS records it shows
   (SPF/DKIM TXT + MX for bounces). Wait for *Verified*.
2. **API Keys → Create** (permission: *Sending access*). Put it in `.env.production`:
   ```
   RESEND_API_KEY=re_xxxxxxxxx
   DEFAULT_FROM_EMAIL=DQD Gaming Hub <no-reply@dqdgaming.com>
   EMAIL_BACKEND=
   ```
   (`EMAIL_BACKEND` empty = use Resend whenever a key is set.) Apply with `bash ~/dqdgaming/backend/deploy/update.sh`.
3. Test (`dqd` alias from § 6): `dqd exec backend python manage.py trigger test-email you@example.com`

Development: leave `RESEND_API_KEY` empty in `.env` and emails are printed in the backend console
(`docker compose logs -f backend`).

### Google reviews (optional)

Shows your live Google rating and latest reviews on the Reviews page. Server-side only — the key never reaches browsers.

1. <https://console.cloud.google.com> → create (or pick) a project → **Billing**: link a billing account (Google requires
   one; the site calls Google about 4 times a day — results are cached 6 hours — which stays inside the free monthly usage).
2. **APIs & Services → Library → "Places API (New)" → Enable.**
3. **APIs & Services → Credentials → Create credentials → API key.** Edit it:
   *API restrictions* → **Restrict key** → only **Places API (New)**; *Application restrictions* → **IP addresses** → your
   server's public IP (add your home IP too while testing locally).
4. Put the key in `.env.production`, apply it with `dqd up -d` (a plain `restart` does not re-read the env file), then let
   the site find your Place ID:
   ```
   GOOGLE_PLACES_API_KEY=AIza…
   ```
   `dqd exec backend python manage.py trigger find-place "DQD Gaming Hub Kochi"` → copy the `GOOGLE_PLACE_ID=ChIJ…` line
   into `.env.production`.
   (Or use Google's Place ID Finder: developers.google.com/maps/documentation/places/web-service/place-id.)
5. `dqd up -d` again and check: `dqd exec backend python manage.py trigger google-reviews` → "DQD Gaming Hub: 4.8★ from 212 reviews".

`GOOGLE_MAPS_QUERY` is just the text used for the map and "Open in Google Maps" link on the Reviews page — no key needed.
Set it to your exact Google Maps listing name + area, e.g. `DQD Gaming Hub, Kadavanthra, Kochi`.

---

## 6. Everyday server commands

Run these in `~/dqdgaming/backend`. To keep them short, create an alias once:

```bash
echo "alias dqd='sudo docker compose -f \$HOME/dqdgaming/backend/docker-compose.prod.yml --env-file \$HOME/dqdgaming/backend/.env.production'" >> ~/.bashrc
source ~/.bashrc
```

| Task | Command |
|---|---|
| Update to the latest code | `bash ~/dqdgaming/backend/deploy/update.sh` |
| Status / health | `dqd ps` · `curl -s https://api.dqdgaming.com/api/health` |
| Logs | `dqd logs -f --tail 100 backend` (also `worker`, `beat`, `caddy`, `db`, `redis`) |
| Restart everything | `dqd restart` (after editing `.env.production` use `dqd up -d` — restart keeps the old env) |
| Stop / start | `dqd down` · `dqd up -d` |
| Django shell | `dqd exec backend python manage.py shell` |
| Database shell | `dqd exec db psql -U dqd -d dqdgaming` |

### Management commands you need on a server

| Command (`dqd exec backend python manage.py …`) | When |
|---|---|
| `migrate` | Runs automatically on every start (`RUN_MIGRATIONS=1`); run by hand only if asked. |
| `createsuperuser` | First super admin (the setup script asks). More staff are added in the admin console. |
| `check --deploy` | After changing `.env.production` — security sanity check. |
| `trigger test-email you@example.com` | Check that Resend works. |
| `trigger list` | Every scheduled job you can run by hand. |
| `trigger season-check` | Run the 12:05 AM festival check now. |
| `trigger season-greetings onam --dry-run` / `trigger season-greetings onam` | Preview / send festival emails (staff first, then players who completed a booking in the last 2 months). Never mails anyone twice. |
| `trigger birthdays` | Send today's birthday wishes. |
| `trigger live-sync` | Re-sync the live café with bookings. |
| `trigger auto-complete` | Complete finished bookings and add loyalty points. |
| `trigger monthly-backup --force` | Build + email the encrypted monthly backup now. |
| `trigger notify "Subject" "Message" --email --to recent` | Message players (in-app + email). |
| `season status` · `season on christmas` · `season auto` | Inspect / force festival effects. |
| `firewall list` · `firewall unban 1.2.3.4` · `firewall ban 1.2.3.4 --minutes 1440` | Built-in firewall. |
| `send_monthly_backup` | Same as `trigger monthly-backup` (cron-friendly). |

### Scheduled jobs (Celery beat — already running)

| Job | When |
|---|---|
| Live café ← bookings | every minute |
| Auto-complete finished bookings + loyalty points | every 10 minutes |
| Festival check (+ greeting emails on the festival day) | daily 00:05 |
| Birthday wishes | daily 08:00 |
| Encrypted monthly backup (emailed to super admins) | 1st of the month, 03:15 |
| Paused bulk email continues after the daily limit resets | every 30 minutes |
| Cleanup (expired codes, old anonymous visitors, email log > 90 days) | Mondays 04:30 |

---

## 7. Backups and restore

- **Database dump**: daily at 02:30 to `~/dqdgaming/backups-db/dqd-YYYY-MM-DD.sql.gz` (14 days). Run now:
  `bash ~/dqdgaming/backend/deploy/backup-db.sh`. Copy them off the server regularly (`scp`, rclone to Drive…).
- **Restore a dump**:
  ```bash
  dqd stop backend worker beat
  dqd exec -T db psql -U dqd -d dqdgaming -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
  gunzip -c ~/dqdgaming/backups-db/dqd-2026-11-28.sql.gz | dqd exec -T db psql -U dqd -d dqdgaming
  dqd start backend worker beat
  ```
- **App backups** (encrypted `.dqdbak`): Admin → Backups (download / restore). Restore uploads are never stored.

---

## 7b. Scaling, security and file storage (first rollout)

What changed: workers, Celery, Postgres and Redis size themselves from the CPUs and RAM each container gets;
Caddy adds request-size limits, slow-client timeouts and scanner blocking; stored files become compressed +
AES-GCM encrypted with image variants. Details: `docs/SECURITY.md`.

On the server, in `~/dqdgaming/backend`:

```bash
git pull                                   # or copy the new backend/ over
bash deploy/size-host.sh                   # prints container limits for this VM
nano .env.production                       # paste those lines; keep NUM_PROXIES=1 unless a CDN is in front
docker run --rm -v "$PWD/deploy/Caddyfile.api:/etc/caddy/Caddyfile:ro" caddy:2 caddy validate --config /etc/caddy/Caddyfile
dqd build backend worker beat              # new Python packages: psutil, zstandard, psycopg-pool
dqd run --rm backend python manage.py migrate
dqd up -d                                  # containers restart with the new limits and healthchecks
dqd run --rm backend python manage.py files_migrate            # dry run: what would change
dqd run --rm backend python manage.py files_migrate --apply    # converts files (takes a safety backup first)
dqd run --rm backend python manage.py files_migrate --verify   # every file decrypts and matches its hash
dqd run --rm backend python manage.py files_bench              # storage size and serving time
```

`files_migrate` is safe to stop and run again. Old-format files keep working until they are converted.

### fail2ban (recommended)

Caddy writes a JSON access log to `/var/log/caddy/access.log` (mount it to the host in `docker-compose.prod.yml`
if you change paths). Ban IPs that probe for `.php`, `wp-admin`, `.env`, `.git` and similar:

```ini
# /etc/fail2ban/filter.d/dqd-caddy-probes.conf
[Definition]
failregex = "remote_ip":"<HOST>".*"uri":"[^"]*(\.php|/wp-|/\.env|/\.git/|/phpmyadmin|/cgi-bin/)[^"]*".*"status":404
# /etc/fail2ban/jail.d/dqd.conf
[dqd-caddy-probes]
enabled  = true
filter   = dqd-caddy-probes
logpath  = /var/log/caddy/access.log
maxretry = 5
findtime = 10m
bantime  = 24h
```

Then `sudo systemctl restart fail2ban` and check with `sudo fail2ban-client status dqd-caddy-probes`.

---

## 8. Environment variables (`.env.production`)

| Variable | Meaning |
|---|---|
| `DOMAIN`, `API_DOMAIN`, `ACME_EMAIL` | Website domain, API sub-domain (Caddy's certificate) and the email Let's Encrypt writes to |
| `DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY` | Random secrets (generated) |
| `FILE_ENCRYPTION_KEY` | Fernet key that encrypts every stored image/file (generated — **never lose it**) |
| `BACKUP_PASSPHRASE` | Encrypts `.dqdbak` backups (generated — **never lose it**) |
| `DJANGO_ALLOWED_HOSTS` | Host names the API answers to |
| `FRONTEND_URL`, `API_PUBLIC_URL` | Public website URL; public API origin (used in emails, image links, share pages) |
| `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `WEBSOCKET_ALLOWED_ORIGINS` | Website origins allowed to call the API / live socket |
| `WEB_CONCURRENCY`, `CELERY_CONCURRENCY` | Optional. Worker counts are computed from the container's CPUs and RAM (`config/sizing.py`); set these only to override |
| `DB_CPUS`, `DB_MEM_LIMIT`, `API_CPUS`, `API_MEM_LIMIT`, `WORKER_*`, `REDIS_*`, `CADDY_*`, `PG_MAX_CONNECTIONS` | Container limits; print values for your VM with `bash deploy/size-host.sh` |
| `DB_POOL`, `DB_POOL_MAX` | Database connection pool per web process (`DB_POOL=1` to turn on) |
| `NUM_PROXIES` | Proxies in front of Django (1 = Caddy; 2 if a CDN sits in front). Decides which IP rate limits see |
| `THROTTLE_*`, `OTP_PER_TARGET_HOUR` | Rate limits (see docs/SECURITY.md) |
| `FILE_LRU_MB` | In-memory cache for decrypted hot images per process (default 32) |
| `DB_*`, `POSTGRES_*` | Database (keep the two sets equal) |
| `CELERY_*`, `CACHE_URL`, `CHANNEL_REDIS_URL` | Redis databases for jobs, cache/rate limits and WebSockets |
| `RESEND_API_KEY`, `DEFAULT_FROM_EMAIL`, `EMAIL_BACKEND` | Email via Resend (leave `EMAIL_BACKEND` empty) |
| `ADMIN_NOTIFY_EMAILS` | Extra addresses for booking alerts (empty = all admins) |
| `EMAIL_DAILY_LIMIT`, `EMAIL_MONTHLY_LIMIT`, `EMAIL_CRITICAL_RESERVE` | Resend plan limits (100 / 3,000). Codes, passwords and tickets keep the reserve; bulk mail pauses at the limit and resumes after it resets (midnight UTC = 5:30 AM IST). Raise them if you upgrade the Resend plan. |
| `ADMIN_LOGIN_OTP` | Staff confirm every sign-in with an emailed code (`True`) |
| `FIREWALL_*` | Built-in firewall: on/off, requests per minute per IP, strikes before a ban, ban minutes, trusted IPs |
| `GOOGLE_CLIENT_ID` | Google sign-in (add your domain to the OAuth client's *Authorized JavaScript origins*) |
| `GOOGLE_PLACES_API_KEY`, `GOOGLE_PLACE_ID`, `GOOGLE_MAPS_QUERY` | Optional live Google reviews — see *Google reviews* in section 5 |
| `FESTIVAL_FROM_EMAIL`, `REPLY_TO_EMAIL` | Optional. Sender for festival and birthday wishes (e.g. `Team DQD <hello@dqdgaming.com>`) and the Reply-To for them. Use a real mailbox people can reply to: personal-looking mail from a no-reply address is more likely to land in Gmail Promotions. Empty = `DEFAULT_FROM_EMAIL`, no Reply-To. |
| `CALENDARIFIC_API_KEY` | Optional. On 1 Jan and 1 Jun the server compares its festival dates with [Calendarific](https://calendarific.com) (India, Kerala) and shows any difference in Settings → Season mode. It never changes a date by itself; dates always come from the built-in calendar maths. |
| `WHATSAPP_NUMBER`, `VENUE_*`, `LOYALTY_POINTS_PER_HOUR` | Venue details |

Frontend: `frontend/.env` (`VITE_API_URL=http://localhost:8000/api`) and `frontend/.env.production`
(`VITE_API_URL=https://api.dqdgaming.com/api`, same as `netlify.toml`). `VITE_` values are public — no secrets.

---

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| Site doesn't load, browser times out | Ports 80/443 not open in the **Oracle Security List** (step 2.2) or DNS not pointing at the VM yet. |
| "Certificate" errors right after setup | Wait a minute after DNS is correct, then `dqd restart caddy` and check `dqd logs caddy`. |
| Website loads, API calls fail | `VITE_API_URL` in Netlify, and CORS/CSRF/WEBSOCKET origins in `.env.production`. |
| Live café says "updating every 15 s" | WebSocket blocked — check `WEBSOCKET_ALLOWED_ORIGINS` and that you open the site via the real domain. |
| No emails | Dashboard → *Email usage*: is today's limit (100) used up? Otherwise `trigger test-email …`, check `RESEND_API_KEY`, that the From domain is verified, and `dqd logs worker`. |
| "Invalid HTTP_HOST" | Add the host to `DJANGO_ALLOWED_HOSTS`, then `bash ~/dqdgaming/backend/deploy/update.sh`. |
| Out of memory on the 1 GB VM | `WEB_CONCURRENCY=2` then `dqd up -d`, and make sure swap is on (`swapon --show`). |
