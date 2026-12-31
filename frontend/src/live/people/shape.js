/**
 * The people of the café, modelled in code: one smooth skin over a small skeleton, with clothes, hair and a face.
 * Pure numbers (no three.js) — Human.jsx turns them into a skinned mesh, pose.js moves the joints.
 *
 * Metres, standing at the origin, facing −z.  Their right hand is on +x.  In the rest pose every joint is unrotated:
 * turning a leg by +x swings it forward, a knee bends with −x, an elbow with +x.
 */
export const BONES = ["root", "hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR"];
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 3, 9, 10, 1, 12, 13, 1, 15, 16];
const B = Object.fromEntries(BONES.map((b, i) => [b, i]));

/** Where the joints sit. `f` is 0 for a broader build, 1 for a slighter one. */
export function joints(f = 0) {
  const sh = 0.186 - 0.02 * f, hip = 0.09;
  const j = { root: [0, 0, 0], hips: [0, 0.94, 0], spine: [0, 1.05, 0.012], chest: [0, 1.21, 0.018], neck: [0, 1.455, 0.022], head: [0, 1.535, 0.004] };
  for (const [s, k] of [[-1, "L"], [1, "R"]]) {
    j["arm" + k] = [s * sh, 1.392, 0.016]; j["fore" + k] = [s * (sh + 0.034), 1.115, 0.02]; j["hand" + k] = [s * (sh + 0.052), 0.868, -0.004];
    j["leg" + k] = [s * hip, 0.9, 0]; j["shin" + k] = [s * (hip + 0.004), 0.485, -0.006]; j["foot" + k] = [s * (hip + 0.008), 0.085, 0.018];
  }
  return j;
}
export const LEG = { thigh: 0.415, shin: 0.4, ankle: 0.085, hip: 0.9 };

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const dim = (c, k) => c.map((v) => v * k);

class Skin {
  constructor(detail) {
    const N = 6000; // plenty for one person; cut to size in data()
    this.k = detail; this.count = 0; this.faces = 0;
    this.p = new Float32Array(N * 3); this.n = new Float32Array(N * 3); this.c = new Float32Array(N * 3); this.si = new Uint16Array(N * 4); this.sw = new Float32Array(N * 4); this.ix = new Uint16Array(N * 7);
  }
  seg(n) { return Math.max(6, Math.round(n * this.k)); }
  /**
   * A patch of rows × cols points. fn(u, v) → { p: [x, y, z], c: colour, w: [[bone, weight], …] } with u, v in 0…1.
   * `wrap` closes the patch around u, `flip` turns it inside out. Normals come from the neighbouring points.
   */
  grid(cols, rows, fn, { wrap = true, flip = false } = {}) {
    const base = this.count, N = wrap ? cols : cols + 1, pts = [];
    for (let r = 0; r <= rows; r++) for (let q = 0; q < N; q++) pts.push(fn(q / cols, r / rows));
    const at = (q, r) => pts[Math.min(rows, Math.max(0, r)) * N + (wrap ? (q + N) % N : Math.min(N - 1, Math.max(0, q)))].p;
    for (let r = 0; r <= rows; r++) for (let q = 0; q < N; q++) {
      const a = at(q - 1, r), b = at(q + 1, r), c = at(q, r - 1), d = at(q, r + 1), P = pts[r * N + q];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, s = flip ? -1 : 1, l = Math.hypot(nx, ny, nz);
      if (l < 1e-10) { [nx, ny, nz] = P.n || [0, r < rows / 2 ? -1 : 1, 0]; l = 1; if (!P.n) s = 1; }
      s /= l;
      const o = this.count++, o3 = o * 3, o4 = o * 4;
      this.p.set(P.p, o3); this.n[o3] = nx * s; this.n[o3 + 1] = ny * s; this.n[o3 + 2] = nz * s; this.c.set(P.c, o3);
      let t = 0;
      const k = Math.min(4, P.w.length);
      for (let i = 0; i < k; i++) t += P.w[i][1];
      for (let i = 0; i < k; i++) { this.si[o4 + i] = P.w[i][0]; this.sw[o4 + i] = P.w[i][1] / t; }
    }
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
      const a = base + r * N + q, b = base + r * N + (wrap ? (q + 1) % N : q + 1), c = a + N, d = b + N, f = this.faces;
      this.ix[f] = a; this.ix[f + 1] = flip ? c : b; this.ix[f + 2] = flip ? b : c; this.ix[f + 3] = b; this.ix[f + 4] = flip ? c : d; this.ix[f + 5] = flip ? d : c;
      this.faces += 6;
    }
  }
  /**
   * A tube through cross-sections from bottom to top: { y, x, z, a: half width, b: half depth (front), bk: (back), e: squareness, c, w }.
   * Sections in between are blended smoothly; `fold(angle, y)` pushes the surface in and out for cloth.
   */
  tube(secs, seg, rows, { fold, shade, close = [true, true] } = {}) {
    const S = secs.length - 1;
    const get = (v) => {
      const f = Math.min(S - 1e-6, Math.max(0, v * S)), i = Math.floor(f), t = f - i, A = secs[i], Z = secs[i + 1], P = secs[Math.max(0, i - 1)], Q = secs[Math.min(S, i + 2)];
      const cr = (k, dflt) => { const g = (o) => (o[k] === undefined ? (dflt === undefined ? 0 : typeof dflt === "string" ? o[dflt] : dflt) : o[k]); const p0 = g(P), p1 = g(A), p2 = g(Z), p3 = g(Q); return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
      const w = new Map();
      for (const [b, k] of A.w) w.set(b, (w.get(b) || 0) + k * (1 - t));
      for (const [b, k] of Z.w) w.set(b, (w.get(b) || 0) + k * t);
      return { y: cr("y"), x: cr("x"), z: cr("z"), a: Math.max(0, cr("a")), b: Math.max(0, cr("b", "a")), bk: Math.max(0, cr("bk", "b")), e: cr("e", 2), c: A.hard ? A.c : mix(A.c, Z.c, t), w: [...w].sort((p, q) => q[1] - p[1]).slice(0, 4) };
    };
    const lo = close[0] ? 1 : 0, hi = close[1] ? 1 : 0, R = rows + lo + hi;
    this.grid(seg, R, (u, v) => {
      const r = Math.round(v * R), end = (lo && r === 0) || (hi && r === R), s = get((Math.min(R - hi, Math.max(lo, r)) - lo) / rows);
      const ang = u * Math.PI * 2, cx = Math.sin(ang), cz = -Math.cos(ang), p = 2 / s.e; // u = 0 is the front
      const k = end ? 0 : 1 + (fold ? fold(ang, s.y) : 0);
      const x = Math.sign(cx) * Math.abs(cx) ** p * s.a * k, z = Math.sign(cz) * Math.abs(cz) ** p * (cz < 0 ? s.b : s.bk) * k;
      return { p: [s.x + x, s.y, s.z + z], c: shade ? dim(s.c, shade(ang, s.y)) : s.c, w: s.w };
    }, { flip: true });
  }
  data() {
    const n = this.count;
    return { position: this.p.slice(0, n * 3), normal: this.n.slice(0, n * 3), color: this.c.slice(0, n * 3), skinIndex: this.si.slice(0, n * 4), skinWeight: this.sw.slice(0, n * 4), index: this.ix.slice(0, this.faces) };
  }
}

