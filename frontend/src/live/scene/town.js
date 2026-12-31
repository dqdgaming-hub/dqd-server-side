/**
 * Draws the neighbourhood of ../town.js: ground and roads, houses with shops, trees, lamps, wires, parked cars, traffic.
 * The ground comes with the first picture; everything that stands on it a moment later — it rises out of the ground.
 *
 * Seen from above, whatever stands between you and the café sinks until it is no longer in the way (town.js, roomFor).
 */
import * as THREE from "three";
import { FLOOR } from "../layout.js";
import { CROSSING, groundY, high, HOUSES, LAMPS, PALMS, PARKED, POLES, ROAD, roomFor, slotOf, storey, THINGS, TREES } from "../town.js";
import { OUTSIDE } from "../walk/plan.js";
import { SHOP } from "./shops.js";
import { KIND, SHIFT } from "./townShader.js";
import { auto, car, FOOT, scooter, VEHICLES } from "./vehicles.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const T = (c) => ["town", c], rand = (seed) => { let s = seed * 7919 + 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** Everything fn adds looks like this kind of surface. */
const as = (b, kind, fn) => { const was = b.shift; b.shift = kind * SHIFT; fn(); b.shift = was; };
/** Out here faces stay in one piece; what fn adds can sink together. */
const slot = (b, no, fn) => { const was = [b.no, b.step]; b.no = no; b.step = 99; fn(); [b.no, b.step] = was; };

/* ── ground and roads ── */
export function ground(b) {
  slot(b, 0, () => {
    const F = ROAD.far, [m0, m1] = ROAD.main, [s0, s1] = ROAD.side, [l0, l1] = ROAD.lane, K = 0.2, own = [OUTSIDE.x0 - 2, OUTSIDE.x1 + 2, D + 0.14], w = W + 0.3, d = D + 0.3;
    const flat = (kind, colour, x0, x1, z0, z1) => as(b, kind, () => b.piece(T(colour), [x0, -0.012, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], [0, 0, 1, 1]));
    const soil = "#8d7a60", slabs = "#a89f92", yard = "#8b867d", left = s0 - K, right = s1 + K;
    flat(KIND.paving, slabs, own[1], F, 5, m0 - K); flat(KIND.land, soil, own[1], F, l1 + K, 5); flat(KIND.paving, yard, w, own[1], -d - 1, own[2]); flat(KIND.land, soil, w, own[1], l1 + K, -d - 1); // right of the café, behind it, the strip on its left
    flat(KIND.land, soil, -w, w, l1 + K, -d); flat(KIND.paving, yard, right, -w, -7, own[2]); flat(KIND.land, soil, right, -w, l1 + K, -7);
    flat(KIND.paving, slabs, -F, left, 5, m0 - K); flat(KIND.land, soil, -F, left, l1 + K, 5);
    for (const [x0, x1] of [[-F, left], [right, F]]) { flat(KIND.land, soil, x0, x1, -F, l0 - K); flat(KIND.paving, slabs, x0, x1, m1 + K, 21.4); flat(KIND.land, soil, x0, x1, 21.4, F); }
    // roads: u runs along them, v = 0 is the middle
    const alongX = (kind, x0, x1, z0, z1) => as(b, kind, () => b.piece(T("#ffffff"), [x0, ROAD.y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], [x0, (z1 - z0) / 2, x1, (z0 - z1) / 2]));
    const alongZ = (kind, x0, x1, z0, z1) => as(b, kind, () => b.piece(T("#ffffff"), [x1, ROAD.y, z1], [0, 0, z0 - z1], [x0 - x1, 0, 0], [z1, (x1 - x0) / 2, z0, (x0 - x1) / 2]));
    alongX(KIND.road, -F, s0, m0, m1); alongX(KIND.road, s1, F, m0, m1); alongX(KIND.bare, s0, s1, m0, m1);
    alongZ(KIND.road, s0, s1, m1, F); alongZ(KIND.road, s0, s1, l1, m0); alongZ(KIND.road, s0, s1, -F, l0); alongX(KIND.bare, -F, s0, l0, l1); alongX(KIND.bare, s0, F, l0, l1);
    as(b, KIND.zebra, () => { const y = ROAD.y + 0.006, [x0, x1] = CROSSING; b.piece(T("#ffffff"), [x1, y, m1 - 0.3], [0, 0, m0 - m1 + 0.6], [x0 - x1, 0, 0], [m1, 0, m0, 1]); for (const z of [10.6, 20.6]) b.piece(T("#ffffff"), [s0 + 0.35, y, z], [s1 - s0 - 0.7, 0, 0], [0, 0, -1.9], [0, 0, s1 - s0 - 0.7, 1]); });
    // kerbs: black and white along the two bigger roads
    const kerbX = (x0, x1, z, face) => { b.piece(T("#b7b2a6"), [x0, 0.004, face > 0 ? z : z + K], [x1 - x0, 0, 0], [0, 0, -K], [x0, 0, x1, K]); b.piece(T("#b7b2a6"), [face > 0 ? x0 : x1, ROAD.y - 0.01, z], [face * (x1 - x0), 0, 0], [0, 0.014 - ROAD.y, 0], face > 0 ? [x0, 0, x1, 1] : [x1, 0, x0, 1]); };
    const kerbZ = (z0, z1, x, face) => { b.piece(T("#b7b2a6"), [face > 0 ? x : x + K, 0.004, z1], [0, 0, z0 - z1], [-K, 0, 0], [z1, 0, z0, K]); b.piece(T("#b7b2a6"), [x, ROAD.y - 0.01, face > 0 ? z1 : z0], [0, 0, face * (z0 - z1)], [0, 0.014 - ROAD.y, 0], face > 0 ? [z1, 0, z0, 1] : [z0, 0, z1, 1]); };
    as(b, KIND.kerb, () => { for (const [x0, x1] of [[-F, s0], [s1, F]]) { kerbX(x0, x1, m0, 1); kerbX(x0, x1, m1, -1); } for (const [z0, z1] of [[-F, l0], [l1, m0], [m1, F]]) { kerbZ(z0, z1, s0, 1); kerbZ(z0, z1, s1, -1); } });
    as(b, KIND.trim, () => { for (const [x0, x1] of [[-F, s0], [s1, F]]) { kerbX(x0, x1, l0, 1); kerbX(x0, x1, l1, -1); } });
  });
}

