/**
 * Mobile numbers and WhatsApp links for booking requests sent on WhatsApp.
 * Mirrors hub/services/phone.py `mobile_number` so the form can explain a mistake before anything is sent.
 */

export const PHONE_HELP = "Enter a 10-digit Indian mobile number, e.g. 98765 43210 (or +country code for a number outside India).";

/** Digits with the country code (e.g. "919876543210"), or "" if the number isn't valid. */
export function mobileNumber(value) {
  let raw = String(value || "").trim();
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) { raw = `+${raw.slice(2)}`; digits = digits.slice(2); }
  if (raw.startsWith("+") && !digits.startsWith("91")) return digits.length >= 8 && digits.length <= 15 ? digits : "";
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.length === 10 && /^[6-9]/.test(digits) ? `91${digits}` : "";
}

/** "919876543210" → "+91 98765 43210". */
export function prettyPhone(digits) {
  if (!digits) return "";
  return digits.length === 12 && digits.startsWith("91") ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const looksLikeEmail = (v) => EMAIL_RE.test(String(v || "").trim());

/** Phones and tablets open WhatsApp through the app; computers through WhatsApp Web / Desktop. */
export function isMobileDevice(nav = typeof navigator !== "undefined" ? navigator : {}) {
  if (nav.userAgentData && typeof nav.userAgentData.mobile === "boolean" && nav.userAgentData.mobile) return true;
  const ua = nav.userAgent || "";
  // iPadOS reports itself as a Mac; touch points give it away.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
}

/** wa.me link for a number and message (used when the server didn't send ready-made links). */
export function waLink(phone, text) {
  return `https://wa.me/${String(phone || "").replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/**
 * Open a pre-filled chat as reliably as each platform allows.
 * - Phone/tablet: go to the wa.me universal link in this tab (Android App Links / iOS Universal Links open the app;
 *   without the app, wa.me shows WhatsApp's own "continue" page and Back returns here).
 * - Computer: use the tab opened during the click (`tab`, so popup blockers allow it), else a new tab; wa.me offers
 *   WhatsApp Desktop or WhatsApp Web.
 * Returns "app" | "tab" | "same" so the caller can word the confirmation.
 */
export function openWhatsApp(links, tab, nav) {
  const url = links?.whatsapp_url;
  if (!url) { tab?.cancel?.(); return ""; }
  if (isMobileDevice(nav)) {
    tab?.cancel?.();
    window.location.assign(url);
    return "app";
  }
  if (tab) { tab.go(url); return "tab"; }
  const w = window.open(url, "_blank", "noopener");
  if (!w) { window.location.assign(url); return "same"; }
  return "tab";
}

const REQUEST_KEY = "dqd-wa-request";

/** Keep the last request for the confirmation page, so a refresh there still shows it (this tab only). */
export function rememberWhatsAppRequest(data) {
  try { sessionStorage.setItem(REQUEST_KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

export function lastWhatsAppRequest() {
  try { return JSON.parse(sessionStorage.getItem(REQUEST_KEY) || "null"); } catch { return null; }
}

/** A blank tab opened inside a click on a computer (phones don't need it). Call go(url) or cancel(). */
export function prepareWhatsAppTab(nav) {
  if (isMobileDevice(nav)) return null;
  const w = window.open("", "_blank");
  if (!w) return null;
  return {
    go(url) { w.opener = null; w.location.href = url; },
    cancel() { w.close(); },
  };
}