/* ── the head as a function of direction, shared by skin, hair and everything on the face ── */
const HC = [0, 1.61, -0.008];
/** Point on the head: `th` around (0 = front, +π/2 = their right ear), `ph` up (−π/2 chin … π/2 crown), `out` metres off the skin. */
function head(th, ph, f, out = 0) {
  const s = Math.sin(ph), c = Math.max(0, Math.cos(ph)) ** 0.86, low = Math.max(0, -s), front = Math.max(0, Math.cos(th)), ct = Math.cos(th), st = Math.sin(th);
  let rx = 0.0765 * (1 - 0.2 * low ** 1.6 - (0.03 + 0.05 * f) * low), rz = ct > 0 ? 0.094 : 0.1 * (1 - 0.3 * low);
  rx *= 1 + 0.035 * bump(ph, -0.12, 0.28) * bump(Math.abs(th), 1.0, 0.45);                 // cheekbones
  rz *= 1 - 0.05 * bump(ph, 0.07, 0.13) * bump(Math.abs(th), 0.38, 0.24) * front;          // eye sockets
  rz *= 1 + 0.03 * bump(ph, 0.26, 0.12) * front;                                           // brow
  rz *= 1 + 0.045 * bump(ph, -0.86, 0.22) * bump(th, 0, 0.5);                              // chin
  rz *= 1 + 0.045 * bump(ph, -0.5, 0.2) * bump(th, 0, 0.42);                               // mouth
  const nose = (0.0165 * smooth(0.2, -0.17, ph) * smooth(-0.36, -0.19, ph) + 0.005 * bump(ph, 0.08, 0.12)) * bump(th, 0, 0.13 + 0.07 * smooth(0, -0.2, ph));
  const x = rx * c * st, z = -ct * c * rz - nose, y = s * (s > 0 ? 0.121 : 0.114);
  const l = Math.hypot(x / 0.0765, y / 0.12, z / 0.095) || 1, k = 1 + out / 0.1 / l;
  return [HC[0] + x * k, HC[1] + y * k, HC[2] + z * k];
}
const onHead = [[B.head, 1]];

/**
 * One person.  `o`: { f, skin, top, topStyle: tee|hoodie|shirt|dress, sleeve: short|long, pants, legs: jeans|skirt, shoes, sole,
 * hair: short|side|long|bun|tail|cap|buzz, hairColor, capColor, apron, glasses, beard }; colours are "#rrggbb".
 */
