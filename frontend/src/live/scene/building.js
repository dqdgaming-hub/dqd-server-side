/**
 * The café itself: walls, floors, furniture and everything on it.  Built from layout.js / walk/plan.js, so what you see,
 * what you bump into and where the light falls always agree.  Nothing here moves — see moving.js for what does.
 *
 * Metres; people and furniture face −z before they are turned.
 */
import * as THREE from "three";
import { FIXTURES, FLOOR, STATIONS, ZONES } from "../layout.js";
import { CEILING } from "../light/rig.js";
import { SURFACES } from "../light/job.js";
import { BENCH, CARROM, PS5_BAY, THEATRE } from "../walk/plan.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, H = FLOOR.wallHeight, LOW = FLOOR.lowWall, PI = Math.PI;
const S = Object.fromEntries(SURFACES.map((s) => [s.name, s]));
/** Walls the overview can lower one by one, and 5 = things hanging from the ceiling. */
export const CUT = { front: 0, right: 1, back: 2, left: 3, theatre: 4, ceiling: 5 };
export const FACADE = 4.3;

/* skins: [bucket, colour] */
const black = ["satin", "#15181c"], ink = ["matte", "#1c2025"], dark = ["matte", "#262c32"], panel = ["matte", "#3d454d"], trim = ["satin", "#20262b"], white = ["satin", "#e6e9ec"], paper = ["matte", "#f2efe8"], plastic = ["gloss", "#f1f3f5"];
const metal = ["metal", "#a9b2ba"], steel = ["metal", "#e2e7eb"], brass = ["metal", "#d9ab5c"], gunmetal = ["metal", "#6f7881"];
const oak = ["wood", "#c79a6b"], walnut = ["wood", "#7d5236"], walnutDark = ["wood", "#573722"];
const sofa = ["fabric", "#5d6c88"], cushion = ["fabric", "#7c8dab"], teal = ["fabric", "#2f9aa8"], burgundy = ["fabric", "#b04458"], burgundyDark = ["fabric", "#7d2e3d"], charcoal = ["fabric", "#565e69"], felt = ["fabric", "#1d8a4d"], feltDark = ["fabric", "#166b3b"], navy = ["fabric", "#486084"];
const leather = ["satin", "#23282e"], red = ["satin", "#ae2832"], leaf = ["leaf", "#3f7d3c"], leafDark = ["leaf", "#2d6230"], pot = ["matte", "#a45a38"], soil = ["matte", "#36281d"];
const led = ["glow", "#6fd2ff"], lamp = ["glow", "#ffeccf"], warm = ["glow", "#ffcf8c"], cyanHalo = "#1b86c4", warmHalo = "#a8651f";

/* ── small things used in several places ── */
/** A soft patch of light around something that glows (drawn additively). */
const halo = (b, w, h, x, y, z, ry, color, bucket = "halo", rx = 0) => b.decal(bucket, w, h, [0.004, 0.01, 0.496, 0.99], x, y, z, ry, rx, 0, color);
/** Light spilling out from behind a w × h panel. */
const backlight = (b, w, h, x, y, z, ry, color, bucket = "halo") => b.decal(bucket, w * 2, h * 2, [0.504, 0.01, 0.996, 0.99], x, y, z, ry, 0, 0, color);

