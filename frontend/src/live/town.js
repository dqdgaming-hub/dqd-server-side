/**
 * The neighbourhood around the café: two roads that cross, a lane, shops, flats, houses, trees and parked cars.
 *
 * It is made up — there is no survey of the real street, and no real business is shown.  Change the numbers here to
 * match the real corner better: drawing (scene/town.js), light (light/town.js) and the walk all read this file.
 *
 * Metres, like layout.js: x → right, z → towards the street in front of the door.
 */
import { FLOOR } from "./layout.js";
import { OUTSIDE } from "./walk/plan.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2;
/** The café's own ground plan [x0, x1, z0, z1]: nothing may stand between it and somebody looking from above. */
export const CAFE = [-W - 0.3, W + 0.3, -D - 0.3, D + 0.14];

/** Roads: `main` runs past the door, `side` crosses it on the left, `lane` runs behind. `y` = how low the asphalt is. */
export const ROAD = { y: -0.13, main: [11.4, 18.1], side: [-17, -11.6], lane: [-25, -21.6], far: 96 };

const GROUND = 3.2, FLOOR_H = 3.05;
const house = (x0, x1, z0, z1, floors, tone, more) => ({ x0, x1, z0, z1, floors, tone, roof: "flat", kind: 0, bay: 3.1, ...more });
/** How high the walls of a house are (without the parapet or the tiled roof). */
export const high = (h) => GROUND + (h.floors - 1) * FLOOR_H + 0.15;
export const storey = (f) => (f ? GROUND + (f - 1) * FLOOR_H : 0);

/**
 * Houses: ground plan, floors, colour.  south / north / east / west: shops on that side (names in scene/shops.js).
 * kind: 0 windows with grilles, 1 balconies, 2 office glass, 3 small windows.  near: seen from close by on foot.
 */
export const HOUSES = [
  // same side of the road as the café
  house(9.6, 20.6, -7.4, 5, 2, "#c9b28c", { south: ["bakery", "medicals", "mobiles"], near: true }),
  house(23.4, 33.8, -8, 5, 4, "#8ea7a3", { south: ["salon", "books", "textiles"], kind: 1, near: true }),
  house(36.6, 48, -7, 5, 3, "#b9927c", { south: ["fruit", "tailor", "tea"] }),
  // behind the café, up to the lane
  house(-9.8, -0.8, -18.4, -10.2, 1, "#e2d6ba", { roof: "tile", kind: 3 }),
  house(2.4, 12.6, -19.4, -9.8, 3, "#9fb3c2", {}),
  house(15.6, 26.8, -19.4, -11.2, 2, "#d9c39a", { roof: "tile", kind: 3 }),
  house(29.8, 43, -19.6, -11.2, 3, "#a9b59a", { kind: 1 }),
  // behind the lane
  house(-9.6, 4, -39, -27, 5, "#b6a896", { kind: 1 }),
  house(7.4, 19, -41, -27, 6, "#8b9db0", { kind: 2 }),
  house(22.6, 37, -39, -27, 4, "#c3a48a", {}),
  // left of the side road
  house(-30.4, -19.4, -8, 5, 3, "#9db3aa", { south: ["tea", "fruit", "tailor"], east: ["mobiles", "bakery", "books"], near: true }),
  house(-30, -19.6, -19.4, -10.6, 2, "#dccaa6", { roof: "tile", kind: 3 }),
  house(-45, -33, -8, 5, 4, "#a79cae", { south: ["medicals", "salon", "textiles"], kind: 1 }),
  house(-36, -19.6, -39, -27, 4, "#b7bfa4", {}),
  // across the road
  house(-9.4, 2.9, 21.3, 32.4, 3, "#cfae78", { north: ["salon", "textiles", "tea"], kind: 1, near: true }),
  house(5.7, 16.6, 21.3, 31.6, 2, "#a3b6a9", { north: ["medicals", "fruit", "bakery"], near: true }),
  house(19.4, 30.2, 21.3, 33, 4, "#b49c98", { north: ["books", "mobiles", "tailor"], kind: 2, near: true }),
  house(32.6, 45, 21.3, 33, 3, "#c6b89c", { north: ["textiles", "tea", "fruit"] }),
  house(-30, -19.4, 21.3, 31, 2, "#d8c8a4", { roof: "tile", kind: 3, north: ["fruit", "tailor", "medicals"], near: true }),
  house(-46, -32.6, 21.3, 34, 4, "#94a6b0", { north: ["mobiles", "bakery", "salon"] }),
  house(-8, 12, 38, 50, 5, "#ab9f90", {}), house(15, 33, 38, 50, 4, "#9aaeb4", { kind: 1 }), house(-34, -19.8, 38, 50, 5, "#bda78f", { kind: 2 }),
];

