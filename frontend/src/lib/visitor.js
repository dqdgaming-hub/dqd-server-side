import { api, API_URL, tokens } from "./api";
import { CONSENT_EVENT, trackingAllowed } from "./consent";

const KEY = "dqd-visitor";

/** Anonymous browser id. Only created after the visitor accepts on the cookie banner. */
export function visitorId() {
  if (!trackingAllowed()) return "";
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 64);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

export function visitorContext() {
  return {
    visitor_id: visitorId(),
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    language: navigator.language || "",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    last_path: window.location.pathname,
  };
}

/**
 * Counters never hold up the page. A guest's goes out as plain text at low priority: the browser needs no permission from the
 * API first (CORS preflight) and still delivers it when the page is being closed. Signed-in people send their sign-in along,
 * so staff can see who it was.
 */
function count(path, data) {
  if (tokens.get()) { api.post(path, data, { silent: true }).catch(() => {}); return; }
  fetch(API_URL + path, { method: "POST", body: JSON.stringify(data), keepalive: true, credentials: "omit", priority: "low" }).catch(() => {});
}

let lastPath = "";
export function trackVisit() {
  const path = window.location.pathname;
  if (!trackingAllowed() || path === lastPath || path.startsWith("/admin")) return;
  lastPath = path;
  const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : "";
  count("/track/visit", { ...visitorContext(), referrer: ref });
}

/**
 * Count one open of a game or event (detail page or card pop-up) for the admin view counts.
 * Same consent gate as page views: nothing is sent until the visitor accepts on the cookie banner.
 */
export function trackItemView(kind, id) {
  if (!trackingAllowed() || !id || (kind !== "game" && kind !== "event")) return;
  count("/track/view", { kind, id, visitor_id: visitorId() });
}

/**
 * Name and email inside a Google ID token. Google only issues one after the visitor chooses their account in
 * Google's own prompt (One Tap / "Continue with Google"), or signs them in automatically if they approved this site before.
 */
export function profileFromGoogleCredential(credential) {
  try {
    const b64 = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(Array.from(atob(b64), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""));
    const payload = JSON.parse(json);
    return { email: payload.email_verified === false ? "" : String(payload.email || "").toLowerCase(), name: payload.name || "" };
  } catch {
    return { email: "", name: "" };
  }
}

export function emailFromGoogleCredential(credential) {
  return profileFromGoogleCredential(credential).email;
}

/**
 * Crash reports (Vitals → Crash reports): the error message, its stack and the page path, at most 5 per page load.
 * Never what the visitor typed, never the query string. The server also rate-limits and scrubs them.
 */
let errorsSent = 0;
const seen = new Set();
export function reportCrash(kind, error, extra = {}) {
  const message = String(error?.message || error || "").slice(0, 300);
  if (errorsSent >= 5 || !message || seen.has(kind + message)) return;
  seen.add(kind + message);
  errorsSent += 1;
  api.post("/track/error", {
    kind, message, name: String(error?.name || "").slice(0, 60), stack: String(error?.stack || "").slice(0, 4000),
    path: window.location.pathname, ...extra,
  }, { silent: true }).catch(() => {});
}

export function reportErrors() {
  window.addEventListener("error", (e) => {
    if (!e.message && !e.error) return; // a failed <img> or <script> load, not a crash
    reportCrash("error", e.error || e.message, { source: String(e.filename || "").split("?")[0].slice(0, 200), line: String(e.lineno || ""), col: String(e.colno || "") });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    if (r?.isAxiosError || r?.response || r?.fields) return; // failed API calls are already logged by the server
    reportCrash("promise", r instanceof Error ? r : String(r?.message || r || "Unhandled rejection"));
  });
}

// Count the page the visitor is on as soon as they accept.
if (typeof window !== "undefined") {
  window.addEventListener(CONSENT_EVENT, (e) => { if (e.detail === "accepted") { lastPath = ""; trackVisit(); } });
}
