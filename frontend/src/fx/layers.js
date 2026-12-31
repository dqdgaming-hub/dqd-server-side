/**
 * What moves in the festival effects. Every layer gets the shared stage `S` (size, wind, time, quality) and the
 * renderer `R`, and returns { step(dt), draw() }.
 *
 * Nothing here loops on a timeline. Flakes and petals are carried by one shared wind with gusts that cross the screen,
 * things that hang swing when a gust reaches them, and petals fall the way flat things do: they slide sideways while
 * tilted, drop faster edge-on, slower when flat. That is what makes it look like weather instead of an animation.
 */
import { rng, TAU } from "./paint";

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const WHITE = [1, 1, 1];

/* ───────── falling snow, and what settles on the booking bar ───────── */
export function snow(S, R, { amount = 1, settle = true } = {}) {
  const r = rng(11);
  const max = Math.round(clamp((S.w * S.h) / 2100, 130, 460) * amount * S.density);
  const f = Array.from({ length: max }, (_, i) => {
    const near = Math.pow(r(), 2.4); // many far flakes, a few close to the lens
    const s = mix(0.36, 2.5, near);
    return { x: r() * S.w, y: r() * (S.h + 60) - 30, s, size: mix(4.2, 7.4, r()) * s, v: mix(52, 84, r()), ph: r() * TAU, om: mix(0.5, 1.5, r()), amp: mix(6, 20, r()), rot: r() * TAU, vr: mix(-0.7, 0.7, r()), spr: `flake${i % 4}`, a: mix(0.5, 0.95, Math.min(1, s)), vx: 0 };
  });
  const cols = 72;
  const pile = new Float32Array(cols);
  let pileKey = "";
  const land = (x, size) => {
    const L = S.ledge, i = Math.floor(((x - L.x0) / (L.x1 - L.x0)) * cols);
    for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < cols) { const edge = Math.min(1, j / 5, (cols - 1 - j) / 5); pile[j] = Math.min(10 * edge, pile[j] + size * 0.06 * (3 - Math.abs(k)) * edge); } }
  };
  return {
    step(dt) {
      const live = max * S.energy, L = settle && S.ledge?.solid ? S.ledge : null;
      const key = L ? `${L.x0}|${L.x1}` : "";
      if (key !== pileKey) { pileKey = key; pile.fill(0); }
      f.forEach((p, i) => {
        p.ph += p.om * dt; p.rot += p.vr * dt;
        const w = S.wind(p.x, p.y);
        p.vx += (w * (0.65 + 0.35 * p.s) - p.vx) * Math.min(1, dt * 2.4);
        const y0 = p.y;
        p.x += (p.vx * p.s + Math.cos(p.ph) * p.amp * p.om * p.s * 0.8) * dt;
        p.y += (p.v * (1 + 0.16 * Math.sin(p.ph * 1.7)) * p.s - S.scrollV * 0.22 * p.s) * dt;
        if (L && i < live && p.s < 1.5 && y0 < L.y && p.y >= L.y && p.x > L.x0 && p.x < L.x1 && S.scrollV < 60) { land(p.x, p.size); p.y = S.h + 41; }
        if (p.y > S.h + 40) { if (i > live) { p.y = S.h + 41; return; } p.y = -20 - r() * 40; p.x = r() * (S.w + 80) - 40; p.vx = w; }
        if (p.y < -90) p.y = S.h + 30;
        if (p.x < -50) p.x += S.w + 100; else if (p.x > S.w + 50) p.x -= S.w + 100;
      });
    },
    draw() {
      const [cr, cg, cb] = S.dark ? WHITE : [0.6, 0.71, 0.8];
      const L = S.ledge;
      if (settle && L?.solid) {
        const step = (L.x1 - L.x0) / cols;
        for (let j = 0; j < cols; j++) {
          const h = pile[j]; if (h < 0.5) continue;
          const x = L.x0 + (j + 0.5) * step;
          R.sprite(`flake${j % 4}`, x, L.y - h * 0.28 + 1.5, step * 3.4 + 4, h * 1.5 + 5, { r: cr * 0.8, g: cg * 0.87, b: cb * 0.95, a: Math.min(0.9, h / 4), rot: j * 1.7 % 0.5 });
          R.sprite(`flake${(j + 2) % 4}`, x, L.y - h * 0.5, step * 3 + 3, h * 1.25 + 3, { r: cr, g: cg, b: cb, a: Math.min(0.95, h / 3.4) });
        }
      }
      for (const p of f) {
        if (p.y > S.h + 40) continue;
        const soft = p.s > 1.55 ? ramp(1.55, 2.5, p.s) : 0;
        const vy = p.v * p.s, sp = Math.hypot(p.vx * p.s, vy), st = 1 + Math.min(0.55, sp * 0.0016);
        const a = p.a * S.fade * mix(1, 0.5, soft);
        // the closest ones are out of focus: a soft round blur, drawn out a little along the way they fall
        if (soft > 0.25) R.sprite("glow", p.x, p.y, p.size * 1.9, p.size * 1.9 * st, { rot: Math.atan2(-p.vx * p.s, vy), r: cr, g: cg, b: cb, a });
        else if (st > 1.22) R.sprite(p.spr, p.x, p.y, p.size, p.size * st, { rot: Math.atan2(-p.vx * p.s, vy), r: cr, g: cg, b: cb, a, blur: soft });
        else R.sprite(p.spr, p.x, p.y, p.size, p.size, { rot: p.rot, r: cr, g: cg, b: cb, a });
      }
    },
  };
}

/* ───────── petals, leaves, confetti ───────── */
const FORM = {
  petal: { cup: 0.85, curl: 0.55, gloss: 0.1, back: 0.75 }, velvet: { cup: 1.05, curl: 0.75, gloss: 0.16, back: 0.45 }, thin: { cup: 0.55, curl: 0.4, gloss: 0.08, back: 0.6 },
  leaf: { cup: 0.35, curl: 0.8, gloss: 0.1, back: 0.7 }, foil: { cup: 0.12, curl: 0.25, gloss: 1, back: 0 },
};

