/**
 * Puts the festival effects on the page and keeps them out of its way.
 *  - drawing happens in a worker; if the browser can't do that, on the page with the same engine
 *  - nothing is drawn while the tab is hidden or a dialog / the menu is open (a moving picture under a blur is costly)
 *  - they thin out once someone scrolls past the first screen and starts reading
 */
const COVER = ".overlay, .m-menu, .ny, .brand-loader.full, .arcade-full";

/** How much this device should be asked to draw. */
export function tierFor(nav = navigator, small = window.innerWidth < 760) {
  const mem = nav.deviceMemory || 4, cores = nav.hardwareConcurrency || 4;
  if (mem <= 2 || cores <= 3) return { density: 0.6, maxDpr: 1, fps: 30 };
  if (mem <= 4 || cores <= 4) return { density: 0.8, maxDpr: small ? 1.35 : 1, fps: 60 };
  return { density: 1, maxDpr: small ? 1.75 : 1.25, fps: 60 };
}

/** One canvas and the engine that draws it: in a worker, or on the page when that isn't possible. */
function stage(host, init, onPageEngine, { className = "season-canvas", onFail } = {}) {
  let canvas = null, worker = null, engine = null, dead = false;
  const waiting = [];
  const fresh = () => { canvas?.remove(); canvas = document.createElement("canvas"); canvas.className = className; host.appendChild(canvas); };
  const onPage = async () => {
    fresh();
    try {
      const create = await onPageEngine();
      if (dead) return;
      engine = create(canvas, init());
    } catch { engine = null; }
    if (!engine) { if (!dead) onFail?.(); return; }
    waiting.splice(0).forEach((m) => engine.handle(m));
    engine.start();
    canvas.classList.add("on");
  };
  fresh();
  if (typeof Worker === "function" && canvas.transferControlToOffscreen) {
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "dqd-fx" });
      const failed = () => { worker?.terminate(); worker = null; if (!dead) onPage(); };
      worker.onerror = failed;
      worker.onmessage = ({ data }) => { if (data.type === "failed") failed(); else if (data.type === "ready") canvas.classList.add("on"); };
      const oc = canvas.transferControlToOffscreen();
      worker.postMessage({ ...init(), type: "init", canvas: oc }, [oc]);
    } catch { worker?.terminate(); worker = null; onPage(); }
  } else onPage();
  const send = (m) => { if (worker) worker.postMessage(m); else if (engine) engine.handle(m); else if (m.type !== "scroll" && m.type !== "pointer") waiting.push(m); };
  return {
    send, get canvas() { return canvas; },
    destroy() { dead = true; send({ type: "stop" }); const w = worker; worker = null; engine = null; if (w) setTimeout(() => w.terminate(), 60); canvas?.remove(); },
  };
}

/** Event listeners that all go away together. */
function listeners() {
  const off = [];
  const add = (t, e, fn, o) => { t.addEventListener(e, fn, o); off.push(() => t.removeEventListener(e, fn, o)); };
  add.also = (fn) => off.push(fn);
  add.clear = () => off.splice(0).forEach((f) => f());
  return add;
}

/** Where things can hang from and stand on: the bottom of the menu bar, the top of whichever bar is at the foot of a phone. */
function anchors(w, h) {
  const box = (css) => [...document.querySelectorAll(css)].find((e) => getComputedStyle(e).display !== "none")?.getBoundingClientRect();
  const n = box(".site-nav, .dash-mbar"), b = box(".dock, .dash-tabs, .qb-bar");
  return {
    nav: n ? Math.max(0, Math.round(n.height)) : 0,
    ledge: b?.width && b.top < h ? { x0: b.left + 14, x1: b.right - 14, y: Math.round(b.top) + 1, solid: true } : { x0: 0, x1: w, y: h - 4, solid: false },
  };
}