function plant(b, x, z, h, seed = 1) {
  b.at(x, 0, z, seed, () => {
    b.turn(["matte", "#d9d5cc"], [[0, 0], [0.13, 0, 1], [0.17, 0.32], [0.18, 0.34, 1], [0.155, 0.34, 1], [0.15, 0.3], [0, 0.3]], 14);
    b.cyl(soil, 0.15, 0.15, 0.01, 12, 0, 0.3, 0);
    const n = Math.round(9 + h * 4);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + seed, lean = 0.25 + 0.75 * ((i * 7) % n) / n, len = h * (0.62 + 0.38 * (((i * 5 + seed) % 7) / 7)), wide = 0.055 + 0.05 * h;
      leafBlade(b, i % 3 ? leaf : leafDark, a, lean, len, wide, 0.3);
    }
  });
}
/** One long bent leaf. */
function leafBlade(b, skin, a, lean, len, wide, y0) {
  const g = new THREE.BufferGeometry(), P = [], N = [], T = [], I = [], n = 5, ca = Math.cos(a), sa = Math.sin(a);
  for (let i = 0; i <= n; i++) {
    const t = i / n, out = lean * len * 0.75 * t * t + 0.03, up = y0 + len * (t - 0.42 * lean * t * t), w = wide * Math.sin(Math.min(1, t * 1.05 + 0.1) * PI) ** 0.8 * (1 - 0.25 * t);
    for (const s of [-1, 0, 1]) { const y = up - Math.abs(s) * w * 0.35; P.push(ca * out - sa * s * w, y, sa * out + ca * s * w); N.push(-ca * lean * t - sa * s * 0.35, 1, -sa * lean * t + ca * s * 0.35); T.push(t, s); }
    if (i) for (const s of [0, 1]) { const q = i * 3 + s; I.push(q - 3, q - 2, q, q - 2, q + 1, q); }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
  b.geom(skin, g);
}
/** Framed poster from the prints sheet, facing +z before turning. */
function framed(b, sheets, name, w, h, x, y, z, ry) {
  b.at(x, y, z, ry, () => { b.box(trim, w + 0.06, h + 0.06, 0.025, 0, 0, 0.0125, 0, 0, 0, "b"); b.decal("prints", w, h, sheets.prints.uv[name], 0, 0, 0.0265); });
}
function pendant(b, x, z, y, r = 0.16, shade = black) {
  b.on(CUT.ceiling, () => b.rod(black, [x, y + 0.2, z], [x, H, z], 0.006, 5));
  b.turn(shade, [[r, 0, 1], [r * 0.92, 0.05], [r * 0.55, 0.14], [0.03, 0.2], [0, 0.205]], 18, x, y, z);
  b.turn(["glow", "#5e4a2e"], [[0, 0.17], [r * 0.5, 0.125], [r * 0.95, 0.002]], 18, x, y, z); // lit inside of the shade
  b.ball(lamp, 0.038, x, y + 0.045, z, 10);
  halo(b, 0.7, 0.7, x, y + 0.02, z, 0, warmHalo); halo(b, 0.7, 0.7, x, y + 0.02, z, PI / 2, warmHalo);
}
function aircon(b, x, y, z, ry) {
  b.at(x, y, z, ry, () => { b.soft(white, 0.92, 0.3, 0.22, 0.05, 0, 0, 0.11); b.box(ink, 0.8, 0.02, 0.05, 0, -0.13, 0.17); b.box(["glow", "#8dffc0"], 0.03, 0.006, 0.004, 0.36, -0.06, 0.222); });
}
/** Ellipse opened at the back (for staff) as a flat shape to extrude. */
function ovalShape(rx, rz, irx, irz, gap = 0.55) {
  const s = new THREE.Shape(), a0 = PI / 2 + gap, a1 = PI / 2 - gap + PI * 2;
  s.moveTo(Math.cos(a0) * rx, Math.sin(a0) * rz); s.absellipse(0, 0, rx, rz, a0, a1, false);
  s.lineTo(Math.cos(a1) * irx, Math.sin(a1) * irz); s.absellipse(0, 0, irx, irz, a1, a0, true); s.closePath();
  return s;
}

/* ── rooms ── */
function shell(b, atlas) {
  const flat = (skin, s, x0, x1, z0, z1) => b.flat(skin, s, atlas, x0 + W, x1 + W, z0 + D, z1 + D), hole = (x0, x1, z0, z1) => [x0 + W, x1 + W, z0 + D, z1 + D];
  const p = ZONES.ps5, t = ZONES.theatre;
  b.wall(["concrete", "#ffffff"], S.floor, atlas, [hole(-W, p.x1, -D, p.z1), hole(-W, t.x1, t.z0, D), hole(-1.8, 2.4, -D, -2.6)]);
  flat(["carpet", "#ffffff"], S.floor, -W, p.x1, -D, p.z1); flat(["velvet", "#ffffff"], S.floor, -W, t.x1, t.z0, D); flat(["tiles", "#ffffff"], S.floor, -1.8, 2.4, -D, -2.6);
  b.wall(["plaster", "#4a5159"], S.ceiling, atlas, [hole(-W, t.x1, t.z0, D)]); flat(["plaster", "#23222e"], S.ceiling, -W, t.x1, t.z0, D);
  // walls, seen from inside; blue behind the consoles, teal behind the pool table, plum in the theatre
  const blue = ["plaster", "#4d6784"], grey = ["plaster", "#8b959e"], plum = ["plaster", "#5a3d4b"];
  b.wall(blue, S.back, atlas, [], [0, W + p.x1, 0, H]); b.wall(grey, S.back, atlas, [], [W + p.x1, 2 * W, 0, H]);
  b.wall(blue, S.left, atlas, [], [0, D + p.z1 + 0.74, 0, H]); b.wall(plum, S.left, atlas, [], [D + 0.4, 2 * D, 0, H]);
  b.wall(["plaster", "#3f7f89"], S.right, atlas); b.wall(["plaster", "#7d8790"], S.front, atlas, [[W - 1.1, W + 1.1, 0, 2.45], [W + 2, W + 7.2, 0.6, 2.5]], [W - 2.6, 2 * W, 0, H]); b.wall(plum, S.front, atlas, [], [0, W - 2.6, 0, H]);
  b.on(CUT.theatre, () => {
    const [d0, d1] = THEATRE.door, door = [d0 + W, d1 + W, 0, 2.15];
    b.wall(plum, S.theatreBackIn, atlas, [door]); b.wall(blue, S.theatreBackOut, atlas, [door]); b.wall(plum, S.theatreSideIn, atlas); b.wall(["plaster", "#7d8790"], S.theatreSideOut, atlas);
    b.box(black, 0.76, 0.2, 0.03, d1 + 0.6, 1.62, t.z0 - 0.08); // status sign (see moving.js)
    for (const x of [d0, d1]) b.box(walnut, 0.06, 2.15, 0.17, x, 1.075, t.z0); b.box(walnut, d1 - d0 + 0.12, 0.07, 0.17, (d0 + d1) / 2, 2.18, t.z0); // door frame
  });
  // skirting along the plaster
  for (const [w, x, z, ry] of [[2 * W, 0, -D + 0.01, 0], [2 * D, -W + 0.01, 0, PI / 2], [2 * D, W - 0.01, 0, PI / 2], [W - 1.2, -(W + 1.2) / 2, D - 0.01, 0], [W - 1.2, (W + 1.2) / 2, D - 0.01, 0]]) b.box(trim, w, 0.09, 0.02, x, 0.045, z, 0, ry, 0, "d");
  // the outside of the side and back walls, only as high as the overview shows them
  const outer = ["matte", "#56606a"];
  b.on(CUT.right, () => b.box(outer, 0.02, FACADE, 2 * D + 0.4, W + 0.29, FACADE / 2, 0, 0, 0, 0, "dlu")); b.on(CUT.left, () => b.box(outer, 0.02, FACADE, 2 * D + 0.4, -W - 0.29, FACADE / 2, 0, 0, 0, 0, "dru")); b.on(CUT.back, () => b.box(outer, 2 * W + 0.6, FACADE, 0.02, 0, FACADE / 2, -D - 0.29, 0, 0, 0, "dfu"));
  // trim that rides on top of the walls in the overview
  const cap = (no, w, d, x, z) => b.on(no, () => { b.tag = "#cap"; b.box(["satin", "#2b3238"], w, 0.05, d, x, -0.025, z); b.box(["glow", "#6fd2ff"], w > d ? w - 0.04 : 0.035, 0.014, d > w ? d - 0.04 : 0.035, x, 0.006, z); });
  cap(CUT.back, 2 * W + 0.6, 0.3, 0, -D - 0.15); cap(CUT.left, 0.3, 2 * D + 0.14, -W - 0.15, 0.07); cap(CUT.right, 0.3, 2 * D + 0.14, W + 0.15, 0.07);
  cap(CUT.front, W - 1.17, 0.14, -(W + 1.17) / 2, D + 0.07); cap(CUT.front, W - 1.17, 0.14, (W + 1.17) / 2, D + 0.07);
  cap(CUT.theatre, THEATRE.door[0] + W, 0.12, (THEATRE.door[0] - W) / 2, t.z0); cap(CUT.theatre, t.x1 - THEATRE.door[1], 0.12, (t.x1 + THEATRE.door[1]) / 2, t.z0); cap(CUT.theatre, 0.1, D - t.z0, t.x1, (D + t.z0) / 2);
}
/** The theatre's long wall beside the entrance: logo over a waiting bench, a poster, the way to the theatre door. */
function lobby(b, sheets) {
  const x = ZONES.theatre.x1 + 0.055, uv = sheets.signs.uv;
  b.on(CUT.theatre, () => b.at(x, 0, 0, PI / 2, () => { // facing the counter: −z is to the right
    const l = 0.12 - BENCH.z; b.box(black, 2.05, 0.42, 0.04, l, 1.86, 0.02); b.decal("signs", 1.98, 0.387, uv.logo, l, 1.86, 0.0415); backlight(b, 2.05, 0.42, l, 1.86, 0.004, 0, "#2f9474");
    framed(b, sheets, "p3", 0.72, 0.96, -2.75, 1.5, 0, 0); b.decal("signs", 1.05, 0.326, uv.arrow, -1.32, 1.72, 0.012); halo(b, 1.7, 0.9, -1.32, 1.72, 0.006, 0, "#7a4a14");
  }));
  b.at(BENCH.x, 0, BENCH.z, PI / 2, () => {
    b.soft(leather, BENCH.d, 0.1, BENCH.w, 0.035, 0, 0.41, 0, 0, 0, 0, 0.01); b.box(oak, BENCH.d + 0.02, 0.05, BENCH.w + 0.01, 0, 0.34, 0); for (const s of [-1, 1]) b.box(black, 0.05, 0.315, BENCH.w - 0.06, s * 0.6, 0.158, 0);
    b.soft(teal, 0.34, 0.34, 0.11, 0.055, -0.5, 0.62, -0.13, -0.32, 0.12, 0, 0.03);
  });
}

function ceiling(b) {
  b.on(CUT.ceiling, () => {
    for (const [x, z, lx, lz] of CEILING) { b.box(black, lx + 0.03, 0.05, lz + 0.03, x, H - 0.045, z, 0, 0, 0, "u"); b.box(lamp, lx, 0.012, lz, x, H - 0.074, z, 0, 0, 0, "u"); }
    // LED lines where walls meet the ceiling
    b.box(led, 5.3, 0.03, 0.03, -5.3, H - 0.25, -D + 0.04); b.box(led, 0.03, 0.03, 2 * D - 0.3, -W + 0.03, H - 0.06, 0); b.box(led, 10, 0.025, 0.025, 2.8, H - 0.06, -D + 0.03);
    // air duct along the room with joints and vents
    b.cyl(steel, 0.13, 0.13, 9.8, 16, 2.7, 2.6, -1.95, 0, 0, PI / 2);
    for (let i = 0; i < 9; i++) b.cyl(gunmetal, 0.138, 0.138, 0.025, 16, -1.6 + i * 1.15, 2.6, -1.95, 0, 0, PI / 2);
    for (const x of [-0.6, 3.1, 6.6]) { b.box(gunmetal, 0.5, 0.05, 0.14, x, 2.475, -1.95); for (let k = 0; k < 5; k++) b.box(black, 0.46, 0.004, 0.012, x, 2.449, -2 + k * 0.025); }
    for (const x of [-1.2, 1.4, 4.4, 7.2]) b.rod(gunmetal, [x, 2.72, -1.95], [x, H, -1.95], 0.006, 5);
    for (const [x, z] of [[-1.6, 4.9], [7.5, -5.1], [7.5, 4.9]]) b.at(x, H - 0.2, z, x < 0 ? 0.6 : z < 0 ? 2.4 : 0.9, () => { b.soft(black, 0.2, 0.3, 0.17, 0.02, 0, 0, 0, 0.35); b.cyl(gunmetal, 0.065, 0.065, 0.01, 14, 0, -0.03, -0.1, PI / 2 + 0.35); });
  });
}

function front(b, atlas, sheets) {
  const cx = W + 0.3; // facade measures from the outer corner
  b.on(CUT.front, () => {
    b.wall(["plaster", "#56626d"], S.facade, atlas, [[cx - 1.1, cx + 1.1, 0, 2.45], [cx + 2, cx + 7.2, 0.6, 2.5]]);
    // timber slats either side of the door and up to the sign
    for (const [x0, x1] of [[-2.55, -1.2], [1.2, 1.92]]) for (let x = x0 + 0.05; x < x1; x += 0.09) b.box(oak, 0.05, 2.62, 0.035, x, 1.33, D + 0.165, 0, 0, 0, "db");
    // the sign
    b.box(black, 5.7, 1.08, 0.14, 0, 3.28, D + 0.22); b.decal("signs", 5.4, 1.055 * (200 / 200), [sheets.signs.uv.logo[0], sheets.signs.uv.logo[1], sheets.signs.uv.logo[2], sheets.signs.uv.logo[3]], 0, 3.28, D + 0.292);
    b.box(led, 5.7, 0.02, 0.03, 0, 2.73, D + 0.28); backlight(b, 5.7, 1.08, 0, 3.28, D + 0.15, 0, "#2f9474", "haloNight");
    b.decal("signs", 2.4, 0.476, sheets.signs.uv.hours, 5.55, 3.25, D + 0.16);
    // light boxes on the theatre side
    [["boxC", -7.2], ["boxB", -5.55], ["boxA", -3.9]].forEach(([n, x]) => { const uv = sheets.signs.uv[n]; b.box(black, 1.3, 1.78, 0.09, x, 1.5, D + 0.18); b.decal("signs", 1.22, 1.68, uv, x, 1.5, D + 0.2255); backlight(b, 1.3, 1.78, x, 1.5, D + 0.15, 0, "#2f6f92", "haloNight"); });
    // parapet and a small canopy over the door
    b.box(trim, 2 * W + 0.7, 0.1, 0.34, 0, FACADE + 0.02, D + 0.02); b.box(black, 2.9, 0.06, 0.8, 0, 2.58, D + 0.54); b.box(["night", "#ffe2b4"], 2.6, 0.008, 0.05, 0, 2.547, D + 0.6);
    // glass front: frame, four panes, sill
    const f = (w, h, x, y) => b.box(black, w, h, 0.11, x, y, D + 0.07);
    f(5.3, 0.07, 4.6, 0.6); f(5.3, 0.07, 4.6, 2.5); for (const x of [2, 3.3, 4.6, 5.9, 7.2]) f(0.06, 1.95, x, 1.55);
    b.box(["glass", "#cfe6ef"], 5.2, 1.88, 0.012, 4.6, 1.55, D + 0.07, 0, 0, 0, "udlr"); b.box(oak, 5.3, 0.035, 0.2, 4.6, 0.62, D - 0.06);
    b.decal("prints", 2.9, 0.435, sheets.prints.uv.sticker, 4.6, 0.92, D + 0.085, 0);
  });
  // entrance: posts, lintel, step, mat
  b.at(0, 0, D, 0, () => {
    for (const x of [-1.1, 1.1]) b.box(black, 0.14, 2.45, 0.24, x, 1.225, 0.02); b.box(black, 2.34, 0.12, 0.24, 0, 2.42, 0.02); b.box(led, 2.0, 0.015, 0.02, 0, 2.35, -0.085);
    b.box(["matte", "#6d747a"], 2.5, 0.02, 0.7, 0, 0.0, 0.42); b.decal("prints", 1.5, 0.8, sheets.prints.uv.mat, 0, 0.012, -0.62, PI, -PI / 2);
  });
  b.decal("signs", 0.42, 0.16, sheets.signs.uv.exit, 0, 2.6, D - 0.012, PI);
  plant(b, -1.62, D - 0.3, 0.95, 2); plant(b, 7.55, D - 0.42, 1.15, 5);
}

/* PS5 bays */
function couch(b, w) {
  const n = 2, cw = (w - 0.3) / n;
  b.soft(sofa, w, 0.2, 0.8, 0.04, 0, 0.23, 0.02); b.soft(sofa, w - 0.04, 0.52, 0.2, 0.075, 0, 0.56, 0.32);
  for (const x of [-1, 1]) { b.soft(sofa, 0.16, 0.37, 0.82, 0.065, x * (w / 2 - 0.08), 0.42, 0); for (const z of [-0.3, 0.34]) b.cyl(black, 0.02, 0.014, 0.13, 8, x * (w / 2 - 0.1), 0.065, z); }
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * cw; b.soft(cushion, cw - 0.012, 0.16, 0.6, 0.06, x, 0.4, -0.07, 0, 0, 0, 0.02); b.soft(cushion, cw - 0.02, 0.38, 0.16, 0.075, x, 0.64, 0.17, 0.2, 0, 0, 0.028); }
  b.soft(teal, 0.32, 0.32, 0.11, 0.055, -w / 2 + 0.3, 0.64, 0.05, 0.38, 0.25, 0.2, 0.03);
}
function gamepad(b, x, y, z, ry = 0) { b.at(x, y, z, ry, () => { b.soft(plastic, 0.15, 0.032, 0.066, 0.015); for (const s of [-1, 1]) b.soft(plastic, 0.036, 0.03, 0.08, 0.014, s * 0.062, -0.004, 0.034, 0, s * 0.28); b.box(ink, 0.052, 0.002, 0.03, 0, 0.0165, -0.012); }); }
function rig(b) {
  for (const s of [-1, 1]) { b.box(gunmetal, 0.05, 0.07, 1.28, s * 0.2, 0.09, 0); b.box(black, 0.05, 0.62, 0.05, s * 0.2, 0.42, -0.42); b.box(led, 0.008, 0.012, 1.2, s * 0.229, 0.09, 0); }
  for (const z of [-0.58, 0, 0.58]) b.box(gunmetal, 0.36, 0.05, 0.05, 0, 0.085, z); b.box(black, 0.46, 0.03, 0.22, 0, 0.72, -0.44); b.soft(black, 0.2, 0.15, 0.2, 0.03, 0, 0.8, -0.47); b.rod(gunmetal, [0, 0.8, -0.37], [0, 0.782, -0.265], 0.022, 10);
  b.box(gunmetal, 0.36, 0.012, 0.24, 0, 0.17, -0.58, 0.62); for (const x of [-0.11, 0, 0.11]) b.box(steel, 0.05, 0.11, 0.01, x, 0.215, -0.5, -0.5);
  b.at(0, 0, 0.27, 0, () => { // bucket seat
    b.soft(leather, 0.44, 0.12, 0.5, 0.05, 0, 0.35, 0); for (const s of [-1, 1]) b.soft(red, 0.085, 0.13, 0.46, 0.04, s * 0.2, 0.41, 0);
    b.at(0, 0.42, 0.24, 0, () => { b.soft(leather, 0.42, 0.7, 0.1, 0.05, 0, 0.33, 0); for (const s of [-1, 1]) b.soft(red, 0.09, 0.58, 0.16, 0.045, s * 0.19, 0.3, -0.045); b.soft(leather, 0.25, 0.2, 0.09, 0.04, 0, 0.74, -0.005); b.soft(red, 0.2, 0.05, 0.03, 0.014, 0, 0.6, -0.055); }, 0.26);
    b.box(gunmetal, 0.4, 0.17, 0.04, 0, 0.21, 0.14);
  });
  b.rod(metal, [0.27, 0.55, -0.12], [0.27, 0.74, -0.14], 0.009, 8); b.ball(black, 0.024, 0.27, 0.755, -0.14, 10); b.box(black, 0.09, 0.05, 0.12, 0.27, 0.54, -0.12); b.box(gunmetal, 0.04, 0.46, 0.04, 0.24, 0.31, -0.12);
}
function bay(b, station, sheets) {
  const p = STATIONS[station.code], sim = (station.modes || []).includes("simulator");
  b.at(p.x, 0, -D, 0, () => b.on(CUT.back, () => {
    // slatted wall, screen, light behind it
    b.box(ink, 1.6, 2.14, 0.02, 0, 1.23, 0.012, 0, 0, 0, "b"); for (let i = 0; i < 22; i++) b.box(oak, 0.036, 2.14, 0.022, -0.756 + i * 0.072, 1.23, 0.033, 0, 0, 0, "bud");
    backlight(b, 1.27, 0.76, 0, 1.44, 0.05, 0, cyanHalo); b.soft(black, 1.27, 0.735, 0.045, 0.012, 0, 1.44, 0.105); b.box(trim, 0.3, 0.3, 0.06, 0, 1.44, 0.06);
    b.soft(ink, 0.86, 0.06, 0.08, 0.02, 0, 0.99, 0.1);
    b.box(black, 0.7, 0.2, 0.03, 0, 2.06, 0.06); // status sign (its picture is live, see moving.js)
  }));
  b.at(p.x, 0, -D, 0, () => {
    // floating cabinet with console, controllers and a headset
    b.box(walnut, 1.36, 0.3, 0.38, 0, 0.42, 0.2); for (const x of [-0.45, 0, 0.45]) b.box(walnutDark, 0.43, 0.26, 0.008, x, 0.42, 0.393); b.box(led, 1.28, 0.01, 0.012, 0, 0.262, 0.36);
    b.at(0.47, 0.57, 0.19, 0.12, () => { b.soft(black, 0.05, 0.36, 0.23, 0.02, 0, 0.19, 0); for (const s of [-1, 1]) { b.soft(plastic, 0.016, 0.385, 0.25, 0.008, s * 0.037, 0.198, 0, 0, 0, s * -0.035); b.box(["glow", "#5cc8ff"], 0.003, 0.26, 0.003, s * 0.026, 0.2, 0.116); } });
    b.soft(black, 0.24, 0.02, 0.12, 0.008, -0.38, 0.58, 0.2); gamepad(b, -0.45, 0.615, 0.2, 0.2); gamepad(b, -0.25, 0.605, 0.23, -0.4);
    b.pipe(black, [[0.03, 0.63, 0.2], [0.035, 0.73, 0.2], [0.1, 0.77, 0.2], [0.165, 0.73, 0.2], [0.17, 0.63, 0.2]], 0.011); for (const x of [0.03, 0.17]) b.soft(["satin", "#2a3036"], 0.03, 0.09, 0.08, 0.014, x, 0.625, 0.2);
    b.box(["matte", "#d9b35a"], 0.13, 0.17, 0.02, -0.06, 0.655, 0.12, -0.2); b.box(["matte", "#4c86b8"], 0.13, 0.17, 0.02, -0.075, 0.655, 0.15, -0.2, 0.1); // game cases
  });
  const c = PS5_BAY;
  b.at(p.x + (sim ? c.sofa.dx : 0), 0, p.z + c.sofa.dz, 0, () => couch(b, sim ? 1.1 : 1.45));
  if (sim) b.at(p.x + c.rig.dx, 0, p.z + c.rig.dz, c.rig.ry, () => rig(b));
  b.at(p.x + c.table.dx, 0, p.z + c.table.dz, 0, () => { // side table with a drink and a bowl
    b.cyl(oak, 0.17, 0.17, 0.025, 20, 0, 0.42, 0); b.cyl(black, 0.012, 0.012, 0.4, 8, 0, 0.21, 0); b.cyl(black, 0.12, 0.13, 0.015, 18, 0, 0.01, 0);
    b.cyl(red, 0.028, 0.028, 0.1, 12, 0.06, 0.483, -0.05); b.cyl(steel, 0.024, 0.026, 0.006, 12, 0.06, 0.535, -0.05); b.turn(white, [[0, 0], [0.03, 0], [0.065, 0.045], [0.062, 0.045], [0.028, 0.006], [0, 0.006]], 14, -0.05, 0.433, 0.04); b.ball(["matte", "#d99a3a"], 0.05, -0.05, 0.45, 0.04, 10, 1, 0.45, 1);
  });
}
function ps5(b, stations, sheets) {
  const codes = ["PS5-01", "PS5-02", "PS5-03"], X = codes.map((c) => STATIONS[c].x);
  codes.forEach((c) => bay(b, stations[c] || { code: c, modes: ["ps5", "simulator"] }, sheets));
  for (const x of [(X[0] + X[1]) / 2, (X[1] + X[2]) / 2]) { // padded dividers
    b.box(navy, 0.045, 1.4, 2.54, x, 0.76, -4.19); b.box(walnut, 0.06, 0.04, 2.6, x, 1.48, -4.2); b.box(walnut, 0.06, 0.06, 2.6, x, 0.03, -4.2); for (const z of [-5.48, -2.92]) b.box(walnut, 0.06, 1.46, 0.04, x, 0.75, z); b.box(led, 0.015, 0.01, 2.56, x, 1.503, -4.2);
  }
  b.box(["matte", "#3c4a58"], 0.08, LOW - 0.03, 3.2, -2.6, LOW / 2 - 0.015, -3.9); b.box(walnut, 0.12, 0.03, 3.24, -2.6, LOW, -3.9); b.box(led, 0.012, 0.012, 3.2, -2.548, LOW - 0.03, -3.9);
  b.on(CUT.left, () => { framed(b, sheets, "p1", 0.6, 0.8, -W + 0.012, 1.55, -2.35, PI / 2); framed(b, sheets, "p2", 0.6, 0.8, -W + 0.012, 1.55, -1.45, PI / 2); aircon(b, -W, 2.35, -3.8, PI / 2); });
  const door = (THEATRE.door[0] + THEATRE.door[1]) / 2;
  b.on(CUT.theatre, () => { b.decal("signs", 1.62, 0.27, sheets.signs.uv.theatre, door, 2.46, 0.33, PI); halo(b, 2.3, 0.8, door, 2.46, 0.334, PI, "#7a4a14"); framed(b, sheets, "p5", 1.02, 0.69, -4.55, 1.55, 0.337, PI); });
  plant(b, -2.92, 0.06, 1.05, 3);
}

