/**
 * Turns a soft shape, given as a distance function, into a mesh ("surface nets").  For things that can't be turned or
 * put together from boxes: hands, a game controller.  Pure numbers, runs in the worker, tested in hands.test.js.
 */

/** Join two shapes with a soft fold `k` metres wide between them. */
export const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** A round bar from a to b that gets thicker or thinner on the way: returns (x, y, z) → distance. */
export function bar(a, b, ra, rb = ra) {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, k = 1 / (dx * dx + dy * dy + dz * dz || 1e-9);
  return (x, y, z) => { const px = x - ax, py = y - ay, pz = z - az, t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) * k)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - ra - (rb - ra) * t; };
}
/** A squashed ball. */
export function egg(c, r) {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  return (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, d = (z - cz) / rz, k = Math.hypot(a, b, d), g = Math.hypot(a / rx, b / ry, d / rz); return k < 1e-6 ? -Math.min(rx, ry, rz) : (k * (k - 1)) / g; };
}

/**
 * @param f (x, y, z) → metres to the surface, negative inside @param box [x0, x1, y0, y1, z0, z1] @param h size of a cell
 * @returns { position, normal, index } as typed arrays
 */
export function sculpt(f, [x0, x1, y0, y1, z0, z1], h) {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, sy = nx, sz = nx * ny, d = new Float32Array(sz * nz), B = 4, far = h * B * 1.25;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { // where the surface is far away a rough look is enough
    const c = f(x0 + (i + B / 2) * h, y0 + (j + B / 2) * h, z0 + (k + B / 2) * h), skip = Math.abs(c) > far;
    for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) d[c2 * sz + b * sy + a] = skip ? c : f(x0 + a * h, y0 + b * h, z0 + c2 * h);
  }
  const at = new Int32Array(d.length).fill(-1), P = [], I = [], corner = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1], edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = k * sz + j * sy + i;
    let m = 0; for (let c = 0; c < 8; c++) if (d[o + corner[c]] < 0) m |= 1 << c;
    if (!m || m === 255) continue;
    let X = 0, Y = 0, Z = 0, n = 0;
    for (const [a, b] of edges) { // the middle of all places where the surface crosses the cell's edges
      const da = d[o + corner[a]], db = d[o + corner[b]]; if (da < 0 === db < 0) continue;
      const t = da / (da - db); X += (a & 1) + ((b & 1) - (a & 1)) * t; Y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; Z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    at[o] = P.length / 3; P.push(x0 + (i + X / n) * h, y0 + (j + Y / n) * h, z0 + (k + Z / n) * h);
  }
  const quad = (a, b, c, e, turn) => { if (a < 0 || b < 0 || c < 0 || e < 0) return; if (turn) I.push(a, c, b, a, e, c); else I.push(a, b, c, a, c, e); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = k * sz + j * sy + i, s = d[o] < 0;
    if (s !== d[o + 1] < 0) quad(at[o - sy - sz], at[o - sz], at[o], at[o - sy], !s);
    if (s !== d[o + sy] < 0) quad(at[o - 1 - sz], at[o - 1], at[o], at[o - sz], !s);
    if (s !== d[o + sz] < 0) quad(at[o - 1 - sy], at[o - sy], at[o], at[o - 1], !s);
  }
  const position = new Float32Array(P), normal = new Float32Array(P.length), e = h * 0.35;
  for (let q = 0; q < position.length; q += 3) { // onto the exact surface, with the exact direction it faces
    let x = position[q], y = position[q + 1], z = position[q + 2], n = [0, 1, 0];
    for (let pass = 0; pass < 3; pass++) {
      const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; n = [gx / l, gy / l, gz / l];
      if (pass < 2) { const v = Math.max(-h, Math.min(h, f(x, y, z))); x -= n[0] * v; y -= n[1] * v; z -= n[2] * v; }
    }
    position[q] = x; position[q + 1] = y; position[q + 2] = z; normal.set(n, q);
  }
  return { position, normal, index: new (position.length / 3 > 65535 ? Uint32Array : Uint16Array)(I) };
}
