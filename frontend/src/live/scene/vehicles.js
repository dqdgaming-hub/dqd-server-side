/**
 * Cars, auto-rickshaws and scooters for the street, light enough to park two dozen of them.  All face −z, stand on y = 0
 * and are drawn with the street's own material (townShader.js).  No real makes, no real number plates.
 */
import { KIND, SHIFT } from "./townShader.js";

const PI = Math.PI, T = (c) => ["town", c], BODY = KIND.body * SHIFT, GLASS = KIND.glass * SHIFT, TRIM = KIND.trim * SHIFT, HEAD = KIND.head * SHIFT, TAIL = KIND.tail * SHIFT;
const dark = T("#17191c"), rubber = T("#0e0f10"), rim = T("#9aa1a7"), glass = T("#10161b"), lens = T("#e9eef0"), redLens = T("#8e1414"), skinTone = T("#7a4f36");
const as = (b, shift, fn) => { const was = b.shift; b.shift = b.parked && (shift === HEAD || shift === TAIL) ? TRIM : shift; fn(); b.shift = was; }; // parked: lights off

/** Wheel on both sides: the dark arch, the tyre, the rim. */
function wheels(b, x, z, r, arch = r * 1.22) {
  const n = b.round > 1 ? 14 : 9; // rounder on a PC
  for (const s of [1, -1]) { if (arch) b.disc(dark, arch, s * x, r * 1.06, z, s, n); b.disc(rubber, r, s * (x + 0.006), r, z, s, n); b.disc(rim, r * 0.62, s * (x + 0.012), r, z, s, n - 3); if (n > 9) b.disc(dark, r * 0.2, s * (x + 0.018), r, z, s, 6); }
}

/** A small hatchback; `long` adds a boot. */
export function car(b, colour, long = false) {
  const paint = T(colour), back = long ? 0.32 : 0;
  // ring: under edge, sill, side, belt line, edge of the roof (or bonnet), middle
  const ring = (w, belt, wt, top, low = 0.24) => [[w * 0.94, low], [w, low + 0.12], [w * 1.012, 0.6], [w * 0.975, belt], [wt, top], [0, top + 0.035]];
  const zs = [-1.95, -1.88, -1.7, -1.02, -0.36, 0.36, 0.46, 1.16, 1.7, 1.9 + back, 1.96 + back];
  const rings = [ring(0.64, 0.6, 0.55, 0.64, 0.34), ring(0.77, 0.73, 0.66, 0.79), ring(0.825, 0.82, 0.71, 0.88), ring(0.845, 0.92, 0.72, 0.98), ring(0.85, 0.94, 0.6, 1.44), ring(0.85, 0.955, 0.61, 1.5), ring(0.85, 0.955, 0.61, 1.5), ring(0.85, 0.97, 0.59, 1.45), ring(0.84, 0.98, 0.68, 1.03), ring(0.79, 0.91, 0.67, long ? 0.96 : 0.95), ring(0.68, 0.7, 0.56, 0.76, 0.36)];
  as(b, 0, () => b.loft(zs, rings, (i, j) => {
    if (j === 0) return [dark, TRIM];
    const cabin = i >= 3 && i <= 7, wind = i === 3 || i === 7;
    if (cabin && j === 3 && i !== 5) return [glass, GLASS];
    if (wind && j === 4) return [glass, GLASS];
    return [paint, BODY];
  }, [[paint, BODY], [paint, BODY]]));
  as(b, TRIM, () => {
    wheels(b, 0.866, -1.24, 0.3); wheels(b, 0.866, 1.2, 0.3);
    b.piece(dark, [0.42, 0.42, -1.96], [-0.84, 0, 0], [0, 0.18, 0.01], [0, 0, 1, 1]); b.piece(T("#e8e8e2"), [0.2, 0.4, -1.98], [-0.4, 0, 0], [0, 0.1, 0], [0, 0, 1, 1]); b.piece(T("#e8e8e2"), [-0.2, 0.52, 1.99 + back], [0.4, 0, 0], [0, 0.1, 0], [0, 0, 1, 1]);
    for (const s of [1, -1]) b.box(paint, 0.14, 0.1, 0.09, s * 0.92, 0.95, -0.72);
  });
  for (const s of [1, -1]) { as(b, HEAD, () => b.box(lens, 0.26, 0.12, 0.1, s * 0.585, 0.67, -1.915, 0, s * -0.4, 0, "bdu")); as(b, TAIL, () => b.box(redLens, 0.13, 0.17, 0.08, s * 0.66, 0.8, 1.915 + back, 0, s * 0.3, 0, "bdu")); }
}