/** kinds: [{ s: sprite, w, h, form, fall?, spin?, tint? }] */
export function tumblers(S, R, { kinds, n = 26, rest = true, settleTime = 7 }) {
  const r = rng(29), count = Math.round(n * clamp((S.w * S.h) / 420000, 0.95, 2.4) * S.density), big = S.w < 700 ? 1.22 : 1.34;
  const spawn = (p, fresh) => {
    const k = kinds[Math.floor(r() * kinds.length)];
    const s = mix(0.55, 1.75, Math.pow(r(), 2));
    Object.assign(p, {
      k, s, x: r() * (S.w + 160) - 80, y: fresh ? r() * (S.h + 200) - 200 : -40 - r() * 160, v: (k.fall || 58) * mix(0.85, 1.2, r()), ph: r() * TAU, om: mix(1.5, 2.9, r()), sw: mix(0.6, 1.15, r()),
      tumble: r() < (k.spin ?? 0.35), dir: r() > 0.5 ? 1 : -1, psi: r() * TAU, vp: mix(-0.3, 0.3, r()), yaw: r() * TAU, vr: mix(-0.9, 0.9, r()), bias: mix(0.6, 1.15, r()), vx: 0, still: 0, jitter: mix(0.86, 1.14, r()), a: 1,
    });
  };
  const list = Array.from({ length: count }, () => { const p = {}; spawn(p, true); return p; });
  const e = new Float32Array(6);
  let resting = 0;
  return {
    step(dt) {
      const L = rest && S.ledge?.solid ? S.ledge : null, live = count * S.energy;
      list.forEach((p, i) => {
        if (p.off) { if (i <= live) { p.off = false; spawn(p); } else return; }
        const w = S.wind(p.x, p.y);
        if (p.still > 0) { // lying on the bar: waits, trembles in the breeze, then a gust takes it
          p.still -= dt; p.tilt += (0.05 * Math.sin(S.t * 6 + p.ph) * Math.min(1, Math.abs(w) / 60) - p.tilt) * Math.min(1, dt * 7);
          if (p.still <= 0 || Math.abs(w) > 85 || Math.abs(S.scrollV) > 500) { p.still = 0; resting--; p.vx = w; p.lift = 90; p.free = 2.5; }
          return;
        }
        p.ph += p.om * dt; p.yaw += p.vr * dt; p.psi += p.vp * dt; p.free = Math.max(0, (p.free || 0) - dt);
        const c = Math.cos(p.ph);
        let slide, drop;
        if (p.tumble) { p.tilt = p.ph * p.dir; slide = 26 * p.dir; drop = 0.62 + 0.6 * Math.sin(p.ph) ** 2; } else { p.tilt = p.sw * c; slide = 62 * c; drop = 0.42 + 1.05 * Math.abs(Math.sin(p.tilt)); }
        p.vx += (slide * Math.cos(p.psi) + w * 0.95 - p.vx) * Math.min(1, dt * 3.4);
        p.lift = Math.max(0, (p.lift || 0) - 150 * dt);
        const y0 = p.y;
        p.x += p.vx * p.s * dt;
        p.y += ((p.v * drop - p.lift) * p.s - S.scrollV * 0.2 * p.s) * dt;
        if (L && !p.free && p.s < 1.35 && resting < 9 && y0 < L.y && p.y >= L.y - 2 && p.x > L.x0 + 10 && p.x < L.x1 - 10 && Math.abs(S.scrollV) < 40 && p.ph % 1 < 0.6) {
          p.y = L.y - 2; p.still = settleTime * mix(0.6, 1.8, r()); resting++;
        }
        if (p.y > S.h + 60) { if (i > live) p.off = true; else spawn(p); }
        if (p.y < -260) p.y = S.h + 40;
        if (p.x < -110) p.x += S.w + 210; else if (p.x > S.w + 110) p.x -= S.w + 210;
      });
    },
    draw() {
      for (const p of list) {
        if (p.off || p.y > S.h + 60) continue;
        const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), ux = Math.cos(p.psi), uz = Math.sin(p.psi), ct = Math.cos(p.tilt), st = Math.sin(p.tilt);
        const tip = p.still > 0 ? 0.32 : p.bias, cb = Math.cos(tip), sb = Math.sin(tip);
        // start lying flat (face up), tilt about a level axis, then lean the whole thing toward us
        for (let j = 0; j < 2; j++) {
          const vx = j ? -sy : cy, vz = j ? cy : sy, dot = ux * vx + uz * vz, t = dot * (1 - ct);
          const x = vx * ct + ux * t, y = (uz * vx - ux * vz) * st, z = vz * ct + uz * t;
          e[j * 3] = x; e[j * 3 + 1] = y * cb + z * sb; e[j * 3 + 2] = -y * sb + z * cb;
        }
        const soft = p.s > 1.25 ? ramp(1.25, 1.75, p.s) * 1.6 : 0, k = p.k, form = FORM[k.form || "petal"], q = p.s * p.jitter * big;
        const tint = k.tint || WHITE, dim = mix(0.82, 1, ramp(0.5, 0.95, p.s));
        R.petal(k.s, p.x, p.y, k.w * q, k.h * q, e, form, tint === WHITE && dim === 1 ? WHITE : [tint[0] * dim, tint[1] * dim, tint[2] * dim], S.fade * mix(0.97, 0.66, soft / 1.6), soft);
      }
    },
  };
}

/* ───────── things strung along the top: cable, bulbs, garlands ───────── */
/** Points along swags hung from the bottom of the menu bar. Each swag sways on its own, gusts push it. */
function swags(S, { span, sag, gap = 0 }) {
  const n = Math.max(1, Math.round(S.w / (S.w < 700 ? span * 0.72 : span)));
  const r = rng(5), W = S.w / n;
  const list = Array.from({ length: n }, (_, i) => ({ x0: i * W - (i ? 0 : 6), x1: (i + 1) * W + (i === n - 1 ? 6 : 0), sag: sag * mix(0.82, 1.18, r()) * (S.w < 700 ? 0.86 : 1), ph: r() * TAU, off: 0, v: 0 }));
  return {
    list, W,
    step(dt) { for (const s of list) { const w = S.wind((s.x0 + s.x1) / 2, S.nav); s.v += ((w * 0.09 - s.off) * 16 - s.v * 1.6) * dt; s.off += s.v * dt; } },
    /** [x, y, slope] at u in 0..1 of swag s */
    at(s, u) {
      const b = 4 * u * (1 - u), k = Math.sin(u * Math.PI);
      const x = mix(s.x0, s.x1, u) + k * (s.off + Math.sin(S.t * 0.9 + s.ph) * 1.1);
      const y = S.nav + gap + s.sag * b - Math.abs(s.off) * 0.12 * k + Math.sin(S.t * 1.25 + s.ph + u * 3) * 0.7 * k;
      return [x, y, Math.atan2(s.sag * 4 * (1 - 2 * u), s.x1 - s.x0)];
    },
  };
}
const line = (R, x0, y0, x1, y1, w, col, a) => R.sprite("bar", (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) + 0.6, w, { rot: Math.atan2(y1 - y0, x1 - x0), r: col[0], g: col[1], b: col[2], a });

