/**
 * What a visitor can walk on, bump into and stand next to — worked out from layout.js, so changing the floor plan
 * there moves the walls, the light and the walking routes too.  Pure data (no three.js), checked in walk.test.js.
 *
 * Metres, x → right, z → towards the entrance.  A heading (yaw) of 0 faces the back wall (−z), +90° faces −x.
 */
import { FIXTURES, FLOOR, STATIONS } from "../layout.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, H = FLOOR.wallHeight, LOW = FLOOR.lowWall;
/** Highest thing someone can see over: taller solids also stop the camera that follows the person. */
export const EYE = 1.6;
export const BODY = 0.23; // half a person's width

const box = (x0, x1, z0, z1, y1, extra) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0: 0, y1, ...extra });
const at = (c, w, d, y1, extra) => box(c.x - w / 2, c.x + w / 2, c.z - d / 2, c.z + d / 2, y1, extra);
const shift = (p, dx, dz) => ({ x: p.x + dx, z: p.z + dz });

/** Outside the entrance: carrom corner, pavement, trees and lamps. */
export const CARROM = { x: 3.7, z: D + 2 };
export const OUTSIDE = {
  x0: -9.4, x1: 9.4, z0: D, z1: 11.2, // the pavement
  trees: [{ x: -5.2, z: 10.2, h: 6.4, bend: 0.5 }, { x: 7.7, z: 9.9, h: 7.2, bend: -0.7 }],
  lamps: [{ x: -9.9, z: 10.75 }, { x: -2.6, z: 10.75 }, { x: 5.1, z: 10.75 }],
  planters: [{ x: -2.35, z: 6.05, w: 1.5, d: 0.42 }, { x: -6.6, z: 6.05, w: 2.0, d: 0.42 }],
};

const PS5 = ["PS5-01", "PS5-02", "PS5-03"];
/** Racing rig (turned a little, towards the screen), sofa and side table inside a PS5 bay (offsets from the station's centre). */
export const PS5_BAY = { rig: { dx: -0.42, dz: -0.25, w: 0.56, d: 1.3, ry: -0.26 }, sofa: { dx: 0.28, dz: 0.75, w: 1.1, d: 0.84 }, table: { dx: 0.62, dz: -0.2, r: 0.17 } };
/** Mini theatre: seat rows (dx) and seats (dz), and its doorway [x, x] in the wall to the PS5 zone, opposite the first bay. */
export const THEATRE = { centre: 0.65, rows: [0.7, -0.75], cols: [-1.25, -0.42, 0.42, 1.25], riser: 0.18, door: [STATIONS["PS5-01"].x - 0.5, STATIONS["PS5-01"].x + 0.5] };
/** The middle of the theatre's screen, and how big it is. */
export const CINEMA = { x: STATIONS["STREAM-01"].x + 2.369, y: 1.6, z: STATIONS["STREAM-01"].z + THEATRE.centre + 0.1, w: 2.9, h: 1.63 };
/** Waiting bench under the logo, on the theatre's wall next to the entrance. */
export const BENCH = { x: -2.34, z: 4.5, w: 0.42, d: 1.44 };

