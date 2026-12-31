/**
 * Light on the houses and roads around the café: the sky, the sun with real shadows, street lamps and shop windows after
 * dark.  Simpler than bake.js (nothing is thrown back and forth), because it is only seen from a distance.
 *
 * Two results: one value per corner for everything that stands (townLight), and a picture of the light on the ground,
 * seen from above, for roads, pavements and cars (groundLight).
 */
import { CAFE, groundY, high, HOUSES, LAMPS, openShop, PALMS, PARKED, TREES } from "../town.js";
import { OUTSIDE } from "../walk/plan.js";
import { RANGE } from "./bake.js";
import { daylight, sunAt } from "./rig.js";

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const BOXES = [...HOUSES.map((h) => [h.x0, h.x1, high(h) + 0.6, h.z0, h.z1]), [CAFE[0], CAFE[1], 4.3, CAFE[2], CAFE[3]]];
/** Lamp heads: [x, z]. */
const HEADS = [...LAMPS.map(([x, z, arm]) => [x + (arm ? 0 : -0.55), z + arm * 0.55]), ...OUTSIDE.lamps.map((l) => [l.x, l.z - 0.5])], HEAD_Y = 4.1;
/** Shop fronts that light the pavement: where, which way they face, their names. */
const FRONTS = HOUSES.flatMap((h) => [["south", h.z1, 1], ["north", h.z0, -1]].filter(([s]) => h[s]).map(([s, z, n]) => ({ x0: h.x0, x1: h.x1, z, n, names: h[s] })));
/** Crowns that throw shade: middle, half sizes, how dense. */
const CROWNS = [...TREES.map(([x, z, h, r]) => [x, h - r * 0.72, z, r, r * 0.74, 0.86]), ...[...PALMS, ...OUTSIDE.trees.map((t) => [t.x, t.z, t.h, t.bend])].map(([x, z, h, bend]) => [x + bend, h - 0.3, z + bend * 0.3, 2.1, 0.7, 0.5])];

/** What the hour means: light from everywhere, the sun, the lamps. */
function moment({ hour, open = true }) {
  const day = daylight(hour), sun = sunAt(hour).map((v) => (Math.abs(v) < 1e-4 ? 1e-4 : v)), low = smooth(0, 0.42, sun[1]);
  return {
    day, sun, dark: day.dark, power: sun[1] > 0.03 ? 0.42 * day.strength * (0.3 + 0.7 * low) : 0, warm: [1, 0.74 + 0.22 * low, 0.46 + 0.42 * low], open,
    fronts: day.dark > 0.02 ? FRONTS.map((f) => ({ ...f, k: f.names.filter((n) => openShop(n, hour)).length / f.names.length })).filter((f) => f.k) : [],
  };
}
/** Is a house between a point and the sun? */
function shaded(x, y, z, [dx, dy, dz]) {
  for (const [x0, x1, top, z0, z1] of BOXES) {
    let lo = 0.02, hi = (top - y) / dy, a = (x0 - x) / dx, b = (x1 - x) / dx;
    if (hi <= lo) continue;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > lo) lo = a; if (b < hi) hi = b;
    if (lo >= hi) continue;
    a = (z0 - z) / dz; b = (z1 - z) / dz;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > lo) lo = a; if (b < hi) hi = b;
    if (lo < hi) return true;
  }
  return false;
}
/** Sun left over (0…1) after the trees on its way. */
function leaves(x, y, z, [dx, dy, dz]) {
  let k = 1;
  for (const [cx, cy, cz, r, ry, dense] of CROWNS) { // nearest the ray comes to the middle of the crown, in crown sizes
    const px = (cx - x) / r, py = (cy - y) / ry, pz = (cz - z) / r, ux = dx / r, uy = dy / ry, uz = dz / r, t = (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz);
    if (t < 0) continue;
    const d = Math.hypot(px - ux * t, py - uy * t, pz - uz * t);
    if (d < 1.1) k *= 1 - dense * smooth(1.1, 0.62, d);
  }
  return k;
}
/** Lamps and shop windows at a point that faces n; adds to e. */
function lamplight(e, m, x, y, z, nx, ny, nz) {
  for (const [lx, lz] of HEADS) {
    const dx = lx - x, dy = HEAD_Y - y, dz = lz - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 230 || dy < -1.5) continue;
    const d = Math.sqrt(d2), cos = Math.max(0, (dx * nx + dy * ny + dz * nz) / d), down = Math.max(0.1, dy / d), edge = 1 - d2 / 230, k = (m.dark * 17 * (0.12 + 0.88 * cos) * down * edge) / (d2 + 4);
    e[0] += k; e[1] += k * 0.76; e[2] += k * 0.47;
  }
  for (const s of m.fronts) {
    const off = (z - s.z) * s.n, side = Math.max(s.x0 - x, 0, x - s.x1);
    if (off < -0.05 || off > 9 || side > 4) continue;
    const k = (m.dark * 1.1 * s.k * Math.max(0.1, 0.3 + 0.7 * ny) * Math.max(0, 1 - y / 4)) / (1 + 0.5 * off * off + side * side);
    e[0] += k; e[1] += k * 0.86; e[2] += k * 0.66;
  }
}
const NIGHT = [0.03, 0.04, 0.072]; // the sky over a town is never quite black
const put = (out, o, e) => { for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, Math.sqrt(e[c] / RANGE) * 255); };

