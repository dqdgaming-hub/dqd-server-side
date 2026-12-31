/** Pure helpers for the live café (no React / Three imports — unit-tested with `node --test`). */

export const STATUS = {
  available: { label: "Available", color: "#22c55e", soft: "rgba(34,197,94,.18)" },
  occupied: { label: "Occupied", color: "#ef4444", soft: "rgba(239,68,68,.18)" },
  reserved: { label: "Reserved", color: "#3b82f6", soft: "rgba(59,130,246,.18)" },
  maintenance: { label: "Maintenance", color: "#f59e0b", soft: "rgba(245,158,11,.18)" },
  closed: { label: "Closed", color: "#94a3b8", soft: "rgba(148,163,184,.18)" },
};

/** Counter / kitchen use friendlier words for the same statuses. */
const SERVICE_LABEL = { available: "Open", occupied: "Busy", closed: "Closed", maintenance: "Maintenance", reserved: "Reserved" };
export const GAMING_KINDS = ["ps5", "stream", "pool"];
/** Largest group at one place (same as the booking limit). Seats are just seats — the others stand. */
export const MAX_GROUP = 10;
export const isService = (s) => s && (s.kind === "counter" || s.kind === "kitchen");

export function statusLabel(s) {
  if (!s) return "";
  return isService(s) ? SERVICE_LABEL[s.status] || s.status : STATUS[s.status]?.label || s.status;
}

export const MODE_LABEL = { ps5: "Normal PS5", simulator: "Racing simulator" };

/** Times are always the café's own (Kochi), wherever the visitor is. */
export const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");

/** Names that fit a label or a button: "PS5 1", "Pool Table"… (a short name from the admin panel is kept as it is). */
export function shortName(s) {
  if (s.kind === "ps5") return `PS5 ${Number(s.code.slice(-2)) || ""}`.trim();
  return s.name.length <= 13 ? s.name : { stream: "Theatre", pool: "Pool", counter: "Counter", kitchen: "Kitchen" }[s.kind] || s.name;
}

/** A place in two or three words, with the time left when it is known: "Free now", "Free in 42 min", "Booked 8:00 pm". */
export function statusWord(s, now = Date.now()) {
  if (s.frozen || s.status === "maintenance") return "Back soon";
  if (isService(s)) return SERVICE_LABEL[s.status] || s.status;
  if (s.status === "available") return "Free now";
  if (s.status === "reserved") return s.starts_at ? `Booked ${clock(s.starts_at)}` : "Booked";
  if (s.status !== "occupied") return "Closed";
  const left = s.expected_free_at ? Math.ceil((Date.parse(s.expected_free_at) - now) / 60000) : 0;
  return left > 0 && left < 720 ? `Free in ${left < 60 ? `${left} min` : `${Math.floor(left / 60)}h${left % 60 ? ` ${left % 60}m` : ""}`}` : "In use";
}

/** Seconds since the session started (0 when there's no running session). */
export function sessionSeconds(s, now = Date.now()) {
  if (!s?.session_started_at || s.status !== "occupied") return 0;
  return Math.max(0, Math.floor((now - Date.parse(s.session_started_at)) / 1000));
}

export function fmtDuration(sec) {
  if (!sec || sec < 60) return sec ? "under a minute" : "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`;
}

/** Dashboard numbers from the station list (mirrors the backend summary; used for instant local updates). */
export function summarize(stations = []) {
  const places = stations.filter((s) => GAMING_KINDS.includes(s.kind));
  const count = (st) => places.filter((s) => s.status === st).length;
  const free = count("available");
  return {
    total: places.length, available: free, occupied: count("occupied"), reserved: count("reserved"),
    maintenance: count("maintenance"), closed: count("closed"), active_sessions: count("occupied"),
    players: places.reduce((n, s) => n + (s.players || 0), 0),
    overall: places.length && count("closed") === places.length ? "closed" : places.length && free === 0 ? "full" : "open",
  };
}

/** Does a station match the selected filter? */
export function matchesFilter(s, filter) {
  switch (filter) {
    case "ps5": return s.kind === "ps5";
    case "simulator": return (s.modes || []).includes("simulator");
    case "stream": return s.kind === "stream";
    case "pool": return s.kind === "pool";
    case "available": return s.status === "available";
    case "occupied": return s.status === "occupied";
    default: return true;
  }
}

/** Which staff actions make sense right now (mirrors the backend transition table). */
export function allowedActions(s) {
  if (!s) return [];
  if (isService(s)) {
    return { available: ["busy", "update", "close"], occupied: ["available", "update", "close"], closed: ["available"], maintenance: ["available", "close"] }[s.status] || [];
  }
  return {
    available: ["start", "reserve", "maintenance", "close"],
    reserved: ["start", "available", "maintenance", "close"],
    occupied: ["update", "end"],
    maintenance: ["available", "close"],
    closed: ["available", "maintenance"],
  }[s.status] || [];
}

export function overallText(summary, cafe) {
  if (!summary) return "Loading…";
  if (cafe && !cafe.open) return cafe.closed_today ? "Closed today" : "Closed now";
  if (summary.overall === "full") return "All spaces busy";
  return `${summary.available} of ${summary.total} free`;
}

/** Turn an absolute API base ("http://host/api" or "/api") into the live WebSocket URL. */
export function liveSocketUrl(apiUrl, origin) {
  const base = apiUrl.startsWith("http") ? apiUrl : `${origin}${apiUrl.startsWith("/") ? "" : "/"}${apiUrl}`;
  return `${base.replace(/^http/, "ws").replace(/\/$/, "")}/ws/live`;
}

/** Zones that hold a single place are labelled with that place's name from Screens & spaces (e.g. "Space 11"). */
const ZONE_PLACE = { theatre: "STREAM-01", pool: "POOL-01" };
export function zoneLabel(stations, zone, fallback) {
  const code = ZONE_PLACE[zone];
  return (code && stations?.find((s) => s.code === code)?.name?.trim()) || fallback;
}
