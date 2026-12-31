import { startTransition, useEffect, useRef, useState } from "react";

/* What is on the screen right now.
 * The browser tells us (IntersectionObserver), so nothing of ours runs while somebody scrolls. The hooks only put small marks
 * on the element; the movement itself is CSS on opacity and transform, which stays smooth on a phone that is busy. */

const can = typeof IntersectionObserver !== "undefined";
const groups = new Map(); // one observer per margin, shared by the whole page

function watch(el, margin, fn) {
  let g = groups.get(margin);
  if (!g) {
    const calls = new WeakMap();
    g = { calls, io: new IntersectionObserver((list) => list.forEach((e) => calls.get(e.target)?.(e.isIntersecting)), { rootMargin: margin }) };
    groups.set(margin, g);
  }
  g.calls.set(el, fn);
  g.io.observe(el);
  return () => { g.calls.delete(el); g.io.unobserve(el); };
}

/** Marks the element with `data-in` the first time it comes near the screen. By default that is 340 px early, so nobody ever
 *  scrolls into an empty page. */
export function useSeen(margin = "340px 0px") {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!can) { el.dataset.in = ""; return undefined; }
    const stop = watch(el, margin, (on) => { if (on) { el.dataset.in = ""; stop(); } });
    return stop;
  }, [margin]);
  return ref;
}

/** For things that keep moving: `data-on` while the element is on the screen (the CSS pauses them without it), and `data-in` from
 *  the first time on. */
export function useOnScreen(margin = "0px") {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!can) { el.dataset.in = el.dataset.on = ""; return undefined; }
    return watch(el, margin, (on) => { el.toggleAttribute("data-on", on); if (on) el.dataset.in = ""; });
  }, [margin]);
  return ref;
}

/** For long pages: how much of it to build. 0 while it opens, then one more whenever the browser has a moment to spare, up to `last`.
 *  Building what lies below the first screen takes a phone longer than the first screen itself, so it must not hold that up.
 *  `all`: everything at once, for a link to a place further down. */
export function useStages(last, all = false) {
  const [stage, setStage] = useState(0);
  const done = all || stage >= last;
  useEffect(() => {
    if (done) return undefined;
    const next = () => startTransition(() => setStage((s) => s + 1));
    if (!window.requestIdleCallback) { const t = setTimeout(next, 200); return () => clearTimeout(t); } // Safari
    const id = requestIdleCallback(next, { timeout: 900 });
    return () => cancelIdleCallback(id);
  }, [stage, done]);
  return done ? last : stage;
}

/** Sections with `content-visibility: auto` are laid out at the moment they come near the screen, a small jolt each. This does that
 *  work ahead, one section at a time, while the browser has nothing to do and nobody scrolls. */
export function useLaidOut(css, ready) {
  useEffect(() => {
    if (!ready || !window.requestIdleCallback) return undefined;
    const list = [...document.querySelectorAll(css)];
    let moved = 0, idle = 0, wait = 0;
    const onScroll = () => { moved = performance.now(); };
    const step = () => {
      if (performance.now() - moved > 400) { const el = list.shift(); if (el) el.style.contentVisibility = "visible"; }
      if (list.length) wait = setTimeout(() => { idle = requestIdleCallback(step); }, 120);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    idle = requestIdleCallback(step);
    return () => { cancelIdleCallback(idle); clearTimeout(wait); window.removeEventListener("scroll", onScroll); };
  }, [css, ready]);
}

/** Has the page been scrolled away from its top? Put `<i ref={mark} className="top-mark" />` in the page: it sits in the first
 *  few pixels, and the answer changes when it leaves the screen. */
export function useScrolled() {
  const mark = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => (can && mark.current ? watch(mark.current, "0px", (on) => setScrolled(!on)) : undefined), []);
  return [mark, scrolled];
}