/**
 * @param state { hour, open } @param pos 3 floats per corner @param nor 4 signed bytes per corner
 * @returns 4 bytes per corner, like lightPoints() in bake.js: the square root of light / RANGE
 */
export function townLight(state, pos, nor) {
  const m = moment(state), n = pos.length / 3, out = new Uint8Array(n * 4), e = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let nx = nor[i * 4], ny = nor[i * 4 + 1], nz = nor[i * 4 + 2]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const up = 0.5 + 0.5 * ny, foot = ny > 0.7 ? 1 : 0.68 + 0.32 * clamp(y / 3), face = nx * m.sun[0] + ny * m.sun[1] + nz * m.sun[2];
    for (let c = 0; c < 3; c++) e[c] = (m.day.light[c] * (0.07 + 0.12 * up) + NIGHT[c] * (0.5 + 0.5 * up)) * foot;
    if (m.power && face > 0) { const X = x + nx * 0.06, Y = y + ny * 0.06 + 0.02, Z = z + nz * 0.06; if (!shaded(X, Y, Z, m.sun)) for (let c = 0, k = m.power * face * (nor[i * 4 + 3] ? 1 : leaves(X, Y, Z, m.sun)); c < 3; c++) e[c] += k * m.warm[c]; }
    if (m.dark > 0.02) lamplight(e, m, x, y, z, nx, ny, nz);
    put(out, i * 4, e); out[i * 4 + 3] = 255;
  }
  return out;
}

/** The part of the ground that has its own light: [x0, z0, width, depth] in metres. */
export const GROUND = [-54, -48, 108, 104];
/**
 * Every house, tree and lamp only touches the points around it (or in its shadow), so this stays quick on a phone.
 * @param perMetre points per metre @returns { w, h, data }: like above, alpha = how open the ground is (dark under cars)
 */
