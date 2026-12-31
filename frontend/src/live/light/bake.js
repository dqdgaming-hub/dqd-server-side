/**
 * Works out how light really falls in the café: soft shadows, glow of the LED strips on the walls, daylight through
 * the front, light thrown back by floors and walls, darker corners.  It runs once (in live.worker.js) and is stored in
 * small textures, so the phone only looks the light up while you walk around instead of calculating it every frame.
 *
 * Two results: light maps for the big flat surfaces, and a grid of light probes in the air that lights the furniture
 * and the people (the layout three.js expects from a light probe grid: 9 colours per probe, 7 slices).
 */
const TAU = Math.PI * 2;
const EPS = 1e-4;

/** Repeatable, evenly spread pseudo-random numbers. */
function sequence(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

/** Pack the boxes for speed: [x0, y0, z0, x1, y1, z1] × n. */
export function pack(boxes) {
  const a = new Float32Array(boxes.length * 6);
  boxes.forEach((b, i) => a.set([b.x0, b.y0, b.z0, b.x1, b.y1, b.z1], i * 6));
  return a;
}

/** Is anything between point o and o + d (the ends don't count)? `own`: ignore the box the point itself is in. */
function shadowed(B, ox, oy, oz, dx, dy, dz, own = false) {
  const ix = 1 / (Math.abs(dx) < 1e-7 ? 1e-7 : dx), iy = 1 / (Math.abs(dy) < 1e-7 ? 1e-7 : dy), iz = 1 / (Math.abs(dz) < 1e-7 ? 1e-7 : dz);
  for (let i = 0; i < B.length; i += 6) {
    if (own && ox > B[i] - 0.02 && ox < B[i + 3] + 0.02 && oy > B[i + 1] - 0.02 && oy < B[i + 4] + 0.02 && oz > B[i + 2] - 0.02 && oz < B[i + 5] + 0.02) continue;
    let a = (B[i] - ox) * ix, b = (B[i + 3] - ox) * ix, lo = a < b ? a : b, hi = a < b ? b : a;
    if (hi <= 0.001 || lo >= 0.999) continue;
    a = (B[i + 1] - oy) * iy; b = (B[i + 4] - oy) * iy;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > lo) lo = a; if (b < hi) hi = b;
    if (lo > hi) continue;
    a = (B[i + 2] - oz) * iz; b = (B[i + 5] - oz) * iz;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > lo) lo = a; if (b < hi) hi = b;
    if (lo <= hi && hi > 0.001 && lo < 0.999) return true;
  }
  return false;
}

/** Turn every lamp into a few points; each carries its share of the light. `id` numbers the lamps. */
export function points(lamps) {
  const out = [];
  lamps.forEach((l, id) => { for (let i = 0; i < l.s; i++) out.push({ l, id, f: (i + 0.5) / l.s, share: 1 / l.s }); });
  return out;
}