/* ── houses ── */
const LEDGE = T("#d3ccbd"), CONCRETE = T("#98938a"), DARK = T("#17191c"), WHITE = T("#dfe2e2"), STEEL = T("#8f979d"), CLAY = "#a5512f";
/** The four sides of a house: length, left corner seen from outside, direction. */
const sides = ({ x0, x1, z0, z1 }) => ({ south: [x1 - x0, x0, z1, 1, 0], north: [x1 - x0, x1, z0, -1, 0], east: [z1 - z0, x1, z1, 0, -1], west: [z1 - z0, x0, z0, 0, 1] });
/** Run fn at a side of the house: there x runs along the wall, z points out of it, both starting at its left corner. */
const atSide = (b, [, x, z, dx, dz], fn) => b.at(x, 0, z, Math.atan2(-dz, dx), fn);

function houseOf(b, h, no, hq) {
  const { x0, x1, z0, z1, floors, tone, kind, bay, near } = h, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = high(h), wall = T(tone), r = rand(no), up = storey(1), rise = storey(2) - up;
  for (const [name, side] of Object.entries(sides(h))) atSide(b, side, () => {
    const len = side[0], n = Math.max(1, Math.round(len / bay)), shops = h[name];
    if (shops) shopRow(b, shops, len, wall, near, r); else as(b, kind === 3 ? KIND.cottage : KIND.windows, () => b.piece(wall, [0, 0, 0], [len, 0, 0], [0, up, 0], [0, 0, n, 1], n, 1));
    if (floors > 1) as(b, KIND.windows + kind, () => b.piece(wall, [0, up, 0], [len, 0, 0], [0, rise * (floors - 1), 0], [0, 1, n, floors], n, floors - 1));
    b.piece(LEDGE, [0, H - 0.15, 0], [len, 0, 0], [0, 0.15, 0], [0, 0, len, 0.15], 2, 1);
    if (kind === 1 && (name === "south" || name === "north")) for (let f = 1; f < floors; f++) { // balconies along the street
      const y = storey(f), a = 0.5, l = len - 1; b.box(LEDGE, l, 0.12, 1.15, len / 2, y - 0.02, 0.57);
      as(b, KIND.rail, () => { b.piece(T("#4c5358"), [a, y + 0.04, 1.12], [l, 0, 0], [0, 1, 0], [0, 0, l, 1], 3, 1); b.piece(T("#4c5358"), [a, y + 0.04, 0], [0, 0, 1.12], [0, 1, 0], [0, 0, 1.12, 1]); b.piece(T("#4c5358"), [a + l, y + 0.04, 1.12], [0, 0, -1.12], [0, 1, 0], [0, 0, 1.12, 1]); });
    }
    if (near || hq) for (let k = 0; k < (near ? (hq ? 3 : 2) : 1); k++) if (floors > 1) { // air conditioners between the windows
      const y = storey(1 + Math.floor(r() * (floors - 1))) + 0.42, x = (Math.floor(r() * (n - 1)) + 1) * (len / n); b.box(WHITE, 0.72, 0.5, 0.28, x, y, 0.18, 0, 0, 0, "b"); b.piece(T("#50565a"), [x - 0.3, y - 0.18, 0.325], [0.36, 0, 0], [0, 0.36, 0], [0, 0, 1, 1]);
    }
    if (near || hq) b.box(T("#77716a"), 0.09, H, 0.09, 0.3, H / 2, 0.06, 0, 0, 0, "bud"); // rain pipe
  });
  for (let f = 1; f < floors; f++) b.box(LEDGE, w + 1, 0.1, d + 1, cx, storey(f) - 0.06, cz);
  if (h.roof === "tile") return tiled(b, x0, x1, z0, z1, H, no);
  // flat roof: parapet, stairs, water tanks and what people keep up there
  as(b, KIND.roof, () => b.piece(T("#a8a297"), [x0, H, z1], [w, 0, 0], [0, 0, -d], [0, 0, w, d], 2, 2));
  for (const [l, x, z, ry] of [[w + 0.3, cx, z1 + 0.07, 0], [w + 0.3, cx, z0 - 0.07, 0], [d, x0 - 0.07, cz, PI / 2], [d, x1 + 0.07, cz, PI / 2]]) b.box(wall, l, 0.82, 0.16, x, H + 0.41, z, 0, ry, 0, "d");
  const sx = x0 + 2 + r() * 1.2, sz = cz + (r() - 0.5) * (d - 5); b.box(wall, 3, 2.35, 3.2, sx, H + 1.17, sz, 0, 0, 0, "d"); b.box(LEDGE, 3.5, 0.12, 3.7, sx, H + 2.4, sz); b.piece(T("#5a4632"), [sx + 1.51, H, sz + 0.45], [0, 0, -0.9], [0, 1.95, 0], [0, 0, 1, 1]);
  const tanks = 1 + Math.floor(r() * 2.6); for (let i = 0; i < tanks; i++) { const x = sx - 0.75 + i * 1.5, z = sz + (i > 1 ? 2.7 : 0), y = i > 1 ? H : H + 2.46, c = r() < 0.25 ? T("#2f62a3") : T("#1c1e21"); b.turn(c, [[0.62, 0, 1], [0.6, 1.02, 1], [0.34, 1.22, 1], [0, 1.3]], hq ? 12 : 7, i > 1 ? sx - 0.6 : x, y, z); }
  const px = cx + w * 0.2, pz = cz + (r() - 0.5) * (d - 6), what = r();
  if (what < 0.45) for (let i = 0; i < 3; i++) { b.at(px + i * 1.25 - 1, H + 0.55, pz, 0, () => { b.box(T("#1c3556"), 1.1, 0.05, 1.9, 0, 0, 0, 0.42); b.box(STEEL, 1.14, 0.03, 1.94, 0, -0.035, 0, 0.42); }); } // solar panels
  else if (what < 0.8) { // washing on the line
    for (const s of [-1, 1]) b.box(STEEL, 0.05, 1.8, 0.05, px + s * 2, H + 0.9, pz); b.box(STEEL, 4, 0.015, 0.015, px, H + 1.72, pz);
    const tones = ["#d9d3c2", "#c2414b", "#3b7fb5", "#e0a63a", "#5d8f5a", "#8d5aa0", "#f0efe9"]; for (let i = 0; i < 5; i++) { const l = 0.4 + r() * 0.35, y = 0.55 + r() * 0.7; for (const s of [1, -1]) b.piece(T(tones[(i + no) % 7]), [px - 1.7 + i * 0.75 + (s < 0 ? l : 0), H + 1.7 - y, pz], [s * l, 0, 0], [0, y, 0], [0, 0, 1, 1]); }
  }
  b.box(STEEL, 0.03, 2.4, 0.03, x1 - 0.8, H + 1.2, z0 + 0.8); for (const y of [1.6, 1.9, 2.2]) b.box(STEEL, 0.9 - y * 0.2, 0.02, 0.02, x1 - 0.8, H + y, z0 + 0.8);
}
/** Hipped roof of clay tiles with a wide overhang. */
function tiled(b, x0, x1, z0, z1, H, no) {
  const o = 0.75, X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, w = X1 - X0, d = Z1 - Z0, half = Math.min(w, d) / 2, top = H + half * 0.52, slope = Math.hypot(half, top - H), clay = T([CLAY, "#98492c", "#ad5c38"][no % 3]), flat = w >= d;
  const [a, z] = flat ? [[X0 + half, (Z0 + Z1) / 2], [X1 - half, (Z0 + Z1) / 2]] : [[(X0 + X1) / 2, Z0 + half], [(X0 + X1) / 2, Z1 - half]], A = [a[0], top, a[1]], Z = [z[0], top, z[1]], c = [[X0, H, Z1], [X1, H, Z1], [X1, H, Z0], [X0, H, Z0]];
  const face = (p, q, ...tops) => { const l = Math.hypot(q[0] - p[0], q[2] - p[2]), ux = (q[0] - p[0]) / l, uz = (q[2] - p[2]) / l, uv = (v, k) => [...v, (v[0] - p[0]) * ux + (v[2] - p[2]) * uz, k]; b.poly(clay, [uv(p, 0), uv(q, 0), ...tops.map((v) => uv(v, slope))]); };
  as(b, KIND.tiles, () => { if (flat) { face(c[0], c[1], Z, A); face(c[1], c[2], Z); face(c[2], c[3], A, Z); face(c[3], c[0], A); } else { face(c[0], c[1], Z); face(c[1], c[2], A, Z); face(c[2], c[3], A); face(c[3], c[0], Z, A); } });
  b.box(T("#5b4231"), w, 0.12, d, (X0 + X1) / 2, H - 0.05, (Z0 + Z1) / 2, 0, 0, 0, "u"); // eaves
  const ridge = T("#8a4227"); b.rod(ridge, A, Z, 0.1, 5); for (const [p, q] of flat ? [[c[0], A], [c[3], A], [c[1], Z], [c[2], Z]] : [[c[0], Z], [c[1], Z], [c[2], A], [c[3], A]]) b.rod(ridge, p, q, 0.08, 4);
}
/** Shops on the ground floor: fronts from the sheet, pillars, a step, a slab above, here and there a tarpaulin. */
function shopRow(b, names, len, wall, near, r) {
  const u = len / names.length, up = storey(1);
  names.forEach((name, i) => {
    const n = SHOP[name], x = i * u; as(b, KIND.shop, () => b.piece(wall, [x, 0, 0], [u, 0, 0], [0, up, 0], [n + 0.002, 0, n + 0.998, 1], 3, 2));
    if (near && r() < 0.5) { const c = ["#2f6ba6", "#3c8457", "#b4482f", "#c9992e"][Math.floor(r() * 4)]; b.poly(T(c), [[x + 0.3, 2.25, 1.55], [x + u - 0.3, 2.25, 1.55], [x + u - 0.3, 2.62, 0.1], [x + 0.3, 2.62, 0.1]].map((p) => [...p, 0, 0])); b.poly(T(c), [[x + u - 0.3, 2.24, 1.55], [x + 0.3, 2.24, 1.55], [x + 0.3, 2.61, 0.1], [x + u - 0.3, 2.61, 0.1]].map((p) => [...p, 0, 0])); for (const q of [x + 0.34, x + u - 0.34]) b.box(STEEL, 0.035, 2.25, 0.035, q, 1.12, 1.5); }
    if (name === "fruit") for (let k = 0; k < 4; k++) { b.box(T("#8a6238"), 0.62, 0.5, 0.5, x + 0.7 + k * 0.74, 0.25, 0.75, 0.12); b.box(T(["#d9691c", "#b7252a", "#6fa33a", "#e2b52c"][k]), 0.54, 0.1, 0.42, x + 0.7 + k * 0.74, 0.53, 0.78, 0.12); }
    if (name === "tea") for (const q of [0.8, 2.6]) { b.box(T("#7a5a38"), 1.3, 0.06, 0.32, x + q, 0.46, 1.1); for (const s of [-0.5, 0.5]) b.box(T("#5b4329"), 0.06, 0.45, 0.28, x + q + s, 0.22, 1.1); }
  });
  for (let i = 0; i <= names.length; i++) b.box(wall, 0.3, up, 0.1, clamp(i * u, 0.12, len - 0.12), up / 2, 0.02, 0, 0, 0, "bud");
  b.box(CONCRETE, len, 0.15, 0.55, len / 2, 0.07, 0.27, 0, 0, 0, "bd"); b.box(LEDGE, len + 0.5, 0.12, 1.25, len / 2, up + 0.02, 0.6, 0, 0, 0, "b");
}

