/**
 * Cookie / tracking consent. Essential storage (sign-in tokens, theme, this choice) always works.
 * Everything optional — the visitor ID, page-view tracking and any future analytics — waits for "accepted".
 */
const KEY = "dqd-consent";
const VISITOR_KEY = "dqd-visitor";
export const CONSENT_EVENT = "dqd-consent";
export const OPEN_SETTINGS_EVENT = "dqd-consent-open";

/** "accepted" | "rejected" | null (not asked yet). */
export function getConsent() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v?.choice === "accepted" || v?.choice === "rejected" ? v.choice : null;
  } catch {
    return null;
  }
}

export const trackingAllowed = () => getConsent() === "accepted";

export function setConsent(choice) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ choice, at: new Date().toISOString() }));
    if (choice !== "accepted") localStorage.removeItem(VISITOR_KEY); // forget the visitor ID on reject
  } catch { /* private mode: the banner simply asks again next visit */ }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }));
  if (choice === "accepted") loadAnalytics();
}

/** Re-open the banner (footer "Cookie settings"). */
export const openConsentSettings = () => window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT));

/**
 * Analytics hook. Decision (2026-12-05): no analytics on this site, so nothing loads.
 * If that changes, inject the provider's script here (it then runs only for visitors who accepted)
 * and update the privacy policy.
 */
let analyticsLoaded = false;
export function loadAnalytics() {
  if (analyticsLoaded || !trackingAllowed()) return;
  analyticsLoaded = true;
}
