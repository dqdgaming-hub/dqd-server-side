/**
 * Surface patterns painted in code (no downloads): polished concrete, carpet, wood, plaster, fabric, pavers, and "town":
 * no picture but three grains of noise (fine, middling, broad in red, green, blue) for everything out in the street.
 * Pure pixels, made in live.worker.js.  Every pattern repeats without a visible seam.
 *
 * paint(name) → { w, h, data: colour (sRGB, alpha = roughness), bump: height } — both RGBA / single-channel bytes.
 */
const S = 512;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function hash(x, y, s) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** Smooth noise that repeats every `px` × `py` cells. */
function noise(x, y, px, py, s) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const g = (p, q) => hash(mod(p, px), mod(q, py), s);
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
}
function fbm(x, y, px, py, s, oct = 4) { let v = 0, k = 0.5, n = 0; for (let o = 0; o < oct; o++) { v += noise(x, y, px, py, s + o) * k; n += k; k *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2; } return v / n; }

/** Each returns [r, g, b (0…255), roughness 0…1, height 0…1] at u, v in 0…1. */
const PATTERNS = {
  // 4 × 4 m: cloudy, with saw-cut joints every 2 m and a few hairline cracks
  concrete(u, v) {
    const c = fbm(u * 5, v * 5, 5, 5, 3, 5), f = fbm(u * 40, v * 40, 40, 40, 9, 2), stain = smooth(0.55, 0.78, fbm(u * 3 + 1, v * 3, 3, 3, 21, 4));
    const jx = Math.min(mod(u * 2, 1), 1 - mod(u * 2, 1)), jy = Math.min(mod(v * 2, 1), 1 - mod(v * 2, 1)), joint = 1 - smooth(0.0012, 0.0042, Math.min(jx, jy));
    const cr = Math.abs(fbm(u * 4 + 2, v * 4 + 5, 4, 4, 55, 4) - 0.5), crack = (1 - smooth(0.0008, 0.0034, cr)) * smooth(0.52, 0.66, fbm(u * 3, v * 3, 3, 3, 71, 2));
    const k = (0.86 + 0.3 * (c - 0.5) * 1.6 + 0.08 * (f - 0.5) - stain * 0.09) * (1 - joint * 0.6) * (1 - crack * 0.3);
    return [146 * k, 145 * k, 144 * k, 0.34 + 0.24 * c + 0.16 * stain + joint * 0.4, 0.5 + 0.04 * f - joint * 0.5 - crack * 0.2];
  },
  // 2 × 2 m: carpet tiles laid with alternating pile, small flecks
  carpet(u, v) {
    const tx = Math.floor(u * 4), ty = Math.floor(v * 4), along = (tx + ty) % 2, fx = mod(u * 4, 1), fy = mod(v * 4, 1), edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const pile = noise(along ? u * 256 : u * 128, along ? v * 128 : v * 256, along ? 256 : 128, along ? 128 : 256, 5), fleck = hash(Math.floor(u * 256), Math.floor(v * 256), 8);
    const k = (0.62 + 0.5 * pile + (along ? 0.05 : -0.05)) * (0.8 + 0.2 * smooth(0, 0.012, edge));
    return fleck > 0.985 ? [92 * k, 150 * k, 182 * k, 1, pile] : [66 * k, 74 * k, 92 * k, 1, pile];
  },
  // 2 × 2 m: theatre carpet, deep red-violet with a soft woven motif
  velvet(u, v) {
    const pile = noise(u * 220, v * 220, 220, 220, 5), a = u * 8, b = v * 8, d = Math.abs(Math.sin(a * Math.PI) * Math.sin(b * Math.PI)), ring = smooth(0.05, 0, Math.abs(d - 0.55)) * 0.5 + smooth(0.03, 0, Math.abs(d - 0.12)) * 0.3;
    const k = 0.62 + 0.55 * pile;
    return [(84 + 44 * ring) * k, (42 + 34 * ring) * k, (58 + 30 * ring) * k, 1, pile];
  },
  // 1 × 1 m: five boards, grain along u
  wood(u, v) {
    const n = 5, b = Math.floor(v * n), fy = mod(v * n, 1), off = hash(b, 0, 3), warp = noise(u * 4 + off * 9, v * 12, 4, 12, 4) * 0.35;
    const grain = noise(u * 5 + off * 5, v * 70 + warp * 14, 5, 70, 11), fine = noise(u * 24, v * 256, 24, 256, 17), gap = smooth(0, 0.02, Math.min(fy, 1 - fy));
    const k = (0.66 + 0.42 * grain + 0.14 * (fine - 0.5) + 0.22 * (off - 0.5)) * (0.45 + 0.55 * gap);
    return [248 * k, 238 * k, 226 * k, 0.45 + 0.2 * (1 - grain), gap * (0.7 + 0.3 * grain)]; // the colour of the wood comes from the furniture
  },
  // 2 × 2 m: painted wall, roller texture
  plaster(u, v) {
    const f = fbm(u * 60, v * 60, 60, 60, 2, 3), c = fbm(u * 3, v * 3, 3, 3, 14, 4), k = 0.94 + 0.09 * (c - 0.5) + 0.05 * (f - 0.5);
    return [235 * k, 236 * k, 238 * k, 0.86 + 0.1 * f, f];
  },
  // 0.25 × 0.25 m: upholstery weave
  fabric(u, v) {
    const n = 64, a = Math.sin(u * n * Math.PI * 2), b = Math.sin(v * n * Math.PI * 2), over = mod(Math.floor(u * n) + Math.floor(v * n), 2), h = over ? 0.5 + 0.5 * a : 0.5 + 0.5 * b, m = noise(u * 24, v * 24, 24, 24, 6), k = 0.7 + 0.22 * h + 0.2 * (m - 0.5);
    return [236 * k, 236 * k, 238 * k, 0.95, h];
  },
  town(u, v) {
    return [255 * (0.5 * hash(Math.floor(u * 256), Math.floor(v * 256), 2) + 0.5 * noise(u * 64, v * 64, 64, 64, 7)), 255 * smooth(0.26, 0.74, fbm(u * 16, v * 16, 16, 16, 5, 3)), 255 * smooth(0.28, 0.72, fbm(u * 5, v * 5, 5, 5, 61, 5)), 1, 0];
  },
  // 1.2 × 1.2 m: zig-zag pavers, as on many Kochi pavements
  pavers(u, v) {
    const n = 6, z = 0.18 * (Math.abs(mod(v * n * 2, 2) - 1) - 0.5), x = u * n + z * 2, i = Math.floor(x), y = v * n + (mod(i, 2) ? 0.5 : 0), j = Math.floor(y), fx = mod(x, 1), fy = mod(y, 1);
    const e = Math.min(fx, 1 - fx, fy, 1 - fy), gap = smooth(0.02, 0.07, e), t = hash(mod(i, n), mod(j, n), 4), g = noise(u * 120, v * 120, 120, 120, 9), c = fbm(u * 4, v * 4, 4, 4, 31, 3), k = (0.7 + 0.2 * t + 0.16 * (g - 0.5) - 0.18 * c) * (0.4 + 0.6 * gap), red = t > 0.72 ? 1 : 0;
    return [(red ? 176 : 164) * k, (red ? 118 : 156) * k, (red ? 100 : 146) * k, 0.88, gap * (0.8 + 0.2 * g)];
  },
};
export const NAMES = Object.keys(PATTERNS);

export function paint(name, size = S) {
  const f = PATTERNS[name], data = new Uint8Array(size * size * 4), bump = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b, rough, h] = f((x + 0.5) / size, (y + 0.5) / size), o = (y * size + x) * 4;
    data[o] = Math.min(255, r); data[o + 1] = Math.min(255, g); data[o + 2] = Math.min(255, b); data[o + 3] = clamp(rough) * 255;
    bump[y * size + x] = clamp(h) * 255;
  }
  return { w: size, h: size, data, bump };
}