export function shape(o, detail = 1) {
  const g = new Skin(detail), f = o.f || 0, J = joints(f);
  const skin = hex(o.skin), top = hex(o.top), pants = hex(o.pants), shoe = hex(o.shoes || "#e9e9e6"), sole = hex(o.sole || "#f4f3ee"), hair = hex(o.hairColor || "#17120f");
  const hoodie = o.topStyle === "hoodie", dress = o.topStyle === "dress", rib = dim(top, 0.8), W = 1 - 0.09 * f, puff = hoodie ? 1.07 : 1;
  const H = [[B.hips, 1]], HS = [[B.hips, 0.6], [B.spine, 0.4]], SP = [[B.spine, 1]], SC = [[B.spine, 0.5], [B.chest, 0.5]], C = [[B.chest, 1]], CN = [[B.chest, 0.6], [B.neck, 0.4]], N = [[B.neck, 1]], NH = [[B.neck, 0.4], [B.head, 0.6]];

  // trousers: seat, then each leg
  if (o.legs !== "skirt") {
    g.tube([
      { y: 0.812, x: 0, z: 0.01, a: 0.075, b: 0.062, bk: 0.08, c: dim(pants, 0.82), w: H }, { y: 0.845, x: 0, z: 0.008, a: 0.15 + 0.004 * f, b: 0.09, bk: 0.114, c: dim(pants, 0.92), w: H },
      { y: 0.9, x: 0, z: 0.006, a: 0.172 + 0.008 * f, b: 0.1, bk: 0.122, c: pants, w: H }, { y: 0.97, x: 0, z: 0.006, a: 0.16 + 0.003 * f, b: 0.1, bk: 0.106, c: pants, w: HS }, { y: 1.02, x: 0, z: 0.008, a: 0.148 - 0.008 * f, b: 0.095, bk: 0.096, c: dim(pants, 0.7), w: SP },
    ], g.seg(20), g.seg(7), {});
    for (const [s, K] of [[-1, "L"], [1, "R"]]) {
      const L = B["leg" + K], S = B["shin" + K], F = B["foot" + K], x = J["leg" + K][0], light = mix(pants, [0.4, 0.45, 0.52], 0.09);
      g.tube([
        { y: 0.072, x: x + s * 0.008, z: 0.014, a: 0.043, b: 0.056, bk: 0.049, c: dim(pants, 0.7), w: [[S, 0.7], [F, 0.3]] }, { y: 0.094, x: x + s * 0.008, z: 0.016, a: 0.05, b: 0.06, bk: 0.055, c: pants, w: [[S, 0.88], [F, 0.12]] },
        { y: 0.2, x: x + s * 0.007, z: 0.016, a: 0.05, b: 0.052, bk: 0.06, c: pants, w: [[S, 1]] }, { y: 0.33, x: x + s * 0.005, z: 0.014, a: 0.06, b: 0.057, bk: 0.074, c: pants, w: [[S, 1]] },
        { y: 0.43, x: x + s * 0.004, z: 0.002, a: 0.062, b: 0.064, bk: 0.062, c: light, w: [[S, 0.82], [L, 0.18]] }, { y: 0.49, x: x + s * 0.003, z: -0.004, a: 0.064, b: 0.066, bk: 0.06, c: light, w: [[S, 0.5], [L, 0.5]] },
        { y: 0.55, x: x + s * 0.002, z: -0.002, a: 0.068, b: 0.068, bk: 0.066, c: light, w: [[S, 0.16], [L, 0.84]] }, { y: 0.67, x, z: 0, a: 0.079, b: 0.08, bk: 0.08, c: light, w: [[L, 1]] },
        { y: 0.8, x: x * 0.98, z: 0.003, a: 0.09, b: 0.09, bk: 0.1, c: dim(pants, 0.92), w: [[L, 0.85], [B.hips, 0.15]] }, { y: 0.88, x: x * 0.96, z: 0.004, a: 0.09, b: 0.09, bk: 0.108, c: pants, w: [[L, 0.5], [B.hips, 0.5]] },
      ], g.seg(14), g.seg(17), {
        fold: (a, y) => 0.028 * Math.sin(y * 74 + a * 2 + s) * (bump(y, 0.13, 0.05) + 0.75 * bump(y, 0.47, 0.06)) + 0.01 * Math.sin(y * 31 + a * 3) * smooth(0.75, 0.86, y),
        shade: (a, y) => 1 - 0.38 * smooth(0.55, 0.86, y) * Math.max(0, -s * Math.sin(a)) - 0.05 * Math.max(0, Math.sin(y * 74 + a * 2 + s)) * bump(y, 0.13, 0.05),
        close: [true, false],
      });
    }
  } else {
    // a skirt that moves a little with both legs, over bare legs
    g.tube([
      { y: 0.44, x: 0, z: 0, a: 0.21, b: 0.19, bk: 0.2, c: dim(pants, 0.7), w: [[B.legL, 0.33], [B.legR, 0.33], [B.hips, 0.34]] }, { y: 0.6, x: 0, z: 0, a: 0.2, b: 0.165, bk: 0.18, c: pants, w: [[B.legL, 0.3], [B.legR, 0.3], [B.hips, 0.4]] },
      { y: 0.8, x: 0, z: 0.004, a: 0.182, b: 0.12, bk: 0.14, c: pants, w: H }, { y: 0.92, x: 0, z: 0.006, a: 0.172, b: 0.104, bk: 0.12, c: pants, w: H }, { y: 1.03, x: 0, z: 0.008, a: 0.138, b: 0.092, bk: 0.092, c: pants, w: SP },
    ], g.seg(24), g.seg(9), { fold: (a, y) => 0.07 * Math.sin(a * 7) * smooth(0.8, 0.44, y), shade: (a, y) => 1 - 0.18 * (0.5 - 0.5 * Math.sin(a * 7)) * smooth(0.8, 0.44, y) });
    for (const [s, K] of [[-1, "L"], [1, "R"]]) {
      const L = B["leg" + K], S = B["shin" + K], F = B["foot" + K], x = J["leg" + K][0];
      g.tube([{ y: 0.06, x: x + s * 0.008, z: 0.014, a: 0.032, b: 0.034, c: skin, w: [[F, 0.6], [S, 0.4]] }, { y: 0.14, x: x + s * 0.008, z: 0.016, a: 0.034, b: 0.036, c: skin, w: [[S, 1]] }, { y: 0.32, x: x + s * 0.005, z: 0.02, a: 0.047, b: 0.044, bk: 0.056, c: skin, w: [[S, 1]] },
        { y: 0.48, x: x + s * 0.003, z: -0.002, a: 0.05, b: 0.052, bk: 0.046, c: skin, w: [[S, 0.5], [L, 0.5]] }, { y: 0.66, x, z: 0, a: 0.066, b: 0.066, c: dim(skin, 0.7), w: [[L, 1]] }], g.seg(12), g.seg(11), { close: [true, false] });
    }
  }

  // shoes: a sole and an upper, heel to toe
  for (const K of ["L", "R"]) {
    const F = [[B["foot" + K], 1]], x = J["foot" + K][0], s = K === "L" ? -1 : 1;
    const along = (secs, seg, col, flat) => g.grid(g.seg(seg), secs.length + 1, (u, v) => {
      const r = Math.round(v * (secs.length + 1)), end = r === 0 || r === secs.length + 1, q = secs[Math.min(secs.length - 1, Math.max(0, r - 1))];
      const a = u * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), e = flat ? 0.5 : 0.78;
      return { p: [x + s * q.x + (end ? 0 : Math.sign(c) * Math.abs(c) ** e * q.w), q.y + (end ? 0 : Math.sign(n) * Math.abs(n) ** e * q.h), q.z], c: typeof col === "function" ? col(n, q) : col, w: F, n: [0, 0, r === 0 ? 1 : -1] };
    }, {});
    along([{ z: 0.1, x: 0, y: 0.021, w: 0.026, h: 0.017 }, { z: 0.084, x: 0, y: 0.018, w: 0.04, h: 0.018 }, { z: 0.02, x: 0.002, y: 0.017, w: 0.041, h: 0.017 }, { z: -0.055, x: 0.005, y: 0.016, w: 0.045, h: 0.016 }, { z: -0.115, x: 0.006, y: 0.017, w: 0.048, h: 0.016 }, { z: -0.158, x: 0.002, y: 0.021, w: 0.038, h: 0.015 }, { z: -0.178, x: -0.002, y: 0.025, w: 0.022, h: 0.011 }], 14, (n) => dim(sole, n < -0.6 ? 0.35 : n < 0.1 ? 0.8 : 0.95), true);
    along([{ z: 0.094, x: 0, y: 0.066, w: 0.024, h: 0.036 }, { z: 0.076, x: 0, y: 0.074, w: 0.037, h: 0.05 }, { z: 0.03, x: 0.001, y: 0.076, w: 0.04, h: 0.053 }, { z: -0.02, x: 0.003, y: 0.071, w: 0.04, h: 0.051 }, { z: -0.055, x: 0.005, y: 0.058, w: 0.041, h: 0.039 }, { z: -0.1, x: 0.006, y: 0.045, w: 0.043, h: 0.028 }, { z: -0.14, x: 0.003, y: 0.039, w: 0.037, h: 0.022 }, { z: -0.166, x: 0, y: 0.036, w: 0.024, h: 0.015 }], 16,
      (n, q) => (n > 0.72 && q.z < 0 && q.z > -0.11 ? mix(shoe, sole, 0.7) : dim(shoe, (n < 0 ? 0.8 : 1) * (q.z < -0.13 ? 0.86 : 1))), false);
  }

  // upper body: hem, waist, chest, shoulders, collar
  const hem = dress ? 0.62 : hoodie ? 0.885 : 0.865;
  g.tube([
    { y: hem, x: 0, z: 0.006, a: (dress ? 0.2 : 0.178 + 0.01 * f) * puff, b: 0.112 * puff, bk: 0.13 * puff, c: hoodie ? rib : dim(top, 0.78), w: H }, { y: hem + 0.028, x: 0, z: 0.006, a: (dress ? 0.196 : 0.181 + 0.009 * f) * puff, b: 0.114 * puff, bk: 0.132 * puff, c: hoodie ? rib : top, w: H },
    { y: 0.96, x: 0, z: 0.007, a: (0.172 + 0.004 * f) * puff, b: 0.112 * puff, bk: 0.12 * puff, c: top, w: HS }, { y: 1.05, x: 0, z: 0.01, a: (0.154 - 0.014 * f) * puff, b: 0.104 * puff, bk: 0.102 * puff, c: top, w: SP },
    { y: 1.15, x: 0, z: 0.013, a: (0.158 - 0.01 * f) * puff, b: (0.11 + 0.003 * f) * puff, bk: 0.106 * puff, c: top, w: SC }, { y: 1.26, x: 0, z: 0.014, a: 0.171 * W * puff, b: (0.122 + 0.016 * f) * puff, bk: 0.114 * puff, e: 2.25, c: top, w: C },
    { y: 1.345, x: 0, z: 0.018, a: 0.181 * W * puff, b: (0.108 + 0.004 * f) * puff, bk: 0.112 * puff, e: 2.35, c: top, w: C }, { y: 1.4, x: 0, z: 0.02, a: 0.168 * W * puff, b: 0.088 * puff, bk: 0.1 * puff, e: 2.2, c: top, w: C },
    { y: 1.438, x: 0, z: 0.021, a: 0.115 * W * puff, b: 0.072, bk: 0.084, c: top, w: C }, { y: 1.462, x: 0, z: 0.018, a: 0.073, b: 0.06, bk: 0.066, c: top, w: CN }, { y: 1.47, x: 0, z: 0.018, a: 0.064, b: 0.054, bk: 0.058, c: dim(top, 0.6), w: CN },
  ], g.seg(26), g.seg(20), {
    fold: (a, y) => (hoodie ? 0.026 : 0.017) * Math.sin(y * 62 + Math.sin(a * 2) * 2.4) * (bump(y, 0.99, 0.07) + 0.35 * bump(y, 1.12, 0.06)) + 0.008 * Math.sin(a * 5 + y * 18) * smooth(1.2, 0.9, y),
    shade: (a, y) => (1 - 0.3 * bump(Math.abs(Math.sin(a)), 1, 0.35) * bump(y, 1.24, 0.09)) * (1 - 0.08 * smooth(1.1, 0.9, y)),
    close: [!dress, false],
  });
  if (hoodie) {
    // hood lying behind the neck, front pocket, two cords
    const rim = (u) => { const a = lerp(-2.25, 2.25, u) + Math.PI; return [Math.sin(a), -Math.cos(a), Math.abs(u - 0.5) * 2]; };
    g.grid(g.seg(18), g.seg(8), (u, v) => {
      const [sx, cz, d] = rim(u), t = v * Math.PI * 2, rest = 1 - d ** 1.6, r = 0.021 + 0.014 * rest, R = 0.079 + 0.004 * rest;
      const o1 = Math.cos(t) * r, o2 = Math.sin(t) * (r + 0.026 * rest);
      return { p: [sx * (R + o1), 1.452 - 0.026 * rest - 0.012 * d ** 3 + o2 - 0.2 * o1 * rest, 0.02 + cz * (R + o1) + 0.02 * rest * (1 - 0.5 * Math.sin(t))], c: dim(top, 0.8 + 0.22 * Math.sin(t) - 0.12 * bump(t, 3.1, 0.5)), w: C };
    }, { wrap: false, flip: true });
    g.grid(g.seg(10), 5, (u, v) => { const x = lerp(-0.105, 0.105, u), y = lerp(0.935, 1.075, v), cut = Math.max(0, Math.abs(u - 0.5) * 2 - 0.66) * smooth(0.25, 1, v) * 0.09; return { p: [x * (1 - cut * 2.4), y, 0.006 - Math.sqrt(Math.max(0, 1 - (x / 0.185) ** 2)) * 0.111 * puff - 0.0035 + 0.007 * Math.max(bump(u, 0, 0.09), bump(u, 1, 0.09), bump(v, 0, 0.12), bump(v, 1, 0.12))], c: dim(top, 0.9 - 0.16 * bump(Math.abs(u - 0.5), 0.5, 0.08)), w: SP }; }, { wrap: false, flip: true });
    for (const s of [-1, 1]) g.grid(5, 3, (u, v) => { const a = u * 6.283; return { p: [s * (0.032 + 0.004 * v) + Math.cos(a) * 0.0032, lerp(1.42, 1.29, v), -0.078 - 0.034 * smooth(0, 0.8, v) + Math.sin(a) * 0.0032], c: sole, w: C }; }, {});
  } else if (o.topStyle === "shirt") {
    for (const s of [-1, 1]) g.grid(5, 2, (u, v) => { const a = lerp(0.15, 2.9, u) * s; return { p: [Math.sin(a) * lerp(0.062, 0.084, v), lerp(1.476, 1.444, v) - 0.016 * bump(u, 0, 0.25) * v, 0.018 - Math.cos(a) * lerp(0.056, 0.078, v)], c: dim(top, 1.12), w: CN }; }, { wrap: false });
    g.grid(2, 8, (u, v) => { const y = lerp(0.9, 1.43, v); return { p: [lerp(-0.013, 0.013, u), y, lerp(lerp(-0.112, -0.126, smooth(0, 0.6, v)), -0.066, smooth(0.72, 1, v))], c: dim(top, 1.1), w: v < 0.4 ? SP : C }; }, { wrap: false, flip: true });
  }
  if (o.apron) {
    const ap = hex(o.apron);
    g.grid(g.seg(12), g.seg(10), (u, v) => { const y = lerp(0.56, 1.29, v), half = lerp(0.19, 0.095, smooth(0.62, 0.8, v)), x = lerp(-half, half, u), d = lerp(0.118, 0.131, smooth(0.6, 0.95, v)); return { p: [x, y, 0.006 - Math.sqrt(Math.max(0, 1 - (x / 0.235) ** 2)) * (d + 0.008) - 0.05 * smooth(0.85, 0.56, y)], c: dim(ap, 1 - 0.12 * bump(Math.abs(u - 0.5), 0.5, 0.06)), w: y < 0.9 ? H : y < 1.1 ? SP : C }; }, { wrap: false, flip: true });
  }

  // arms: sleeve over skin, then the hand
  const long = o.sleeve !== "short", thick = hoodie ? 1.08 : 1;
  for (const [s, K] of [[-1, "L"], [1, "R"]]) {
    const A = B["arm" + K], F = B["fore" + K], Hd = B["hand" + K], a0 = J["arm" + K], e0 = J["fore" + K], h0 = J["hand" + K], slim = 1 - 0.13 * f;
    const X = (y) => (y > e0[1] ? lerp(e0[0], a0[0], (y - e0[1]) / (a0[1] - e0[1])) : lerp(h0[0], e0[0], (y - h0[1]) / (e0[1] - h0[1])));
    const Z = (y) => (y > e0[1] ? lerp(e0[2], a0[2], (y - e0[1]) / (a0[1] - e0[1])) : lerp(h0[2], e0[2], (y - h0[1]) / (e0[1] - h0[1])));
    const sec = (y, r, d, c, w, dx = 0) => ({ y, x: X(y) + s * dx, z: Z(y), a: r * slim, b: d * slim, c, w });
    const upper = [[A, 1]], elbow = [[A, 0.5], [F, 0.5]], low = [[F, 1]];
    if (!long) g.tube([sec(0.86, 0.025, 0.02, skin, [[F, 0.7], [Hd, 0.3]]), sec(0.93, 0.03, 0.026, skin, low), sec(1.03, 0.039, 0.038, skin, low), sec(1.09, 0.039, 0.041, skin, [[F, 0.75], [A, 0.25]]), sec(1.13, 0.039, 0.041, skin, [[F, 0.3], [A, 0.7]]), sec(1.2, 0.042, 0.044, dim(skin, 0.8), upper), sec(1.27, 0.044, 0.046, dim(skin, 0.6), upper)], g.seg(12), g.seg(11), { close: [false, false] });
    const cuff = long ? [sec(0.868, 0.031 * thick, 0.029 * thick, rib, [[F, 0.75], [Hd, 0.25]]), sec(0.888, 0.034 * thick, 0.032 * thick, hoodie ? rib : top, low), sec(0.92, 0.039 * thick, 0.037 * thick, top, low), sec(1.02, 0.044 * thick, 0.044 * thick, top, low), sec(1.085, 0.046 * thick, 0.049 * thick, top, [[F, 0.76], [A, 0.24]]), sec(1.12, 0.047 * thick, 0.05 * thick, top, elbow), sec(1.155, 0.048 * thick, 0.05 * thick, top, [[F, 0.22], [A, 0.78]])] : [sec(1.185, 0.056, 0.058, dim(top, 0.72), upper), sec(1.2, 0.058, 0.06, top, upper)];
    g.tube([...cuff, sec(1.24, 0.053 * thick, 0.057 * thick, top, upper), sec(1.31, 0.055 * thick, 0.061 * thick, top, upper, -0.001), sec(1.355, 0.054 * thick, 0.062 * thick, top, [[A, 0.8], [B.chest, 0.2]], -0.007), sec(1.392, 0.044 * thick, 0.053 * thick, top, [[A, 0.55], [B.chest, 0.45]], -0.02), sec(1.413, 0.018, 0.03, top, [[A, 0.3], [B.chest, 0.7]], -0.045)], g.seg(14), g.seg(long ? 19 : 10), {
      fold: (a, y) => (long ? 0.05 * Math.sin(y * 96 + a * 1.5) * (bump(y, 1.12, 0.045) + 0.8 * bump(y, 0.925, 0.03)) : 0) + 0.018 * Math.sin(y * 60 + a * 2) * bump(y, 1.27, 0.05),
      shade: (a, y) => 1 - 0.34 * Math.max(0, -s * Math.sin(a)) * smooth(1.12, 1.33, y), close: [false, true],
    });
    // hand: palm, four fingers lying together and slightly curled, thumb
    const hw = [[Hd, 1]], sk = skin, hx = h0[0], hz = h0[2];
    g.tube([{ y: 0.703, x: hx - s * 0.012, z: hz - 0.034, a: 0.009, b: 0.02, bk: 0.018, e: 2.6, c: dim(sk, 0.92), w: hw }, { y: 0.722, x: hx - s * 0.009, z: hz - 0.028, a: 0.0125, b: 0.031, bk: 0.028, e: 2.8, c: sk, w: hw }, { y: 0.752, x: hx - s * 0.004, z: hz - 0.018, a: 0.0135, b: 0.036, bk: 0.031, e: 2.8, c: sk, w: hw },
      { y: 0.785, x: hx, z: hz - 0.01, a: 0.0155, b: 0.039, bk: 0.033, e: 2.7, c: sk, w: hw }, { y: 0.825, x: hx, z: hz - 0.004, a: 0.0165, b: 0.034, bk: 0.031, e: 2.4, c: sk, w: hw }, { y: 0.872, x: hx, z: hz, a: 0.0205, b: 0.0225, e: 2, c: sk, w: [[Hd, 0.5], [F, 0.5]] }], g.seg(12), g.seg(10), { shade: (a, y) => 1 - 0.16 * smooth(0.76, 0.72, y) * Math.abs(Math.sin(Math.cos(a) * 9)), close: [true, false] });
    g.grid(7, 5, (u, v) => { const a = u * 6.283, r = [0.004, 0.0095, 0.0105, 0.0115, 0.012, 0.012][Math.round(v * 5)], y = lerp(0.758, 0.838, v), z = hz - lerp(0.052, 0.022, v ** 0.7), x = hx - s * lerp(0.016, 0.006, v); return { p: [x + Math.cos(a) * r, y, z + Math.sin(a) * r], c: sk, w: hw }; }, { flip: true });
  }

  // neck and head
  g.tube([{ y: 1.4, x: 0, z: 0.02, a: 0.075, b: 0.06, bk: 0.064, c: dim(skin, 0.6), w: C }, { y: 1.45, x: 0, z: 0.02, a: 0.056 - 0.006 * f, b: 0.05, bk: 0.056, c: dim(skin, 0.74), w: CN }, { y: 1.485, x: 0, z: 0.016, a: 0.052 - 0.007 * f, b: 0.05, bk: 0.056, c: dim(skin, 0.7), w: N }, { y: 1.53, x: 0, z: 0.012, a: 0.053 - 0.006 * f, b: 0.052, bk: 0.062, c: dim(skin, 0.66), w: NH }, { y: 1.57, x: 0, z: 0.012, a: 0.052, b: 0.05, bk: 0.066, c: dim(skin, 0.7), w: onHead }], g.seg(14), g.seg(7), { close: [false, false] });
  const around = (u) => { const a = (u - 0.5) * Math.PI * 2; return a - 0.5 * Math.sin(a); }; // more points at the front of the face
  const beard = o.beard ? mix(skin, hair, 0.62) : skin;
  g.grid(g.seg(30), g.seg(24), (u, v) => {
    const th = around(u), ph = lerp(-Math.PI / 2, Math.PI / 2, v), low = smooth(-0.35, -1.15, ph), jaw = o.beard ? smooth(-0.3, -0.52, ph) * smooth(1.6, 1.1, Math.abs(th)) * (1 - bump(ph, -0.5, 0.07) * bump(th, 0, 0.3)) : 0;
    const warm = 0.1 * bump(ph, -0.2, 0.2) * bump(Math.abs(th), 0.62, 0.3) + 0.09 * bump(ph, -0.2, 0.08) * bump(th, 0, 0.16);
    let c = mix(skin, beard, jaw).map((x, i) => x * (1 - 0.32 * low) * (1 - 0.24 * bump(ph, 0.1, 0.09) * bump(Math.abs(th), 0.36, 0.2)) * (i === 0 ? 1 + warm : 1 - warm * 0.4));
    c = dim(c, 1 - 0.3 * bump(ph, -0.31, 0.05) * bump(th, 0, 0.16));
    return { p: head(th, ph, f), c, w: onHead };
  }, { flip: true });
  // ears, eyes, brows, mouth
  for (const s of [-1, 1]) {
    g.grid(g.seg(10), 5, (u, v) => { const a = u * 6.283, r = Math.sin(v * Math.PI), e = head(s * 1.62, -0.02, f, -0.003); return { p: [e[0] + s * (0.004 + 0.009 * Math.cos(v * Math.PI) * -1 + 0.004 * Math.cos(a) * r), e[1] + Math.sin(a) * r * 0.03 + 0.002, e[2] + Math.cos(a) * r * 0.0175 + 0.006], c: dim(skin, 0.82 + 0.16 * r), w: onHead }; }, { flip: s < 0 });
    const patch = (th0, ph0, rt, rp, out, col, rows = 2, top0 = -1) => g.grid(g.seg(10), rows, (u, v) => { const a = u * 6.283, q = v, py = Math.sin(a) * q; return { p: head(s * (th0 + Math.cos(a) * q * rt), ph0 + Math.max(top0, py) * rp, f, out + (1 - q) * 0.0022), c: typeof col === "function" ? col(q, a) : col, w: onHead }; }, {});
    patch(0.365, 0.055, 0.165, 0.047, 0.0012, (q, a) => (q > 0.9 && Math.sin(a) > -0.2 ? [0.02, 0.015, 0.012] : [0.72, 0.71, 0.69]), 3);
    patch(0.348, 0.056, 0.07, 0.046, 0.0024, (q) => (q < 0.55 ? [0.004, 0.003, 0.003] : [0.055, 0.028, 0.014]), 2);
    patch(0.33, 0.072, 0.015, 0.012, 0.005, [0.85, 0.85, 0.85], 1);
    g.grid(6, 2, (u, v) => { const t = lerp(0.15, 0.62, u), arch = 0.045 * Math.sin(u * 2.6 + 0.35); return { p: head(s * t, 0.205 + arch + (v - 0.5) * 0.05 * (1 - 0.55 * u) * (f ? 0.75 : 1), f, 0.0018 + 0.002 * Math.sin(v * Math.PI)), c: dim(hair, 0.9), w: onHead }; }, { wrap: false });
    if (o.glasses) {
      const bl = [0.012, 0.012, 0.014];
      g.grid(g.seg(16), 4, (u, v) => { const a = u * 6.283, b = v * 6.283, c = head(s * 0.375, 0.055, f, 0.012), r = 0.0245 + Math.cos(b) * 0.0021; return { p: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * 0.86, c[2] + Math.sin(b) * 0.0021 - 0.002], c: bl, w: onHead }; }, {});
      g.grid(1, 4, (u, v) => { const p = head(s * lerp(0.62, 1.58, v), 0.075, f, 0.007); return { p: [p[0], p[1] + (u - 0.5) * 0.005, p[2]], c: bl, w: onHead }; }, { wrap: false });
    }
  }
  const lip = mix(skin, [0.42, 0.1, 0.09], f ? 0.55 : 0.3);
  for (const [y0, y1, k] of [[-0.445, -0.492, 0.8], [-0.494, -0.558, 1.02]]) g.grid(10, 2, (u, v) => { const t = lerp(-0.27, 0.27, u), e = 1 - (Math.abs(u - 0.5) * 2) ** 2.2, m = (y0 + y1) / 2 + (y0 < -0.49 ? 0.03 : -0.02) * (1 - e); return { p: head(t, lerp(m, lerp(y0, y1, v), e), f, 0.0012 + 0.0034 * Math.sin(v * Math.PI) * e), c: dim(lip, k), w: onHead }; }, { wrap: false });

  // hair: the head again, a little larger, fading into the skin along the hairline
  const style = o.hair || "short";
  const line = (th) => { const a = Math.abs(th); return lerp(lerp(0.66, 0.5, smooth(0.35, 0.8, a)), lerp(-0.05, -0.62, smooth(1.5, 2.2, a)), smooth(0.85, 1.32, a)); };
  const vol = { short: 0.017, side: 0.021, buzz: 0.006, long: 0.02, bun: 0.013, tail: 0.014, cap: 0.01 }[style];
  g.grid(g.seg(34), g.seg(17), (u, v) => {
    const th = around(u), ph = lerp(-0.85, Math.PI / 2, v), k = smooth(-0.02, 0.17, ph - line(th)), strand = Math.sin(th * 19 + Math.sin(ph * 5) * 2) * 0.5 + Math.sin(th * 41 + ph * 9) * 0.3;
    const quiff = style === "side" ? 0.018 * bump(th, 0.35, 0.8) * bump(ph, 0.85, 0.3) : style === "short" ? 0.011 * bump(th, 0, 0.9) * bump(ph, 0.85, 0.28) : 0;
    const out = -0.009 + k * (0.009 + vol * (0.72 + 0.28 * smooth(-0.6, 0.9, ph)) + quiff + 0.0024 * strand);
    return { p: head(th, ph, 0, out), c: dim(hair, 0.72 + 0.34 * smooth(-0.6, 1.2, ph) + 0.16 * strand), w: onHead };
  }, { flip: true });
  if (style === "long") {
    g.grid(g.seg(24), g.seg(12), (u, v) => {
      const a = lerp(1.02, Math.PI * 2 - 1.02, u), y = lerp(1.665, 1.27, v), s = Math.sin(a), c = -Math.cos(a), wide = lerp(0.066, 0.112, smooth(0, 0.6, v)) * (1 - 0.12 * smooth(0.8, 1, v)), deep = lerp(0.084, 0.112, smooth(0, 0.5, v)), w = 0.004 * Math.sin(a * 17 + v * 6);
      return { p: [s * (wide + w), y + 0.018 * Math.sin(a * 9) * smooth(0.85, 1, v), 0.002 + c * (deep + w) * (c > 0 ? 1.05 : 0.7) + 0.018 * smooth(0.4, 0.9, v)], c: dim(hair, 0.75 + 0.2 * Math.sin(a * 17 + v * 6) + 0.12 * (1 - v)), w: v < 0.45 ? onHead : [[B.head, 1 - smooth(0.45, 1, v) * 0.75], [B.chest, smooth(0.45, 1, v) * 0.75]] };
    }, { wrap: false });
  }
  if (style === "bun" || style === "tail") {
    const c0 = head(Math.PI, style === "bun" ? 0.62 : 0.4, 0, 0.02);
    g.grid(g.seg(12), g.seg(7), (u, v) => { const a = u * 6.283, t = v * Math.PI, r = Math.sin(t) * (0.036 + 0.002 * Math.sin(a * 6)); return { p: [c0[0] + Math.cos(a) * r, c0[1] + Math.sin(a) * r, c0[2] - Math.cos(t) * 0.028 + 0.008], c: dim(hair, 0.8 + 0.2 * Math.sin(a * 6 + t * 3)), w: onHead }; }, {});
    if (style === "tail") g.grid(g.seg(10), g.seg(10), (u, v) => { const a = u * 6.283, r = (0.012 + 0.024 * Math.sin(Math.min(1, v * 1.25 + 0.12) * 2.6)) * (1 - 0.7 * smooth(0.75, 1, v)); return { p: [c0[0] + Math.cos(a) * r, c0[1] - v * 0.27 + 0.01, c0[2] + 0.028 * Math.sin(v * 2.4) + 0.014 + Math.sin(a) * r * 0.8], c: dim(hair, 0.75 + 0.22 * Math.sin(a * 5)), w: [[B.head, 1 - 0.6 * v], [B.neck, 0.6 * v]] }; }, {});
  }
  if (style === "cap") {
    const cc = hex(o.capColor || "#d42b2b");
    g.grid(g.seg(28), g.seg(8), (u, v) => { const th = around(u), ph = lerp(0.36, Math.PI / 2, v); return { p: head(th, ph, 0, 0.018 + 0.006 * smooth(0.36, 0.9, ph) + 0.0012 * Math.abs(Math.sin(th * 3))), c: dim(cc, 0.86 + 0.14 * v), w: onHead }; }, {});
    g.grid(g.seg(14), 4, (u, v) => { const th = lerp(-0.95, 0.95, u), e = head(th, 0.4, 0, 0.017), k = v * 0.075 * Math.cos(th * 1.35); return { p: [e[0] * (1 + 0.1 * v), e[1] - 0.004 - 0.012 * v * v - 0.02 * th * th * v, e[2] - k], c: dim(cc, 0.8), w: onHead }; }, { wrap: false });
  }
  return g.data();
}