/** Trees: [x, z, height, width of the crown] and palms: [x, z, height, how far the trunk leans]. */
export const TREES = [[-10.2, -8.6, 6.6, 2.7], [22, 8.4, 6.2, 2.3], [21.9, -4.5, 7.6, 2.9], [13.9, -8.7, 6.4, 2.2], [-18.4, 8.6, 6.4, 2.4], [-32, 8.2, 7, 2.7], [17.9, 24.4, 7.2, 2.6], [-10.8, 25.6, 7.8, 3], [28.2, -14.6, 7.4, 2.8], [-10.6, -19.6, 6.2, 2.3], [35, -5, 7.4, 2.7]];
export const PALMS = [[0.8, -12.6, 8.8, 0.9], [-10.9, -14, 9.4, -0.7], [14.1, -16.5, 9.2, 0.8], [1.2, -17.6, 10, -0.6], [-31.4, -14.4, 9.3, 0.8], [4.3, 25.2, 9.6, 0.5], [-17.9, -23.6, 8.6, 0.7], [31.6, 26.4, 9, -0.8], [20.8, -24.4, 9.2, 0.7], [-18.6, 34, 9.6, 0.8]];

/** Street lamps: [x, z, which way the arm points]. The ones in front of the café are in walk/plan.js. */
export const LAMPS = [[13.6, 10.8, 1], [27.4, 10.8, 1], [42, 10.8, 1], [-19, 10.8, 1], [-33, 10.8, 1], [-9.8, 18.75, -1], [5.6, 18.75, -1], [19.4, 18.75, -1], [33, 18.75, -1], [-24, 18.75, -1], [-11.1, -9.4, 0], [-11.1, -20.9, 0], [6, -21.1, 1], [24, -21.1, 1]];
/** Electricity poles across the road, with wires between them: their x, all at the same z. */
export const POLES = { z: 18.62, h: 7.2, x: [-44, -30, -18.2, -4.4, 11.2, 26, 41] };

/** Parked: [kind, x, z, heading, colour]. Heading 0 looks to −z. */
export const PARKED = [
  ["car", 12.4, 8.2, 0.06, "#e8e8e4"], ["car", 15.6, 8.35, -0.04, "#a32a2c"], ["car", 26.2, 8.2, 0.03, "#8f979e"], ["car", 30.9, 8.3, 0, "#24476e"], ["car", 40, 8.2, 0, "#e8e8e4"],
  ["car", -16.1, -13.6, 0, "#d9dadb"], ["car", -16.1, -4.4, 0, "#5d6a70"], ["car", 9.4, -22.5, 1.571, "#b9bcbd"], ["car", -24.4, 8.3, 0.05, "#c9b27a"], ["car", 9.2, 19.95, 1.571, "#e3e4e2"], ["car", -23, 19.95, 1.571, "#7d2a2a"],
  ["auto", -12.45, 1.4, Math.PI], ["auto", -12.45, 4.7, Math.PI], ["auto", -12.45, 8, Math.PI],
  ...[-4.6, -3.5, -2.4, -0.9, 0.2, 2.6].map((z, i) => ["scooter", -9.75, z, -Math.PI / 2 + ((i * 7) % 5) * 0.05 - 0.1, ["#b3282d", "#22262b", "#3c6fa8", "#e4e4df", "#6d7378", "#d8a024"][i]]),
  ["scooter", 10.6, 7, 0.2, "#22262b"], ["scooter", 18.2, 6.9, -0.1, "#3c6fa8"], ["scooter", -8.4, 20.4, Math.PI, "#b3282d"], ["scooter", 1.2, 20.4, Math.PI, "#e4e4df"], ["scooter", 2.2, 20.4, Math.PI - 0.15, "#22262b"],
];
/** Where people cross the main road, in front of the door [x0, x1]. */
export const CROSSING = [-1.7, 1.5];
/** Height of the ground: the roads lie a little lower than everything else. */
export function groundY(x, z) {
  const road = (z > ROAD.main[0] && z < ROAD.main[1]) || (x > ROAD.side[0] && x < ROAD.side[1]) || (z > ROAD.lane[0] && z < ROAD.lane[1]);
  return road ? ROAD.y : 0;
}

/** From when to when each shop is open (hours; 24.5 = half past midnight). At one in the morning only the café is. */
export const SHOP_HOURS = { tea: [5.5, 22.7], bakery: [8, 21.7], medicals: [8, 23.2], mobiles: [10, 21.4], salon: [9.5, 21.2], books: [9.5, 20.2], textiles: [10, 20.8], fruit: [7, 22.2], tailor: [10, 20.4] };
export const openShop = (name, hour) => { const [a, b] = SHOP_HOURS[name], h = ((hour % 24) + 24) % 24; return h >= a && h < b; };
/** How many windows are lit at an hour of the night (0…1). */
export function litWindows(hour) {
  const h = (((hour % 24) + 24) % 24 + 12) % 24, keys = [[0, 0], [5.6, 0], [6.8, 0.42], [8.5, 0.55], [10.5, 0.42], [11.8, 0.2], [13.5, 0.07], [16.6, 0.05], [17.6, 0.2], [18.8, 0], [24, 0]]; // counted from noon
  const i = keys.findIndex(([t]) => t > h), [t0, a] = keys[i - 1], [t1, b] = keys[i];
  return a + ((b - a) * (h - t0)) / (t1 - t0);
}