/* ── trees, lamps, wires ── */
/** A broad crown of a few round clumps: cards of painted leaves around a dark middle, each clump lit as one shape. */
function tree(b, x, z, h, r, seed, n) {
  const q = rand(seed), cy = h - r * 0.74, bark = T("#5f4e3d"), a = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), turn = q() * 6;
  const clumps = [[0, 0.2, 0, 0.72], ...[0, 1, 2, 3].map((i) => { const k = turn + i * 1.57 + q() * 0.7, far = 0.46 + q() * 0.16; return [Math.cos(k) * far, (q() - 0.6) * 0.42, Math.sin(k) * far, 0.44 + q() * 0.13]; })];
  b.pipe(bark, [[x, -0.1, z], [x + 0.15, h * 0.24, z + 0.05], [x - 0.05, cy, z]], 0.17, 6, 4); for (const c of clumps.slice(1)) b.rod(bark, [x + 0.08, h * 0.3, z], [x + c[0] * r * 0.9, cy + c[1] * r * 0.5, z + c[2] * r * 0.9], 0.075, 4, 0.03);
  clumps.forEach(([ox, oy, oz, size], j) => {
    const g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = [], R = r * size, X = x + ox * r, Y = cy + oy * r, Z = z + oz * r, many = Math.round(n * (j ? 0.17 : 0.32));
    if (!j || n > 40) b.ball(T("#33451d"), R * (j ? 0.5 : 0.62), X, Y, Z, 7, 1, 0.78, 1);
    for (let i = 0; i < many; i++) {
      const y = 1 - (2 * (i + 0.5)) / many, k = i * 2.39996 + q() * 2, w = Math.sqrt(1 - y * y), far = 0.72 + 0.26 * q(), card = R * (0.56 + 0.2 * q()), o = P.length / 3;
      a.set(Math.cos(k) * w, y, Math.sin(k) * w); v.copy(a).add(t.set(q() - 0.5, q() * 0.7, q() - 0.5)).normalize(); t.set(q() - 0.5, q() - 0.5, q() - 0.5).cross(v).normalize(); u.crossVectors(v, t);
      for (const [c, e] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const px = a.x * R * far + (t.x * c + u.x * e) * card, py = a.y * R * 0.82 * far + (t.y * c + u.y * e) * card * 0.9, pz = a.z * R * far + (t.z * c + u.z * e) * card, nx = px / R + ox * 0.9, ny = (py / R) * 1.25 + oy * 0.9 + 0.1, nz = pz / R + oz * 0.9, l = Math.hypot(nx, ny, nz) || 1;
        P.push(X + px, Y + py, Z + pz); N.push(nx / l, ny / l, nz / l); U.push(c < 0 ? 0.5 : 1, e < 0 ? 0.5 : 1);
      }
      I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    b.geom(["frond#sink", [["#ffffff", "#d9d6bf", "#e8e2c8"], ["#e6e0b4", "#cfc99a", "#f4eecb"], ["#c9d0ad", "#e0dfc6", "#b9bd97"]][seed % 3][j % 3]], g);
  });
}
/** @param fine 0 = far away, 1 = close by on a phone, 2 = close by on a PC */
function palm(b, x, z, h, bend, seed, fine = 0) {
  const r = rand(seed), top = [x + bend, h, z + bend * 0.3], bark = T("#7d6f5f"), many = 12 + fine * 2, n = fine > 1 ? 6 : 4;
  b.pipe(bark, [[x, -0.05, z], [x + bend * 0.1, h * 0.3, z], [x + bend * 0.42, h * 0.65, z + bend * 0.1], top], 0.13, [5, 6, 8][fine], [6, 8, 12][fine]); if (fine) b.turn(bark, [[0.25, 0, 1], [0.15, 0.4]], 8, x, -0.05, z);
  if (fine > 1) for (let i = 1; i < 14; i++) { const k = i / 14, q = k < 0.3 ? bend * 0.33 * k : bend * k ** 2; b.turn(T("#5f5346"), [[0.138, -0.012, 1], [0.138, 0.012, 1]], 8, x + q, h * k, z + (k > 0.5 ? bend * 0.3 * (k - 0.5) * 2 * k : 0)); }
  for (let i = 0; i < many; i++) {
    const a = i * 2.4 + r(), up = 0.75 - (i / many) * 1.25, len = 2.3 + r() * 0.7, ca = Math.cos(a), sa = Math.sin(a), g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, out = len * t * (1 - 0.18 * t), y = up * len * 0.55 * t - 1.75 * t * t * (1.1 - up * 0.35), w = 0.34 * Math.sin(Math.min(1, t * 0.86 + 0.14) * PI) ** 0.6;
      for (const s of [-1, 0, 1]) { P.push(top[0] + ca * out - sa * s * w, top[1] + y - Math.abs(s) * w * 0.55, top[2] + sa * out + ca * s * w); N.push(-sa * s * 0.5, 0.9, ca * s * 0.5); U.push(t * 0.5, 0.5 + s * 0.5); }
      if (k) for (const s of [0, 1]) { const q = k * 3 + s; I.push(q - 3, q - 2, q, q - 2, q + 1, q); }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    b.geom(["frond#sink", i % 3 ? "#ffffff" : "#c9d8a4"], g);
  }
  for (let i = 0; i < fine * 3; i++) b.ball(T(i % 3 ? "#8a7a35" : "#5f7a34"), 0.115, top[0] + Math.cos(i * 1.9) * 0.2, h - 0.24 - (i % 2) * 0.12, top[2] + Math.sin(i * 1.9) * 0.2, 7, 1, 1.15, 1);
}
/** Street lamp; `arm`: 1 / −1 = reaches towards +z / −z, 0 = towards −x. */
function lamp(b, x, z, arm, seg) {
  const pole = T("#545c62"), g = [0.004, 0.01, 0.496, 0.99];
  b.at(x, 0, z, arm ? (arm > 0 ? 0 : PI) : -PI / 2, () => {
    b.turn(pole, [[0.12, 0, 1], [0.1, 0.36, 1], [0.065, 0.4, 1], [0.042, 4.15, 1]], seg); b.rod(pole, [0, 4.12, 0], [0, 4.2, 0.5], 0.03, 4); b.box(pole, 0.2, 0.06, 0.5, 0, 4.17, 0.6);
    as(b, KIND.lamp, () => b.piece(T("#ffdca6"), [-0.08, 4.135, 0.4], [0.16, 0, 0], [0, 0, 0.4], [0, 0, 1, 1]));
    for (const [ry, rx] of [[0, 0], [PI / 2, 0], [0, -PI / 2]]) b.decal("haloNight#sink", 3, 3, g, 0, 4.09, 0.58, ry, rx, 0, "#b9854a");
  });
}
function wires(b, hq) {
  const { z, h, x } = POLES, post = T("#8d8a83"), cable = T("#1b1c1e");
  for (const p of x) { b.turn(post, [[0.16, -0.1, 1], [0.1, h, 1], [0, h]], 7, p, 0, z); b.box(T("#6d6a64"), 0.09, 0.09, 1.5, p, h - 0.4, z); for (const q of [-0.62, 0, 0.62]) b.box(T("#cfc9bb"), 0.06, 0.14, 0.06, p, h - 0.28, z + q); }
  for (let i = 1; i < x.length; i++) for (const [dz, y, r] of [[-0.62, h - 0.2, 0.013], [0, h - 0.2, 0.013], [0.62, h - 0.2, 0.013], [0.1, h - 1.5, 0.026]]) b.pipe(cable, [[x[i - 1], y, z + dz], [(x[i - 1] + x[i]) / 2, y - 0.75, z + dz], [x[i], y, z + dz]], r, 3, hq ? 10 : 6);
  for (const [i, to] of [[3, [-6, 6.1, 21.3]], [3, [1.8, 6.1, 21.3]], [4, [14.8, 6, 21.3]], [4, [8, 6, 21.3]], [5, [24, 6.4, 21.3]]]) b.pipe(cable, [[x[i], h - 1.4, z], [(x[i] + to[0]) / 2, h - 1.95, (z + to[2]) / 2], to], 0.013, 3, 6); // to the houses
}

