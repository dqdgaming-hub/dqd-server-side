/**
 * The lamps of the café and everything that throws a shadow, for bake.js.  Pure data from layout.js / plan.js.
 *
 * A lamp is a flat panel or a strip: { p: [x, y, z] centre, u: [..] half-length, v: [..] half-width, n: [..] facing
 * (or null for a glow in every direction), c: [r, g, b] light it gives off, s: how many points stand in for it,
 * out: true for lamps that light the street rather than the café }.
 */
import { FLOOR, STATIONS } from "../layout.js";
import { CARROM, OUTSIDE, solids } from "../walk/plan.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, H = FLOOR.wallHeight;
export const CYAN = [0.12, 0.62, 1.0], WARM = [1.0, 0.76, 0.5], WHITE = [1.0, 0.93, 0.84], NEUTRAL = [0.86, 0.94, 1.0];
const k = (c, n) => c.map((v) => v * n);

/** Ceiling fittings (also drawn by the scene): [x, z, length along x, length along z, colour, strength]. */
export const CEILING = [
  [-6.6, -1.55, 1.7, 0.1, NEUTRAL, 1.05], [-4.0, -1.55, 1.7, 0.1, NEUTRAL, 1.05],
  [-0.95, 2.55, 1.7, 0.1, WHITE, 1.35], [1.55, 2.55, 1.7, 0.1, WHITE, 1.35], [0.3, -1.55, 1.9, 0.1, WHITE, 0.9],
  [0.3, 4.55, 1.9, 0.1, WHITE, 1.0], [4.6, 4.45, 1.9, 0.1, WHITE, 0.95], [3.35, -4.3, 0.9, 0.1, NEUTRAL, 0.8], [6.3, -4.4, 1.9, 0.1, NEUTRAL, 0.8],
];

/** Colour and strength of the light outside at an hour of the day in Kochi (0–24). */
export function daylight(hour) {
  const keys = [
    [0, [0.05, 0.08, 0.2], 0.1], [5.4, [0.06, 0.09, 0.22], 0.12], [6.2, [0.9, 0.55, 0.42], 0.55], [7.2, [1, 0.86, 0.68], 1.7], [9.5, [0.93, 0.97, 1], 2.7],
    [15.5, [0.96, 0.97, 1], 2.7], [17.3, [1, 0.8, 0.55], 1.8], [18.3, [0.95, 0.5, 0.38], 0.7], [18.9, [0.32, 0.27, 0.5], 0.26], [19.8, [0.05, 0.08, 0.2], 0.1], [24, [0.05, 0.08, 0.2], 0.1],
  ];
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= h) i++;
  const [h0, c0, s0] = keys[i], [h1, c1, s1] = keys[i + 1], f = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
  const c = c0.map((v, j) => v + (c1[j] - v) * f), s = s0 + (s1 - s0) * f;
  return { color: c, strength: s, light: k(c, s), dark: Math.max(0, Math.min(1, (0.9 - s) / 0.7)) };
}
/** Direction to the sun: up in the east (left of the door), over the street, down on the right. Below 0 = night. */
export function sunAt(hour) {
  const a = (((((hour % 24) + 24) % 24) - 6.2) / 12.2) * Math.PI, v = [-Math.cos(a), Math.max(Math.sin(a), -0.3), 0.42], l = Math.hypot(...v);
  return v.map((x) => x / l);
}
/** Hour of the day in Kochi (UTC+5:30), wherever the visitor is. */
export const kochiHour = (ms = Date.now()) => ((ms / 3600000 + 5.5) % 24 + 24) % 24;