const WARM = [1, 0.72, 0.36];
/** Warm filament string lights. They come on one after another, and a few flicker like the real ones do. */
export function lights(S, R, { spacing = 27, span = 300, sag = 24, colours = [WARM], size = 1, cable = true, gap = 0, glint = 0.14 } = {}) {
  const sw = swags(S, { span, sag, gap }), r = rng(17), born = S.t;
  const bulbs = [];
  sw.list.forEach((s, si) => { const n = Math.max(3, Math.round((s.x1 - s.x0) / spacing)); for (let i = 0; i < n; i++) bulbs.push({ s, u: (i + 0.5) / n, c: colours[(i + si) % colours.length], ph: r() * 100, lean: mix(-0.16, 0.16, r()), on: (s.x0 / S.w + i / n / sw.list.length) * 1.5 + r() * 0.2, flash: r() < glint, sp: mix(0.6, 1.5, r()) }); });
  return {
    step: (dt) => sw.step(dt),
    draw() {
      const k = S.fade;
      if (cable) for (const s of sw.list) { let p = sw.at(s, 0); const n = 12; for (let i = 1; i <= n; i++) { const q = sw.at(s, i / n); line(R, p[0], p[1], q[0], q[1], 2.1, S.dark ? [0.06, 0.09, 0.08] : [0.16, 0.2, 0.19], 0.9 * k); p = q; } }
      for (const b of bulbs) {
        const [x, y] = sw.at(b.s, b.u), t = S.t - born - b.on;
        let v = t < 0 ? 0 : t < 0.35 ? (Math.sin(t * 90 + b.ph) > 0 ? 0.9 : 0.25) : 1;
        v *= 0.86 + 0.1 * Math.sin(S.t * 2.1 * b.sp + b.ph) + 0.05 * Math.sin(S.t * 7.3 + b.ph * 3);
        if (b.flash) { const c = (S.t * b.sp * 0.42 + b.ph) % 3; v *= c < 0.5 ? 1 + 0.75 * Math.sin((c / 0.5) * Math.PI) : 0.92; }
        const rot = b.lean - b.s.off * 0.03, h = 15 * size, bx = x - Math.sin(rot) * h * 0.55, by = y + Math.cos(rot) * h * 0.55;
        R.sprite("bulb", x, y + 0.5, 10 * size, h, { rot, py: -0.5, r: mix(0.34, 1, v) * mix(1, b.c[0], 0.3), g: mix(0.3, 1, v) * mix(1, b.c[1], 0.42), b: mix(0.28, 1, v) * mix(1, b.c[2], 0.42), a: k });
        R.sprite("glow", bx, by, 46 * size, 46 * size, { add: 1, r: b.c[0], g: b.c[1], b: b.c[2], a: 0.5 * v * k });
        R.sprite("glow", bx, by, 15 * size, 15 * size, { add: 1, r: 1, g: 0.93, b: 0.78, a: 0.55 * v * k });
      }
    },
  };
}

/** Fir garland with glass balls, or marigold strings with mango leaves. */
export function garland(S, R, { kind = "pine", span = 330, sag = 30 } = {}) {
  const small = S.w < 700, sw = swags(S, { span, sag, gap: kind === "pine" ? 3 : 5 }), r = rng(41), parts = [];
  sw.list.forEach((s) => {
    const len = s.x1 - s.x0;
    if (kind === "pine") {
      const n = Math.round(len / (small ? 6.5 : 8));
      for (let i = 0; i <= n; i++) {
        const up = i % 2 ? 1 : -1;
        parts.push({ s, u: i / n, z: r(), spr: "pine", w: mix(24, 35, r()) * (small ? 0.84 : 1), rot: Math.PI / 2 + up * mix(0.45, 1.25, r()), dim: mix(0.68, 1.04, r()), piv: 0.42 });
      }
      const m = Math.max(2, Math.round(len / (small ? 74 : 92)));
      for (let i = 0; i < m; i++) parts.push({ s, u: (i + 0.5 + mix(-0.12, 0.12, r())) / m, z: 2 + r(), spr: i % 2 ? "baubleG" : "baubleR", w: mix(13, 18, r()) * (small ? 0.88 : 1), hang: true, rot: 0, dim: 1, ph: r() * TAU });
    } else {
      const n = Math.round(len / (small ? 11 : 13));
      for (let i = 0; i <= n; i++) {
        const u = i / n, spr = i % 4 === 3 ? "jasmine" : i % 2 ? "marigoldY" : "marigold";
        parts.push({ s, u, z: 1 + r() * 0.5, spr, w: (spr === "jasmine" ? 15 : mix(17, 21, r())) * (small ? 0.86 : 1), rot: r() * TAU, dim: mix(0.88, 1.05, r()) });
        if (i % 3 === 1) parts.push({ s, u, z: 0, spr: "mango", w: small ? 26 : 31, hang: true, leaf: true, rot: mix(-0.2, 0.2, r()), dim: mix(0.82, 1, r()), ph: r() * TAU });
      }
      // short tassels where the swags meet
      for (let k = 1; k <= 4; k++) parts.push({ s, u: 0, z: 1.6, spr: k % 2 ? "marigold" : "marigoldY", drop: k * (small ? 11 : 13), w: small ? 15 : 17, rot: r() * TAU, dim: 0.96, ph: r() * TAU });
    }
  });
  parts.sort((a, b) => a.z - b.z);
  return {
    step: (dt) => sw.step(dt),
    draw() {
      const k = S.fade;
      for (const p of parts) {
        const [x, y, slope] = sw.at(p.s, p.u), d = p.dim, opt = { r: d, g: d, b: d, a: k };
        if (p.hang) { const swing = p.rot - p.s.off * 0.04 + Math.sin(S.t * 1.6 + p.ph) * 0.05; const h = p.leaf ? p.w : p.w * 1.06; R.sprite(p.spr, x, y + (p.leaf ? 3 : 7), p.w, h, { ...opt, rot: p.leaf ? swing + Math.PI : swing, py: p.leaf ? 0.5 : -0.5 }); }
        else if (p.drop) { const swing = -p.s.off * 0.04 + Math.sin(S.t * 1.3 + p.ph * 0.1) * 0.04; R.sprite(p.spr, x + Math.sin(-swing) * p.drop, y + Math.cos(swing) * p.drop, p.w, p.w, { ...opt, rot: p.rot }); }
        else if (p.piv) R.sprite(p.spr, x, y, p.w, p.w, { ...opt, rot: slope + p.rot, py: p.piv });
        else R.sprite(p.spr, x, y, p.w, p.w, { ...opt, rot: p.rot + slope });
      }
    },
  };
}

/** Brass lanterns on chains. */
export function lanterns(S, R, { items } = {}) {
  const r = rng(61), small = S.w < 700;
  const list = (items || (small ? [[0.1, 26, 27], [0.27, 8, 20], [0.9, 40, 30]] : [[0.05, 46, 44], [0.13, 14, 32], [0.24, 74, 38], [0.8, 20, 32], [0.89, 78, 46], [0.96, 34, 36]])).map(([x, chain, w], i) => ({ x, chain, w, spr: i % 2 ? "fanousB" : "fanousA", ph: r() * TAU, a: 0, v: 0, fl: r() * 50 }));
  return {
    step(dt) { for (const p of list) { const L = (p.chain + p.w) / 60; p.v += (-(9.8 / L) * p.a * 0.35 + S.wind(p.x * S.w, S.nav) * 0.0035 / L - p.v * 0.45) * dt; p.a += p.v * dt; } },
    draw() {
      const k = S.fade;
      for (const p of list) {
        const x = p.x * S.w, y = S.nav, rot = -p.a - Math.sin(S.t * 0.8 + p.ph) * 0.025, sn = Math.sin(-rot), cs = Math.cos(rot);
        line(R, x, y, x + sn * p.chain, y + cs * p.chain, 1.7, [0.62, 0.46, 0.2], 0.9 * k);
        const h = p.w * 2, cx = x + sn * (p.chain + h * 0.52), cy = y + cs * (p.chain + h * 0.52);
        const fl = 0.86 + 0.09 * Math.sin(S.t * 5.1 + p.fl) + 0.07 * Math.sin(S.t * 11.7 + p.fl * 2.3);
        R.sprite("glow", cx, cy, p.w * 4.6, p.w * 4.6, { add: 1, r: 1, g: 0.62, b: 0.24, a: 0.3 * fl * k });
        R.sprite(p.spr, x + sn * p.chain, y + cs * p.chain, p.w, h, { rot, py: -0.48, a: k, r: mix(0.9, 1.06, fl), g: mix(0.9, 1.04, fl), b: 1 });
        R.sprite("glow", cx, cy + p.w * 0.06, p.w * 1.5, p.w * 1.7, { add: 1, r: 1, g: 0.8, b: 0.42, a: 0.36 * fl * k });
      }
    },
  };
}