export function groundLight(state, perMetre = 2) {
  const m = moment(state), [gx, gz, gw, gd] = GROUND, w = Math.round(gw * perMetre), h = Math.round(gd * perMetre), n = w * h, data = new Uint8Array(n * 4);
  const open = new Float32Array(n).fill(1), under = new Float32Array(n).fill(1), sun = new Float32Array(n).fill(m.power ? 1 : 0), glow = new Float32Array(n * 3), level = new Float32Array(n), hit = new Uint8Array(m.power ? n : 0), e = [0, 0, 0];
  const each = (x0, x1, z0, z1, fn) => { for (let j = Math.max(0, Math.floor((z0 - gz) * perMetre)), J = Math.min(h, Math.ceil((z1 - gz) * perMetre)); j < J; j++) for (let i = Math.max(0, Math.floor((x0 - gx) * perMetre)), I = Math.min(w, Math.ceil((x1 - gx) * perMetre)); i < I; i++) fn(j * w + i, gx + (i + 0.5) / perMetre, gz + (j + 0.5) / perMetre); };
  each(gx, gx + gw, gz, gz + gd, (o, x, z) => { level[o] = groundY(x, z); });
  for (const [x0, x1, , z0, z1] of BOXES) each(x0 - 3, x1 + 3, z0 - 3, z1 + 3, (o, x, z) => { const a = Math.max(x0 - x, 0, x - x1), b = Math.max(z0 - z, 0, z - z1); open[o] *= 1 - 0.42 * Math.exp(-Math.sqrt(a * a + b * b) / 1.1); }); // darker along the walls
  for (const [cx, , cz, r, , dense] of CROWNS) each(cx - r, cx + r, cz - r, cz + r, (o, x, z) => { open[o] *= 1 - 0.3 * dense * smooth(1, 0.3, Math.sqrt((x - cx) ** 2 + (z - cz) ** 2) / r); });
  for (const [kind, cx, cz, turn] of PARKED) {
    const [a, b] = { car: [0.86, 1.95], auto: [0.64, 1.27], scooter: [0.22, 0.8] }[kind], c = Math.cos(turn), s = Math.sin(turn), R = Math.hypot(a, b) + 0.6, deep = kind === "scooter" ? 0.5 : 0.82;
    each(cx - R, cx + R, cz - R, cz + R, (o, x, z) => { const dx = x - cx, dz = z - cz, u = Math.abs(dx * c - dz * s) - a, v = Math.abs(dx * s + dz * c) - b, d = Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0); under[o] *= 1 - deep * smooth(0.42, -0.3, d); });
  }
  if (m.power) {
    const [sx, sy, sz] = m.sun, q = 0.25 / perMetre, RAYS = [[-q, -q], [q, -q], [-q, q], [q, q]];
    for (const [x0, x1, top, z0, z1] of BOXES) { // four rays per point give the shadow a soft edge
      const far = (top + 0.2) / sy, a = -sx * far, b = -sz * far;
      each(Math.min(x0, x0 + a) - 0.5, Math.max(x1, x1 + a) + 0.5, Math.min(z0, z0 + b) - 0.5, Math.max(z1, z1 + b) + 0.5, (o, x, z) => {
        if (hit[o] === 15) return;
        const up = (top - level[o]) / sy;
        for (let r = 0; r < 4; r++) {
          const X = x + RAYS[r][0], Z = z + RAYS[r][1]; let a0 = (x0 - X) / sx, a1 = (x1 - X) / sx, b0 = (z0 - Z) / sz, b1 = (z1 - Z) / sz, t;
          if (a0 > a1) { t = a0; a0 = a1; a1 = t; } if (b0 > b1) { t = b0; b0 = b1; b1 = t; }
          if (Math.max(a0, b0, 0) < Math.min(a1, b1, up)) hit[o] |= 1 << r;
        }
      });
    }
    for (let o = 0; o < n; o++) if (hit[o]) sun[o] = 1 - ((hit[o] & 1) + ((hit[o] >> 1) & 1) + ((hit[o] >> 2) & 1) + (hit[o] >> 3)) / 4;
    for (const [cx, cy, cz, r, ry, dense] of CROWNS) {
      const X = cx - (sx * cy) / sy, Z = cz - (sz * cy) / sy, long = r * 1.1 + (ry * 1.1 * Math.hypot(sx, sz)) / sy, ux = sx / r, uy = sy / ry, uz = sz / r, uu = ux * ux + uy * uy + uz * uz;
      each(X - long, X + long, Z - long, Z + long, (o, x, z) => { const px = (cx - x) / r, py = (cy - level[o]) / ry, pz = (cz - z) / r, t = (px * ux + py * uy + pz * uz) / uu, d2 = (px - ux * t) ** 2 + (py - uy * t) ** 2 + (pz - uz * t) ** 2; if (d2 < 1.21) sun[o] *= 1 - dense * smooth(1.1, 0.62, Math.sqrt(d2)); });
    }
  }
  if (m.dark > 0.02) {
    for (const [lx, lz] of HEADS) each(lx - 15, lx + 15, lz - 15, lz + 15, (o, x, z) => {
      const dy = HEAD_Y - level[o], d2 = (lx - x) ** 2 + dy * dy + (lz - z) ** 2;
      if (d2 > 230) return;
      const c = dy / Math.sqrt(d2), k = (m.dark * 17 * (0.12 + 0.88 * c) * Math.max(0.1, c) * (1 - d2 / 230)) / (d2 + 4);
      glow[o * 3] += k; glow[o * 3 + 1] += k * 0.76; glow[o * 3 + 2] += k * 0.47;
    });
    for (const s of m.fronts) each(s.x0 - 4, s.x1 + 4, s.n > 0 ? s.z : s.z - 9, s.n > 0 ? s.z + 9 : s.z, (o, x, z) => { const off = (z - s.z) * s.n, side = Math.max(s.x0 - x, 0, x - s.x1), k = (m.dark * 1.1 * s.k) / (1 + 0.5 * off * off + side * side); glow[o * 3] += k; glow[o * 3 + 1] += k * 0.86; glow[o * 3 + 2] += k * 0.66; });
  }
  const strong = m.power * m.sun[1];
  for (let o = 0; o < n; o++) { for (let c = 0; c < 3; c++) e[c] = (m.day.light[c] * 0.19 + NIGHT[c]) * open[o] + sun[o] * strong * m.warm[c] + glow[o * 3 + c]; put(data, o * 4, e); data[o * 4 + 3] = under[o] * 255; }
  return { w, h, data };
}