/* mini theatre */
function recliner(b) {
  b.soft(burgundyDark, 0.62, 0.26, 0.68, 0.06, 0, 0.17, 0.02); b.soft(burgundy, 0.55, 0.15, 0.6, 0.065, 0, 0.375, -0.05, 0, 0, 0, 0.03);
  b.at(0, 0.38, 0.28, 0, () => { b.soft(burgundyDark, 0.6, 0.7, 0.1, 0.05, 0, 0.32, 0.07); b.soft(burgundy, 0.54, 0.5, 0.15, 0.07, 0, 0.27, -0.02, 0, 0, 0, 0.03); b.soft(burgundy, 0.5, 0.2, 0.17, 0.075, 0, 0.6, -0.03, 0, 0, 0, 0.02); }, 0.3);
  for (const s of [-1, 1]) { b.soft(leather, 0.11, 0.34, 0.66, 0.045, s * 0.355, 0.4, 0.0); b.cyl(steel, 0.043, 0.043, 0.008, 14, s * 0.355, 0.573, -0.2); b.cyl(black, 0.034, 0.034, 0.01, 12, s * 0.355, 0.574, -0.2); }
}
/** Heavy curtain: a sheet with soft folds from (x0, z0) to (x1, z1). */
function curtain(b, skin, x0, z0, x1, z1, y0, y1, folds, side = 1) {
  const n = folds * 6, g = new THREE.PlaneGeometry(1, 1, n, 1), P = g.attributes.position, len = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / len) * side, nz = ((x1 - x0) / len) * side;
  for (let i = 0; i < P.count; i++) { const t = P.getX(i) + 0.5, d = Math.sin(t * folds * PI * 2) * 0.045 + 0.05; P.setXYZ(i, x0 + (x1 - x0) * t + nx * d, y0 + (P.getY(i) + 0.5) * (y1 - y0), z0 + (z1 - z0) * t + nz * d); }
  g.computeVertexNormals(); b.geom(["leaf", skin], g);
}
function theatre(b, sheets) {
  const t = STATIONS["STREAM-01"], cz = t.z + THEATRE.centre;
  THEATRE.rows.forEach((dx, row) => THEATRE.cols.forEach((dz) => b.at(t.x + dx, row * THEATRE.riser, cz + dz, -PI / 2, () => recliner(b))));
  b.box(["fabric", "#33222c"], 1.5, THEATRE.riser, 4, t.x - 0.75, THEATRE.riser / 2, cz, 0, 0, 0, "d"); b.box(led, 0.012, 0.012, 3.96, t.x + 0.003, THEATRE.riser - 0.012, cz);
  b.at(t.x + 2.42, 0, cz + 0.1, 0, () => { // screen wall
    b.box(walnutDark, 0.3, 0.5, 3.05, 0, 0.25, 0); b.box(led, 0.012, 0.012, 3.0, -0.155, 0.49, 0); b.box(black, 0.09, 1.78, 3.06, 0.02, 1.6, 0); b.soft(ink, 0.12, 0.09, 1.1, 0.03, -0.06, 0.55, 0);
    for (const z of [-1.2, 1.2]) { b.soft(black, 0.24, 0.62, 0.22, 0.03, -0.02, 0.81 - 0.0, z * 1.02, 0, 0, 0); for (const [y, r] of [[0.68, 0.07], [0.9, 0.05]]) b.cyl(gunmetal, r, r, 0.012, 16, -0.145, y, z * 1.02, 0, 0, PI / 2); }
  });
  // padded wall panels, lamps, posters
  const pad = (x, z, ry, i) => b.at(x, 0, z, ry, () => b.soft(i % 2 ? charcoal : burgundyDark, 0.9, 1.75, 0.06, 0.028, 0, 1.36, 0.03));
  b.on(CUT.theatre, () => { for (let i = 0; i < 4; i++) pad(-5.94 + i * 0.95, 0.465, 0, i); pad(-2.655, 1.18, -PI / 2, 0); });
  b.on(CUT.left, () => { for (const [i, z] of [[0, 1.95], [1, 2.93], [0, 3.91]]) pad(-W, z, PI / 2, i); });
  b.on(CUT.front, () => { for (let i = 0; i < 5; i++) pad(-7.4 + i * 0.98, D, PI, i); });
  for (const z of [1.2, 4.6]) b.on(CUT.left, () => { b.turn(brass, [[0.05, 0], [0.065, 0.02, 1], [0.05, 0.17, 1], [0.045, 0.17]], 14, -W + 0.09, 1.86, z); b.cyl(warm, 0.045, 0.045, 0.012, 12, -W + 0.09, 2.03, z); halo(b, 1.6, 2.2, -W + 0.02, 2.15, z, PI / 2, "#e0923c"); });
  curtain(b, "#5a1c2a", -2.95, 5.44, -2.66, 5.44, 0.04, 2.6, 3, -1);
  b.on(CUT.theatre, () => curtain(b, "#5a1c2a", THEATRE.door[1] - 0.24, 0.42, THEATRE.door[1] - 0.03, 0.42, 0.03, 2.13, 3, 1)); // drawn aside in the doorway
  b.on(CUT.ceiling, () => { // starry ceiling and the projector
    let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) { const k = 0.008 + r() * r() * 0.02, c = ["#dff1ff", "#ffffff", "#ffe9c8", "#bfe4ff"][i % 4]; b.box(["glow", c], k, 0.002, k, -7.9 + r() * 5.2, H - 0.005, 0.6 + r() * 4.8, 0, 0, 0, "ulrfb"); }
    b.at(-7.35, 2.44, cz, -PI / 2, () => { b.soft(white, 0.3, 0.12, 0.3, 0.03); b.cyl(black, 0.038, 0.038, 0.03, 16, 0.06, 0, -0.16, PI / 2); b.rod(white, [0, 0.06, 0], [0, 0.36, 0], 0.018, 8); });
  });
}

