/** Limits and lists used by both the customer booking page (QuickBook) and the staff form (StaffBooking). */
import { BOOKING_MAX_PLAYERS, LIMITS } from "../lib/constants";
import { clean, fmtDate, inr } from "../lib/format";
import { lastHome, loadHome } from "../lib/home";

export const titleOf = (it) => clean(it?.title || it?.name || "");

/** Games: groups of up to 10. Combo packs keep their own size, events their seats left. */
export function maxPlayers(kind, item) {
  const own = kind === "combo" ? item?.max_players : kind === "event" ? item?.seats_left : BOOKING_MAX_PLAYERS;
  return Math.max(1, Math.min(own || 1, BOOKING_MAX_PLAYERS));
}

export const needsLength = (kind) => kind === "game" || kind === "space";

/** Session lengths in hours: the game's own price list (30 min, 1 hr, 2 hrs…) plus every whole hour.
 *  Staff can sell any half hour, up to 12 hours. */
export function lengthOptions(kind, item, site, staff = false) {
  const max = staff ? 12 : site?.max_hours || LIMITS.maxBookingHours;
  const tiers = kind === "game" ? item?.duration_prices || [] : [];
  const step = staff ? 0.5 : 1;
  const hours = new Set(tiers.map((p) => p.minutes / 60));
  for (let h = step; h <= max; h += step) hours.add(h);
  return [...hours].filter((h) => h <= max).sort((a, b) => a - b)
    .map((h) => ({ hours: h, price: tiers.find((p) => p.minutes === h * 60)?.price }));
}

/** "₹150 / player / hr", "₹999", "₹899 / hr". */
export function priceLine(kind, it) {
  if (kind === "event") return `${fmtDate(it.date)} · ${inr(it.price)} a seat`;
  if (kind === "combo") return `${inr(it.price)} · ${it.duration_hours} hrs, up to ${maxPlayers(kind, it)} players`;
  if (kind === "space") return `${inr(it.hourly_rate)} an hour for the whole room`;
  return `${inr(it.default_rate)} per player, per hour`;
}

const bookable = (d) => ({ game: d.games || [], event: (d.events || []).filter((e) => e.seats_left > 0), combo: d.combos || [], space: d.spaces || [], categories: d.categories || [] });

/** Everything that can be booked: what the last page already loaded, if it isn't older than two minutes. */
export const loadCatalog = () => loadHome(120000).then(bookable);
/** The same without asking the server, possibly from an earlier visit: shown until loadCatalog() is there. Null on a first visit. */
export const cachedCatalog = () => { const d = lastHome(); return d && bookable(d); };