/** @param {{ open: boolean, hour: number, on: string[] }} state  `on`: codes of stations whose screen is running */
export function lamps({ open = true, hour = 20, on = [] } = {}) {
  const day = daylight(hour), out = [], lit = open ? 1 : 0.5; // closed: half the lamps stay on, so that you can still look around
  let street = false;
  const add = (p, u, v, n, c, s) => { if (Math.max(...c) > 0.004) out.push({ p, u, v, n, c, s, out: street }); };
  const down = [0, -1, 0];
  for (const [x, z, lx, lz, c, s] of CEILING) add([x, H - 0.09, z], [lx / 2, 0, 0], [0, 0, lz / 2], down, k(c, s * 1.5 * lit), 3);
  // LED strips: PS5 back wall, along the left wall, under the counter top, over the entrance, along the back
  add([-5.3, H - 0.25, -D + 0.16], [2.65, 0, 0], [0, 0.03, 0], null, k(CYAN, 1.3 * lit), 8);
  add([-W + 0.14, H - 0.1, 0], [0, 0, D - 0.3], [0, 0.03, 0], null, k(CYAN, 1.1 * lit), 10);
  add([2.8, H - 0.1, -D + 0.14], [5.0, 0, 0], [0, 0.03, 0], null, k(CYAN, 0.8 * lit), 9);
  add([W - 0.3, 1.95, -2.55], [0, 0, 0.7], [0, 0.1, 0], null, k([1, 0.2, 0.36], 0.4 * lit), 3); // "game on"
  const cn = STATIONS["COUNTER-01"];
  for (let i = 0; i < 5; i++) { const a = Math.PI * (0.1 + 0.2 * i); add([cn.x + Math.cos(a) * 2.13, 0.12, cn.z + Math.sin(a) * 1.27], [0.3, 0, 0], [0, 0.02, 0], [Math.cos(a), 0, Math.sin(a)], k(CYAN, 0.34 * lit), 1); }
  add([0, 2.36, D - 0.12], [1.1, 0, 0], [0, 0.02, 0], [0, -0.7, -0.7], k(CYAN, 0.5 * lit), 2);
  // pool lamp, kitchen, drinks fridge
  const p = STATIONS["POOL-01"], ki = STATIONS["KITCHEN-01"];
  add([p.x, 1.86, p.z], [0, 0, 1.0], [0.2, 0, 0], down, k(WARM, 2.1 * lit), 5);
  add([p.x + 1.5, H - 0.09, p.z + 2.6], [0.8, 0, 0], [0, 0, 0.05], down, k(WARM, 0.8 * lit), 2);
  add([ki.x, 2.35, ki.z + 0.4], [1.3, 0, 0], [0, 0, 0.1], down, k(WHITE, 2.4 * lit), 3);
  add([3.2, 1.1, -3.45], [0, 0.6, 0], [0, 0, 0.26], [1, 0, 0], k(NEUTRAL, 0.5 * Math.max(lit, 0.5)), 2);
  // screens that are running light up the seats in front of them
  for (const c of ["PS5-01", "PS5-02", "PS5-03"]) add([STATIONS[c].x, 1.4, -D + 0.2], [0.6, 0, 0], [0, 0.33, 0], [0, 0, 1], k([0.55, 0.72, 1], on.includes(c) ? 1.5 : 0.45 * lit), on.includes(c) ? 3 : 1);
  const t = STATIONS["STREAM-01"];
  add([t.x + 2.3, 1.6, t.z + 0.72], [0, 0, 1.4], [0, 0.78, 0], [-1, 0, 0], k([0.62, 0.74, 1], on.includes("STREAM-01") ? 4.2 : 1.5 * lit), 5);
  for (const [x, z] of [[-7.62, 1.2], [-7.62, 4.6], [-5.3, 5.2], [-3.4, 0.8]]) add([x, 2.1, z], [0.05, 0, 0], [0, 0, 0.05], null, k(WARM, 0.75 * lit), 1);
  // daylight (or the street at night) through the glass front
  const g = k(day.light, 0.55);
  add([0, 1.2, D + 0.02], [0.95, 0, 0], [0, 1.1, 0], [0, 0, -1], k(g, 1.5), 4);
  add([4.6, 1.55, D + 0.02], [2.6, 0, 0], [0, 0.95, 0], [0, 0, -1], k(g, 3.2), 8);
  // outside: the sky; at night the lamp posts, the lit sign, the carrom corner's string lights, light from the front
  street = true;
  add([1, 7.5, 13], [9, 0, 0], [0, 0, 5], [0, -0.92, -0.4], k(day.light, 13), 10);
  const s = sunAt(hour); if (s[1] > 0.03) { const low = Math.min(1, s[1] / 0.42), far = 90; add([s[0] * far, s[1] * far, D + 3 + s[2] * far], [2, 0, 0], [0, 0, 1], null, k([1, 0.74 + 0.22 * low, 0.46 + 0.42 * low], 0.42 * day.strength * (0.3 + 0.7 * low) * far * far), 2); } // the sun, on the pavement and the front
  for (const q of OUTSIDE.lamps) add([q.x, 3.9, q.z - 0.5], [0.2, 0, 0], [0, 0, 0.1], down, k(WARM, 15 * day.dark), 1);
  add([0, 3.42, D + 0.4], [2.2, 0, 0], [0, 0.25, 0], [0, -0.45, 0.9], k([0.45, 1, 0.86], 1.3 * Math.max(day.dark, 0.1) * lit), 4);
  add([CARROM.x, 2.2, CARROM.z - 1.25], [1.5, 0, 0], [0, 0.03, 0], [0, -0.75, 0.66], k(WARM, 2.0 * Math.max(day.dark, 0.12) * lit), 4);
  add([4.6, 1.5, D + 0.2], [2.6, 0, 0], [0, 0.9, 0], [0, 0, 1], k(WHITE, 1.0 * day.dark * lit), 4);
  return out;
}