/** A Kerala auto-rickshaw: black body, yellow hood; `driver` when it is on the road. */
export function auto(b, driver = false) {
  const body = T("#15171a"), hood = T("#f2b61c"), seat = T("#3a2b22");
  as(b, 0, () => {
    // lower body: nose, open sides, back seat and engine
    const low = (w, y0, y1, wt = w * 0.96) => [[w * 0.9, y0], [w, y0 + 0.08], [w, (y0 + y1) / 2], [wt, y1], [wt * 0.9, y1 + 0.02], [0, y1 + 0.03]];
    b.loft([-1.26, -1.18, -0.96, -0.84, -0.8, 0.36, 0.44, 1.16, 1.26], [low(0.16, 0.42, 0.62), low(0.27, 0.34, 0.86), low(0.46, 0.3, 0.96), low(0.56, 0.3, 0.94), low(0.6, 0.3, 0.46), low(0.62, 0.3, 0.46), low(0.63, 0.3, 0.94), low(0.63, 0.3, 0.98), low(0.56, 0.4, 0.9)], () => [body, BODY], [[body, BODY], [body, BODY]]);
    // hood: over the driver, round at the back
    const top = (w, y0, y1) => [[w, y0], [w, y0 + (y1 - y0) * 0.5], [w * 0.985, y0 + (y1 - y0) * 0.8], [w * 0.88, y1 - 0.03], [w * 0.55, y1], [0, y1 + 0.015]];
    b.loft([-0.94, -0.9, -0.6, 0.44, 0.45, 1.0, 1.2, 1.27], [top(0.55, 1.6, 1.68), top(0.58, 1.55, 1.71), top(0.61, 1.53, 1.75), top(0.62, 1.52, 1.76), top(0.62, 0.95, 1.76), top(0.62, 0.95, 1.74), top(0.59, 0.95, 1.62), top(0.5, 0.95, 1.4)], () => [hood, BODY], [null, [hood, BODY]]);
  });
  as(b, TRIM, () => {
    b.piece(dark, [0.62, 1.53, -0.92], [-1.24, 0, 0], [0, 0, 2.1], [0, 0, 1, 1]); // lining of the hood, seen from below
    for (const s of [1, -1]) { b.box(body, 0.035, 0.62, 0.035, s * 0.55, 1.24, -0.86, 0.1); b.box(rim, 0.02, 0.045, 1.1, s * 0.625, 0.66, -0.2); }
    wheels(b, 0.635, 0.82, 0.21, 0); for (const s of [1, -1]) b.disc(rubber, 0.2, s * 0.05, 0.2, -1.05, s, 12); b.box(dark, 0.18, 0.16, 0.4, 0, 0.44, -1.06);
    b.box(seat, 1.1, 0.14, 0.5, 0, 0.62, 0.78); b.box(seat, 1.1, 0.5, 0.1, 0, 0.95, 1.04); b.box(dark, 0.5, 0.12, 0.36, 0, 0.6, -0.1); b.box(dark, 0.62, 0.035, 0.035, 0, 0.98, -0.72);
    b.piece(T("#f4d24a"), [-0.2, 0.5, 1.275], [0.4, 0, 0], [0, 0.1, 0], [0, 0, 1, 1]);
    if (driver) { b.soft(T("#a88f5e"), 0.42, 0.52, 0.24, 0.1, 0, 0.96, -0.12, 0.06); b.ball(skinTone, 0.105, 0, 1.36, -0.16, 8, 1, 1.15, 1.05); b.ball(T("#15100d"), 0.112, 0, 1.4, -0.145, 8, 1, 1, 1.05); for (const s of [1, -1]) b.rod(T("#a88f5e"), [s * 0.21, 1.12, -0.14], [s * 0.25, 0.98, -0.68], 0.045, 5); }
  });
  as(b, GLASS, () => b.piece(glass, [0.52, 0.98, -0.93], [-1.04, 0, 0], [0, 0.58, 0.05], [0, 0, 1, 1]));
  for (const s of [1, -1]) { as(b, HEAD, () => b.box(lens, 0.13, 0.13, 0.04, s * 0.3, 0.78, -1.13)); as(b, TAIL, () => b.box(redLens, 0.09, 0.13, 0.03, s * 0.5, 0.76, 1.27)); }
}

