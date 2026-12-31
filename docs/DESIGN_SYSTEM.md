# DQD Design System ("Graphite" / "Paper")

This is the product's design system. The token source is `frontend/src/styles/app.css`.
**Decision (2026-12-05):** keep Graphite/Paper across the whole product. The proposed neon system was rejected.

## 1. Themes and colour tokens

Two themes, switched with `html[data-theme]` (set before first paint in `index.html`, saved as `dqd-theme`).
**Graphite (dark) is the default and signature look**; Paper (light) keeps the same identity on warm-grey.

Always use the semantic tokens, never raw hex values in components.

| Token | Graphite | Use |
|---|---|---|
| `--bg` / `--backdrop` | `#4A5155` / blue-grey gradient | Page background, with topographic contour lines (`/textures/*.svg`) |
| `--surface` | tinted glass `rgba(30,34,37,.42)` | Cards |
| `--surface-solid` | `#3A4044` | Dialogs, menus, sticky bars (never see-through) |
| `--surface-2` / `-3` | white 7% / 14% | Inner panels, pills, hover |
| `--text` / `--text-2` / `--muted` | `#FFF` / `#E2E5E8` / `#BCC2C7` | Body, secondary, hints |
| `--primary` | `#29AAE4` (sky blue) | The one accent: primary buttons, active states, links |
| `--on-primary` | `#0B1E28` | Text on primary (6.5:1 contrast) |
| `--primary-ink` | `#8FD7F8` | Accent-coloured text on slate |
| `--success` / `--warn` / `--danger` | `#5BE3A4` / `#FFD369` / `#FF9B9B` | Status (each has a `-soft` background) |
| `--line` / `--line-strong` | white 13% / 28% | Borders |
| `--focus-ring` | `0 0 0 3px rgba(143,215,248,.45)` | Keyboard focus |

**Logo colour: ice green.** The DQD controller logo is a single ice green, not the UI blue: `#88DFC2` on dark
backgrounds (`logo-dark.png`, `logo.png`, the email/ticket logo `backend/hub/static/brand/logo.png`, app icons,
favicons, splash screens, the OG card, the live café wall sign) and a deep ice green `#147152` on light backgrounds
(`logo-light.png`). The logo lives in image files, so it never uses a CSS token; `--primary` stays the UI accent.

WhatsApp actions use the brand green `#25D366` (`.btn.whatsapp`). Seasonal effects (`Season*.jsx`) may add their own
colours, but only inside the seasonal layer.

**Poster designs** (Posters & invites) are user content, so a design may carry any colour the admin picks; those
colours live in the saved scene, never in component code. The "DQD Graphite" and "DQD Paper" poster themes read the
tokens above at runtime (`pages/admin/posters/theme.js`), so they follow any change to `app.css`. The editor chrome itself
uses the normal tokens and classes (`.pe-*` in `app.css`), and its buttons grow to 44px on touch screens.

## 2. Typography

- **Body / UI:** Inter (`--font`), 14–16px, weights 400–700.
- **Display / headings:** Barlow Condensed (`--display`), 600–800, uppercase for page titles.
- **Wordmark only:** Orbitron 700/900, loaded as a subset for the letters in "DQD GAMING HUB".
- **Numbers / codes:** the `.mono` class (booking codes, IPs, points).
- Loaded from Google Fonts in `index.html` with `display=swap`.

## 3. Shape (corners)

The product uses **rounded corners, not chamfers**:
`--r-sm 10px`, `--r-lg 20px` (cards), `--r-xl 26px` (modals), `--r-pill 999px` (buttons, pills, segmented controls).
Inputs use 14px.

## 4. Components and states

Use the shared components in `src/components/ui.jsx`. Don't restyle them per page.