/* counter and kitchen */
function counter(b, sheets) {
  const c = STATIONS["COUNTER-01"], Y = 1.06, ext = (o, depth) => new THREE.ExtrudeGeometry(o, { depth, bevelEnabled: false, curveSegments: 40 });
  b.at(c.x, 0, c.z, 0, () => {
    b.geom(walnutDark, ext(ovalShape(1.97, 1.12, 1.45, 0.62), 0.98), 0, 0, 0, -PI / 2); b.geom(["gloss", "#dfe3e6"], new THREE.ExtrudeGeometry(ovalShape(2.08, 1.22, 1.38, 0.56), { depth: 0.045, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 }), 0, 1.0, 0, -PI / 2);
    b.geom(led, ext(ovalShape(2.03, 1.17, 1.98, 1.12), 0.02), 0, 0.07, 0, -PI / 2); b.geom(led, ext(ovalShape(2.0, 1.14, 1.95, 1.09), 0.012), 0, 0.965, 0, -PI / 2);
    for (let t = PI / 2 + 0.6; t < PI * 2.5 - 0.6; t += 0.052) { const x = Math.cos(t) * 1.985, z = -Math.sin(t) * 1.135, nx = Math.cos(t) / 1.985, nz = -Math.sin(t) / 1.135; b.box(oak, 0.045, 0.84, 0.026, x, 0.53, z, 0, Math.atan2(nx, nz), 0, "bud"); }
    for (let i = 0; i < 6; i++) { // stools
      const a = PI * 1.5 + (i - 2.5) * 0.36, x = Math.cos(a) * 2.45, z = -Math.sin(a) * 1.55;
      b.at(x, 0, z, Math.atan2(x / 6, z / 2.4) + PI, () => {
        b.turn(gunmetal, [[0, 0], [0.19, 0, 1], [0.185, 0.012], [0.04, 0.03], [0.022, 0.05]], 16); b.cyl(steel, 0.02, 0.02, 0.62, 10, 0, 0.35, 0); b.pipe(steel, Array.from({ length: 9 }, (_, k) => [Math.cos((k / 8) * PI * 2) * 0.15, 0.27, Math.sin((k / 8) * PI * 2) * 0.15]), 0.009, 5, 18);
        b.turn(leather, [[0, 0.67], [0.15, 0.67], [0.18, 0.69], [0.185, 0.73], [0.165, 0.765], [0.1, 0.78], [0, 0.782]], 18);
      });
    }
    b.at(0.25, 0, 0.15, 0, () => { b.turn(black, [[0, 0], [0.2, 0, 1], [0.195, 0.014], [0.035, 0.035], [0.024, 0.06]], 16); b.cyl(steel, 0.022, 0.022, 0.5, 10, 0, 0.31, 0); b.turn(leather, [[0, 0.56], [0.17, 0.56], [0.195, 0.59], [0.185, 0.63], [0, 0.645]], 18); }); // staff stool
    // on the counter: payment code, card machine, phone, tissues, bell, cups, printer, plant, drinks
    b.at(0.92, Y, 0.8, -0.25, () => { b.box(["satin", "#29AAE4"], 0.16, 0.015, 0.08, 0, 0.008, 0); b.box(["satin", "#29AAE4"], 0.15, 0.2, 0.008, 0, 0.115, 0, -0.12); b.decal("signs", 0.115, 0.115, sheets.signs.uv.pay, 0, 0.125, 0.007, 0, -0.12); });
    b.at(0.62, Y, 0.86, 0.2, () => { b.soft(black, 0.08, 0.035, 0.16, 0.012, 0, 0.022, 0, 0.12); b.box(["glow", "#7fdcff"], 0.058, 0.002, 0.05, 0, 0.045, -0.035, 0.12); for (let i = 0; i < 9; i++) b.box(metal, 0.012, 0.004, 0.009, -0.019 + (i % 3) * 0.019, 0.037 - Math.floor(i / 3) * 0.002, 0.012 + Math.floor(i / 3) * 0.018, 0.12); });
    b.at(-0.75, Y, 0.74, 0.35, () => { b.soft(black, 0.17, 0.05, 0.14, 0.015, 0, 0.025, 0); b.soft(black, 0.045, 0.035, 0.17, 0.015, -0.055, 0.066, 0); b.box(metal, 0.075, 0.003, 0.075, 0.03, 0.052, 0.01); });
    b.at(-0.32, Y, 0.92, 0.15, () => { b.soft(teal, 0.15, 0.07, 0.09, 0.012, 0, 0.035, 0); b.ball(paper, 0.03, 0, 0.078, 0, 8, 1, 0.9, 0.5); });
    b.at(0.18, Y, 1.0, 0, () => { b.turn(brass, [[0.045, 0.006, 1], [0.04, 0.025], [0.02, 0.042], [0, 0.046]], 16); b.cyl(brass, 0.005, 0.005, 0.02, 8, 0, 0.052, 0); b.cyl(black, 0.05, 0.05, 0.006, 16, 0, 0.003, 0); });
    b.at(-1.42, Y, 0.38, 0.9, () => { b.box(black, 0.15, 0.21, 0.01, 0, 0.105, -0.03, -0.22); b.decal("signs", 0.13, 0.18, sheets.signs.uv.boxA, 0, 0.105, -0.0225, 0, -0.22); });
    b.at(-1.24, Y, -0.55, 0, () => { for (let k = 0; k < 6; k++) b.turn(paper, [[0.028, k * 0.016], [0.037, 0.06 + k * 0.016]], 14); b.turn(steel, [[0.03, 0, 1], [0.032, 0.1]], 14, 0.13, 0, 0); for (const [x, z, t] of [[0.12, 0.01, 0.1], [0.14, -0.01, -0.12], [0.13, 0, 0.02]]) b.rod(red, [x, 0.02, z], [x + t * 0.3, 0.19, z + t * 0.1], 0.0035, 5); });
    b.at(0.98, Y, -0.55, -0.4, () => { b.soft(black, 0.12, 0.08, 0.15, 0.015, 0, 0.04, 0); b.box(paper, 0.06, 0.003, 0.06, 0, 0.09, 0.05, 0.5); });
    b.at(-1.62, Y, 0.0, 0, () => { b.turn(["matte", "#dcd8cf"], [[0, 0], [0.04, 0, 1], [0.055, 0.08, 1], [0.045, 0.075]], 12); for (let i = 0; i < 9; i++) leafBlade(b, i % 2 ? leaf : leafDark, i * 2.4, 0.5 + (i % 3) * 0.2, 0.17, 0.02, 0.07); });
    drinks(b, 1.71, Y, 0.1, -PI / 2 + 0.08);

  });
  for (const x of [-0.75, 0.3, 1.35]) pendant(b, x, c.z + 0.85, 2.0);
}
function drinks(b, x, y, z, ry) {
  b.at(x, y, z, ry, () => {
    b.soft(steel, 0.66, 0.2, 0.42, 0.02, 0, 0.1, 0); b.box(black, 0.56, 0.015, 0.12, 0, 0.03, 0.26); for (let i = 0; i < 9; i++) b.box(steel, 0.012, 0.005, 0.11, -0.24 + i * 0.06, 0.041, 0.26);
    for (const [dx, liquid, fruit] of [[-0.165, "#7ed04a", "#d9f99d"], [0.165, "#c46a18", "#ffe08a"]]) b.at(dx, 0.2, 0, 0, () => {
      b.box(["gloss", liquid], 0.25, 0.36, 0.33, 0, 0.19, 0); b.box(["glass", "#ffffff"], 0.29, 0.46, 0.37, 0, 0.235, 0); b.soft(white, 0.3, 0.05, 0.38, 0.02, 0, 0.485, 0);
      for (const [a, h, c2] of [[-0.06, 0.32, 0.166], [0.05, 0.22, 0.166], [-0.01, 0.12, 0.166]]) b.cyl(["matte", fruit], 0.034, 0.034, 0.004, 12, a, h, c2, PI / 2);
      b.box(black, 0.05, 0.05, 0.06, 0, -0.05, 0.22); b.box(["satin", liquid], 0.03, 0.09, 0.014, 0, -0.005, 0.25, -0.35);
    });
  }, 0, 0, 1);
}
function kitchen(b, sheets) {
  const k = STATIONS["KITCHEN-01"], wall = ["matte", "#4a545d"];
  // half walls with glass, a swing door for staff, side walls
  b.box(wall, 1.9, 1.0, 0.1, -0.85, 0.5, -2.6); b.box(oak, 1.94, 0.04, 0.2, -0.85, 1.02, -2.58); b.box(["glass", "#d5ecf5"], 1.88, 0.95, 0.012, -0.85, 1.52, -2.6, 0, 0, 0, "ud"); b.box(black, 1.94, 0.04, 0.05, -0.85, 2.01, -2.6); for (const x of [-1.8, -0.85, 0.1]) b.box(black, 0.035, 0.97, 0.04, x, 1.52, -2.6);
  b.box(wall, 0.7, 1.0, 0.1, 2.05, 0.5, -2.6); b.box(oak, 0.74, 0.04, 0.2, 2.05, 1.02, -2.58);
  for (const s of [-1, 1]) { b.box(white, 0.76, 0.72, 0.03, 0.9 + s * 0.4, 0.62, -2.62); b.box(steel, 0.02, 0.6, 0.012, 0.9 + s * 0.09, 0.62, -2.6); } b.decal("signs", 0.34, 0.11, sheets.signs.uv.staff, 0.5, 0.75, -2.603);
  for (const x of [-1.8, 2.4]) { b.box(wall, 0.1, 1.3, 2.9, x, 0.65, -4.05); b.box(oak, 0.14, 0.03, 2.92, x, 1.315, -4.05); }
  b.on(CUT.ceiling, () => { b.box(black, 1.28, 0.78, 0.05, -0.75, 2.4, -2.42); b.decal("signs", 1.23, 0.735, sheets.signs.uv.menu, -0.75, 2.4, -2.392); });
  b.on(CUT.back, () => { b.box(["gloss", "#c9d3d8"], 4.1, 1.35, 0.012, 0.3, 1.5, -D + 0.008, 0, 0, 0, "b"); for (let i = 1; i < 9; i++) b.box(["matte", "#8d989f"], 4.1, 0.004, 0.003, 0.3, 0.83 + i * 0.15, -D + 0.0155, 0, 0, 0, "budlr"); for (let i = 1; i < 28; i++) b.box(["matte", "#8d989f"], 0.004, 1.35, 0.003, -1.75 + i * 0.15, 1.5, -D + 0.0155, 0, 0, 0, "budlr"); });
  b.at(k.x, 0, k.z, 0, () => {
    b.at(0, 0, -1.05, 0, () => {
      b.box(steel, 3.6, 0.82, 0.62, 0, 0.47, 0); b.box(steel, 3.64, 0.03, 0.66, 0, 0.895, 0.01); b.box(black, 3.5, 0.08, 0.5, 0, 0.04, 0); for (const x of [-1.35, -0.45, 0.45, 1.35]) { b.box(gunmetal, 0.86, 0.62, 0.006, x, 0.5, 0.313); b.box(metal, 0.5, 0.015, 0.03, x, 0.75, 0.33); }
      b.box(black, 0.92, 0.02, 0.5, -0.8, 0.915, 0.03); for (const x of [-1.0, -0.6]) for (const z of [-0.12, 0.12]) { b.cyl(gunmetal, 0.05, 0.05, 0.012, 14, x, 0.926, z); b.cyl(black, 0.09, 0.09, 0.008, 4, x, 0.936, z, 0, PI / 4); }
      b.soft(black, 0.52, 0.14, 0.42, 0.02, 0.12, 0.98, 0); b.box(["glow", "#ff9a4a"], 0.36, 0.05, 0.004, 0.1, 0.975, 0.212); // sandwich grill
      b.box(steel, 0.42, 0.015, 0.36, 0.95, 0.915, 0.02); b.box(["metal", "#6d757d"], 0.36, 0.01, 0.3, 0.95, 0.914, 0.02); b.pipe(steel, [[0.95, 0.91, -0.2], [0.95, 1.16, -0.2], [0.95, 1.22, -0.12], [0.95, 1.17, -0.04]], 0.012);
      b.box(steel, 1.5, 0.12, 0.72, -0.7, 1.9, 0.02); b.turn(steel, [[0.98, 0], [0.32, 0.36]], 4, -0.7, 1.96, -0.03, 0, PI / 4, 0, 0.76, 0.36); b.on(CUT.ceiling, () => b.box(steel, 0.4, 0.55, 0.24, -0.7, 2.55, -0.12));
      b.box(warm, 1.0, 0.008, 0.06, -0.7, 1.838, 0.02);
      b.box(oak, 1.5, 0.035, 0.24, 1.0, 1.5, -0.18); b.box(oak, 1.5, 0.035, 0.24, 1.0, 1.82, -0.18); // shelves with jars, bottles, plates
      const jar = ["#c9482f", "#d9a441", "#6a8f3d", "#8a5a34", "#e7dcc0", "#b83a3a"];
      for (let i = 0; i < 9; i++) { b.cyl(["gloss", jar[i % 6]], 0.045, 0.045, 0.13, 12, 0.36 + i * 0.16, 1.585, -0.18); b.cyl(gunmetal, 0.046, 0.046, 0.02, 12, 0.36 + i * 0.16, 1.66, -0.18); }
      for (let i = 0; i < 5; i++) b.turn(["gloss", jar[(i * 2 + 1) % 6]], [[0, 0], [0.035, 0, 1], [0.035, 0.16], [0.014, 0.21], [0.014, 0.26, 1], [0, 0.26]], 10, 0.4 + i * 0.12, 1.838, -0.18); for (let i = 0; i < 5; i++) b.cyl(white, 0.1, 0.09, 0.014, 18, 1.35, 1.85 + i * 0.018, -0.18);
    });
    b.box(steel, 0.75, 1.95, 0.7, 1.55, 0.985, 0.35); for (const x of [1.365, 1.735]) { b.box(["metal", "#d2d7dc"], 0.355, 1.8, 0.012, x, 1.02, 0.706); b.rod(gunmetal, [x + (x < 1.5 ? 0.14 : -0.14), 0.7, 0.735], [x + (x < 1.5 ? 0.14 : -0.14), 1.35, 0.735], 0.011, 8); }
    b.box(steel, 1.4, 0.04, 0.7, -0.4, 0.88, 0.65); b.box(steel, 1.3, 0.03, 0.6, -0.4, 0.3, 0.65); for (const x of [-1.05, 0.25]) for (const z of [0.35, 0.95]) b.box(metal, 0.045, 0.88, 0.045, x, 0.44, z);
    b.soft(oak, 0.42, 0.03, 0.27, 0.01, -0.6, 0.915, 0.65, 0, 0.2); b.ball(["satin", "#c5352b"], 0.036, -0.55, 0.955, 0.6, 10); b.ball(["satin", "#c5352b"], 0.034, -0.48, 0.955, 0.67, 10); b.ball(["matte", "#5d8f3a"], 0.05, -0.7, 0.965, 0.68, 9, 1.2, 0.75, 1); b.box(steel, 0.03, 0.002, 0.18, -0.62, 0.932, 0.55, 0, 0.8);
    for (let i = 0; i < 3; i++) b.turn(steel, [[0, 0], [0.09, 0, 1], [0.13 - i * 0.012, 0.09]], 16, 0.05, 0.9 + i * 0.03, 0.62); for (let i = 0; i < 4; i++) b.cyl(white, 0.12, 0.11, 0.012, 18, -0.95, 0.32 + i * 0.016, 0.65);
  });
}