const REACH = 1.1, RAYS = 10;
const DIRS = Array.from({ length: RAYS }, (_, i) => { // spread over the upper half of a sphere, for corner darkening
  const y = 0.12 + (0.86 * (i + 0.5)) / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/**
 * Most boxes can't be between a given corner of the room and a given lamp.  The room is cut into 1 m cells, and each
 * cell remembers, per lamp, the few boxes that could be — worked out the first time it is asked for.
 */
export function nearby(B) {
  const cells = new Map();
  const pick = (x0, y0, z0, x1, y1, z1) => {
    const out = [];
    for (let i = 0; i < B.length; i += 6) if (B[i] < x1 && B[i + 3] > x0 && B[i + 1] < y1 && B[i + 4] > y0 && B[i + 2] < z1 && B[i + 5] > z0) for (let j = 0; j < 6; j++) out.push(B[i + j]);
    return new Float32Array(out);
  };
  return (px, py, pz) => {
    const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz), key = (x + 64) * 65536 + (y + 8) * 256 + z + 64;
    let c = cells.get(key);
    if (!c) {
      c = {
        close: pick(x - REACH, y - REACH, z - REACH, x + 1 + REACH, y + 1 + REACH, z + 1 + REACH), lamps: [],
        lamp(q) {
          if (this.lamps[q.id]) return this.lamps[q.id];
          const { p, u, v } = q.l, r = [0, 1, 2].map((a) => Math.abs(u[a]) + Math.abs(v[a]));
          return (this.lamps[q.id] = pick(Math.min(x, p[0] - r[0]), Math.min(y, p[1] - r[1]), Math.min(z, p[2] - r[2]), Math.max(x + 1, p[0] + r[0]), Math.max(y + 1, p[1] + r[1]), Math.max(z + 1, p[2] + r[2])));
        },
      };
      cells.set(key, c);
    }
    return c;
  };
}

/**
 * Light arriving straight from the lamps at a point that faces `n`, with soft shadows.  Writes r, g, b into out[o…] and
 * how open the point is (1 = nothing close by, 0 = deep in a corner) into the fourth place.
 */
function gather(out, o, near, pts, px, py, pz, nx, ny, nz, rnd) {
  let r = 0, g = 0, b = 0;
  const ox = px + nx * 0.012, oy = py + ny * 0.012, oz = pz + nz * 0.012, cell = near(ox, oy, oz);
  const j1 = rnd() - 0.5, j2 = rnd() - 0.5;
  for (const q of pts) {
    const l = q.l, a = (q.f + j1 / l.s) * 2 - 1, c = j2 * 2;
    const dx = l.p[0] + l.u[0] * a + l.v[0] * c - ox, dy = l.p[1] + l.u[1] * a + l.v[1] * c - oy, dz = l.p[2] + l.u[2] * a + l.v[2] * c - oz;
    const cos = dx * nx + dy * ny + dz * nz;
    if (cos <= 0) continue;
    const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
    let e = (cos / d) * q.share / (d2 + 0.12);
    if (l.n) { const f = -(dx * l.n[0] + dy * l.n[1] + dz * l.n[2]) / d; if (f <= 0) continue; e *= f; }
    if (e * (l.c[0] + l.c[1] + l.c[2]) < 0.002 || shadowed(cell.lamp(q), ox, oy, oz, dx, dy, dz)) continue;
    r += l.c[0] * e; g += l.c[1] * e; b += l.c[2] * e;
  }
  // corner darkening: how much of the half-sphere above this point is open within reach
  const tx = Math.abs(ny) > 0.9 ? 1 : 0, ty = tx ? 0 : 1;
  let ux = ty * nz - 0 * ny, uy = 0 * nx - tx * nz, uz = tx * ny - ty * nx;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
  const turn = rnd() * TAU, ct = Math.cos(turn), st = Math.sin(turn);
  let open = 0, all = 0;
  for (const [x, y, z] of DIRS) {
    const a = x * ct - z * st, c = x * st + z * ct;
    all += y;
    if (!shadowed(cell.close, ox, oy, oz, (ux * a + nx * y + vx * c) * REACH, (uy * a + ny * y + vy * c) * REACH, (uz * a + nz * y + vz * c) * REACH)) open += y;
  }
  out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = open / all;
}

/** Direct light on a flat rectangle: origin o, edges u and v (metres), facing n. Returns { w, h, f } (4 numbers per point). */
export function lampsOn(s, pts, near) {
  const w = Math.max(2, Math.round(Math.hypot(...s.u) * s.res)), h = Math.max(2, Math.round(Math.hypot(...s.v) * s.res)), f = new Float32Array(w * h * 4), rnd = sequence(w * 31 + h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = (i + 0.5) / w, b = (j + 0.5) / h;
    gather(f, (j * w + i) * 4, near, pts, s.o[0] + s.u[0] * a + s.v[0] * b, s.o[1] + s.u[1] * a + s.v[1] * b, s.o[2] + s.u[2] * a + s.v[2] * b, s.n[0], s.n[1], s.n[2], rnd);
  }
  return { w, h, f: soften(soften(f, w, h), w, h) };
}
/**
 * What a lit surface throws back into the room: cut into patches of about 2 m that act like large faint lamps.
 * `back`: share of red, green and blue light it reflects.
 */
export function thrownBack(s, { w, h, f }, id) {
  const lu = Math.hypot(...s.u), lv = Math.hypot(...s.v), cols = Math.max(1, Math.round(lu / 2)), rows = Math.max(1, Math.round(lv / 2)), area = (lu / cols) * (lv / rows), out = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const c = [0, 0, 0], a = (x + 0.5) / cols, b = (y + 0.5) / rows;
    let n = 0;
    for (let j = Math.floor((y / rows) * h); j < ((y + 1) / rows) * h; j++) for (let i = Math.floor((x / cols) * w); i < ((x + 1) / cols) * w; i++) { const o = (Math.min(h - 1, j) * w + Math.min(w - 1, i)) * 4; for (let k = 0; k < 3; k++) c[k] += f[o + k]; n++; }
    const give = c.map((v, k) => ((v / n) * s.back[k] * area) / Math.PI);
    if (give[0] + give[1] + give[2] < 0.01) continue;
    const l = { p: [0, 1, 2].map((k) => s.o[k] + s.u[k] * a + s.v[k] * b + s.n[k] * 0.02), u: [0, 0, 0], v: [0, 0, 0], n: s.n, c: give, s: 1, out: !!s.outside, wide: area / Math.PI };
    out.push({ l, id: id++, f: 0.5, share: 1 });
  }
  return out;
}

