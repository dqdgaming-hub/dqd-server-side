/** On-screen keyboard handling for phones and tablets.
 *
 *  - Tracks whether the keyboard is open (a text field has focus and the visual viewport is well below the full height).
 *    Works whether the browser resizes the page for the keyboard (Android with interactive-widget=resizes-content)
 *    or overlays it (iOS Safari).
 *  - While it is open: adds `kb-open` to <html> and sets --vv-top / --vv-h to the visible area, so dialogs and bottom
 *    sheets (.overlay) shrink to sit above the keyboard (see app.css).
 *  - Scrolls the focused field to the middle of the visible area once the keyboard has opened, unless it is already
 *    comfortably in view (clear of sticky headers and footers such as .modal-foot, .pf-save, .wiz-nav).
 *  Installed once from main.jsx. DashShell subscribes to hide its bottom tab bar while typing. */

export const FIELD_SELECTOR =
  "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=color]):not([type=hidden]), textarea, select, [contenteditable]:not([contenteditable=false])";

/** Height the keyboard (or other browser UI) takes off the bottom of the screen, in px. */
export function keyboardInset(fullHeight, vvHeight, vvOffsetTop = 0) {
  return Math.max(0, Math.round(fullHeight - vvHeight - Math.max(0, vvOffsetTop)));
}

/** Keyboards are at least ~150px tall; anything smaller is browser chrome (URL bar) moving. */
export const KEYBOARD_MIN = 150;

/** True when `rect` sits inside the visible band [top + padTop, height - padBottom]. */
export function comfortablyVisible(rect, viewHeight, padTop = 72, padBottom = 96) {
  return rect.top >= padTop && rect.bottom <= viewHeight - padBottom;
}

export const isField = (el) => !!el && el.nodeType === 1 && !!el.matches?.(FIELD_SELECTOR) && !el.disabled && !el.readOnly;

let state = false;
const subs = new Set();
export const keyboardOpen = () => state;
export function subscribeKeyboard(fn) { subs.add(fn); return () => subs.delete(fn); }

let installed = false;
export function installKeyboardAvoidance() {
  if (installed || typeof window === "undefined" || !window.visualViewport) return;
  installed = true;
  const vv = window.visualViewport;
  const root = document.documentElement;
  // Full height for the current orientation: the tallest the page has been at this width.
  let width = window.innerWidth;
  let full = Math.max(window.innerHeight, vv.height);
  let timer = 0;
  const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const reveal = () => {
    const el = document.activeElement;
    if (!isField(el) || !state) return;
    const r = el.getBoundingClientRect();
    // getBoundingClientRect is in layout-viewport coordinates; shift into the visible area.
    const rect = { top: r.top - vv.offsetTop, bottom: r.bottom - vv.offsetTop };
    const foot = el.closest(".modal")?.querySelector(":scope > .modal-foot")?.offsetHeight || 0;
    if (comfortablyVisible(rect, vv.height, el.closest(".modal") ? 64 : 72, Math.max(24, foot + 16))) return;
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: reduced() ? "auto" : "smooth" });
  };

  const update = () => {
    if (window.innerWidth !== width) { width = window.innerWidth; full = Math.max(window.innerHeight, vv.height); }
    const typing = isField(document.activeElement);
    if (!typing) full = Math.max(full, window.innerHeight, vv.height);
    const open = typing && full - vv.height > KEYBOARD_MIN;
    if (open) {
      root.style.setProperty("--vv-top", `${Math.max(0, vv.offsetTop)}px`);
      root.style.setProperty("--vv-h", `${vv.height}px`);
    }
    if (open !== state) {
      state = open;
      root.classList.toggle("kb-open", open);
      if (!open) { root.style.removeProperty("--vv-top"); root.style.removeProperty("--vv-h"); }
      subs.forEach((fn) => fn(open));
    }
    return open;
  };

  // Wait for the keyboard animation, then bring the field into view.
  const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(() => { update(); requestAnimationFrame(reveal); }, ms); };

  vv.addEventListener("resize", () => { update(); if (state) schedule(60); });
  vv.addEventListener("scroll", () => { if (state) update(); });
  window.addEventListener("orientationchange", () => { width = -1; schedule(400); });
  document.addEventListener("focusin", (e) => {
    if (!isField(e.target)) return;
    // Moving between fields with the keyboard already open fires no resize: check after a short wait.
    schedule(state ? 120 : 350);
  });
  document.addEventListener("focusout", () => setTimeout(update, 0));
}
