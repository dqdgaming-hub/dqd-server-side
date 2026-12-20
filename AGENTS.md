# AGENTS.md — DQD Gaming Hub

Guide for anyone (human or AI agent) changing this repo. Read this first, then `docs/DESIGN_SYSTEM.md` and `docs/ARCHITECTURE.md`.

## 1. Project context

- **What it is:** booking website and admin console for DQD Gaming Hub, a gaming lounge in Kadavanthra, Kochi.
  Players book PS5 / VR / racing sims / combos / events / a private screening space, earn loyalty points and get QR e-tickets.
  Staff run bookings, a ticket scanner, a live café floor, mail, notifications, finance, logs and backups.
- **Stack:** Django 6 + DRF API (`backend/`), React 19 + Vite SPA (`frontend/`), PostgreSQL, Redis, Celery, Channels (WebSocket).
- **Hosting:** the website is on **Netlify** (`frontend/netlify.toml`). The API runs on an **Oracle Cloud VM** in Docker,
  with Caddy providing HTTPS (`backend/deploy/`, `backend/DEPLOYMENT.md`). It is **not** on Render.
- **Users:** visitors (no account), players (`role=user`), staff (`role=admin`, per-section permissions), super admin.

## 2. Source of truth

1. **Running code wins over docs.** If a doc and the code disagree, the code is right; fix the doc in the same change.
2. Design tokens: `frontend/src/styles/app.css` (`:root` and `[data-theme="light"]`).
3. Admin sections and staff permissions: `ADMIN_NAV` in `frontend/src/App.jsx` **and** `STAFF_PERMISSIONS` in
   `backend/hub/models.py`. They must list the same sections, with the same names and in the same order.
   Never rename a permission key: keys are stored on staff accounts.
4. Business constants (brand, contact, hours): `frontend/src/lib/constants.js`, and server-side `VENUE_*` settings.
5. Public routes: `frontend/src/App.jsx`. The sitemap list is in `backend/hub/views/public.py` → `sitemap_entries`; page titles/descriptions in `frontend/src/lib/seoData.js` → `PAGES` (see `docs/SEO.md`).

## 3. General rules

- **Uniformity first.** Reuse what exists: `components/ui.jsx` (Button, Field, Modal, Segmented, Empty, Skeleton…),
  `Select.jsx`, `WhatsAppSend.jsx`, `DashShell` `Stat`, the `Panel` in `AdminCore.jsx`, `useSeo`, `useToast`, `useAuth().can()`.
- API calls go through `src/lib/api.js` (`api.get/post…`). Errors arrive as `error.message` + `error.fields` (field → message).
- Icons: `lucide-react` only, with an explicit `size`. No emoji in the UI chrome. No `react-icons`.
- Animation: Framer Motion (`motion.*`). `MotionConfig reducedMotion="user"` is set globally — keep it.
- Every submit button uses `<Button loading={busy}>` (it disables itself while busy).
- Every form shows server errors next to the field (`<Field error={errors.x}>`) and keeps what the user typed.
- Backend: every important action calls `hub.services.logs.log(request, action, category, target, **meta)`.
  `ActivityLogMiddleware` adds generic entries for failed requests and unlogged changes. Never log passwords, codes or field values.
- New admin endpoints use `permission_classes([feature("<key>")])` with a key from `STAFF_PERMISSIONS`.
- Django templates (`hub/templates/emails/`) are structural only. No business logic in templates.
- Don't touch unrelated files. Don't add dependencies without listing them and saying why.
- Never commit `.env`, `.env.production`, `backups/` or `db.sqlite3`.

### Design rules (decided 2026-12-05: keep Graphite/Paper)

The owner chose to keep the shipped design system for uniformity. A proposed neon system (void black, neon
cyan/pink/yellow, Orbitron + Share Tech Mono, chamfered corners, per-component styles) was **rejected**. Don't use it.

- Colours, fonts, radii and motion come from the tokens in `src/styles/app.css`, as documented in `docs/DESIGN_SYSTEM.md`.
  Never hard-code hex values in components.
- Rounded corners (`--r-*` tokens). No clip-path chamfers.
- Barlow Condensed for display, Inter for body, Orbitron only in the wordmark.
- Shared styles live in `src/styles/app.css` next to the existing component classes. Reuse classes before adding new ones.
- Every new screen must look right in both Graphite (dark) and Paper (light).

## 4. Planning

1. Read the relevant files before changing anything. Find the existing component or endpoint you can reuse.
2. List affected files. Prefer the smallest change that fully solves it.
3. If a change touches permissions, routes or the sidebar, update both `App.jsx` and `models.py` (plus a data migration if keys change).
4. For anything user-visible, decide the loading, error, empty and success states before coding.

## 5. Validation (run before calling anything done)

```powershell
# backend (inside the dev container, which mounts backend/)
docker exec dqd-dev-backend-1 python manage.py check
docker exec dqd-dev-backend-1 python manage.py makemigrations --check --dry-run
docker exec dqd-dev-backend-1 python manage.py test hub --noinput
# frontend
cd frontend; npm run build; npm test
```

There is no linter or type checker configured (OPEN QUESTION: add ESLint + ruff?). Check UI changes in the browser
at 375px, 768px and desktop width, in both dark and light themes.

## 6. Ship checklist (every new public page must pass)

Findable
1. Unique `<title>` under 60 chars, ending with "· DQD Gaming Hub" (set with `useSeo({ title })`).
2. Unique meta description under 155 chars (`useSeo({ description })`).
3. Open Graph and Twitter tags: `useSeo` sets them. The default image `/og-card.png` is 1200×630.
4. `robots.txt` allows public pages and blocks admin, dashboard, auth and API routes.
5. The route is added to `PAGES` in `seoData.js` and to the sitemap list in `public.sitemap_entries`.
6. Meaningful images have descriptive `alt`; decorative ones have `alt=""`.
7. No analytics (owner decision, 2026-12-05). If that changes, load it only from `loadAnalytics()` in `src/lib/consent.js`, so it runs after consent, and update the privacy policy.

Trust
8. Served over HTTPS on the custom domain (Netlify for the site, Caddy for the API).
9. Favicons and the manifest are already in `public/`. Don't break the links in `index.html`.
10. Unknown URLs show `NotFound` (DQD style, "Back to home").
11. Footer shows business name, contact email and address.
12. Privacy policy (`/privacy`) covers anything new the page collects.
13. Terms (`/terms`) are linked from the footer and from any sign-up or booking step.
14. Cookie banner: Accept and Reject equally prominent; tracking waits for consent; the choice is remembered.

Conversion
15. One clear call to action above the fold on mobile and desktop.
16. No sideways scroll, overlaps or tap targets under 44px at 375 / 768 / desktop widths.
17. The mobile-only sticky call-to-action bar must not cover content or the cookie banner.
18. Every submitting button shows loading and is disabled while busy.
19. Validation messages sit next to the wrong field, say how to fix it, and keep what the user typed.
20. Sign-up and booking end on a confirmation page with its own URL.
