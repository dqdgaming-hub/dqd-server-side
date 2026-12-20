/**
 * New Year's Eve countdown timing. Pure helpers (no React) so they can be unit tested.
 *
 * Midnight is 12:00 AM on 1 January in Kochi (IST, +05:30), the same instant the server uses for the
 * New Year greeting (hub/services/seasons.py → greet_from).
 *   "eve"    31 Dec 00:00 – 19:00 IST   a countdown strip on the home page
 *   "final"  31 Dec 19:00 – 24:00 IST   the full-screen countdown opens when someone visits
 *   "off"    every other moment          the site is normal
 *
 * Preview: add ?ny=<minutes before midnight> to any URL (e.g. ?ny=300 → 7 PM, ?ny=1 → one minute to go)
 * to shift this countdown's clock for the rest of the browser tab. ?ny=off goes back to the real time.
 */
export const IST_OFFSET = 330 * 60000;
export const FINAL_MS = 5 * 3600000;
const PREVIEW_KEY = "dqd-ny-preview";

const istParts = (ms) => {
  const d = new Date(ms + IST_OFFSET);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), day: d.getUTCDate() };
};

/** The coming New Year midnight (ms) for a given moment. */
export function nextMidnight(ms) {
  return Date.UTC(istParts(ms).y + 1, 0, 1) - IST_OFFSET;
}

/** { phase, target, msLeft, year } for a moment. year is the year about to begin. */
export function nyPhase(ms) {
  const target = nextMidnight(ms);
  const msLeft = target - ms;
  const { mo, day } = istParts(ms);
  const isEve = mo === 11 && day === 31;
  const phase = !isEve ? "off" : msLeft <= FINAL_MS ? "final" : "eve";
  return { phase, target, msLeft, year: istParts(target).y };
}

/** Whole hours / minutes / seconds left, rounded up so the display reaches 00:00:00 exactly at midnight. */
export function split(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60, total };
}

export const pad2 = (n) => String(n).padStart(2, "0");

const clockFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
/** Wall-clock time in Kochi, e.g. "7:42:13 pm". */
export const istClock = (ms) => clockFmt.format(new Date(ms));

/**
 * Clock offset (ms) from a ?ny= preview. Reads the query string first, then what the tab remembered.
 * `store` is sessionStorage (or a stand-in in tests).
 */
export function previewOffset(search, store, now = Date.now()) {
  const raw = new URLSearchParams(search || "").get("ny");
  try {
    if (raw === "off") { store?.removeItem(PREVIEW_KEY); return 0; }
    const mins = raw == null ? NaN : Number(raw);
    if (Number.isFinite(mins) && mins >= 0 && mins <= 2880) {
      // simulate 31 Dec at `mins` before midnight: aim at the nearest New Year (this one, or the one just passed in early Jan)
      const sim = nextMidnight(now) - mins * 60000;
      const off = sim - now;
      store?.setItem(PREVIEW_KEY, String(off));
      return off;
    }
    const kept = Number(store?.getItem(PREVIEW_KEY));
    return Number.isFinite(kept) ? kept : 0;
  } catch {
    return 0; // storage blocked: run on the real clock
  }
}

let offset = null;
/** Current time for the countdown (real time, or shifted by a ?ny= preview). */
export function nyNow() {
  if (offset === null) offset = typeof window === "undefined" ? 0 : previewOffset(window.location.search, window.sessionStorage);
  return Date.now() + offset;
}
