/**
 * The visitor's own hands, as seen through their eyes: one hand with a bit of sleeve, fingers that bend, and the game
 * controller it can hold.  Pure numbers (no three.js); hands.js turns them into meshes.  Runs in the worker.
 *
 * A right hand, metres: the wrist is the origin, fingers point to −z, the back of the hand is up (+y), the thumb is on
 * the left (−x).  The left hand is its mirror image.
 */
import { bar, egg, melt, sculpt } from "./clay.js";
import { hex } from "./shape.js";

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Thumb and fingers: where they start, which way they point (`dir`) and which way the nail looks (`up`), the length of
 * their three parts and how thick they are at the start, the two joints and the tip. */
const finger = (at, turn, len, r) => ({ at, dir: [-Math.sin(turn), 0, -Math.cos(turn)], up: [0, 1, 0], len, r });
export const FINGERS = [
  (() => { const dir = unit([-0.7, -0.2, -0.69]), n = [-0.42, 0.86, 0.2], k = dot(n, dir); return { at: [-0.018, -0.007, -0.02], dir, up: unit(n.map((v, i) => v - dir[i] * k)), len: [0.044, 0.034, 0.026], r: [0.0142, 0.0113, 0.0102, 0.008] }; })(),
  finger([-0.0305, 0.002, -0.086], 0.25, [0.049, 0.029, 0.023], [0.0103, 0.0094, 0.0086, 0.0074]),
  finger([-0.0095, 0.0045, -0.091], 0.075, [0.053, 0.033, 0.024], [0.0104, 0.0095, 0.0087, 0.0075]),
  finger([0.0115, 0.003, -0.085], -0.11, [0.049, 0.031, 0.024], [0.0099, 0.009, 0.0083, 0.0071]),
  finger([0.031, -0.001, -0.075], -0.31, [0.037, 0.023, 0.021], [0.0088, 0.0079, 0.0073, 0.0062]),
];
/** Bones: 0 forearm, 1 hand, then three for each finger, thumb first. */
export const BONE = (f, part) => 2 + f * 3 + part;
export const along = (f, s) => f.at.map((v, i) => v + f.dir[i] * s);

const WRIST = [[0, 0.001, 0.075], [0, 0.001, 0.0]];
function parts() {
  const palm = [
    bar([-0.013, 0.001, -0.008], FINGERS[1].at, 0.0145, 0.0116), bar([-0.004, 0.0025, -0.008], FINGERS[2].at, 0.015, 0.012),
    bar([0.006, 0.0015, -0.008], FINGERS[3].at, 0.0145, 0.0113), bar([0.014, -0.001, -0.01], FINGERS[4].at, 0.0135, 0.0102),
  ];
  const pads = [egg([-0.024, -0.009, -0.036], [0.0175, 0.0135, 0.03]), egg([0.0225, -0.0085, -0.04], [0.0135, 0.0125, 0.034])], arm = bar(...WRIST, 0.0275, 0.0245);
  const fingers = FINGERS.map((f) => { const P = [0, f.len[0], f.len[0] + f.len[1], f.len[0] + f.len[1] + f.len[2] - f.r[3]].map((s) => along(f, s)); return [0, 1, 2].map((i) => bar(P[i], P[i + 1], f.r[i], f.r[i + 1])); });
  const flat = (g) => (x, y, z) => g(x, y * 1.22, z); // a wrist is wider than it is thick
  return { palm, pads, arm: flat(arm), fingers };
}
const S = parts();
const one = (list, x, y, z, k) => { let d = list[0](x, y, z); for (let i = 1; i < list.length; i++) d = melt(d, list[i](x, y, z), k); return d; };
const palmAt = (x, y, z) => melt(melt(one(S.palm, x, y, z, 0.014), one(S.pads, x, y, z, 0.004), 0.013), S.arm(x, y, z), 0.022);
/** Middle and size of each finger: far from it nobody has to look closer. */
const BALL = FINGERS.map((f) => { const l = f.len[0] + f.len[1] + f.len[2]; return [...along(f, l / 2), l / 2 + f.r[0]]; });
const away = (i, x, y, z) => { const b = BALL[i]; return Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3]; };
function handAt(x, y, z) {
  const p = palmAt(x, y, z);
  let d = p;
  for (let i = 0; i < 5; i++) { // each finger melts into the palm, never into its neighbour
    const k = i ? 0.0085 : 0.016, far = away(i, x, y, z);
    if (far > d + k) continue;
    d = Math.min(d, melt(p, one(S.fingers[i], x, y, z, 0.0035), k));
  }
  return d;
}