/** Everything solid: { x0, x1, z0, z1, y0, y1 } boxes and { x, z, rx, rz } ovals. `cut` walls are full height inside. */
export function solids() {
  const s = [];
  const wall = (...a) => s.push(box(...a, H, { wall: true }));
  wall(-W - 0.2, W + 0.2, -D - 0.3, -D);
  wall(-W - 0.3, -W, -D, D + 0.14);
  wall(W, W + 0.3, -D, D + 0.14);
  wall(-W, -1.12, D, D + 0.14);
  wall(1.12, W, D, D + 0.14);
  // PS5 bays: dividers between them, a low wall to the aisle, TV units, rigs, sofas, side tables
  const [a, b, c] = PS5.map((k) => STATIONS[k]);
  for (const x of [(a.x + b.x) / 2, (b.x + c.x) / 2]) s.push(box(x - 0.03, x + 0.03, -D, -2.9, 1.5));
  s.push(box(-2.64, -2.56, -D, -2.3, LOW));
  for (const p of [a, b, c]) {
    s.push(box(p.x - 0.6, p.x + 0.6, -D, -4.95, 0.45));
    const { rig, sofa, table } = PS5_BAY;
    const c = Math.cos(rig.ry), n = Math.sin(rig.ry); for (const z of [-rig.d / 3, 0, rig.d / 3]) s.push(at(shift(p, rig.dx + z * n, rig.dz + z * c), rig.w * c - (rig.d / 3) * n, (rig.d / 3) * c - rig.w * n, 1.15));
    s.push(at(shift(p, sofa.dx, sofa.dz), sofa.w, sofa.d, 0.76));
    s.push({ x: p.x + table.dx, z: p.z + table.dz, rx: table.r, rz: table.r, y0: 0, y1: 0.43 });
  }
  // theatre: its own room, one doorway, two rows of seats, the screen wall
  const t = STATIONS["STREAM-01"];
  wall(-W, THEATRE.door[0], 0.34, 0.46);
  wall(THEATRE.door[1], -2.6, 0.34, 0.46);
  wall(-2.65, -2.55, 0.34, D);
  s.push(at(BENCH, BENCH.w, BENCH.d, 0.46));
  s.push(box(-3.06, -2.6, t.z - 1.02, D, 2.5));
  THEATRE.rows.forEach((dx, i) => s.push(box(t.x + dx - 0.42, t.x + dx + 0.36, t.z + THEATRE.centre - 1.64, t.z + THEATRE.centre + 1.64, 0.94 + i * THEATRE.riser)));
  // counter with its stools, the kitchen (staff only), drinks fridge and wash basin
  const k = STATIONS["COUNTER-01"];
  s.push({ x: k.x, z: k.z, rx: 2.1, rz: 1.24, y0: 0, y1: 1.06 });
  for (let i = 0; i < 6; i++) {
    const ang = Math.PI * 1.5 + (i - 2.5) * 0.36;
    s.push({ x: k.x + Math.cos(ang) * 2.45, z: k.z - Math.sin(ang) * 1.55, rx: 0.19, rz: 0.19, y0: 0, y1: 0.78 });
  }
  s.push(box(-1.86, 2.46, -D, -2.54, 2.3, { staff: true }));
  s.push(at(FIXTURES.fridge, 0.74, 0.86, 1.88), box(5.02, 6.98, -D, -5.05, 0.48), box(FIXTURES.washBasin.x - 0.46, FIXTURES.washBasin.x + 0.46, -D, -4.86, 2.04));
  s.push(at(STATIONS["POOL-01"], 1.62, 2.86, 0.88));
  // entrance posts, then the pavement outside
  for (const x of [-1.1, 1.1]) s.push(box(x - 0.08, x + 0.08, D - 0.1, D + 0.12, H));
  s.push({ x: CARROM.x, z: CARROM.z, rx: 0.98, rz: 0.98, y0: 0, y1: 0.8 });
  for (const dx of [-1.6, 1.6]) s.push(at(shift(CARROM, dx, -1.3), 0.1, 0.1, 2.4));
  for (const dx of [-1.5, 1.5]) s.push({ x: CARROM.x + dx, z: CARROM.z + 1.2, rx: 0.26, rz: 0.26, y0: 0, y1: 0.8 });
  for (const p of OUTSIDE.trees) s.push({ x: p.x, z: p.z, rx: 0.24, rz: 0.24, y0: 0, y1: 1.4, street: true });
  for (const p of OUTSIDE.lamps) s.push({ x: p.x, z: p.z, rx: 0.12, rz: 0.12, y0: 0, y1: 1.4, street: true });
  for (const p of OUTSIDE.planters) s.push(at(p, p.w, p.d, 0.5));
  return s;
}