/** The finished light map (sRGB bytes): direct light plus what the room throws back, less in corners and under things. */
export const RANGE = 3.2; // brightest light a map can hold
export function finish(s, { w, h, f }, room) {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = (i + 0.5) / w, b = (j + 0.5) / h, o = (j * w + i) * 4, k = f[o + 3], e = room(s.o[0] + s.u[0] * a + s.v[0] * b, s.o[1] + s.u[1] * a + s.v[1] * b, s.o[2] + s.u[2] * a + s.v[2] * b, s.n[0], s.n[1], s.n[2]);
    for (let c = 0; c < 3; c++) { const v = Math.min(1, (f[o + c] * (0.7 + 0.3 * k) + e[c] * (0.2 + 0.8 * k * k)) / RANGE); data[o + c] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
    data[o + 3] = 255;
  }
  return { w, h, data };
}
/** Smooth the grain of the soft shadows, but keep real edges. */
function soften(f, w, h) {
  const out = new Float32Array(f.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 4, lum = f[o] + f[o + 1] + f[o + 2] + 0.02;
    let r = 0, g = 0, b = 0, d = 0, n = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      const a = i + x, c = j + y;
      if (a < 0 || c < 0 || a >= w || c >= h) continue;
      const q = (c * w + a) * 4, l2 = f[q] + f[q + 1] + f[q + 2] + 0.02, k = (x && y ? 0.5 : x || y ? 0.75 : 1) * Math.min(lum / l2, l2 / lum);
      r += f[q] * k; g += f[q + 1] * k; b += f[q + 2] * k; d += f[q + 3] * k; n += k;
    }
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = d / n;
  }
  return out;
}