/** @param look { skin, top } colours, @param h size of the smallest detail: 0.002, or more on phones */
export function hand(look, h = 0.0026) {
  const m = sculpt(handAt, [-0.108, 0.08, -0.05, 0.04, -0.212, 0.062], h), skinTone = hex(look.skin), palmTone = mix(skinTone, [0.86, 0.52, 0.42], 0.34), red = mix(skinTone, [0.5, 0.16, 0.1], 0.3);
  const n0 = m.position.length / 3, seg = 18, rings = 16, n = n0 + (seg + 1) * (rings + 1), out = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), skinIndex: new Uint8Array(n * 4), skinWeight: new Float32Array(n * 4) };
  out.position.set(m.position); out.normal.set(m.normal);
  for (let i = 0; i < n0; i++) {
    const p = [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]], N = [m.normal[i * 3], m.normal[i * 3 + 1], m.normal[i * 3 + 2]];
    // which finger this point belongs to, and how far along it is
    let best = 0, near = Infinity; for (let f = 0; f < 5; f++) { if (away(f, ...p) > near) continue; const d = one(S.fingers[f], ...p, 0.002); if (d < near) { near = d; best = f; } }
    const f = FINGERS[best], q = p.map((v, k) => v - f.at[k]), s = dot(q, f.dir), up = dot(N, f.up), side = dot(q, cross(f.up, f.dir)), dp = one(S.palm, ...p, 0.01), [l0, l1, l2] = f.len;
    const on = best ? smooth(-0.013, 0.009, s) : smooth(-0.007, 0.007, dp - near) * smooth(-0.012, 0.012, s), j1 = smooth(l0 - 0.0075, l0 + 0.0075, s), j2 = smooth(l0 + l1 - 0.006, l0 + l1 + 0.006, s), arm = smooth(-0.012, 0.014, p[2]);
    const w = [[BONE(best, 0), on * (1 - j1)], [BONE(best, 1), on * j1 * (1 - j2)], [BONE(best, 2), on * j2], [arm > on ? 0 : 1, arm > on ? arm : 1 - on]];
    if (arm > on) w[2] = [1, 1 - arm]; // near the wrist: only hand and forearm
    if (arm > on) { w[0][1] = 0; w[1][1] = 0; }
    let sum = 0; for (const [, v] of w) sum += v; w.forEach(([b, v], k) => { out.skinIndex[i * 4 + k] = b; out.skinWeight[i * 4 + k] = v / (sum || 1); });
    // skin: paler inside, a little red on knuckles and fingertips, fine creases, nails
    const inner = smooth(0.25, -0.35, up), joint = bump(s, 0, 0.007) + bump(s, l0, 0.006) + bump(s, l0 + l1, 0.0045), tip = smooth(l0 + l1 + l2 * 0.45, l0 + l1 + l2, s), fold = Math.max(0, 1 - 2.2 * Math.abs(Math.abs(s - l0) - 0.0012) / 0.0022) + Math.max(0, 1 - 2.2 * Math.abs(Math.abs(s - l0 - l1) - 0.001) / 0.002);
    let c = mix(mix(skinTone, palmTone, inner), red, Math.min(0.75, on * joint * (1 - inner) * 0.6 + tip * inner * 0.45));
    const dark = 1 - 0.3 * on * Math.min(1, fold) * (0.35 + 0.65 * inner) - 0.16 * inner * bump(p[2] + 0.052 - p[0] * 0.5, 0, 0.0016) * (1 - on) - 0.14 * inner * bump(p[2] + 0.075 + p[0] * 0.35, 0, 0.0016) * (1 - on) - 0.1 * (1 - inner) * (1 - on) * Math.max(0, Math.sin(p[0] * 300)) * smooth(-0.03, -0.085, p[2]);
    const from = l0 + l1 + l2 - s, r3 = f.r[3], nail = up > 0.3 ? smooth(0.0009, 0, Math.hypot(Math.max(0, Math.abs(side) - r3 * 0.42), Math.max(0, Math.abs(from - r3 * 1.05) - r3 * 0.45)) - r3 * 0.3) : 0, white = smooth(r3 * 0.5, r3 * 0.34, from);
    c = mix(c.map((v) => v * dark), mix(mix(skinTone, [0.9, 0.5, 0.42], 0.42), [0.9, 0.82, 0.74], white * 0.6), nail * 0.85);
    out.color.set(c, i * 3);
  }
  // the sleeve: a cuff, then cloth with a few folds, back to the elbow
  const cloth = hex(look.top), rib = cloth.map((v) => v * 1.9 + 0.012);
  let o = n0; const face = [];
  for (let r = 0; r <= rings; r++) for (let i = 0; i <= seg; i++) {
    const t = r / rings, a = (i / seg) * Math.PI * 2, cuff = r <= 4, z = cuff ? 0.034 + r * 0.0105 : 0.076 + ((r - 4) / (rings - 4)) ** 1.15 * 0.25, bulge = cuff ? [0, 0.0028, 0.0034, 0.003, 0.0012][r] : 0.0085 * smooth(0, 0.25, t - 4 / rings) + 0.016 * t, crease = cuff ? 0 : 0.0035 * Math.sin(z * 118 + Math.sin(a * 2) * 1.6) * bump(t, 0.42, 0.2) + 0.002 * Math.sin(a * 3 + z * 40);
    const R = 0.0305 + bulge + crease, x = Math.sin(a) * R * 1.05, y = Math.cos(a) * R * 0.92 + 0.001;
    out.position.set([x, y, z], o * 3); out.normal.set(unit([Math.sin(a), Math.cos(a), cuff && r === 0 ? -0.8 : -0.12]), o * 3);
    out.color.set((cuff ? rib : cloth).map((v) => v * (1 - 0.28 * Math.max(0, -Math.sin(z * 118 + Math.sin(a * 2) * 1.6)) * (cuff ? 0 : bump(t, 0.42, 0.24)) - (cuff && i % 2 ? 0.3 : 0))), o * 3); out.skinWeight[o * 4] = 1; o++;
    if (r < rings && i < seg) { const q = n0 + r * (seg + 1) + i, e = q + seg + 1; face.push(q, e, q + 1, q + 1, e, e + 1); }
  }
  out.index = new (n > 65535 ? Uint32Array : Uint16Array)(m.index.length + face.length); out.index.set(m.index); out.index.set(face, m.index.length);
  return out;
}