/** Golden konna sprays hanging from the top edge, flowers open at the top, buds at the tip. */
export function racemes(S, R) {
  const small = S.w < 700, r = rng(73);
  const xs = small ? [0.03, 0.14, 0.27, 0.8, 0.91, 0.99] : [0.01, 0.055, 0.1, 0.16, 0.225, 0.78, 0.84, 0.9, 0.95, 0.99];
  const list = xs.map((x) => { const L = mix(54, 118, r()) * (small ? 0.72 : 1), n = Math.round(L / 4.6); return { x: x * S.w, L, ph: r() * TAU, a: 0, v: 0, bits: Array.from({ length: n }, (_, i) => ({ t: (i + 0.6) / n, side: mix(-1, 1, r()), rot: r() * TAU, sz: mix(0.85, 1.15, r()) })) }; });
  return {
    step(dt) { for (const p of list) { p.v += ((S.wind(p.x, S.nav) * 0.0042 - p.a) * 9 - p.v * 1.3) * dt; p.a += p.v * dt; } },
    draw() {
      const k = S.fade, u = small ? 0.8 : 1;
      for (const p of list) {
        const at = (t) => { const b = p.a * t + Math.sin(S.t * 1.1 + p.ph + t * 2) * 0.05 * t; return [p.x + Math.sin(b) * p.L * t, S.nav - 3 + Math.cos(b) * p.L * t]; };
        let q = at(0); for (let i = 1; i <= 6; i++) { const z = at(i / 6); line(R, q[0], q[1], z[0], z[1], 1.6, [0.36, 0.44, 0.14], 0.95 * k); q = z; }
        for (const b of p.bits) {
          const [x, y] = at(b.t), wide = (1 - b.t) * 13 * u + 2, bud = b.t > 0.66;
          const d = mix(0.86, 1.04, (b.side + 1) / 2);
          if (bud) R.sprite("konnaBud", x + b.side * wide * 0.55, y, 6.2 * u * b.sz * (1.7 - b.t), 7.6 * u * b.sz * (1.7 - b.t), { rot: b.side * 0.7, r: d, g: d, b: d, a: k });
          else R.sprite("konna", x + b.side * wide, y, 19 * u * b.sz * (1.12 - b.t * 0.55), 19 * u * b.sz * (1.12 - b.t * 0.55), { rot: b.rot, r: d, g: d, b: d, a: k });
        }
      }
    },
  };
}

/** Coconut palm fronds reaching in from the top corners. */
export function fronds(S, R) {
  const small = S.w < 700, u = small ? 0.56 : 1;
  const list = [[0, 0.36, 330, 0.9], [0, 0.86, 260, 1], [0, -0.02, 280, 0.78], [1, 0.3, 320, 0.88], [1, 0.8, 270, 1], [1, 0, 260, 0.76]].map(([side, rot, w, d], i) => ({ side, rot, w: w * u, d, ph: i * 1.9, a: 0, v: 0 }));
  return {
    step(dt) { for (const p of list) { const w = S.wind(p.side * S.w, S.nav) * (p.side ? -1 : 1); p.v += ((w * 0.0016 - p.a) * 7 - p.v * 1.1) * dt; p.a += p.v * dt; } },
    draw() {
      for (const p of list) {
        const rot = p.rot - 0.12 + p.a + Math.sin(S.t * 0.75 + p.ph) * 0.022 + Math.sin(S.t * 2.3 + p.ph * 2) * 0.006;
        const d = p.d * (S.dark ? 0.92 : 1);
        R.sprite("frond", p.side ? S.w + 14 * u : -14 * u, S.nav - 10 * u, p.side ? -p.w : p.w, p.w / 2, { rot: p.side ? -rot : rot, px: -0.5, py: 0.06, r: d, g: d, b: d, a: S.fade * 0.96, shear: Math.sin(S.t * 1.1 + p.ph) * 0.02 + p.a * 0.3 });
      }
    },
  };
}

/* ───────── standing on the bar: lamps, pumpkins ───────── */
const spots = (S, wide, narrow) => {
  const L = S.ledge, w = L.x1 - L.x0;
  return (S.w < 700 ? narrow : wide).map(([x, size, back = 0]) => [L.x0 + x * w, L.y - back, size]);
};
export function diyas(S, R) {
  const r = rng(83), seeds = Array.from({ length: 12 }, () => ({ s: r(), f: r() * 40 }));
  const born = S.t;
  return {
    step() {},
    draw() {
      if (!S.ledge) return;
      const k = S.fade;
      const at = spots(S, [[0.02, 46, 12], [0.052, 58], [0.094, 50, 8], [0.13, 40, 14], [0.875, 42, 14], [0.912, 54, 6], [0.955, 60], [0.99, 44, 12]], [[0.1, 26], [0.225, 31], [0.775, 31], [0.9, 26]]);
      at.forEach(([x, y, w], i) => {
        const q = seeds[i % 12], lit = clamp((S.t - born - i * 0.28) * 2), wind = S.wind(x, y);
        const fl = 0.84 + 0.1 * Math.sin(S.t * 6.3 + q.f) + 0.08 * Math.sin(S.t * 13.1 + q.f * 1.7);
        const top = y - w * 0.31, fx = x + w * 0.31, fy = top - w * 0.055;
        R.sprite("glow", fx, fy - w * 0.12, w * 4.2, w * 3.4, { add: 1, r: 1, g: 0.56, b: 0.18, a: 0.34 * fl * lit * k });
        const lift = mix(0.62, 1.04, fl * lit);
        R.sprite("diya", x, y + 1, w, w * 0.625, { py: 0.5, r: lift, g: lift, b: lift, a: k });
        R.flame(fx, fy + w * 0.02, w * 0.34, w * 0.92, q.s, lit * k, clamp(wind * 0.004, -0.7, 0.7), mix(0.72, 0.94, fl) * (0.4 + 0.6 * lit));
        R.sprite("glow", fx, fy - w * 0.24, w * 0.72, w * 0.86, { add: 1, r: 1, g: 0.78, b: 0.4, a: 0.42 * fl * lit * k });
      });
    },
  };
}
export function pumpkins(S, R) {
  return {
    step() {},
    draw() {
      if (!S.ledge) return;
      const k = S.fade;
      spots(S, [[0.045, 104], [0.012, 74, 8], [0.095, 58], [0.93, 82, 4], [0.978, 112]], [[0.1, 42], [0.205, 27], [0.89, 46]]).forEach(([x, y, w], i) => {
        const fl = 0.74 + 0.16 * Math.sin(S.t * 5.3 + i * 9) + 0.12 * Math.sin(S.t * 12.7 + i * 4) + 0.08 * Math.sin(S.t * 23 + i);
        R.sprite("glow", x, y - w * 0.36, w * 2.7, w * 2.2, { add: 1, r: 1, g: 0.46, b: 0.1, a: 0.24 * fl * k });
        R.sprite("pumpkin", x, y + w * 0.085, w, w, { py: 0.5, a: k, r: 0.92, g: 0.92, b: 0.92 });
        R.sprite("pumpkinGlow", x, y + w * 0.085, w, w, { py: 0.5, add: 1, a: 0.5 * fl * k, r: 1, g: 0.72, b: 0.3 });
      });
    },
  };
}