| Component | Default | Hover | Focus | Disabled / busy | Notes |
|---|---|---|---|---|---|
| `.btn` (secondary) | `--surface-2`, strong border, 44px tall | lifts 1px, primary border | `--focus-ring` | 50% opacity, no lift | `<Button loading>` adds a spinner and `aria-busy` |
| `.btn.primary` | `--primary`, glow | `--primary-hover` | ring | as above | One per view |
| `.btn.ghost`, `.btn.danger`, `.btn.whatsapp` | — | — | ring | as above | `sm` / `lg` / `icon` sizes |
| `.input` | `--input-bg`, 46px, strong border | — | primary border + ring | — | Wrap in `<Field label error hint info>` |
| `<Field error>` | — | — | — | — | Red message under the field; label stays |
| `.card` | `--surface`, `--line`, `--r-lg` | `a.card`/`button.card` lift 2px | ring | — | `.glass` for blurred bars |
| `<Modal>` | solid surface, sticky header/footer | — | traps focus | — | `wide` for forms |
| `<Segmented>` | pill group | — | ring | — | Animated active pill (`layoutId`); with more choices than fit, the edge fades and the chosen one slides into view |
| `table.t` in `.table-wrap.stack-sm` | rows and columns | row tint | — | — | On phones each row is a block of its own: `t-main` = title, `t-end` = top right corner, `data-l="…"` = the name in front of a value, `t-actions` = buttons below. Never hide something needed with `hide-sm` |
| `.pill` | small status chip | — | — | — | Tones: `ice`, `lime`, `mint`, `warn`, `danger` |
| `<Empty>`, `<Skeleton>` | — | — | — | — | Every list has a loading and an empty state |
| `<SkeletonTable>`, `<SkeletonCards>`, `<SkeletonStats>` | layout-shaped shimmer | — | — | — | Fade in after ~180 ms so quick loads never flash |
| `<BrandLoader>` | logo ring + dots | — | — | — | Hidden for 180 ms; once shown, lazy routes keep it ≥320 ms (`lib/lazy.js`) |
| `<Expandable>` | compact preview that fades out | "Show more" underline | ring | — | Long text, lists, JSON, log details; a bottom sheet on phones |
| `useConfirm` / `useAlert` / `usePrompt` | themed `Modal` (`components/Dialogs.jsx`) | — | Cancel focused when `danger` | — | Never use `window.alert/confirm/prompt` |

Touch screens and phones get 44px tap targets for every control (`.btn.sm`, segmented, chips) via the last block in
`app.css`; fields use 16px text there so iOS doesn't zoom. New pages load lazily (`lazyMin` in `lib/lazy.js`); add the
route to `registerRoutes` in `App.jsx` so links prefetch it on hover or touch. The home page (guests) and the dashboards show
a first-visit tour (`components/Tour.jsx`, steps in `lib/tour.js`); mark new main areas with `data-tour` if they deserve a step.

## 5. Icons

- `lucide-react` only. Always pass `size` (14 small, 16–18 default, 22+ for feature icons). Default stroke width.
- Icon-only buttons need `aria-label` (and usually `title`).
- Dynamic icon names go through `<LucideIcon name>` / `components/icons.js`.
- No emoji in UI chrome. WhatsApp message *text* may contain emoji.

## 6. Motion

- Entrances are CSS, one set in `app.css`: `<Reveal>` for things further down a page, `.enter` and `.line-up` while a page
  opens, `.page` for the page itself. Only `opacity` and `transform` move, so the browser runs them beside its other work.
- Framer Motion where something has to leave, be dragged or slide to a new place: dialogs, menus, `layoutId` for active
  indicators. Not for lists or anything that shows while people scroll: its `x`, `y` and `scale` are written by our own code
  on every picture.
- Nothing may work on every picture while nobody touches the page, or on every scroll step. Use the hooks in `lib/view.js`
  (`useSeen`, `useOnScreen`, `useScrolled`) instead of scroll listeners, and pause what loops while it is off the screen.
- Don't animate `box-shadow`, `width` or `background-position`, and don't blur what passes behind bars on phones.
- Easing `--ease: cubic-bezier(0.22, 1, 0.36, 1)`. Durations: `--t-fast .15s`, `--t .25s`, `--t-slow .5s`.
- Enter: fade + 6–24px rise. Hover: up to 2px lift. No bounce on content.
- `MotionConfig reducedMotion="user"` is global, and CSS has `prefers-reduced-motion` fallbacks. Never remove them.

## 7. Accessibility

- Text contrast is at least 4.5:1 (tokens are tuned for it). Don't put `--muted` text on `--surface-2` at small sizes.
- Visible focus on every interactive element (`:focus-visible` outline or `--focus-ring`).
- Tap targets at least 44×44px (buttons are 44px tall; small links and icons get an invisible larger area).
- Labels on every input (`<Field label>`). Errors are announced in text, never shown by colour alone.
- `alt` text describes meaningful images; decorative images use `alt=""`.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.

## Decision log

- **2026-12-05:** a neon system (`#05050a` / `#00ffe1` / `#ff006e` / `#f5ff00`, Orbitron + Share Tech Mono, clip-path
  chamfers, per-component styles) was proposed and **rejected** in favour of keeping Graphite/Paper for uniformity.
  New work follows this document.
- **2026-12-05:** the logo changed from a sky-blue → teal gradient to one ice green (`#88DFC2` dark / `#147152` light)
  everywhere it appears. UI colours did not change.
- **2026-12-31:** small label lines above headings (`.eyebrow`) are normal case, and are only used when they say something the
  heading doesn't (a place, a date). Headings are one colour. Entrances and loops moved from Framer Motion to CSS, because on
  slow phones they made scrolling stutter.