/* ── the controller: white shell with a black heart, two grips ── */
const shell = [bar([-0.045, 0, 0.004], [0.045, 0, 0.004], 0.0245), bar([-0.04, 0.0, -0.016], [0.04, 0.0, -0.016], 0.021)], grips = [-1, 1].map((s) => bar([s * 0.056, -0.001, 0.0], [s * 0.071, -0.013, 0.064], 0.0245, 0.0158));
/** What is left of a shape below a soft edge. */
const trim = (d, edge, k) => -melt(-d, -edge, k);
export const padShape = (x, y, z) => { // flat on top and below, round at the sides
  const d = melt(one(shell, x, y, z, 0.02), Math.min(grips[0](x, y, z), grips[1](x, y, z)), 0.022);
  return trim(trim(d, y - 0.0165 + 1.8 * x * x, 0.012), -0.0205 - y - smooth(0, 0.05, z) * 0.02, 0.01);
};
/** x to the right, y up out of the buttons, −z away from the player. */
export function controller(h = 0.0024) {
  const m = sculpt(padShape, [-0.1, 0.1, -0.04, 0.03, -0.05, 0.088], h), n = m.position.length / 3, color = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = m.position[i * 3], y = m.position[i * 3 + 1], z = m.position[i * 3 + 2], a = Math.abs(x);
    const heart = smooth(0.0012, -0.0012, a - (0.0255 + smooth(0.0, 0.03, z) * 0.012 + smooth(0.012, 0.034, z) * 0.006)) * smooth(-0.012, -0.004, y) * smooth(0.0012, -0.0012, z - 0.043); // the black part between the grips
    const white = [0.8, 0.82, 0.84], seam = 1 - 0.4 * bump(y, -0.004, 0.0009) * (1 - heart);
    color.set(mix(white, [0.016, 0.017, 0.02], heart).map((v) => v * seam), i * 3);
  }
  return { ...m, color };
}