/* ───────── fireworks ───────── */
const C = { red: [1, 0.2, 0.14], green: [0.3, 1, 0.42], blue: [0.3, 0.52, 1], violet: [0.74, 0.34, 1], gold: [1, 0.7, 0.26], silver: [0.94, 0.97, 1], orange: [1, 0.48, 0.14], pink: [1, 0.42, 0.62], cyan: [0.36, 0.92, 1] };
// the same salts, deep enough to show on the light theme's pale page
const DAY = { red: [0.86, 0.1, 0.08], green: [0.06, 0.6, 0.2], blue: [0.1, 0.3, 0.9], violet: [0.5, 0.14, 0.84], gold: [0.86, 0.5, 0.04], silver: [0.36, 0.46, 0.62], orange: [0.92, 0.36, 0.02], pink: [0.9, 0.16, 0.42], cyan: [0.02, 0.52, 0.74] };
const PAIRS = [["red", "gold"], ["green", "silver"], ["blue", "cyan"], ["violet", "pink"], ["gold", "gold"], ["silver", "red"], ["orange", "gold"], ["cyan", "violet"], ["pink", "silver"]];
const KINDS = {
  peony: { stars: 84, segs: 5, trail: 0.2, life: 1.75, drag: 2.1, g: 62, size: 1.9, strobe: 0, ring: 0, droop: 0, k: 1 },
  chrysanthemum: { stars: 72, segs: 10, trail: 0.62, life: 2.1, drag: 1.9, g: 58, size: 1.7, strobe: 0, ring: 0, droop: 22, k: 1.12 },
  willow: { stars: 56, segs: 14, trail: 1.35, life: 3.3, drag: 1.45, g: 84, size: 1.5, strobe: 0.8, ring: 0, droop: 26, k: 1.12 },
  ring: { stars: 40, segs: 5, trail: 0.22, life: 1.7, drag: 2, g: 56, size: 2, strobe: 0, ring: 1, droop: 0, k: 0.82 },
  strobe: { stars: 66, segs: 3, trail: 0.12, life: 2.7, drag: 2.2, g: 46, size: 1.7, strobe: 1, ring: 0, droop: 0, k: 0.94 },
  palm: { stars: 16, segs: 14, trail: 1, life: 2.4, drag: 1.5, g: 96, size: 2.7, strobe: 0, ring: 0, droop: 34, k: 1.05 },
};

/** A display with real pacing: a volley, a pause, a single shell, another volley.
 *  The New Year's Eve scene (night.js) sets where it is fired from, how high it goes and how often. */
export function fireworks(S, R, { every = 5.5, gold = 0.2, size = 1, ground, band, max = S.w < 700 ? 4 : 7, pace } = {}) {
  const r = rng((Date.now() & 0xffff) + 3), pick = (a) => a[Math.floor(r() * a.length)];
  const up = [], air = [], smoke = [];
  let next = S.t + 0.8, opened = S.t;
  const launch = (delay) => {
    const x = mix(0.14, 0.86, r()) * S.w, y = band ? mix(band[0], band[1], r()) : mix(S.nav + S.h * 0.09, S.h * (S.w < 700 ? 0.4 : 0.44), r());
    const kind = r() < gold ? "willow" : pick(["peony", "peony", "chrysanthemum", "chrysanthemum", "ring", "strobe", "palm"]);
    const K = KINDS[kind], pair = kind === "willow" || kind === "palm" ? ["gold", r() > 0.5 ? "gold" : "silver"] : kind === "strobe" ? ["silver", "silver"] : pick(PAIRS);
    const R0 = clamp(Math.min(S.w, S.h) * (S.w < 700 ? 0.27 : 0.2), 70, 190) * mix(0.72, 1.14, r()) * K.k * size;
    up.push({ x, y, x0: x + mix(-40, 40, r()), t: -delay, T: mix(1, 1.35, r()), s: { ...K, stars: Math.round(K.stars * (S.w < 700 ? 0.8 : 1.15) * mix(0.75, 1, S.density)), R: R0, a: (S.dark ? C : DAY)[pair[0]], b: (S.dark ? C : DAY)[pair[1]], seed: r(), x, y, wind: 0 } });
  };
  const volley = (n) => { let d = 0; for (let i = 0; i < n && up.length + air.length < max; i++) { launch(d); d += mix(0.12, 0.6, r()); } return d; };
  return {
    air, volley,
    step(dt) {
      if (S.t > next) {
        const early = S.t - opened < 14, d = volley(early ? pick([2, 3]) : pick([1, 1, 2, 3]));
        next = S.t + (pace ? pace() * mix(0.6, 1.5, r()) : d + (early ? every * 0.5 : every * mix(0.7, 1.7, r())) / Math.max(0.4, S.energy));
      }
      for (let i = up.length - 1; i >= 0; i--) {
        const u = up[i]; u.t += dt;
        if (u.t >= u.T) { up.splice(i, 1); air.push({ s: { ...u.s, wind: S.wind(u.x, u.y) * 0.5 }, t: 0 }); const n = S.w < 700 ? 4 : 6; for (let k = 0; k < n; k++) { const a = (k / n) * TAU + r(), d = u.s.R * mix(0.08, 0.5, r()); smoke.push({ x: u.x + Math.cos(a) * d, y: u.y + Math.sin(a) * d, z: u.s.R * mix(0.8, 1.3, r()), t: 0, T: mix(3.4, 5.6, r()), c: u.s.a, rot: r() * TAU, spr: `puff${k % 2}` }); } }
      }
      for (let i = air.length - 1; i >= 0; i--) { air[i].t += dt; if (air[i].t > air[i].s.life * 1.2 + air[i].s.trail) air.splice(i, 1); }
      for (let i = smoke.length - 1; i >= 0; i--) { const p = smoke[i]; p.t += dt; p.x += S.wind(p.x, p.y) * 0.4 * dt; p.y += 5 * dt; if (p.t > p.T) smoke.splice(i, 1); }
    },
    draw() {
      const k = S.fade;
      for (const p of smoke) { // lit by the shell for a moment, then plain grey smoke thinning out
        const q = p.t / p.T, z = p.z * (0.8 + q * 1.5), lit = Math.exp(-p.t * 1.9) * ramp(0.1, 0.5, p.t), a = (1 - q) * ramp(0, 0.16, q) * k, s = S.dark ? 0.62 : 0.74;
        R.sprite(p.spr, p.x, p.y, z, z, { rot: p.rot + q * 0.4, a: a * (S.dark ? 0.26 : 0.16), r: s, g: s, b: s * 1.04 });
        if (lit > 0.03) R.sprite(p.spr, p.x, p.y, z * 1.15, z * 1.15, { rot: p.rot, add: 1, a: lit * 0.3 * k, r: p.c[0], g: p.c[1], b: p.c[2] });
      }
      for (const u of up) {
        if (u.t < 0) continue;
        const pos = (t) => { const q = clamp(t / u.T), e = 1 - (1 - q) ** 2.1; return [mix(u.x0, u.x, q) + Math.sin(q * 7) * 1.6, mix(ground ?? S.h + 20, u.y, e)]; };
        const [x, y] = pos(u.t), dim = 1 - ramp(0.8, 1, u.t / u.T) * 0.7;
        for (let i = 1; i < 16; i++) { const [tx, ty] = pos(u.t - i * 0.03), f = 1 - i / 16; R.sprite("glow", tx + Math.sin(i * 12.9 + u.x + S.t * 30) * (1 + i * 0.16), ty + i * 0.7, 2 + f * 3.4, 3 + f * 5, { add: 1, r: 1, g: 0.62 + 0.2 * f, b: 0.24, a: f * f * 0.75 * dim * k }); }
        R.sprite("glow", x, y, 13, 13, { add: 1, r: 1, g: 0.86, b: 0.6, a: 0.9 * dim * k });
      }
      for (const { s, t } of air) {
        const flash = Math.exp(-t * 7), body = Math.exp(-t * 1.5) * ramp(0, 0.08, t);
        R.sprite("glow", s.x, s.y, s.R * (S.dark ? 5 : 3), s.R * (S.dark ? 5 : 3), { add: 1, r: s.a[0], g: s.a[1], b: s.a[2], a: (0.1 * body + 0.16 * flash) * k });
        if (flash > 0.03) R.sprite("glow", s.x, s.y, s.R * 0.66, s.R * 0.66, { add: 1, r: 1, g: 0.96, b: 0.88, a: flash * 0.85 * k });
      }
      for (const { s, t } of air) R.shell(s, t, k * (S.dark ? 1 : 1.15));
    },
  };
}

