/** First-visit tours (the website for visitors, the dashboard for players and staff): steps, "seen" memory and card
 *  placement. Plain JS (unit-tested); the UI is components/Tour.jsx.
 *  Steps point at elements marked `data-tour="<key>"` in Layout, Home and DashShell. The first visible match is used, so
 *  one step can highlight the sidebar on desktop and the bottom tab bar on phones. */

export const TOUR_EVENT = "dqd-tour-replay";
const KEY = "dqd-tour-done";

/** localStorage key: remembered per account and per role (a player and a staff member on one device each get it once). */
export const tourKey = (user, audience) => `${KEY}:${audience}:${user?.id ?? user?.email ?? "anon"}`;

export function tourDone(user, audience, store = globalThis.localStorage) {
  try { return !!store?.getItem(tourKey(user, audience)); } catch { return true; } // storage blocked: don't nag every visit
}
export function markTourDone(user, audience, store = globalThis.localStorage) {
  try { store?.setItem(tourKey(user, audience), new Date().toISOString()); } catch { /* private mode */ }
}

/** Ask for the tour again (PageHelp, the profile menu, the phone menu and the footer use this). */
export function replayTour() { window.dispatchEvent(new CustomEvent(TOUR_EVENT)); }

/** The visitors' tour hasn't been shown yet and can start on this page: other pop-ups wait for it. */
export const visitorTourDue = (user) => !user && location.pathname === "/" && scrollY < innerHeight && !tourDone(null, "visitor");

/* `targets`: data-tour keys tried in order. `optional`: drop the step when nothing is visible (e.g. no main action for this staff member).
 * `alt` / `altTitle`: text used when the fallback target (the phone's three-dot "more" button) is the one shown.
 * `skipIfSame`: drop the step when it would highlight the same element as the step before (help and bell share that button on phones).
 * `far`: the element may be further down the page; the tour scrolls to it. `guest`: only for people without an account.
 * `next`: what the button says instead of "Next". `art`: a small picture above the text (components/Tour.jsx). */
const VISITOR = [
  { title: "New to DQD?", body: "Take a quick look at how booking works and what else is here. A few stops, about 20 seconds.", next: "Show me" },
  { targets: ["book"], title: "Booking takes a minute", body: "No account needed. This button stays with you on every page.", art: "booking" },
  { targets: ["walk", "live"], far: true, title: "Walk inside first", body: "The whole café in 3D. Walk around, sit down, play a round, and see which places are free right now.",
    altTitle: "See what's free", alt: "The whole café in 3D: see which places are free right now, or walk around and play a round." },
  { targets: ["menu", "links"], title: "Everything else", body: "Events, combo packs, happy hours, the food menu and free mini games are in this menu. You can start this tour again from there too.",
    alt: "Events, combo packs, happy hours, the food menu and free mini games. You can start this tour again from the bottom of the page." },
  { targets: ["account"], guest: true, title: "An account is optional", body: "It keeps your tickets in one place and earns points you can use on your next booking." },
];
const PLAYER = [
  { title: "Welcome to your dashboard", body: "A quick look around, so you know where everything is. It takes under a minute." },
  { targets: ["nav"], title: "Your menu", body: "Overview, bookings, loyalty points and your profile live here. On a phone it's the bar at the bottom of the screen." },
  { targets: ["main"], optional: true, title: "Book a session", body: "The quickest way in: pick a game, space or combo, choose a time and you're booked. Your QR ticket shows up under My bookings." },
  { targets: ["bell", "tools"], title: "Messages", body: "Offers, festival wishes and updates from the team land under the bell.",
    altTitle: "Messages and help", alt: "The three-dot button opens messages from the team and the i button, which explains the page you're on. You can replay this tour from there." },
  { targets: ["help", "tools"], skipIfSame: true, title: "Help on every page", body: "The i button explains the page you're on. You can replay this tour from there any time." },
  { targets: ["profile"], title: "Profile and theme", body: "Tap your picture to edit your profile, switch between dark and light, or sign out." },
];

const STAFF = [
  { title: "Welcome to the console", body: "Here's a one-minute tour of where things are. You can skip it and replay it later from the help button." },
  { targets: ["nav"], title: "Sections", body: "Every section you have access to, grouped like Overview, Catalogue and People. The group you're in opens by itself. On a phone, the bottom bar holds the main ones and More has the rest." },
  { targets: ["main"], optional: true, title: "Ticket scanner", body: "Check players in by scanning the QR on their ticket. On a phone it's the raised button in the middle." },
  { targets: ["find"], optional: true, title: "Jump to anything", body: "Press Ctrl K (or click here) to search sections by name and jump straight there." },
  { targets: ["bell", "tools"], title: "Team notifications", body: "Team birthdays and reminders show up under the bell.",
    altTitle: "Notifications and help", alt: "The three-dot button opens team notifications and the i button, which explains the page you're on. Replay this tour from there any time." },
  { targets: ["help", "tools"], skipIfSame: true, title: "Help on every page", body: "The i button explains the page you're on, field by field. Replay this tour from there any time." },
  { targets: ["profile"], title: "Your account", body: "Switch between dark and light, edit your profile or sign out from your picture." },
];

export const tourSteps = (audience) => ({ visitor: VISITOR, admin: STAFF }[audience] || PLAYER);

/** Where to put the step card (fixed position) next to `rect`, kept inside the viewport.
 *  Tries below, above, right, then left of the target; if none fits, the end of the screen that hides less of it.
 *  Returns { left, top, placement }. */
export function placeCard(rect, card, view, gap = 14, pad = 12) {
  const clampX = (x) => Math.min(Math.max(pad, x), Math.max(pad, view.w - card.w - pad));
  const clampY = (y) => Math.min(Math.max(pad, y), Math.max(pad, view.h - card.h - pad));
  if (!rect) return { left: clampX((view.w - card.w) / 2), top: clampY((view.h - card.h) / 2), placement: "center" };
  const cx = rect.left + rect.width / 2 - card.w / 2;
  const cy = rect.top + rect.height / 2 - card.h / 2;
  if (rect.bottom + gap + card.h <= view.h - pad) return { left: clampX(cx), top: rect.bottom + gap, placement: "bottom" };
  if (rect.top - gap - card.h >= pad) return { left: clampX(cx), top: rect.top - gap - card.h, placement: "top" };
  if (rect.right + gap + card.w <= view.w - pad) return { left: rect.right + gap, top: clampY(cy), placement: "right" };
  if (rect.left - gap - card.w >= pad) return { left: rect.left - gap - card.w, top: clampY(cy), placement: "left" };
  const low = view.h - card.h - pad;
  return { left: clampX(cx), top: rect.bottom - low < pad + card.h - rect.top ? clampY(low) : pad, placement: "center" };
}