/* ── who is in the café ── */
export const SKINS = ["#c68e66", "#a9704a", "#8d5b3c", "#6f4530", "#d8a57c", "#b57f58"];
const TOPS = ["#2f7fb8", "#d9d4c8", "#8f2f3a", "#2b2f36", "#4c7a5a", "#c9822f", "#54468f", "#b8bcc2", "#1f4c5c", "#9b3d63"];
const PANTS = ["#2c3b56", "#23262b", "#3f5877", "#5b5347", "#1d2a40"];
const HAIRS = ["#15100d", "#1d1512", "#2a1c15", "#0e0c0b"];
/** A repeatable look for person number i: no two regulars dress the same. */
export function look(i) {
  const f = [0, 1, 0, 0, 1, 0, 1, 0][i % 8], pick = (list, k) => list[((i * k + (i >> 2)) % list.length + list.length) % list.length];
  const topStyle = f ? ["tee", "shirt", "hoodie"][i % 3] : ["hoodie", "tee", "shirt", "tee"][(i >> 1) % 4];
  return {
    f, skin: pick(SKINS, 5), top: pick(TOPS, 7), topStyle, sleeve: topStyle === "hoodie" ? "long" : topStyle === "shirt" && i % 2 ? "long" : "short", pants: pick(PANTS, 3), shoes: pick(["#e9e8e4", "#25282c", "#b9402f", "#3c5a78"], 3), sole: "#efeee8",
    hair: f ? ["long", "tail", "bun", "long"][i % 4] : ["short", "side", "short", "buzz"][(i * 3) % 4], hairColor: pick(HAIRS, 3), beard: !f && i % 3 === 0, glasses: i % 7 === 5, h: 1 + (((i * 37) % 11) - 5) * 0.009 - f * 0.055,
  };
}
export const VISITOR = { f: 0, skin: "#b57f58", top: "#23292f", topStyle: "hoodie", sleeve: "long", pants: "#33465f", shoes: "#29aae4", sole: "#f7f7f4", hair: "side", hairColor: "#17110e", h: 1.01 };
export const STAFF = {
  counter: { f: 1, skin: "#c68e66", top: "#2b9fd6", topStyle: "shirt", sleeve: "short", pants: "#262a38", shoes: "#e9e8e4", hair: "tail", hairColor: "#1d1410", glasses: true, h: 0.96 },
  chef: { f: 0, skin: "#8d5b3c", top: "#6b7385", topStyle: "hoodie", sleeve: "long", pants: "#2b3a55", shoes: "#25282c", hair: "cap", capColor: "#c22a2a", apron: "#22262c", hairColor: "#0f0c0b", h: 0.98 },
};