/* ── probes: light arriving from every direction at points in the air ── */
const halfTable = { f: new Float32Array(1), u: null };
halfTable.u = new Uint32Array(halfTable.f.buffer);
/** 32-bit → 16-bit float. */
export function half(v) {
  halfTable.f[0] = v;
  const x = halfTable.u[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? sign : sign | (((m | 0x800000) >> (1 - e)) + 0x1000 >> 13);
  return e >= 31 ? sign | 0x7bff : sign | (e << 10) + ((m + 0x1000) >> 13);
}

/**
 * Light from every side at a grid of points in the air, as 9 colours per point.
 * @param g { min: [x, y, z], max: [x, y, z], res: [nx, ny, nz] } @param amb light that is everywhere
 */
export function bakeAir(g, B, pts, near = nearby(B), amb = [0, 0, 0]) {
  const [nx, ny, nz] = g.res, N = nx * ny * nz, sh = new Float32Array(N * 27), ok = new Uint8Array(N);
  const step = [0, 1, 2].map((a) => (g.max[a] - g.min[a]) / g.res[a]);
  let i = 0;
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    const px = g.min[0] + (x + 0.5) * step[0], py = g.min[1] + (y + 0.5) * step[1], pz = g.min[2] + (z + 0.5) * step[2];
    let buried = false;
    for (let b = 0; b < B.length && !buried; b += 6) buried = px > B[b] && px < B[b + 3] && py > B[b + 1] && py < B[b + 4] && pz > B[b + 2] && pz < B[b + 5];
    if (buried) continue;
    ok[i] = 1;
    const o = i * 27, cell = near(px, py, pz);
    const add = (r, gg, b, dx, dy, dz) => {
      const Y = [0.282095, 0.488603 * dy, 0.488603 * dz, 0.488603 * dx, 1.092548 * dx * dy * SOFT, 1.092548 * dy * dz * SOFT, 0.315392 * (3 * dz * dz - 1) * SOFT, 1.092548 * dx * dz * SOFT, 0.546274 * (dx * dx - dy * dy) * SOFT];
      for (let c = 0; c < 9; c++) { sh[o + c * 3] += r * Y[c]; sh[o + c * 3 + 1] += gg * Y[c]; sh[o + c * 3 + 2] += b * Y[c]; }
    };
    for (const q of pts) {
      const l = q.l, a = q.f * 2 - 1, dx = l.p[0] + l.u[0] * a - px, dy = l.p[1] + l.u[1] * a - py, dz = l.p[2] + l.u[2] * a - pz;
      const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || EPS;
      let e = q.share / (d2 + (l.wide || 0.3));
      if (l.n) { const f = -(dx * l.n[0] + dy * l.n[1] + dz * l.n[2]) / d; if (f <= 0) continue; e *= f; }
      if (e * (l.c[0] + l.c[1] + l.c[2]) < 0.002 || shadowed(cell.lamp(q), px, py, pz, dx, dy, dz)) continue;
      add(l.c[0] * e, l.c[1] * e, l.c[2] * e, dx / d, dy / d, dz / d);
    }
    // ambient light: a touch brighter from above than from the floor
    const A = 1 / (0.282095 * Math.PI);
    sh[o] += amb[0] * A; sh[o + 1] += amb[1] * A; sh[o + 2] += amb[2] * A;
    for (let c = 0; c < 3; c++) sh[o + 3 + c] += amb[c] * 0.35;
  }
  // probes that ended up inside a wall or a sofa take over their neighbours' light
  for (let pass = 0; pass < 4; pass++) {
    const was = ok.slice();
    i = 0;
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (was[i]) continue;
      let n = 0;
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = x + a, Y = y + b, Z = z + c;
        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const m = (Z * ny + Y) * nx + X;
        if (!was[m]) continue;
        n++;
        for (let t = 0; t < 27; t++) sh[i * 27 + t] += sh[m * 27 + t];
      }
      if (n) { ok[i] = 1; for (let t = 0; t < 27; t++) sh[i * 27 + t] /= n; }
    }
  }
  return sh;
}
/** Pack 9 colours into 7 blocks of slices, each with a copied slice at both ends (three.js' own layout): nx × ny × 7·(nz + 2), 4 half floats each. */
export function packAir(g, sh) {
  const [nx, ny, nz] = g.res, deep = nz + 2, tex = new Uint16Array(nx * ny * 7 * deep * 4);
  for (let t = 0; t < 7; t++) for (let z = -1; z <= nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const src = ((Math.min(nz - 1, Math.max(0, z)) * ny + y) * nx + x) * 27, dst = (((t * deep + z + 1) * ny + y) * nx + x) * 4;
    for (let c = 0; c < 4; c++) { const v = t * 4 + c; tex[dst + c] = v < 27 ? half(sh[src + v]) : 0; }
  }
  return tex;
}
const SOFT = 0.62; // keeps a single bright lamp from casting a dark "echo" on the far side

/** Looks light up in the air: (point, direction it faces) → [r, g, b] (the same array every time). */
export function lookup(grids, air) {
  const G = grids.map((g, i) => ({ ...g, sh: air[i], step: [0, 1, 2].map((a) => (g.max[a] - g.min[a]) / g.res[a]) })), c = new Float32Array(27), out = [0, 0, 0];
  const f = (p, d, m, s, k) => Math.min(k - 1, Math.max(0, (p + d * s * 0.5 - m) / s - 0.5));
  return (px, py, pz, nx, ny, nz) => {
    let g = null;
    for (const k of G) {
      const x = px + nx * k.step[0] * 0.5, y = py + ny * k.step[1] * 0.5, z = pz + nz * k.step[2] * 0.5;
      if (x >= k.min[0] - 0.01 && x <= k.max[0] + 0.01 && y >= k.min[1] - 0.3 && y <= k.max[1] + 0.3 && z >= k.min[2] - 0.01 && z <= k.max[2] + 0.01) g = k;
    }
    g ||= G.find((k) => k.outside); // treetops, neighbours and roofs: the nearest light outside
    if (!g) { out[0] = 0.02; out[1] = 0.024; out[2] = 0.03; return out; }
    const [X, Y, Z] = g.res, x = f(px, nx, g.min[0], g.step[0], X), y = f(py, ny, g.min[1], g.step[1], Y), z = f(pz, nz, g.min[2], g.step[2], Z);
    const x0 = Math.min(X - 2, Math.floor(x)), y0 = Math.min(Y - 2, Math.floor(y)), z0 = Math.min(Z - 2, Math.floor(z)), fx = x - x0, fy = y - y0, fz = z - z0;
    c.fill(0);
    for (let q = 0; q < 8; q++) {
      const w = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz);
      if (w < 1e-4) continue;
      const o = (((z0 + (q >> 2)) * Y + y0 + ((q >> 1) & 1)) * X + x0 + (q & 1)) * 27;
      for (let t = 0; t < 27; t++) c[t] += g.sh[o + t] * w;
    }
    for (let t = 0; t < 3; t++) out[t] = Math.max(0, c[t] * 0.886227 + 1.023328 * (c[3 + t] * ny + c[6 + t] * nz + c[9 + t] * nx) + 0.858086 * (c[12 + t] * nx * ny + c[15 + t] * ny * nz + c[21 + t] * nx * nz) + c[18 + t] * (0.743125 * nz * nz - 0.247708) + c[24 + t] * 0.429043 * (nx * nx - ny * ny));
    return out;
  };
}