/** Lit by the fridge's own lamp, so its light is painted on: darker towards the sides and the back. */
const shade = (c, k) => { const n = parseInt(c.slice(1), 16); return "#" + [16, 8, 0].map((s) => Math.min(255, Math.round(((n >> s) & 255) * k)).toString(16).padStart(2, "0")).join(""); };
function can(b, x, y, z, tone, k, h = 0.122, r = 0.033) {
  const n = b.round > 1 && k === 1 ? 12 : 7, w = 2.8 / n;
  for (let i = 0; i < n; i++) {
    const a = -1.4 + i * w, c = a + w, p = [Math.sin(a) * r, Math.cos(a) * r], q = [Math.sin(c) * r, Math.cos(c) * r], light = k * (0.52 + 0.5 * Math.cos((a + c) / 2 - 0.25)), wide = [q[0] - p[0], 0, q[1] - p[1]];
    for (const [t, y0, y1] of h > 0.15 ? [[tone, 0, 0.62], ["#f4f7f8", 0.24, 0.5]] : [[tone, 0, 1], ["#f1f4f2", 0.3, 0.44]]) b.piece(["glow", shade(t, light)], [x + p[0] * (t === tone ? 1 : 1.02), y + h * y0, z + p[1] * (t === tone ? 1 : 1.02)], wide, [0, h * (y1 - y0), 0], [0, 0, 1, 1]);
    if (h > 0.15) b.piece(["glow", shade(tone, light * 1.1)], [x + p[0], y + h * 0.62, z + p[1]], [wide[0], 0, wide[2]], [-p[0] * 0.55, h * 0.24, -p[1] * 0.55], [0, 0, 1, 1]);
  }
  if (h > 0.15) b.cyl(["glow", shade("#f2f5f6", k * 0.9)], 0.014, 0.015, h * 0.14, 6, x, y + h * 0.93, z); else b.poly(["glow", shade("#d3dade", k * 0.95)], Array.from({ length: 8 }, (_, i) => [x + Math.sin((i * PI) / 4) * r * 0.92, y + h, z + Math.cos((i * PI) / 4) * r * 0.92]));
}
/** What stands on which shelf, from the bottom up: [colour, bottle?] — the visitor can take one of the first three (walk/doing.js). */
export const SHELVES = [["#c8452f"], ["#4d9a45"], ["#e58a22"], ["#3f8fc0", true], ["#8bb7cf", true]], SHELF = { y: 0.245, step: 0.283, z: 0.235, x: [-0.29, 0.116], rows: (fine) => (fine ? [[0.16, 0.62], [0.08, 0.78], [0, 1]] : [[0.1, 0.7], [0, 1]]) }; // rows: how far behind the front one, how bright
function corner(b, sheets) { // wash basin and drinks fridge (its door is in moving.js)
  const v = FIXTURES.fridge, w = FIXTURES.washBasin, body = ["satin", "#174a69"], S = SHELF;
  b.at(v.x, 0, v.z, PI / 2, () => {
    for (const s of [-1, 1]) b.soft(body, 0.045, 1.84, 0.68, 0.012, s * 0.3875, 0.94, 0); b.box(body, 0.74, 1.8, 0.04, 0, 0.94, -0.32); b.box(body, 0.74, 0.21, 0.67, 0, 0.125, 0); b.box(body, 0.74, 0.21, 0.67, 0, 1.755, 0); b.box(black, 0.6, 0.09, 0.008, 0, 0.11, 0.338); for (let i = 0; i < 4; i++) b.box(gunmetal, 0.58, 0.008, 0.008, 0, 0.08 + i * 0.02, 0.343);
    b.decal("signs", 0.7, 0.19, sheets.signs.uv.fridge, 0, 1.757, 0.3375);
    b.piece(["glow", "#a9c3cf"], [-0.365, 0.23, -0.02], [0.73, 0, 0], [0, 1.42, 0], [0, 0, 1, 1]); b.piece(["glow", "#8aa5b2"], [-0.361, 0.23, 0.335], [0, 0, -0.355], [0, 1.42, 0], [0, 0, 1, 1]); b.piece(["glow", "#8aa5b2"], [0.361, 0.23, -0.02], [0, 0, 0.355], [0, 1.42, 0], [0, 0, 1, 1]); b.piece(["glow", "#6f8894"], [-0.365, 0.231, 0.335], [0.73, 0, 0], [0, 0, -0.355], [0, 0, 1, 1]); b.piece(["glow", "#d7e8ef"], [-0.365, 1.649, -0.02], [0.73, 0, 0], [0, 0, 0.355], [0, 0, 1, 1]);
    for (const s of [-1, 1]) b.box(lamp, 0.012, 1.36, 0.012, s * 0.352, 0.94, 0.322);
    SHELVES.forEach(([tone, bottle], r) => {
      const y = S.y + r * S.step; if (r) { b.box(["glow", "#c3d3da"], 0.725, 0.007, 0.32, 0, y - 0.004, 0.15); b.box(["glow", "#eef5f8"], 0.725, 0.022, 0.006, 0, y - 0.004, 0.313); for (let i = 0; i < 6; i++) b.box(["glow", i % 2 ? "#e2b53a" : "#f6f7f5"], 0.05, 0.016, 0.002, S.x[0] + i * S.x[1], y - 0.004, 0.317); }
      for (const [back, k] of S.rows(b.round > 1)) for (let i = 0; i < 6; i++) can(b, S.x[0] + i * S.x[1], y, S.z - back, tone, k, bottle ? 0.215 : 0.122);
    });
    halo(b, 1.5, 2.2, 0, 1.0, 0.44, 0, "#12303f");
  });
  b.at(w.x, 0, w.z, 0, () => {
    b.box(["gloss", "#d7dde1"], 0.8, 1.96, 0.03, 0, 0.98, 0); for (const s of [-1, 1]) b.box(walnut, 0.05, 1.98, 0.56, s * 0.425, 0.99, 0.27); b.box(walnut, 0.9, 0.06, 0.56, 0, 2.01, 0.27); b.box(lamp, 0.7, 0.012, 0.03, 0, 1.972, 0.48);
    b.box(walnut, 0.8, 0.1, 0.46, 0, 0.78, 0.24); b.box(["gloss", "#e9ecee"], 0.8, 0.02, 0.48, 0, 0.84, 0.24); b.turn(plastic, [[0, 0.02], [0.09, 0.02], [0.17, 0.07], [0.19, 0.12, 1], [0.18, 0.12, 1], [0.15, 0.07], [0.06, 0.035], [0, 0.034]], 22, 0, 0.84, 0.25);
    b.pipe(steel, [[0, 0.85, 0.06], [0, 1.06, 0.06], [0, 1.1, 0.11], [0, 1.07, 0.17]], 0.011); b.cyl(["gloss", "#5fb1a2"], 0.027, 0.03, 0.12, 12, 0.25, 0.91, 0.14); b.cyl(black, 0.008, 0.008, 0.04, 8, 0.25, 0.985, 0.14); b.soft(["metal", "#e8eef2"], 0.56, 0.7, 0.012, 0.005, 0.03, 1.49, 0.025); b.box(white, 0.1, 0.13, 0.1, -0.335, 1.2, 0.08); // the mirror itself is in mirror.js
  });
}