/** The floor that belongs to each place, for coloured outlines: middle and size [x, z, w, d]. */
export const AREA = (() => {
  const t = STATIONS["STREAM-01"], p = STATIONS["POOL-01"];
  return { ...Object.fromEntries(PS5.map((c) => [c, [STATIONS[c].x, STATIONS[c].z + 0.1, 1.62, 2.66]])), "STREAM-01": [t.x + 0.02, t.z, 4.9, 4.7], "POOL-01": [p.x, p.z, 2.5, 3.7] };
})();

/** Height of the floor under a point (the theatre's back row stands on a riser). */
export function groundAt(x, z) {
  const t = STATIONS["STREAM-01"];
  return x > t.x - 1.5 && x < t.x && z > t.z + THEATRE.centre - 2 && z < D ? THEATRE.riser : 0;
}

/** Where the visitor may be at all: the café floor, the doorway, the pavement. */
export const BOUNDS = [
  { x0: -W, x1: W, z0: -D, z1: D },
  { x0: -1.12, x1: 1.12, z0: D - 0.8, z1: D + 0.9 },
  { x0: OUTSIDE.x0, x1: OUTSIDE.x1, z0: D + 0.14, z1: OUTSIDE.z1 },
];

const face = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const spot = (key, x, z, look, extra) => ({ key, x, z, yaw: face({ x, z }, look), ...extra });

/** Places the "go to" buttons and the list walk you to: where to stand and which way to look. */
export const SPOTS = (() => {
  const t = STATIONS["STREAM-01"], k = STATIONS["COUNTER-01"], kt = STATIONS["KITCHEN-01"], p = STATIONS["POOL-01"];
  const list = [
    ...PS5.map((c) => spot(c, STATIONS[c].x + 0.05, STATIONS[c].z + 1.85, { x: STATIONS[c].x + 0.05, z: -D })),
    spot("STREAM-01", t.x - 1.95, t.z + THEATRE.centre + 0.05, { x: 0, z: t.z + THEATRE.centre + 0.05 }),
    spot("COUNTER-01", k.x, k.z + 2.35, k),
    spot("KITCHEN-01", 0.9, -1.75, { x: kt.x + 0.2, z: kt.z }),
    spot("POOL-01", p.x - 1.75, p.z + 1.75, p),
    spot("drinks", FIXTURES.fridge.x + 1.25, FIXTURES.fridge.z - 0.15, FIXTURES.fridge),
    spot("carrom", CARROM.x - 1.75, CARROM.z - 0.35, CARROM),
    spot("entrance", 0, D - 0.95, { x: 0.1, z: 0 }),
    spot("outside", 0.6, D + 4.6, { x: 0.2, z: 0 }),
  ];
  return Object.fromEntries(list.map((s) => [s.key, s]));
})();
export const START = SPOTS.outside;

const inBox = (x, z, x0, x1, z0, z1) => x > x0 && x < x1 && z > z0 && z < z1;
/** Which place someone standing here is looking around — a station code, "carrom", "drinks" or null. */
export function placeAt(x, z) {
  for (const c of PS5) if (Math.abs(x - STATIONS[c].x) < 0.9 && z > -D && z < -0.7) return c;
  if (inBox(x, z, -W, -2.6, 0.4, D)) return "STREAM-01";
  const p = STATIONS["POOL-01"];
  if (inBox(x, z, p.x - 2.1, W, p.z - 2.7, p.z + 2.7)) return "POOL-01";
  const k = STATIONS["COUNTER-01"];
  if (inBox(x, z, k.x - 2.7, k.x + 2.7, k.z + 0.6, k.z + 3.1)) return "COUNTER-01";
  if (inBox(x, z, -0.4, 2.2, -2.6, -1.1)) return "KITCHEN-01";
  if (inBox(x, z, FIXTURES.fridge.x, FIXTURES.fridge.x + 1.6, -4.3, -2.6)) return "drinks";
  if (Math.hypot(x - CARROM.x, z - CARROM.z) < 2.3) return "carrom";
  return null;
}
