/**
 * Which surfaces and which parts of the air get their light worked out (metres, from layout.js).
 * The flat surfaces share one picture (the atlas), so walls, floor and ceiling can be drawn together.
 */
import { FLOOR } from "../layout.js";
import { OUTSIDE } from "../walk/plan.js";
import { ambient, blockers, lamps } from "./rig.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, H = FLOOR.wallHeight;
const TX = -2.6, TZ = 0.4; // theatre corner

/**
 * Flat surfaces with a light map: origin, two edges, the side that is lit.  `res` = points per metre, `back` = how much
 * red, green and blue light the surface throws back into the room (a little more than its paint, for the second bounce).
 */
export const SURFACES = [
  { name: "floor", o: [-W, 0.002, -D], u: [2 * W, 0, 0], v: [0, 0, 2 * D], n: [0, 1, 0], res: 8, back: [0.4, 0.39, 0.38] },
  { name: "ceiling", o: [-W, H - 0.002, -D], u: [2 * W, 0, 0], v: [0, 0, 2 * D], n: [0, -1, 0], res: 3, back: [0.12, 0.12, 0.13] },
  { name: "back", o: [-W, 0, -D + 0.002], u: [2 * W, 0, 0], v: [0, H, 0], n: [0, 0, 1], res: 6, back: [0.24, 0.29, 0.34] },
  { name: "front", o: [-W, 0, D - 0.002], u: [2 * W, 0, 0], v: [0, H, 0], n: [0, 0, -1], res: 6, back: [0.26, 0.28, 0.3] },
  { name: "left", o: [-W + 0.002, 0, -D], u: [0, 0, 2 * D], v: [0, H, 0], n: [1, 0, 0], res: 6, back: [0.16, 0.22, 0.3] },
  { name: "right", o: [W - 0.002, 0, -D], u: [0, 0, 2 * D], v: [0, H, 0], n: [-1, 0, 0], res: 6, back: [0.15, 0.32, 0.34] },
  { name: "theatreBackIn", o: [-W, 0, TZ + 0.063], u: [W + TX, 0, 0], v: [0, H, 0], n: [0, 0, 1], res: 6, back: [0.24, 0.12, 0.14] },
  { name: "theatreBackOut", o: [-W, 0, TZ - 0.063], u: [W + TX, 0, 0], v: [0, H, 0], n: [0, 0, -1], res: 6, back: [0.16, 0.22, 0.3] },
  { name: "theatreSideIn", o: [TX - 0.053, 0, TZ], u: [0, 0, D - TZ], v: [0, H, 0], n: [-1, 0, 0], res: 6, back: [0.24, 0.12, 0.14] },
  { name: "theatreSideOut", o: [TX + 0.053, 0, TZ], u: [0, 0, D - TZ], v: [0, H, 0], n: [1, 0, 0], res: 6, back: [0.26, 0.28, 0.3] },
  { name: "facade", outside: true, o: [-W - 0.3, 0, D + 0.144], u: [2 * W + 0.6, 0, 0], v: [0, 4.3, 0], n: [0, 0, 1], res: 5, back: [0.2, 0.21, 0.22] },
  { name: "pavement", outside: true, o: [OUTSIDE.x0 - 2, 0.001, D + 0.14], u: [OUTSIDE.x1 - OUTSIDE.x0 + 4, 0, 0], v: [0, 0, OUTSIDE.z1 - D], n: [0, 1, 0], res: 5, back: [0.38, 0.31, 0.27] },
];

/** Probe grids, later ones win where they overlap: the café, the theatre (its own room), the street. */
export const GRIDS = [
  { min: [-W - 0.4, 0, -D - 0.4], max: [W + 0.4, H, D + 0.12], res: [30, 5, 21] },
  { min: [-W, 0, TZ], max: [TX, H, D + 0.05], res: [10, 5, 10] },
  { min: [OUTSIDE.x0 - 18, -0.2, D + 0.12], max: [OUTSIDE.x1 + 18, 7, OUTSIDE.z1 + 14], res: [34, 5, 14], outside: true },
];

export const gridsFor = (scale = 1) => GRIDS.map((g) => ({ ...g, res: g.res.map((n) => Math.max(4, Math.round(n * (scale < 1 ? 0.8 : 1)))) }));

/** Where each surface sits in the shared picture, with a one-point border so neighbours don't bleed into each other. */
export function atlasFor(scale = 1) {
  const list = SURFACES.map((s) => ({ name: s.name, w: Math.max(2, Math.round(Math.hypot(...s.u) * s.res * scale)), h: Math.max(2, Math.round(Math.hypot(...s.v) * s.res * scale)) })).sort((a, b) => b.h - a.h);
  const W0 = Math.max(256 * scale, ...list.map((s) => s.w + 2)), rects = {};
  let x = 0, y = 0, row = 0;
  for (const s of list) {
    if (x + s.w + 2 > W0) { x = 0; y += row; row = 0; }
    rects[s.name] = { x: x + 1, y: y + 1, w: s.w, h: s.h };
    x += s.w + 2; row = Math.max(row, s.h + 2);
  }
  return { w: Math.ceil(W0), h: y + row, scale, rects };
}
/** Copy the finished surfaces into the shared picture, borders included. (Coarser ones are stretched smoothly.) */
export function compose(surfaces, atlas) {
  const data = new Uint8Array(atlas.w * atlas.h * 4);
  for (const [name, r] of Object.entries(atlas.rects)) {
    const s = surfaces[name], kx = s.w / r.w, ky = s.h / r.h;
    for (let j = -1; j <= r.h; j++) for (let i = -1; i <= r.w; i++) {
      const x = Math.min(s.w - 1, Math.max(0, (i + 0.5) * kx - 0.5)), y = Math.min(s.h - 1, Math.max(0, (j + 0.5) * ky - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const a = (y0 * s.w + x0) * 4, right = x0 < s.w - 1 ? 4 : 0, down = y0 < s.h - 1 ? s.w * 4 : 0, b = ((r.y + j) * atlas.w + r.x + i) * 4;
      for (let c = 0; c < 3; c++) data[b + c] = (s.data[a + c] * (1 - fx) + s.data[a + right + c] * fx) * (1 - fy) + (s.data[a + down + c] * (1 - fx) + s.data[a + down + right + c] * fx) * fy + 0.5;
      data[b + 3] = 255;
    }
  }
  return data;
}

/**
 * The whole calculation for one moment: is the café open, what hour is it, which screens are running.
 * `scale` < 1 = coarser, for phones.  `draft` = a very quick first go, so there is something to look at.
 */
export function job(state, scale = 1, draft = false) {
  const amb = ambient(state), pick = (x) => (x.outside ? amb.outside : amb.inside), k = draft ? 0.6 : 1;
  return {
    boxes: blockers(), lamps: lamps(state), surfaces: SURFACES.map((s) => ({ ...s, res: s.res * (draft ? 0.32 : scale) })), quick: draft,
    grids: gridsFor(scale).map((g) => ({ ...g, res: g.res.map((n) => Math.max(4, Math.round(n * k))), amb: pick(g) })),
  };
}
