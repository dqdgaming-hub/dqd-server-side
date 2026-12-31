export const inr = (v, digits = 0) =>
  (Number(v) < 0 ? "−₹" : "₹") + Math.abs(Number(v) || 0).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pad = (n) => String(n).padStart(2, "0");

export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fmtDate = (v, opts = { weekday: "short", day: "numeric", month: "short" }) =>
  v ? new Date(typeof v === "string" && v.length === 10 ? v + "T00:00:00" : v).toLocaleDateString("en-IN", opts) : "—";

export const fmtTime = (v) => {
  if (!v) return "—";
  if (/^\d{2}:\d{2}/.test(v)) {
    const [h, m] = v.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m);
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  return new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
};

export const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";

export const hourLabel = (h) => {
  const d = new Date();
  d.setHours(h, 0);
  return d.toLocaleTimeString("en-IN", { hour: "numeric" });
};

export const timeAgo = (v) => {
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export const bytes = (n) => {
  if (n == null) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
};

export const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export const clean = (s = "") => String(s).replace(/\s*\[demo\]\s*/g, " ").trim();

export const KIND_LABEL = { game: "Game", event: "Event", combo: "Combo pack", space: "Private screening space" };
export const KIND_PATH = { game: "games", event: "events", combo: "combos", space: "spaces" };

export const STATUS_TONE = {
  pending: "warn", approved: "ice", checked_in: "mint", completed: "lime", rejected: "danger", cancelled: "danger",
  active: "mint", suspended: "danger", maintenance: "warn", paid: "mint", unpaid: "warn", refunded: "danger",
};

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** 15 → "3 PM", 3 → "3 AM" */
export const fmtHour = (h) => {
  const x = ((Number(h) % 24) + 24) % 24;
  return `${x % 12 || 12} ${x < 12 ? "AM" : "PM"}`;
};

/** "3 PM – 3 AM" from the live site settings (falls back to the defaults). */
export const openHours = (site, fallback = { open: 15, close: 3 }) =>
  `${fmtHour(site?.open_hour ?? fallback.open)} – ${fmtHour(site?.close_hour ?? fallback.close)}`;

/** Live venue status for the website: closed for the day, open right now, or when it opens next. */
export function openStatus(site, now = new Date()) {
  const o = site?.open_hour ?? 15;
  const c = site?.close_hour ?? 3;
  if (site?.closed_today) return { state: "closed", label: "Closed today", short: "Closed", detail: site.closed_note || "See you tomorrow" };
  const h = now.getHours();
  const open = o < c ? h >= o && h < c : h >= o || h < c;
  if (open) return { state: "open", label: "Open now", short: "Open now", detail: `till ${fmtHour(c)}` };
  const later = o < c ? h < o : h >= c && h < o;
  return { state: "later", label: `Opens ${later ? "today" : "tomorrow"} at ${fmtHour(o)}`, short: `Opens ${fmtHour(o)}`, till: `till ${fmtHour(c)}`, detail: later ? `today · till ${fmtHour(c)}` : `tomorrow · ${fmtHour(o)} – ${fmtHour(c)}` };
}

/** 1 -> "1 seat", 3 -> "3 seats". */
export const plural = (n, one, many = `${one}s`) => `${n ?? 0} ${Number(n) === 1 ? one : many}`;

/** Session length: 30 -> "30 min", 60 -> "1 hr", 90 -> "1 hr 30 min", 120 -> "2 hrs". */
export function fmtMinutes(min) {
  const total = Math.round(Number(min) || 0);
  const h = Math.floor(total / 60), m = total % 60;
  return [h ? `${h} hr${h > 1 && !m ? "s" : ""}` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min";
}
/** Same, from hours (0.5 -> "30 min"). */
export const fmtHours = (h) => fmtMinutes(Number(h) * 60);