/** Everything that stands on the ground, one step after the other so that a phone can take a breath in between. */
export function buildings(hq) {
  const out = [];
  HOUSES.forEach((h, i) => out.push((b) => slot(b, slotOf("house", i), () => houseOf(b, h, i + 1, hq))));
  TREES.forEach(([x, z, h, r], i) => out.push((b) => slot(b, slotOf("tree", i), () => tree(b, x, z, h, r, i + 3, hq ? 54 : 34))));
  PALMS.forEach(([x, z, h, bend], i) => out.push((b) => slot(b, slotOf("palm", i), () => palm(b, x, z, h, bend, i + 50))));
  OUTSIDE.trees.forEach((t, i) => out.push((b) => slot(b, slotOf("own", i), () => palm(b, t.x, t.z, t.h, t.bend, i + 31, hq ? 2 : 1))));
  out.push((b) => { OUTSIDE.lamps.forEach((l, i) => slot(b, slotOf("lamp", i), () => lamp(b, l.x, l.z, -1, 8))); slot(b, 0, () => LAMPS.forEach((l) => lamp(b, ...l, hq ? 7 : 5))); slot(b, slotOf("wires"), () => wires(b, hq)); });
  const parked = PARKED.filter(([kind, x]) => hq || (Math.abs(x) < 28 && (kind !== "scooter" || Math.abs(x) < 10))); // fewer on phones
  for (let i = 0; i < parked.length; i += 5) out.push((b) => slot(b, 0, () => { b.parked = true; parked.slice(i, i + 5).forEach(([kind, x, z, turn, colour], k) => b.at(x, groundY(x, z), z, turn, () => VEHICLES[kind](b, kind === "auto" ? false : colour, kind === "car" && (i + k) % 3 === 0))); b.parked = false; }));
  return out;
}

