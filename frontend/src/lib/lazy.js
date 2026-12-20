/** Lazy routes without flicker, plus prefetching.
 *
 *  - Loaders (components/Loader.jsx) wait LOADER_DELAY before showing, so fast loads show nothing at all.
 *  - Once a loader is on screen it stays at least LOADER_MIN: lazyMin() holds the finished import back until then.
 *  - prefetch(path) starts downloading a route's code early; installPrefetch() does it when a link is hovered,
 *    touched or focused, so the next page usually opens without any loader. */
import { lazy } from "react";

export const LOADER_DELAY = 180;
export const LOADER_MIN = 320;

let shownAt = 0; // when a loader became visible (0 = none on screen)
export const loaderShown = (t = Date.now()) => { shownAt = t; };
export const loaderHidden = () => { shownAt = 0; };

/** How long to keep a just-shown loader up before swapping in the content. */
export function holdFor(now = Date.now(), since = shownAt, min = LOADER_MIN) {
  return since ? Math.max(0, min - (now - since)) : 0;
}

/** Resolve `promise`, but never sooner than the loader's minimum time on screen. */
export async function withMinimum(promise) {
  const value = await promise;
  const wait = holdFor();
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return value;
}

/** React.lazy for a module's export (default or named) with the no-flicker hold. */
export const lazyMin = (load, name = "default") => lazy(() => withMinimum(load()).then((m) => ({ default: m[name] })));

/* ───────── prefetch ───────── */
const routes = []; // [prefix, load][]
const started = new Set();

/** Tell prefetch which code a path needs: registerRoutes([["/dashboard", () => import(...)], …]). Longest prefix wins. */
export function registerRoutes(list) {
  routes.push(...list);
  routes.sort((a, b) => b[0].length - a[0].length);
}

export function routeFor(path) {
  const clean = String(path || "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return routes.find(([p]) => (p === "/" ? clean === "/" : clean === p || clean.startsWith(p + "/"))) || null;
}

export function prefetch(path) {
  const hit = routeFor(path);
  if (!hit) return false;
  for (const load of [].concat(hit[1])) {
    if (started.has(load)) continue;
    started.add(load);
    load().catch(() => started.delete(load)); // try again next time if the network failed
  }
  return true;
}

let installed = false;
/** One delegated listener for every same-site link: hover (desktop), touchstart (phones) or keyboard focus. */
export function installPrefetch() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const save = navigator.connection?.saveData;
  const on = (e) => {
    if (save) return;
    const a = e.target?.closest?.("a[href]");
    if (!a || a.target === "_blank" || a.origin !== location.origin) return;
    prefetch(a.pathname);
  };
  document.addEventListener("pointerover", on, { passive: true });
  document.addEventListener("touchstart", on, { passive: true });
  document.addEventListener("focusin", on);
}