/* ───────── rising: sky lanterns, balloons, embers ───────── */
export function skyLanterns(S, R, { n = 7 } = {}) {
  const r = rng(97), count = Math.round(n * clamp(S.w / 700, 0.75, 1.9));
  const make = (p, fresh) => { const s = mix(0.24, 1, Math.pow(r(), 1.5)); return Object.assign(p, { s, x: r() * S.w, y: fresh ? mix(-0.05, 1.15, r()) * S.h : S.h + 60 + r() * S.h * 0.4, v: mix(15, 23, r()), ph: r() * TAU, fl: r() * 60, vx: 0 }); };
  const list = Array.from({ length: count }, () => make({}, true)).sort((a, b) => a.s - b.s);
  return {
    step(dt) { for (const p of list) { p.vx += (S.wind(p.x, p.y) * 0.34 - p.vx) * Math.min(1, dt * 0.5); p.x += p.vx * p.s * dt; p.y -= (p.v * (0.5 + p.s) + S.scrollV * 0.12 * p.s) * dt; if (p.y < -80) make(p); if (p.x < -60) p.x = S.w + 50; else if (p.x > S.w + 60) p.x = -50; } },
    draw() {
      for (const p of list) {
        const w = 44 * p.s, h = w * 1.25, x = p.x + Math.sin(S.t * 0.5 + p.ph) * 7 * p.s, fl = 0.86 + 0.1 * Math.sin(S.t * 4.1 + p.fl) + 0.06 * Math.sin(S.t * 9.7 + p.fl), k = S.fade * mix(0.62, 1, p.s) * ramp(-70, 40, p.y);
        const rot = Math.sin(S.t * 0.43 + p.ph) * 0.07 + p.vx * 0.002;
        R.sprite("glow", x, p.y + h * 0.1, w * 4, w * 4, { add: 1, r: 1, g: 0.5, b: 0.16, a: 0.26 * fl * k });
        R.sprite("skyLantern", x, p.y, w, h, { rot, a: k, r: mix(0.84, 1.08, fl), g: mix(0.82, 1.05, fl), b: 0.98, blur: p.s < 0.4 ? 0.4 : 0 });
        R.sprite("glow", x - Math.sin(rot) * h * 0.36, p.y + h * 0.34, w * 0.9, w * 0.62, { add: 1, r: 1, g: 0.84, b: 0.5, a: 0.5 * fl * k });
      }
    },
  };
}
export function balloons(S, R, { n = 6 } = {}) {
  const r = rng(101), count = Math.round(n * clamp(S.w / 700, 0.8, 1.7));
  const make = (p, fresh) => { const s = mix(0.55, 1.15, r()); return Object.assign(p, { s, x: mix(0.03, 0.97, r()) * S.w, y: fresh ? mix(0.1, 1.5, r()) * S.h : S.h + 90 + r() * S.h * 0.6, v: mix(26, 40, r()), ph: r() * TAU, vx: 0, lag: 0, spr: ["balloonA", "balloonB", "balloonC"][Math.floor(r() * 3)] }); };
  const list = Array.from({ length: count }, () => make({}, true));
  return {
    step(dt) { for (const p of list) { const w = S.wind(p.x, p.y) * 0.5 + Math.sin(S.t * 0.8 + p.ph) * 9; p.vx += (w - p.vx) * Math.min(1, dt * 1.2); p.lag += (p.vx - p.lag) * Math.min(1, dt * 1.6); p.x += p.vx * dt; p.y -= (p.v * p.s + S.scrollV * 0.15) * dt; if (p.y < -120) make(p); } },
    draw() {
      const k = S.fade;
      for (const p of list) {
        const w = 40 * p.s, h = 50 * p.s, rot = clamp(p.vx * 0.006, -0.3, 0.3), bx = p.x - Math.sin(rot) * h * 0.46, by = p.y + Math.cos(rot) * h * 0.46;
        let x = bx, y = by; for (let i = 1; i <= 7; i++) { const q = i / 7, nx = bx - p.lag * 0.32 * q * q + Math.sin(S.t * 2.2 + p.ph - q * 5) * 2.4 * q, ny = by + q * 46 * p.s; line(R, x, y, nx, ny, 1.4, S.dark ? [0.9, 0.93, 0.96] : [0.35, 0.38, 0.42], 0.55 * k); x = nx; y = ny; }
        R.sprite(p.spr, p.x, p.y, w, h, { rot, a: k });
      }
    },
  };
}
/** Tiny lights: embers going up, dust in sunlight, or sparks of gold hanging in the air. */
export function motes(S, R, { n = 26, colour = [1, 0.62, 0.24], up = 26, size = 3.2, twinkles = false } = {}) {
  const r = rng(107), count = Math.round(n * clamp((S.w * S.h) / 500000, 0.7, 2.2) * S.density);
  const make = (p, fresh) => Object.assign(p, { s: mix(0.5, 1.5, Math.pow(r(), 2)), x: r() * S.w, y: up > 0 && !fresh ? S.h + 10 : r() * S.h, ph: r() * TAU, om: mix(0.6, 1.8, r()), t: fresh ? r() * 8 : 0, T: mix(6, 13, r()), v: mix(0.6, 1.3, r()) });
  const list = Array.from({ length: count }, () => make({}, true));
  return {
    step(dt) { for (const p of list) { p.t += dt; p.ph += p.om * dt; p.x += (S.wind(p.x, p.y) * 0.5 + Math.cos(p.ph) * 14) * p.s * dt; p.y -= (up * p.v * p.s + Math.sin(p.ph * 0.7) * 6 + S.scrollV * 0.15 * p.s) * dt; if (p.t > p.T || p.y < -20) make(p); } },
    draw() {
      for (const p of list) {
        const q = p.t / p.T, life = ramp(0, 0.18, q) * (1 - ramp(0.7, 1, q)), fl = twinkles ? Math.pow(0.5 + 0.5 * Math.sin(S.t * p.om * 2.4 + p.ph * 7), 3) : 0.7 + 0.3 * Math.sin(S.t * 6 * p.om + p.ph), z = size * p.s, k = S.fade * life * fl;
        R.sprite("glow", p.x, p.y, z * 4.4, z * 4.4, { add: 1, r: colour[0], g: colour[1], b: colour[2], a: 0.55 * k });
        if (twinkles) R.sprite("twinkle", p.x, p.y, z * 4, z * 4, { add: 1, r: 1, g: 0.94, b: 0.8, a: 0.8 * k }); else R.sprite("glow", p.x, p.y, z * 1.2, z * 1.2, { add: 1, r: 1, g: 0.9, b: 0.7, a: 0.9 * k });
      }
    },
  };
}
/** Out-of-focus lights drifting slowly, as behind a portrait. */
export function bokeh(S, R, { n = 10, colours = [[1, 0.42, 0.46], [1, 0.72, 0.5]] } = {}) {
  const r = rng(113), list = Array.from({ length: Math.round(n * clamp(S.w / 700, 0.8, 1.7)) }, () => ({ x: r(), y: r(), z: mix(26, 74, r()), c: colours[Math.floor(r() * colours.length)], ph: r() * TAU, om: mix(0.12, 0.35, r()) }));
  return { step() {}, draw() { for (const p of list) { const a = 0.05 + 0.1 * (0.5 + 0.5 * Math.sin(S.t * p.om * 2 + p.ph)); R.sprite("bokeh", (p.x * 1.1 - 0.05) * S.w + Math.sin(S.t * p.om + p.ph) * 22, p.y * S.h + Math.cos(S.t * p.om * 0.8 + p.ph) * 16, p.z, p.z, { add: 1, r: p.c[0], g: p.c[1], b: p.c[2], a: a * S.fade }); } } };
}