/* ── traffic on the main road (India drives on the left) ── */
const LANES = [{ z: 13.15, dir: 1 }, { z: 16.35, dir: -1 }], LAMP = { car: [0.58, 0.67], auto: [0.3, 0.78], scooter: [0, 0.87] }; // headlights: how far from the middle, how high
/** Seconds between two cars in a lane. */
const gapAt = (hour) => (hour > 7 && hour < 21 ? [2.5, 7] : hour >= 21 && hour < 23.4 ? [5, 14] : [16, 40]);
/** @param make (fn(builder)) → mesh with the street's material */
function traffic(make, mats, few) {
  const group = new THREE.Group(), cars = [["auto", (b) => auto(b, true), 6.4], ["car", (b) => car(b, "#e4e5e2"), 8.4], ["scooter", (b) => scooter(b, "#a32a2c", true), 7.6], ["car", (b) => car(b, "#23486f", true), 8.8], ...(few ? [] : [["auto", (b) => auto(b, true), 6], ["scooter", (b) => scooter(b, "#2b2f35", true), 8.2], ["car", (b) => car(b, "#8f1f24"), 7.8]])];
  const fleet = cars.map(([kind, fn, v]) => { const mesh = make((b) => { b.step = 99; b.no = 0; fn(b); }); mesh.visible = false; mesh.matrixAutoUpdate = true; group.add(mesh); return { mesh, v, half: FOOT[kind], lamp: LAMP[kind], lane: null, x: 0 }; });
  const quad = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), round = quad.clone(), M = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 4; i++) round.attributes.uv.setX(i, round.attributes.uv.getX(i) * 0.492 + 0.004);
  const beam = new THREE.MeshBasicMaterial({ map: mats.halo(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const stand = round.clone().rotateX(PI / 2).rotateY(PI / 2), shade = new THREE.InstancedMesh(quad, mats.extra.shade, fleet.length), light = new THREE.InstancedMesh(round, beam, fleet.length), glare = new THREE.InstancedMesh(stand, new THREE.MeshBasicMaterial({ map: mats.halo(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), fleet.length * 2);
  for (const m of [shade, light, glare]) { m.frustumCulled = false; m.renderOrder = m === glare ? 2 : 1; group.add(m); }
  const wait = LANES.map((_, i) => 0.6 + i * 1.7);
  return {
    group,
    tick(dt, hour, dark, far, t) {
      LANES.forEach((lane, i) => {
        if ((wait[i] -= dt) > 0) return;
        const free = fleet.filter((c) => !c.lane), [a, b] = gapAt(hour); wait[i] = a + Math.random() * (b - a);
        if (!free.length) return;
        const c = free[Math.floor(Math.random() * free.length)]; c.lane = lane; c.x = -far; c.now = c.v * (0.9 + Math.random() * 0.25); c.mesh.visible = true; c.mesh.rotation.y = lane.dir > 0 ? -PI / 2 : PI / 2;
      });
      fleet.forEach((c, i) => {
        if (c.lane) {
          let v = c.now; for (const o of fleet) if (o !== c && o.lane === c.lane && o.x > c.x && o.x - c.x < 8) v = Math.min(v, o.now * clamp((o.x - c.x - 3.5) / 4, 0, 1)); // keep a distance
          c.x += v * dt; if (c.x > far) { c.lane = null; c.mesh.visible = false; }
        }
        if (!c.lane) { shade.setMatrixAt(i, zero); light.setMatrixAt(i, zero); glare.setMatrixAt(i * 2, zero); glare.setMatrixAt(i * 2 + 1, zero); return; }
        const x = c.x * c.lane.dir, y = ROAD.y; c.mesh.position.set(x, y + 0.005 * Math.sin(t * 29 + i), c.lane.z);
        shade.setMatrixAt(i, M.makeScale(c.half[1] * 2.7, 1, c.half[0] * 3).setPosition(x, y + 0.012, c.lane.z));
        light.setMatrixAt(i, dark > 0.05 ? M.makeScale(9, 1, 4.2).setPosition(x + c.lane.dir * (c.half[1] + 3), y + 0.02, c.lane.z) : zero);
        for (const s of [0, 1]) glare.setMatrixAt(i * 2 + s, dark > 0.05 ? M.makeScale(1, 1.3, 1.3).setPosition(x + c.lane.dir * (c.half[1] + 0.12), y + c.lamp[1], c.lane.z + (s * 2 - 1) * c.lamp[0]) : zero);
      });
      beam.color.setRGB(1.3 * dark, 1.12 * dark, 0.8 * dark); glare.material.color.setRGB(1.1 * dark, 0.98 * dark, 0.74 * dark); for (const m of [shade, light, glare]) m.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const c of fleet) c.mesh.geometry.dispose(); for (const x of [quad, round, stand, beam, glare.material, shade, light, glare]) x.dispose(); },
  };
}

/**
 * Keeps the street alive: things sink when they are in the way, cars drive past.
 * @param make see traffic()
 */
export function makeTown({ mats, make, few, still }) {
  const sink = mats.U.sink.value, n = THINGS.length, stands = new Float32Array(n), want = new Float32Array(n).fill(1), delay = THINGS.map((t) => (t ? Math.hypot((t.box[0] + t.box[1]) / 2, (t.box[2] + t.box[3]) / 2 - 2) * 0.026 : 0));
  const cars = traffic(make, mats, few);
  let age = -1, look = 0;
  const put = () => { for (let i = 1; i < n; i++) sink[i] = (1 - stands[i]) * (THINGS[i].h + 0.4); };
  put();
  return {
    group: cars.group,
    /** Let everything rise (once, when it has been built). */
    grow() { age = 0; },
    /** @param over seen from above @returns whether something is still moving up or down */
    tick(dt, camera, over, { hour, dark, t, snap = false }) {
      if (age < 0) return false;
      age += dt; cars.tick(still ? 0 : dt, hour, dark, over ? 50 : 88, t);
      if ((look -= dt) <= 0 || snap) { look = 0.12; for (let i = 1; i < n; i++) want[i] = over ? roomFor(THINGS[i], camera.position) : 1; }
      let moves = false;
      for (let i = 1; i < n; i++) {
        const grown = snap || still ? 1 : clamp((age - delay[i]) / 0.9, 0, 1), goal = want[i] * (1 - (1 - grown) ** 3), d = goal - stands[i];
        if (Math.abs(d) < 0.0005) { stands[i] = goal; continue; }
        moves = true; stands[i] = snap || grown < 1 ? goal : stands[i] + d * (1 - Math.exp(-dt * 5));
      }
      put();
      return moves;
    },
    dispose() { cars.dispose(); },
  };
}
