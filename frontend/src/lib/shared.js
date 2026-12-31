/**
 * Answers of the API that are the same for every visitor: opening hours, games and prices, the menu, free times, the live café.
 *
 * Guests and players ask for them without sign-in and visitor id. The browser then doesn't have to ask the API for
 * permission first (a CORS preflight is one more trip to the server), and the server can answer from memory
 * (backend/hub/express.py). Staff stay signed in here: they get a fresh answer and see their own changes at once.
 */
const SHARED = /^\/(site|home|season|stats|menu|categories|live|reviews|slots|health|catalog\/[\w/-]+)$/;

export const isShared = (method, url) => method === "get" && SHARED.test(url);

/** Is this the access token of a player, not of staff? Only a hint for the browser: the server always checks for itself. */
export function isPlayer(token) {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "user";
  } catch {
    return false;
  }
}

const WEEK = 7 * 86400000;

/** What to store of a /home answer for the next visit. */
export const forNextVisit = (data, now = Date.now()) => JSON.stringify({ at: now, data });

/** That answer on the next visit, without anything that was only true on the day itself. Null when there is none, or it's too old. */
export function fromLastVisit(text, today, now = Date.now()) {
  const { at, data } = JSON.parse(text || "null") || {};
  if (!data?.games || !(now - at < WEEK)) return null;
  return {
    ...data,
    site: { ...data.site, closed_today: false, season: null },
    events: (data.events || []).filter((e) => (e.end_date || e.date) >= today),
    happy_hours: (data.happy_hours || []).map((h) => ({ ...h, live_now: false })),
  };
}
