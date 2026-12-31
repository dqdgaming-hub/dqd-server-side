/**
 * Festival season rules on the page side. Pure helpers (no React), unit tested in season.test.js.
 *
 * The server says which festival is on and its phase (hub/services/seasons.py):
 *   "live"   5 days before the festival until its day ends: moving effects and the greeting
 *   "decor"  still decorations only (Christmas from 1 December, the rest of Ramadan)
 * A visitor's own choice wins: "off" hides everything, "live" turns the moving effects on early.
 */
export const SEASON_LOOK = {
  new_year: { emblem: "burst", hat: "partyHat", tint: "#f6dc9b" },
  republic_day: { emblem: "chakra", tint: "#ff9933" },
  valentines_day: { emblem: "rose0", tint: "#ff8fab" },
  ramadan: { emblem: "moon", tint: "#f4d98f" },
  eid_ul_fitr: { emblem: "fanousA", tint: "#f4d98f" },
  vishu: { emblem: "konna", tint: "#f6df7d" },
  easter: { emblem: "blossom", tint: "#f3c6dc" },
  eid_al_adha: { emblem: "fanousB", tint: "#f4d98f" },
  independence_day: { emblem: "chakra", tint: "#138808" },
  onam: { emblem: "pookalam", tint: "#f8c98a" },
  vijayadashami: { emblem: "marigold", tint: "#ffb347" },
  diwali: { emblem: "diyaLit", tint: "#f8c477" },
  halloween: { emblem: "pumpkin", hat: "witchHat", tint: "#ff7a1a" },
  kerala_piravi: { emblem: "frond", tint: "#7fd08a" },
  christmas: { emblem: "baubleR", hat: "santaHat", tint: "#b9e4f5" },
  annual_function: { emblem: "balloonB", hat: "partyHat", tint: "#a9dcf2" },
};

/** What to show for a season: "off" | "decor" | "live". choice is what this visitor picked, if anything. */
export function seasonMode(season, choice) {
  if (!season || !SEASON_LOOK[season.key] || choice === "off") return "off";
  if (choice === "live") return "live";
  return season.phase === "decor" ? "decor" : "live";
}

/** The greeting for this moment. "Happy New Year" waits for midnight in Kochi; until then its own lead-up line runs. */
export function greetingAt(season, now = Date.now()) {
  if (!season) return "";
  const from = season.greet_from ? Date.parse(season.greet_from) : 0;
  return from && now < from ? season.greeting_before || "" : season.greeting || "";
}

/** "3 days to go", "Tomorrow", "Today", or "" when the date isn't known (forced or previewed season). */
export function countdownLabel(season) {
  const d = season?.days_left;
  if (d == null) return "";
  return d > 1 ? `${d} days to go` : d === 1 ? "Tomorrow" : "Today";
}

const PREVIEW = "dqd-season-preview";
/** Festival key being previewed in this tab (?season=onam), "" for none. ?season=off ends it. store = sessionStorage. */
export function previewKey(search, store) {
  const raw = new URLSearchParams(search || "").get("season");
  try {
    if (raw === "off") { store?.removeItem(PREVIEW); return ""; }
    if (raw && SEASON_LOOK[raw]) { store?.setItem(PREVIEW, raw); return raw; }
    return store?.getItem(PREVIEW) || "";
  } catch {
    return raw && SEASON_LOOK[raw] ? raw : "";
  }
}