/* ───────── sky: moon and stars ───────── */
export function moonAndStars(S, R) {
  const r = rng(127), n = Math.round(clamp(S.w / 22, 16, 46));
  const stars = Array.from({ length: n }, () => ({ x: r(), y: Math.pow(r(), 1.3) * 0.5, z: mix(2.4, 6.5, Math.pow(r(), 3)), ph: r() * TAU, om: mix(0.8, 2.6, r()), big: r() > 0.84 }));
  return {
    step() {},
    draw() {
      const small = S.w < 700, k = S.fade, z = small ? 54 : 92, x = small ? S.w - 52 : S.w * 0.86, y = S.nav + (small ? 168 : 150) - S.scroll * 0.9;
      for (const s of stars) { const a = (0.35 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(S.t * s.om + s.ph), 2)) * k, sy = S.nav + 14 + s.y * S.h - S.scroll * 0.5; if (sy < S.nav) continue; R.sprite("glow", s.x * S.w, sy, s.z * 1.6, s.z * 1.6, { add: S.dark ? 1 : 0, r: S.dark ? 1 : 0.8, g: S.dark ? 0.96 : 0.62, b: S.dark ? 0.86 : 0.2, a }); if (s.big) R.sprite("twinkle", s.x * S.w, sy, s.z * 3.4, s.z * 3.4, { add: S.dark ? 1 : 0, r: S.dark ? 1 : 0.8, g: S.dark ? 0.96 : 0.62, b: S.dark ? 0.88 : 0.2, a: a * 0.8 }); }
      if (y > -z) { R.sprite("glow", x, y, z * 3.6, z * 3.6, { add: 1, r: 1, g: 0.9, b: 0.66, a: 0.2 * k }); R.sprite("moon", x, y, z, z, { rot: 0.42, a: k, r: S.dark ? 1 : 0.86, g: S.dark ? 1 : 0.76, b: S.dark ? 1 : 0.52 }); }
    },
  };
}