/** Light that reaches everywhere a little (bounced off walls and floor), before corners darken it. */
export function ambient({ open = true, hour = 20 } = {}) {
  const day = daylight(hour), lit = open ? 1 : 0.55;
  return { inside: [0.085 * lit + day.light[0] * 0.02, 0.095 * lit + day.light[1] * 0.02, 0.115 * lit + day.light[2] * 0.021], outside: day.light.map((v, i) => v * 0.115 + [0.03, 0.04, 0.072][i]) };
}

/** Boxes that throw shadows: the walkable solids plus the ceiling, tabletops and seat backs. */
export function blockers() {
  const out = solids().filter((s) => !s.staff && !s.street && s.y1 > 0.3).map((s) => (s.rx // trees and lamp posts are not there in the view from above, so no shadows of theirs on the pavement
    ? { x0: s.x - s.rx * 0.8, x1: s.x + s.rx * 0.8, z0: s.z - s.rz * 0.8, z1: s.z + s.rz * 0.8, y0: 0, y1: s.y1 }
    : { x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, y0: s.y0, y1: s.y1 }));
  const add = (x0, x1, y0, y1, z0, z1) => out.push({ x0, x1, y0, y1, z0, z1 });
  add(-W - 0.3, W + 0.3, H, H + 0.3, -D - 0.3, D + 0.14);                      // ceiling
  // the glass front lets light through: openings are cut out of the front wall on the right-hand side
  for (let i = out.length - 1; i >= 0; i--) if (out[i].z0 === D && out[i].x0 > 1) out.splice(i, 1);
  add(1.12, 2.0, 0, H, D, D + 0.14); add(7.2, W, 0, H, D, D + 0.14); add(1.12, W, 0, 0.6, D, D + 0.14); add(1.12, W, 2.5, H, D, D + 0.14);
  // kitchen: counters, fridge, hood and the half walls (the room itself is open above them)
  const c = STATIONS["KITCHEN-01"];
  add(c.x - 1.8, c.x + 1.8, 0, 0.9, c.z - 1.36, c.z - 0.74); add(c.x - 1.4, c.x + 0.2, 1.85, 2.25, c.z - 1.35, c.z - 0.65);
  add(c.x + 1.18, c.x + 1.92, 0, 1.95, c.z, c.z + 0.7); add(c.x - 1.1, c.x + 0.3, 0, 0.9, c.z + 0.3, c.z + 1.0);
  add(-1.85, -1.75, 0, 1.3, -D, -2.6); add(2.35, 2.45, 0, 1.3, -D, -2.6); add(-1.8, 0.1, 0, 1, -2.65, -2.55); add(1.7, 2.4, 0, 1, -2.65, -2.55);
  return out;
}