/** A scooter on its stand, or with somebody riding it (helmet on). */
export function scooter(b, colour, rider = false) {
  const paint = T(colour);
  b.at(0, 0, 0, 0, () => {
    as(b, 0, () => {
      const r = (w, y0, y1) => [[w * 0.5, y0], [w, y0 + 0.06], [w, (y0 + y1) / 2], [w * 0.92, y1 - 0.03], [w * 0.5, y1], [0, y1 + 0.01]];
      b.loft([-0.62, -0.56, -0.42, -0.36], [r(0.05, 0.42, 0.7), r(0.13, 0.36, 0.86), r(0.21, 0.3, 0.98), r(0.19, 0.3, 0.98)], () => [paint, BODY], [[paint, BODY], [paint, BODY]]); // front shield
      b.loft([-0.38, 0.1, 0.16, 0.7, 0.86], [r(0.17, 0.24, 0.33), r(0.17, 0.24, 0.34), r(0.17, 0.26, 0.7), r(0.18, 0.4, 0.74), r(0.07, 0.56, 0.7)], () => [paint, BODY], [null, [paint, BODY]]); // floor and tail
    });
    as(b, TRIM, () => {
      b.box(dark, 0.27, 0.08, 0.68, 0, 0.77, 0.42); b.box(dark, 0.62, 0.035, 0.05, 0, 1.02, -0.42); b.box(dark, 0.1, 0.12, 0.09, 0, 1.0, -0.45); b.box(rim, 0.04, 0.05, 0.3, 0.12, 0.7, 0.88);
      for (const z of [-0.62, 0.62]) for (const s of [1, -1]) { b.disc(rubber, 0.215, s * 0.05, 0.215, z, s, 12); b.disc(rim, 0.12, s * 0.056, 0.215, z, s, 8); }
      b.box(paint, 0.12, 0.04, 0.34, 0, 0.45, -0.63, -0.15); for (const s of [1, -1]) b.box(rim, 0.015, 0.08, 0.05, s * 0.3, 1.14, -0.4);
      if (rider) {
        const shirt = T("#3f6d8f"), jeans = T("#2b3547");
        b.soft(shirt, 0.4, 0.54, 0.23, 0.1, 0, 1.08, 0.24, -0.1); b.ball(T("#d9dcde"), 0.145, 0, 1.52, 0.17, 9, 1, 1.05, 1.1); as(b, GLASS, () => b.box(glass, 0.17, 0.09, 0.03, 0, 1.52, 0.03));
        for (const s of [1, -1]) { b.rod(shirt, [s * 0.2, 1.24, 0.18], [s * 0.27, 1.05, -0.36], 0.045, 5); b.rod(jeans, [s * 0.1, 0.82, 0.3], [s * 0.15, 0.78, -0.12], 0.075, 6); b.rod(jeans, [s * 0.15, 0.78, -0.12], [s * 0.13, 0.36, -0.14], 0.055, 6); }
      }
    });
    as(b, HEAD, () => b.box(lens, 0.17, 0.11, 0.05, 0, 0.87, -0.575)); as(b, TAIL, () => b.box(redLens, 0.13, 0.05, 0.04, 0, 0.66, 0.86));
  }, 0, rider ? 0 : 0.09);
}

export const VEHICLES = { car, auto, scooter };
/** Half width and half length on the ground. */
export const FOOT = { car: [0.86, 1.95], auto: [0.64, 1.27], scooter: [0.27, 0.86] };