/* ───────── flying: bats, butterflies, a flypast ───────── */
export function bats(S, R) {
  const r = rng(131), flock = [];
  let next = S.t + 1.2;
  return {
    step(dt) {
      if (S.t > next && !flock.length) {
        const dir = r() > 0.5 ? 1 : -1, y = mix(0.14, 0.42, r()) * S.h, n = Math.round(mix(5, 9, r()) * (S.w < 700 ? 0.8 : 1));
        for (let i = 0; i < n; i++) flock.push({ dir, x: (dir > 0 ? -60 : S.w + 60) - dir * r() * 190, y: y + mix(-80, 80, r()), s: mix(0.42, 1.25, Math.pow(r(), 1.4)), ph: r() * 8, sp: mix(150, 215, r()), beat: mix(10, 14, r()), a: r() * TAU, b: r() * TAU });
        next = S.t + mix(13, 24, r()) / Math.max(0.4, S.energy);
      }
      for (let i = flock.length - 1; i >= 0; i--) { const p = flock[i]; p.vy = (Math.sin(S.t * 2.1 + p.a) * 62 + Math.sin(S.t * 5.3 + p.b) * 44) * p.s; p.v = p.sp * (1 + 0.32 * Math.sin(S.t * 1.7 + p.b)) * (0.5 + p.s * 0.5); p.x += p.dir * p.v * dt; p.y += (p.vy - S.scrollV * 0.2) * dt; if (p.dir > 0 ? p.x > S.w + 140 : p.x < -140) flock.splice(i, 1); }
    },
    draw() { for (const p of flock) { const w = 62 * p.s, glide = Math.sin(S.t * 0.9 + p.a) > 0.72; const f = glide ? 1 : Math.floor(S.t * p.beat + p.ph) % 8; R.sprite(`bat${f}`, p.x, p.y, w, w / 2, { rot: clamp((p.vy / p.v) * 0.7 * p.dir, -0.6, 0.6), a: S.fade * mix(0.7, 0.96, p.s), blur: p.s > 1.1 ? 0.8 : 0 }); } },
  };
}
export function butterflies(S, R, { n = 3, kinds = ["wingMonarch", "wingWhite"] } = {}) {
  const r = rng(137), count = Math.max(2, Math.round(n * clamp(S.w / 800, 0.7, 1.7)));
  const list = Array.from({ length: count }, (_, i) => ({ x: r() * S.w, y: mix(0.2, 0.75, r()) * S.h, tx: 0, ty: 0, vx: 20, vy: 0, s: mix(0.7, 1.15, r()), spr: kinds[i % kinds.length], ph: r() * TAU, at: 0, head: 0 }));
  return {
    step(dt) {
      for (const p of list) {
        if (S.t > p.at) { p.at = S.t + mix(1.2, 3.4, r()); p.tx = mix(-0.06, 1.06, r()) * S.w; p.ty = mix(0.14, 0.82, r()) * S.h; }
        const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy) || 1;
        // they never fly straight: quick side steps on top of where they are heading
        const jx = Math.sin(S.t * 5.1 + p.ph) * 95 + Math.sin(S.t * 8.7 + p.ph * 2) * 60, jy = Math.cos(S.t * 6.3 + p.ph) * 110 + Math.sin(S.t * 11.1 + p.ph) * 60;
        p.vx += ((dx / d) * 58 + jx * 0.5 + S.wind(p.x, p.y) * 0.4 - p.vx) * Math.min(1, dt * 2.6); p.vy += ((dy / d) * 46 + jy * 0.5 - p.vy) * Math.min(1, dt * 2.6);
        p.x += p.vx * dt; p.y += (p.vy - S.scrollV * 0.3) * dt;
        const want = Math.atan2(p.vx, 60 - p.vy * 0.4); p.head += (want - p.head) * Math.min(1, dt * 3);
      }
    },
    draw() {
      for (const p of list) {
        if (p.y < -60 || p.y > S.h + 60) continue;
        const beat = S.t * 8.5 + p.ph, rest = Math.sin(S.t * 0.7 + p.ph) > 0.62, flap = rest ? 0.86 + 0.1 * Math.sin(S.t * 2) : 0.5 + 0.5 * Math.cos(beat * TAU * 0.5);
        const wide = mix(0.16, 1, flap), w = 17 * p.s, h = 21 * p.s, lit = mix(0.74, 1.06, flap), c = Math.cos(p.head), s = Math.sin(p.head);
        for (const side of [-1, 1]) { const ox = side * 0.9 * p.s; R.sprite(p.spr, p.x + ox * c, p.y + ox * s, side * w * wide, h, { rot: p.head, px: -0.5, a: S.fade, r: lit, g: lit, b: lit, shear: side * (1 - wide) * 0.18 }); }
        R.sprite("wingBody", p.x, p.y, 5.4 * p.s, 11 * p.s, { rot: p.head, a: S.fade });
      }
    },
  };
}
const TRI = [[1, 0.56, 0.16], [0.98, 0.98, 0.98], [0.05, 0.56, 0.06]];
/** Three jets in line abreast, each trailing one colour of the flag. The smoke widens, drifts and thins. */
export function flypast(S, R, { every = 26 } = {}) {
  const r = rng(139), puffs = [];
  let next = S.t + 1, run = null, acc = 0;
  return {
    step(dt) {
      if (!run && S.t > next) { const dir = r() > 0.35 ? 1 : -1, small = S.w < 700, y0 = mix(0.3, 0.44, r()) * S.h, rise = mix(0.1, 0.2, r()) * S.h; run = { dir, d: -140, L: S.w + 520, y0, rise, sp: small ? 235 : 390, u: small ? 0.72 : 1, gap: small ? 21 : 32 }; next = S.t + mix(0.8, 1.3, r()) * every / Math.max(0.5, S.energy); }
      if (run) {
        run.d += run.sp * dt; acc += run.sp * dt;
        const pos = (d, k) => { const q = d / S.w; return [run.dir > 0 ? d : S.w - d, run.y0 - run.rise * (q + 0.35 * q * q) + (k - 1) * run.gap]; };
        run.at = [0, 1, 2].map((k) => { const lag = k === 1 ? 0 : 34 * run.u, a = pos(run.d - lag, k), b = pos(run.d - lag + 8, k); return [a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])]; });
        const step = 8 * run.u;
        while (acc > step) { acc -= step; run.at.forEach(([x, y, rot], k) => { const off = 27 * run.u + acc; puffs.push({ x: x - Math.cos(rot) * off, y: y - Math.sin(rot) * off, k, t: 0, T: mix(6, 8.5, r()), z: mix(9, 13, r()) * run.u, rot: r() * TAU, dy: mix(-3, 3, r()), dx: mix(-4, 4, r()), spr: `puff${r() > 0.5 ? 1 : 0}` }); }); }
        if (run.d > run.L) run = null;
      }
      for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; p.x += (S.wind(p.x, p.y) * 0.32 + p.dx) * dt; p.y += (p.dy - S.scrollV * 0.2) * dt; if (p.t > p.T) puffs.splice(i, 1); }
    },
    draw() {
      const k = S.fade;
      for (const p of puffs) { const q = p.t / p.T, z = p.z * (1.3 + Math.sqrt(q) * 4.6), c = TRI[p.k], sh = S.dark ? 0.94 : p.k === 1 ? 0.78 : 0.92; R.sprite(p.spr, p.x, p.y, z, z, { rot: p.rot + q, r: c[0] * sh, g: c[1] * sh, b: c[2] * sh, a: 0.62 * (1 - q) ** 1.5 * ramp(0, 0.02, q) * k }); }
      if (run?.at) for (const [x, y, rot] of run.at) R.sprite("jet", x, y, 50 * run.u, run.dir > 0 ? 25 * run.u : -25 * run.u, { rot, a: k });
    },
  };
}
export function kites(S, R, { n = 2 } = {}) {
  const r = rng(149), list = Array.from({ length: S.w < 700 ? Math.min(2, n) : n + 1 }, (_, i) => ({ hx: [0.78, 0.2, 0.55][i], hy: [0.24, 0.34, 0.2][i], s: mix(0.75, 1.1, r()), ph: r() * TAU, x: S.w * 0.5, y: S.h * 1.1, vx: 0, vy: 0 }));
  return {
    step(dt) { for (const p of list) { const w = S.wind(p.x, p.y), tx = p.hx * S.w + Math.sin(S.t * 0.42 + p.ph) * S.w * 0.09 + w * 0.7, ty = p.hy * S.h + Math.sin(S.t * 0.71 + p.ph * 2) * S.h * 0.05 - Math.abs(w) * 0.35 - S.scroll * 0.4; p.vx += ((tx - p.x) * 1.5 - p.vx * 1.3 + Math.sin(S.t * 3.1 + p.ph) * 26) * dt; p.vy += ((ty - p.y) * 1.5 - p.vy * 1.3) * dt; p.x += p.vx * dt; p.y += p.vy * dt; } },
    draw() {
      const k = S.fade;
      for (const p of list) {
        const rot = clamp(p.vx * 0.006, -0.7, 0.7) + Math.sin(S.t * 2.7 + p.ph) * 0.09, w = 46 * p.s * (S.w < 700 ? 0.86 : 1), bx = p.hx > 0.5 ? S.w * 1.02 : S.w * -0.02, by = S.h * 1.02;
        let x = p.x, y = p.y + w * 0.1; for (let i = 1; i <= 14; i++) { const q = i / 14, nx = mix(p.x, bx, q) , ny = mix(p.y, by, q) + Math.sin(q * Math.PI) * 46; line(R, x, y, nx, ny, 1.1, S.dark ? [0.95, 0.95, 0.95] : [0.3, 0.33, 0.36], 0.34 * k * (1 - q * 0.6)); x = nx; y = ny; }
        R.sprite("kite", p.x, p.y, w * mix(0.86, 1, 0.5 + 0.5 * Math.sin(S.t * 1.9 + p.ph)), w, { rot, a: k, shear: Math.sin(S.t * 4 + p.ph) * 0.05 });
      }
    },
  };
}

/** Low mist over the bottom of the screen. */
export function mist(S, R, { gain = 0.5 } = {}) {
  return { step() {}, draw() { const h = clamp(S.h * 0.26, 150, 300), y = S.ledge?.solid ? S.ledge.y + 10 : S.h; R.fog(0, y - h, S.w, h, S.dark ? [0.7, 0.7, 0.78] : [0.62, 0.62, 0.68], gain * S.fade); } };
}