/**
 * Everything that can sink into the ground when it is in the way gets a number (its "slot"): 0 = things that always
 * stay (cars, lamps, roads), then the houses, trees and palms, then what stands on the café's own pavement, then the wires.
 */
const LISTS = { house: HOUSES, tree: TREES, palm: PALMS, own: OUTSIDE.trees, lamp: OUTSIDE.lamps, wires: [0] };
export const slotOf = (kind, i = 0) => { let n = 1; for (const [k, list] of Object.entries(LISTS)) { if (k === kind) return n + i; n += list.length; } return 0; };
/** Slot → ground plan, height, and whether it is either there or not (`whole`), or may also be half as high. */
export const THINGS = [
  null,
  ...HOUSES.map((h) => ({ box: [h.x0, h.x1, h.z0, h.z1], h: high(h) + (h.roof === "tile" ? 2.6 : 3.8) })), // with the water tanks on the roof
  ...TREES.map(([x, z, h, r]) => ({ box: [x - r, x + r, z - r, z + r], h, whole: true })),
  ...PALMS.map(([x, z, h, bend]) => ({ box: [x + bend - 2, x + bend + 2, z - 2, z + 2], h: h + 0.6, whole: true })),
  ...OUTSIDE.trees.map(({ x, z, h, bend }) => ({ box: [x + bend - 2, x + bend + 2, z - 2, z + 2], h: h + 0.6, whole: true })),
  ...OUTSIDE.lamps.map(({ x, z }) => ({ box: [x - 0.3, x + 0.3, z - 0.5, z + 0.9], h: 4.4, whole: true })),
  { box: [-60, 60, POLES.z - 0.8, POLES.z + 0.8], h: POLES.h + 0.4, whole: true },
];

/** Would a box, seen from (cx, cz) and as high as shadow scale k says, cover part of the rectangle R? */
function covers(cx, cz, [x0, x1, z0, z1], k, R) {
  const X0 = Math.min(x0, cx + (x0 - cx) * k), X1 = Math.max(x1, cx + (x1 - cx) * k), Z0 = Math.min(z0, cz + (z0 - cz) * k), Z1 = Math.max(z1, cz + (z1 - cz) * k);
  if (X1 <= R[0] || X0 >= R[1] || Z1 <= R[2] || Z0 >= R[3]) return false;
  if (cx > x0 && cx < x1 && cz > z0 && cz < z1) return true;
  for (let i = 0; i < 4; i++) { // a line from the camera past a corner with the whole box on one side and the café on the other?
    const dx = (i & 1 ? x1 : x0) - cx, dz = (i & 2 ? z1 : z0) - cz;
    let lo = 0, hi = 0, Lo = Infinity, Hi = -Infinity;
    for (let j = 0; j < 4; j++) {
      const a = dx * ((j & 2 ? z1 : z0) - cz) - dz * ((j & 1 ? x1 : x0) - cx), b = dx * (R[j & 2 ? 3 : 2] - cz) - dz * (R[j & 1 ? 1 : 0] - cx);
      lo = Math.min(lo, a); hi = Math.max(hi, a); Lo = Math.min(Lo, b); Hi = Math.max(Hi, b);
    }
    if ((lo >= -1e-6 && Hi <= 1e-6) || (hi <= 1e-6 && Lo >= -1e-6)) return false;
  }
  return true;
}
/**
 * How much of its height (0…1) a thing may keep so that it doesn't hide the café from a camera at { x, y, z }.
 * Houses get lower, trees are either there or not.
 */
export function roomFor(thing, cam, R = CAFE) {
  const [x0, x1, z0, z1] = thing.box, close = Math.hypot(Math.max(x0 - cam.x, 0, cam.x - x1), Math.max(z0 - cam.z, 0, cam.z - z1)) < 7; // right in front of the lens: must stay below it
  const ok = (h) => (!close || h < cam.y - 2) && !covers(cam.x, cam.z, thing.box, cam.y > h + 0.05 ? cam.y / (cam.y - h) : 1e4, R);
  if (ok(thing.h)) return 1;
  if (thing.whole) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (ok(thing.h * m)) lo = m; else hi = m; }
  return Math.max(0.03, lo);
}