/* pool table */
function pool(b, sheets) {
  const p = STATIONS["POOL-01"];
  b.at(p.x, 0, p.z, 0, () => {
    b.soft(walnut, 1.42, 0.24, 2.66, 0.03, 0, 0.66, 0); b.box(walnutDark, 1.2, 0.08, 2.44, 0, 0.51, 0);
    for (const x of [-0.52, 0.52]) for (const z of [-1.12, 1.12]) b.turn(walnut, [[0, 0], [0.075, 0, 1], [0.08, 0.05], [0.05, 0.1], [0.06, 0.2], [0.095, 0.36], [0.1, 0.5]], 14, x, 0, z);
    b.box(felt, 1.27, 0.02, 2.54, 0, 0.792, 0, 0, 0, 0, "dlrfb");
    // rails with cloth cushions, a pocket at each corner and in the middle, sight dots
    for (const s of [-1, 1]) {
      for (const z of [-0.625, 0.625]) { b.soft(walnut, 0.13, 0.075, 1.1, 0.018, s * 0.725, 0.81, z); b.box(feltDark, 0.045, 0.034, 1.08, s * 0.645, 0.82, z); for (const q of [-0.3, 0, 0.3]) b.box(plastic, 0.013, 0.002, 0.013, s * 0.74, 0.848, z + q, 0, PI / 4); }
      b.soft(walnut, 1.12, 0.075, 0.13, 0.018, 0, 0.81, s * 1.355); b.box(feltDark, 1.1, 0.034, 0.045, 0, 0.82, s * 1.278); for (const q of [-0.3, 0, 0.3]) b.box(plastic, 0.013, 0.002, 0.013, q, 0.848, s * 1.37, 0, PI / 4);
    }
    for (const [x, z] of [[-0.66, -1.3], [0.66, -1.3], [-0.66, 1.3], [0.66, 1.3], [-0.7, 0], [0.7, 0]]) { b.cyl(["matte", "#050607"], 0.06, 0.05, 0.02, 16, x, 0.803, z); b.turn(black, [[0.062, 0.79], [0.082, 0.846], [0.1, 0.84], [0.1, 0.78]], 16, x, 0, z); }
    b.box(["satin", "#3f7fc4"], 0.024, 0.022, 0.024, 0.73, 0.858, 0.2, 0, 0.4); b.box(["satin", "#3f7fc4"], 0.024, 0.022, 0.024, -0.72, 0.858, -0.9, 0, 0.2);
    // lamp over the table: three shades on a bar
    b.rod(brass, [0, 2.14, -0.95], [0, 2.14, 0.95], 0.014, 8); b.on(CUT.ceiling, () => { for (const z of [-0.8, 0.8]) b.rod(brass, [0, 2.14, z], [0, H, z], 0.006, 5); });
    for (const z of [-0.7, 0, 0.7]) { b.turn(["satin", "#1d5c3e"], [[0.25, 0, 1], [0.23, 0.05], [0.12, 0.17], [0.045, 0.21], [0.02, 0.25], [0, 0.25]], 20, 0, 1.88, z); b.turn(["glow", "#6b5636"], [[0, 0.17], [0.11, 0.155], [0.24, 0.003]], 20, 0, 1.88, z); b.ball(lamp, 0.045, 0, 1.94, z, 10); halo(b, 1.0, 1.0, 0, 1.9, z, 0, warmHalo); halo(b, 1.0, 1.0, 0, 1.9, z, PI / 2, warmHalo); }
  });
  b.on(CUT.right, () => { // cue rack, status sign, neon, pictures
    b.box(black, 0.03, 0.2, 0.76, W - 0.015, 2.3, -0.2);
    b.at(W, 0, -0.2, -PI / 2, () => { b.box(walnut, 0.9, 1.35, 0.03, 0, 1.2, 0.015); b.box(walnutDark, 0.9, 0.05, 0.11, 0, 0.56, 0.055); b.box(walnutDark, 0.9, 0.05, 0.08, 0, 1.6, 0.04); for (let i = 0; i < 6; i++) b.rod(i % 2 ? oak : walnutDark, [-0.36 + i * 0.144, 0.58, 0.06], [-0.36 + i * 0.144, 2.0, 0.05], 0.013, 8, 0.006); });
    b.decal("signs", 1.7, 0.664, sheets.signs.uv.neon, W - 0.03, 1.95, -2.55, -PI / 2); halo(b, 3.6, 2.2, W - 0.02, 1.95, -2.55, -PI / 2, "#c23356");
    framed(b, sheets, "p2", 0.72, 0.96, W - 0.012, 1.5, 1.45, -PI / 2); framed(b, sheets, "p1", 0.72, 0.96, W - 0.012, 1.5, 2.4, -PI / 2); aircon(b, W, 2.4, 1.85, -PI / 2);
    b.at(W, 0, 4.15, -PI / 2, () => { b.decal("prints", 0.16, 0.16, sheets.prints.uv.fire, 0, 1.45, 0.006); b.cyl(["gloss", "#c01f2a"], 0.06, 0.06, 0.4, 16, 0, 0.95, 0.09); b.ball(["gloss", "#c01f2a"], 0.06, 0, 1.15, 0.09, 14, 1, 0.6, 1); b.cyl(black, 0.02, 0.02, 0.06, 8, 0, 1.2, 0.09); b.pipe(black, [[0.02, 1.2, 0.09], [0.1, 1.17, 0.1], [0.1, 0.95, 0.11]], 0.009); });
  });
  b.on(CUT.back, () => { framed(b, sheets, "p4", 0.6, 0.8, 5.0, 1.6, -D + 0.012, 0); framed(b, sheets, "p6", 1.1, 0.74, 6.4, 1.6, -D + 0.012, 0); });
  // bench by the wall and a tall plant
  b.at(6.0, 0, -D + 0.24, PI, () => { b.soft(navy, 1.9, 0.09, 0.38, 0.035, 0, 0.44, 0, 0, 0, 0, 0.01); b.box(oak, 1.92, 0.05, 0.4, 0, 0.375, 0); for (const x of [-0.8, 0.8]) for (const z of [-0.14, 0.14]) b.rod(black, [x, 0.36, z], [x * 1.05, 0, z * 1.15], 0.014, 8); });
  plant(b, 7.6, -D + 0.38, 1.25, 7);
}