/**
 * Light on the furniture, one value per corner point: taken from the probes, darker where something stands close by.
 * pos: 3 floats per point, nor: 4 signed bytes per point.  Returns 4 bytes per point (square root of light / RANGE).
 */
export function lightPoints(pos, nor, look, near, quick = false) {
  const n = pos.length / 3, out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
    let nx = nor[i * 4], ny = nor[i * 4 + 1], nz = nor[i * 4 + 2];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const e = look(px, py, pz, nx, ny, nz);
    if (quick) { for (let t = 0; t < 3; t++) out[i * 4 + t] = Math.min(255, Math.sqrt((e[t] * 0.85) / RANGE) * 255); out[i * 4 + 3] = 255; continue; }
    // how much of the half-sphere above the point is open: the floor and things close by take light away
    const ox = px + nx * 0.03, oy = py + ny * 0.03, oz = pz + nz * 0.03, cell = near(ox, oy, oz), close = cell.close;
    const tx = Math.abs(ny) > 0.9 ? 1 : 0, ty = tx ? 0 : 1;
    let ux = ty * nz, uy = -tx * nz, uz = tx * ny - ty * nx;
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    let open = 0, all = 0;
    for (let q = 0; q < RAYS; q++) {
      const [a, h, d] = DIRS[q], reach = 0.75, dx = (ux * a + nx * h + vx * d) * reach, dy = (uy * a + ny * h + vy * d) * reach, dz = (uz * a + nz * h + vz * d) * reach;
      all += h;
      if (oy + dy > 0 && !shadowed(close, ox, oy, oz, dx, dy, dz, true)) open += h;
    }
    const k = 0.42 + 0.58 * (open / all);
    for (let t = 0; t < 3; t++) out[i * 4 + t] = Math.min(255, Math.sqrt((e[t] * k) / RANGE) * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}

/**
 * Everything at once.  `points` are the corners of the furniture: [{ pos, nor }, …].
 * Returns { surfaces: { name: { w, h, data } }, probes: [half floats], air: [numbers], points: [bytes] }.
 */
export function bake({ boxes, lamps, surfaces, grids, points: parts = [], quick = false }) {
  const B = pack(boxes), near = nearby(B), all = points(lamps), out = { surfaces: {}, probes: [], air: [], points: [] };
  const mine = (list, x) => list.filter((q) => !!q.l.out === !!x.outside); // street lamps outside, café lamps inside
  // straight from the lamps → thrown back by floor and walls → both together
  const straight = surfaces.map((s) => lampsOn(s, mine(all, s), near)), back = [];
  surfaces.forEach((s, i) => back.push(...thrownBack(s, straight[i], lamps.length + back.length)));
  const soft = grids.map((g) => bakeAir(g, B, mine(back, g), near, g.amb)), room = lookup(grids, soft);
  surfaces.forEach((s, i) => { out.surfaces[s.name] = finish(s, straight[i], room); });
  grids.forEach((g, i) => { const sh = bakeAir(g, B, mine(all, g), near); for (let k = 0; k < sh.length; k++) sh[k] += soft[i][k]; out.air.push(sh); out.probes.push(packAir(g, sh)); });
  const look = lookup(grids, out.air);
  out.more = (p) => lightPoints(p.pos, p.nor, look, near, quick); // furniture that turns up later
  for (const p of parts) out.points.push(out.more(p));
  return out;
}
