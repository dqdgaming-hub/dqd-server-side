/**
 * Festival effects engine: owns the clock, the wind, the picture quality and the layers of one festival.
 * Runs in a worker (fx/worker.js) so it never competes with scrolling or typing, or on the page where a browser
 * can't draw from a worker. See fx/mount.js for the page side.
 */
import { createRenderer } from "./gl";
import { layersOf, makeLayer, SCENES, spritesOf } from "./scenes";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** init: { key, live, quiet, still, w, h, dpr, nav, ledge, dark, density, calm, fps } */
export function createEngine(canvas, init) {
  if (!SCENES[init.key]) return null;
  const plan = layersOf(init.key, init.live && !init.still, init.quiet);
  const R = createRenderer(canvas, spritesOf(plan));
  if (!R) return null;

  const S = { w: init.w, h: init.h, nav: init.nav || 0, ledge: init.ledge || null, dark: !!init.dark, t: 0, scroll: init.scroll || 0, scrollV: 0, density: init.density ?? 1, energy: 1, fade: 0 };
  const quality = { dpr: init.dpr || 1, fps: init.live ? init.fps || 60 : 15, load: 1, step: 0 };
  const pointer = { x: 0, y: 0, vx: 0, f: 0 };
  const gusts = [];
  let nextGust = 2.5, breeze = 0, calm = init.calm || 0, calmNow = calm, scrollTo = S.scroll, layers = [], raf = 0, last = 0, running = false, slow = 0, dead = false;

  /** Sideways air speed (px/s) at a point: a slow breeze, small eddies, gusts that travel across, and the visitor's finger. */
  S.wind = (x, y) => {
    let w = breeze + 9 * Math.sin(y * 0.006 + S.t * 0.43) + 7 * Math.sin(x * 0.0043 - S.t * 0.57 + y * 0.003);
    for (const g of gusts) {
      const u = S.t - g.t0 - (g.dir > 0 ? x : S.w - x) / g.speed;
      if (u > 0 && u < g.len) { const e = Math.sin((Math.PI * u) / g.len); w += g.dir * g.amp * e * e; }
    }
    if (pointer.f > 0.02) { const dx = x - pointer.x, dy = y - pointer.y, q = dx * dx + dy * dy; if (q < 30000) w += pointer.vx * pointer.f * Math.exp(-q / 9000); }
    return w;
  };

  const build = () => { layers = plan.map((l) => makeLayer(l, S, R)); };
  build();

  function step(dt) {
    S.t += dt;
    breeze = 13 * Math.sin(S.t * 0.13 + 1) + 8 * Math.sin(S.t * 0.29);
    if (S.t > nextGust) {
      const dir = Math.random() > 0.35 ? 1 : -1;
      gusts.push({ t0: S.t, dir, amp: 55 + Math.random() * 95, len: 1.8 + Math.random() * 1.8, speed: 420 + Math.random() * 420 });
      nextGust = S.t + 7 + Math.random() * 10;
    }
    while (gusts.length && S.t - gusts[0].t0 > 9) gusts.shift();
    pointer.f *= Math.exp(-dt * 3.2);
    S.scrollV = dt > 0 ? clamp((scrollTo - S.scroll) / dt, -4000, 4000) : 0;
    S.scroll = scrollTo;
    calmNow += (calm - calmNow) * Math.min(1, dt * 3);
    // a full opening, then it settles so it stays pleasant to read under
    S.energy = quality.load * (S.t < 22 ? 1 : 0.68 + 0.14 * Math.sin(S.t * 0.09)) * (1 - 0.55 * calmNow);
    S.fade = clamp(S.t / 1.1, 0, 1) * (1 - 0.45 * calmNow);
    for (const l of layers) l.step(dt);
  }
  function draw() {
    R.begin(S.w, S.h, quality.dpr, S.dark ? 1 : 0.3, S.t);
    for (const l of layers) l.draw();
    R.end();
  }

  /** Slower than about 42 pictures a second for a while: draw fewer and coarser things, finally at half the rate. */
  function govern(gap) {
    if (quality.fps < 60 || gap > 250) return;
    slow = clamp(slow + (gap > 24 ? 1 : -0.6), 0, 80);
    if (slow < 75 || quality.step > 2) return;
    slow = 0; quality.step++;
    quality.dpr = Math.max(1, quality.dpr * 0.75); quality.load *= 0.74;
    if (quality.step > 2) quality.fps = 30;
  }
  const raise = typeof requestAnimationFrame === "function" ? requestAnimationFrame.bind(globalThis) : (fn) => setTimeout(() => fn(performance.now()), 16);
  const drop = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame.bind(globalThis) : clearTimeout;
  function frame(ts) {
    raf = raise(frame);
    const gap = ts - last;
    if (gap < 1000 / quality.fps - 3) return;
    last = ts;
    govern(gap);
    step(Math.min(0.05, gap / 1000));
    draw();
  }

  const api = {
    state: S, quality,
    start() { if (running || dead) return; if (init.still) { api.advance(3); return; } running = true; last = performance.now() - 16; raf = raise(frame); },
    stop() { running = false; drop(raf); },
    /** Jump forward without waiting (still pictures for "reduce motion", and tests). */
    advance(seconds, dt = 1 / 60) { for (let t = 0; t < seconds; t += dt) step(dt); draw(); },
    resize({ w, h, dpr, nav, ledge }) {
      const turned = Math.abs(w - S.w) > 1 || Math.abs(h - S.h) > 130; // a phone hiding its address bar isn't a new layout
      const moved = nav !== S.nav;
      S.w = w; S.h = h; S.nav = nav; S.ledge = ledge;
      if (dpr && !quality.step) quality.dpr = dpr;
      if (turned || moved) build();
      if (init.still) api.advance(3);
    },
    handle(m) {
      switch (m.type) {
        case "resize": api.resize(m); break;
        case "scroll": scrollTo = m.y; if (Math.abs(m.y - S.scroll) > 1500) S.scroll = m.y; break;
        case "pointer": pointer.vx = clamp(m.vx, -420, 420); pointer.x = m.x; pointer.y = m.y; pointer.f = 1; break;
        case "theme": S.dark = m.dark; if (!running) draw(); break;
        case "calm": calm = m.value; break;
        case "run": m.on ? api.start() : api.stop(); break;
        case "stop": api.destroy(); break;
        default:
      }
    },
    destroy() { if (dead) return; api.stop(); dead = true; R.free(); },
  };
  return api;
}
