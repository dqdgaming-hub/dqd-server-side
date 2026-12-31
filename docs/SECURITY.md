# Security — DQD Gaming Hub

What protects the site and the API, where it lives, and what is still open. Running code wins over this file:
if they disagree, fix this file in the same change (AGENTS.md §2).

## 1. Layers

| Layer | Where | What it does |
|---|---|---|
| Netlify (website) | `frontend/netlify.toml` | HTTPS, HSTS, Content-Security-Policy, X-Frame-Options/`frame-ancestors 'none'`, Referrer-Policy, Permissions-Policy (camera only for the ticket scanner), real 404 for unknown URLs |
| Caddy (API edge) | `backend/deploy/Caddyfile.api` | TLS, HSTS, security headers, zstd/gzip, request-size limits (1 MB normal, 20 MB admin/avatar uploads, 64 MB backup restore), slow-client timeouts (Slowloris), 404 + close for vulnerability scanners (`.php`, `wp-*`, `.env`, `.git` …), JSON access log for fail2ban |
| Django | `config/settings/production.py`, `hub/middleware.py`, `hub/firewall.py` | Refuses to start with a weak `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS=*` or non-https CORS/CSRF origins; `__Host-` cookies, `SameSite=Strict`, HttpOnly; CSP `default-src 'none'` on every API response; IP firewall (admin → Firewall) |
| DRF | `config/settings/base.py` → `DEFAULT_THROTTLE_RATES`, `hub/urls.py` | Rate limits per scope (below) |
| Files | `hub/services/files.py`, `hub/services/crypto.py` | Upload type sniffing, size and pixel limits, image re-encoding (strips EXIF and hidden payloads), AES-256-GCM encryption at rest |

## 2. Rate limits (per IP, `THROTTLE_*` env vars override)

| Scope | Default | Endpoints |
|---|---|---|
| `auth` | 10/min | login, Google login, sign-up/login verify, password reset, email change verify |
| `otp` | 5/min | sign-up start, resend code, forgot password, email change start |
| — | 6/hour per address | any code sent to one email/phone, whichever IP asks (`OTP_PER_TARGET_HOUR`) |
| `refresh` | 30/min | token refresh |
| `lead` | 10/min | WhatsApp booking requests, feedback |
| `booking` | 20/min | my bookings |
| `quote` | 60/min | price checks while choosing a time (one per tap) |
| `track` | 60/min | page-view and game/event view beacons |
| `crash` | 10/min | browser crash reports |
| `pdf` | 20/min | ticket PDFs, review QR PDF |
| `share` | 30/min | shared ticket links |
| `anon` / `user` | 120/min / 600/min | everything else |

Poster PDFs (`/api/posters/<slug>.pdf`) are built once per saved version and then served from the cache.

What everybody opens (home, games, prices, menu, live status, uploaded pictures) is answered from memory in production,
before Django (`hub/express.py`). The same rules hold there: only known website origins, no attack tools, no blocked
address (the list is re-read every 5 s; without a list younger than a minute, requests take the normal road), a limit per
address (4 × `FIREWALL_RATE_PER_MIN`), and only for requests without a sign-in or parameters, so no answer meant for one
person can reach another. Page views are counted there too, with the `track` limit and at most 4 KB each.

## 3. Client IP

Behind Caddy, `X-Forwarded-For` is trusted only for the hops our own proxies add (`NUM_PROXIES`, default 1; set 2
if a CDN sits in front). A client sending its own `X-Forwarded-For` can't choose the IP that rate limits and the
firewall see (`hub/services/net.py`).

## 4. Files at rest

- Every upload is sniffed by its bytes, not its name. Executables, HTML/SVG/XML and scripts are refused.
- Images: decoded with a pixel budget (decompression bombs), re-encoded to WebP at a sensible size, with `thumb`
  (320 px) and `medium` (800 px) variants for cards and avatars (`srcset` in `ItemArt`/avatars).
- Everything else is compressed with zstd (zlib if `zstandard` is missing).
- Then encrypted with AES-256-GCM in the `DQE1` envelope; the key comes from `FILE_ENCRYPTION_KEY`. Tampered data
  fails authentication and is never served.
- Serving: streamed decryption with Range support for large files, strong ETags, `Cache-Control: private, immutable`
  on versioned URLs (public images: `public`), an in-process LRU (`FILE_LRU_MB`) and Redis for hot thumbnails.
- `python manage.py files_migrate` converts old files in place: dry run by default, `--apply` takes an encrypted
  safety backup first, each file is verified by SHA-256 before its row changes, safe to stop and rerun.
  `--rotate` re-encrypts files under an old key; `--verify` checks every file.
- `python manage.py files_bench` measures storage size and p50/p95 serving time.

## 5. Privacy rules that are also security rules

- Activity logs never store passwords, codes, tokens or field values (AGENTS.md §3).
- Crash reports keep the path without its query string and scrub emails, tokens and long numbers.
- No hidden form fields or other tricks to collect data a visitor didn't give. Guest emails come only from what the
  visitor types, browser autofill of the visible field, or Google One Tap / "Continue with Google".
- The contacts CSV guards against formula injection (`= + - @` cells get a leading apostrophe), and each export is
  logged with row counts only.

## 6. Open items

- **Dependencies** (`pip-audit` and `npm audit`, 2026-12-20): Django 6.0.11, djangorestframework 3.18.2,
  cryptography 50.0.0, autobahn ≥ 26.10.1 and cross-spawn 7.1.2 clear every published advisory. Re-run both audits
  before each release. `pip` inside the build image has advisories of its own (build-time only).
- `deploy/Caddyfile.api` has not been tried with a real Caddy yet (it isn't installed on the dev machine). `deploy/update.sh`
  runs `caddy validate` on the server first and changes nothing when the file has a mistake.
- With two servers (DEPLOYMENT.md → *Two servers*) the database, Redis and API ports are open on the private address. The
  Oracle Security List must allow them only from the other server: Docker's ports go past the VM's own firewall.
- Google One Tap and "Continue with Google" appear only when `GOOGLE_CLIENT_ID` is set in `.env.production`
  (the site reads it from `/api/site`).
