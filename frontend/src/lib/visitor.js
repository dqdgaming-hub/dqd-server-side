import { api } from "./api";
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

let lastPath = "";
export function trackVisit() {
  const path = window.location.pathname;
  if (!trackingAllowed() || path === lastPath || path.startsWith("/admin")) return;
  lastPath = path;
  const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : "";
  api.post("/track/visit", { ...visitorContext(), referrer: ref }, { silent: true }).catch(() => {});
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

/** Report crashes and failed scripts to the activity log (at most 5 per page load, never personal data). */
let errorsSent = 0;
export function reportErrors() {
  const send = (kind, message, source = "", line = "") => {
    if (errorsSent >= 5 || !message) return;
    errorsSent += 1;
    api.post("/track/error", { kind, message: String(message).slice(0, 300), source: String(source).slice(0, 200), line: String(line), path: window.location.pathname }, { silent: true }).catch(() => {});
  };
  window.addEventListener("error", (e) => send("error", e.message, e.filename, e.lineno));
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    if (r?.isAxiosError) return; // failed API calls are already logged by the server
    send("promise", r?.message || r);
  });
}

// Count the page the visitor is on as soon as they accept.
if (typeof window !== "undefined") {
  window.addEventListener(CONSENT_EVENT, (e) => { if (e.detail === "accepted") { lastPath = ""; trackVisit(); } });
}