/** Festival effects over the whole page. */
export function mountFx(host, { key, live, quiet = false, density = 1, dark, still = false, calm = 0 }) {
  const tier = tierFor(), on = listeners();
  let dead = false, known = "", queued = 0, sent = -1, reading = calm, px = 0, pt = 0, running = true, st = null;
  const size = () => { const w = document.documentElement.clientWidth, h = Math.max(window.innerHeight, st?.canvas?.clientHeight || 0); return { w, h, dpr: Math.min(window.devicePixelRatio || 1, tier.maxDpr), ...anchors(w, window.innerHeight) }; };
  st = stage(host, () => ({ key, live, quiet, still, dark, calm, scroll: window.scrollY, density: tier.density * density, fps: tier.fps, ...size() }),
    () => import("./engine").then((m) => m.createEngine));

  const measure = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => {
      if (dead) return;
      const s = size(), id = JSON.stringify(s);
      if (id !== known) { known = id; st.send({ type: "resize", ...s }); }
    });
  };
  on(window, "resize", measure);
  on(window, "orientationchange", measure);
  // the menu bar and the booking bar can arrive after us (first load, signing in)
  const again = [250, 900, 2200, 5000].map((ms) => setTimeout(measure, ms));
  on.also(() => again.forEach(clearTimeout));
  // the steps of a booking and the keyboard swap the bar at the foot (classes on <html>); once more when it has slid in
  let later = 0;
  const swap = new MutationObserver(() => { measure(); clearTimeout(later); later = setTimeout(measure, 450); });
  swap.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  on.also(() => { swap.disconnect(); clearTimeout(later); });

  // Asking for scrollY in the middle of a picture makes the browser lay the page out on the spot. So ask right after it is drawn,
  // when the answer is ready.
  const drawn = new MessageChannel();
  let asked = false;
  drawn.port1.onmessage = () => {
    asked = false;
    const y = window.scrollY;
    if (dead || Math.abs(y - sent) < 2) return;
    sent = y;
    st.send({ type: "scroll", y });
    const c = Math.max(calm, Math.min(1, Math.max(0, (y - 240) / (window.innerHeight * 0.7))));
    if (Math.abs(c - reading) > 0.08) { reading = c; st.send({ type: "calm", value: c }); }
  };
  on.also(() => drawn.port1.close());
  on(window, "scroll", () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => drawn.port2.postMessage(0));
  }, { passive: true });

  on(window, "pointermove", (e) => {
    const dt = e.timeStamp - pt;
    if (dt < 40) return;
    if (dt < 200) st.send({ type: "pointer", x: e.clientX, y: e.clientY, vx: ((e.clientX - px) / dt) * 1000 * 0.35 });
    px = e.clientX; pt = e.timeStamp;
  }, { passive: true });

  const check = () => { const want = !document.hidden && !document.querySelector(COVER); if (want !== running) { running = want; st.send({ type: "run", on: want }); } };
  on(document, "visibilitychange", check);
  const watch = new MutationObserver(check);
  watch.observe(document.body, { childList: true, attributes: true, attributeFilter: ["style", "class"] });
  on.also(() => watch.disconnect());
  check();

  return { measure, theme: (d) => st.send({ type: "theme", dark: d }), destroy() { dead = true; on.clear(); st.destroy(); } };
}

/** The New Year's Eve waterfront behind the full-screen countdown. */
export function mountNight(host, { still = false, msLeft }) {
  const on = listeners(), low = tierFor().density < 0.8;
  const size = () => ({ w: host.clientWidth || window.innerWidth, h: host.clientHeight || window.innerHeight, dpr: Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5) });
  const st = stage(host, () => ({ scene: "night", still, msLeft, ...size() }), () => import("./night").then((m) => m.createNight), { className: "ny-canvas" });
  on(window, "resize", () => st.send({ type: "resize", ...size() }));
  on(document, "visibilitychange", () => st.send({ type: "run", on: !document.hidden }));
  return { update: (m) => st.send({ type: "update", ...m }), destroy() { on.clear(); st.destroy(); } };
}