/** Outside the entrance: carrom table under string lights. */
function carrom(b, sheets) {
  b.at(CARROM.x, 0, CARROM.z, 0, () => {
    for (const x of [-0.36, 0.36]) for (const z of [-0.36, 0.36]) b.box(walnutDark, 0.05, 0.72, 0.05, x, 0.36, z); b.box(walnutDark, 0.78, 0.05, 0.78, 0, 0.7, 0);
    for (const s of [-1, 1]) { b.soft(walnut, 0.98, 0.07, 0.075, 0.015, 0, 0.775, s * 0.452); b.soft(walnut, 0.075, 0.07, 0.83, 0.015, s * 0.452, 0.775, 0); } b.box(walnutDark, 0.9, 0.03, 0.9, 0, 0.752, 0); b.at(0, 0.7685, 0, 0, () => b.decal("prints", 0.83, 0.83, sheets.prints.uv.carrom, 0, 0, 0, 0, -PI / 2));
    for (const [x, z] of [[0, 0.72], [-0.72, 0], [0, -0.72], [0.72, 0]]) { b.turn(gunmetal, [[0, 0], [0.16, 0, 1], [0.155, 0.012], [0.03, 0.03], [0.022, 0.05]], 14, x, 0, z); b.cyl(gunmetal, 0.022, 0.022, 0.38, 8, x, 0.22, z); b.turn(oak, [[0, 0.41], [0.165, 0.41, 1], [0.17, 0.44], [0.16, 0.455, 1], [0, 0.458]], 18, x, 0, z); }
    for (const x of [-1.6, 1.6]) { b.rod(black, [x, 0, -1.3], [x, 2.4, -1.3], 0.022, 8); b.cyl(["matte", "#7b8187"], 0.12, 0.14, 0.12, 14, x, 0.06, -1.3); }
    const wire = (k) => 2.3 - Math.sin(k * PI) * 0.22; b.pipe(black, Array.from({ length: 13 }, (_, i) => [-1.6 + (i / 12) * 3.2, wire(i / 12), -1.3]), 0.005, 4, 24);
    for (let i = 0; i < 10; i++) { const k = (i + 0.5) / 10, x = -1.6 + k * 3.2, y = wire(k) - 0.055; b.cyl(black, 0.012, 0.012, 0.03, 6, x, y + 0.035, -1.3); b.ball(["night", "#ffdba0"], 0.028, x, y, -1.3, 8, 1, 1.25, 1); halo(b, 0.42, 0.42, x, y, -1.3, 0, "#7a4a18", "haloNight"); }
    for (const x of [-1.5, 1.5]) b.at(x, 0, 1.2, x, () => { b.turn(pot, [[0, 0], [0.12, 0, 1], [0.16, 0.3], [0.18, 0.32], [0.18, 0.36, 1], [0.15, 0.36, 1], [0.14, 0.32]], 16); b.cyl(soil, 0.14, 0.14, 0.01, 12, 0, 0.325, 0); for (let i = 0; i < 16; i++) leafBlade(b, i % 3 ? leaf : leafDark, i * 2.4, 0.35 + (i % 5) * 0.16, 0.34 + (i % 4) * 0.05, 0.045, 0.32); });
  });
}

/**
 * Everything inside and on the front of the building, as a list of steps (so a phone can take a breath in between).
 * @param stations { code: station } — which bays have a racing rig comes from there
 */
export const building = (atlas, sheets, stations) => [
  (b) => shell(b, atlas), ceiling, (b) => front(b, atlas, sheets), (b) => ps5(b, stations, sheets), (b) => { theatre(b, sheets); lobby(b, sheets); }, (b) => counter(b, sheets), (b) => kitchen(b, sheets),
  (b) => { corner(b, sheets); b.on(CUT.back, () => b.at(-2.2, 1.95, -D, 0, () => { b.cyl(black, 0.19, 0.19, 0.03, 28, 0, 0, 0.015, PI / 2); b.decal("prints", 0.35, 0.35, sheets.prints.uv.clock, 0, 0, 0.032); })); },
  (b) => pool(b, sheets), (b) => carrom(b, sheets),
];
export { black, brass, gunmetal, halo, led, leaf, leafBlade, leafDark, metal, oak, plant, plastic, pot, red, steel, trim, walnut, walnutDark, white };
