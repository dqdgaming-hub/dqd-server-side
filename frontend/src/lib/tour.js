/** First-visit dashboard tour: steps, "seen" memory and card placement. Plain JS (unit-tested); the UI is components/Tour.jsx.
 *  Steps point at elements marked `data-tour="<key>"` in DashShell. The first visible match is used, so one step can
 *  highlight the sidebar on desktop and the bottom tab bar on phones. */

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

/** Ask an open dashboard to start the tour again (PageHelp and the profile menu use this). */
export function replayTour() { window.dispatchEvent(new CustomEvent(TOUR_EVENT)); }

/* `targets`: data-tour keys tried in order. `optional`: drop the step when nothing is visible (e.g. no main action for this staff member).
 * `alt` / `altTitle`: text used when the fallback target (the phone's three-dot "more" button) is the one shown.
 * `skipIfSame`: drop the step when it would highlight the same element as the step before (help and bell share that button on phones). */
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

export const tourSteps = (audience) => (audience === "admin" ? STAFF : PLAYER);

/** Where to put the step card (fixed position) next to `rect`, kept inside the viewport.
 *  Tries below, above, right, then left of the target; centres it if none fits. Returns { left, top, placement }. */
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
  return { left: clampX((view.w - card.w) / 2), top: clampY((view.h - card.h) / 2), placement: "center" };
}
