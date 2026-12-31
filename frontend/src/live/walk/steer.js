/**
 * Walking about: sliding along walls and furniture, keeping the camera out of walls, and finding a route to a place.
 * Pure maths on the solids from plan.js — no three.js, no DOM — so it is tested with `npm test`.
 */
import { BODY, BOUNDS, EYE } from "./plan.js";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const inside = (b, x, z, r) => x >= b.x0 + r && x <= b.x1 - r && z >= b.z0 + r && z <= b.z1 - r;
/** Standing room: the café floor, the doorway or the pavement (they overlap at the door). */
const allowed = (x, z, r) => BOUNDS.some((b) => inside(b, x, z, r));

/** Push a circle out of one solid. Returns true when it had to move. */
function pushOut(p, s, r) {
  if (s.rx) {
    const ax = s.rx + r, az = s.rz + r, dx = p.x - s.x, dz = p.z - s.z;
    const k = Math.hypot(dx / ax, dz / az);
    if (k >= 1) return false;
    if (k < 1e-4) { p.z += az; return true; }
    p.x = s.x + dx / k; p.z = s.z + dz / k;
    return true;
  }
  const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1);
  const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; return true; }
  // the centre is inside the box: leave by the nearest side
  const out = [[p.x - s.x0, -1, 0], [s.x1 - p.x, 1, 0], [p.z - s.z0, 0, -1], [s.z1 - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
  if (out[1]) p.x = out[1] < 0 ? s.x0 - r : s.x1 + r; else p.z = out[2] < 0 ? s.z0 - r : s.z1 + r;
  return true;
}

/**
 * Take a step of (dx, dz) from p, sliding along whatever is in the way. `people` are other circles { x, z }.
 * Returns { x, z, hit } — hit is the solid that stopped the step (used for the "staff only" hint).
 */
export function step(p, dx, dz, world, { r = BODY, people = [] } = {}) {
  const q = { x: p.x, z: p.z };
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
  let hit = null;
  for (let i = 0; i < n; i++) {
    const ox = q.x, oz = q.z;
    q.x += dx / n; q.z += dz / n;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const s of world) if (pushOut(q, s, r)) { moved = true; hit = s; }
      for (const o of people) if (pushOut(q, { x: o.x, z: o.z, rx: 0.2, rz: 0.2 }, r)) moved = true;
      if (!moved) break;
    }
    if (!allowed(q.x, q.z, r)) {
      // slide along the edge of the allowed floor: try each direction on its own
      if (allowed(q.x, oz, r)) q.z = oz; else if (allowed(ox, q.z, r)) q.x = ox; else { q.x = ox; q.z = oz; }
      if (world.some((s) => pushOut({ x: q.x, z: q.z }, s, r - 0.01))) { q.x = ox; q.z = oz; } // squeezed between two things: stay put
    }
  }
  return { x: q.x, z: q.z, hit };
}

export function blocked(x, z, world, r = BODY) {
  if (!allowed(x, z, r)) return true;
  const p = { x, z };
  for (const s of world) { if (pushOut(p, s, r)) return true; }
  return false;
}

/** How far (0…1) a camera can move from a towards b before a wall is in the way; stops `pad` metres short of it. */
export function sight(a, b, world, pad = 0.18) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1e-6;
  let t = 1;
  for (const s of world) {
    if (s.y1 < EYE) continue;
    const x0 = s.rx ? s.x - s.rx : s.x0, x1 = s.rx ? s.x + s.rx : s.x1, z0 = s.rz ? s.z - s.rz : s.z0, z1 = s.rz ? s.z + s.rz : s.z1;
    let lo = 0, hi = t;
    for (const [o, d, m0, m1] of [[a.x, dx, x0 - pad, x1 + pad], [a.z, dz, z0 - pad, z1 + pad]]) {
      if (Math.abs(d) < 1e-9) { if (o < m0 || o > m1) { lo = 2; break; } continue; }
      const p = (m0 - o) / d, q = (m1 - o) / d;
      lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
    }
    if (lo <= hi && lo < t && lo * len > 1e-6) t = lo;
  }
  return t;
}

/* ── finding a way: A* on a fine grid of the free floor, then the corners pulled tight ── */
const CELL = 0.15;
export function makeGrid(world, r = BODY + 0.04) {
  const x0 = Math.min(...BOUNDS.map((b) => b.x0)), x1 = Math.max(...BOUNDS.map((b) => b.x1));
  const z0 = Math.min(...BOUNDS.map((b) => b.z0)), z1 = Math.max(...BOUNDS.map((b) => b.z1));
  const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL);
  const free = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (!blocked(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL, world, r)) free[j * nx + i] = 1;
  return { x0, z0, nx, nz, free, world, r };
}
const cellOf = (g, p) => [clamp(Math.floor((p.x - g.x0) / CELL), 0, g.nx - 1), clamp(Math.floor((p.z - g.z0) / CELL), 0, g.nz - 1)];
function nearestFree(g, p) {
  const [ci, cj] = cellOf(g, p);
  for (let r = 0; r < 12; r++) {
    let best = null, bd = Infinity;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= g.nx || j >= g.nz || !g.free[j * g.nx + i]) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bd) { bd = d; best = j * g.nx + i; }
    }
    if (best !== null) return best;
  }
  return null;
}
/** Can someone walk straight from a to b? */
export function clear(g, a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.07);
  for (let i = 1; i < n; i++) if (blocked(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, g.world, g.r - 0.035)) return false;
  return true;
}
/** Route from one point to another as a list of points to walk through, or null when there is no way. */
export function route(map, from, to) {
  const g = typeof map === "function" ? map() : map;
  const s = nearestFree(g, from), e = nearestFree(g, to);
  if (s === null || e === null) return null;
  const N = g.nx * g.nz, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const ex = e % g.nx, ez = Math.floor(e / g.nx);
  const h = (c) => { const dx = Math.abs((c % g.nx) - ex), dz = Math.abs(Math.floor(c / g.nx) - ez); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
  const heap = [[h(s), s]];
  const push = (it) => { let i = heap.push(it) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top;
  };
  cost[s] = 0;
  while (heap.length) {
    const c = pop()[1];
    if (done[c]) continue;
    if (c === e) break;
    done[c] = 1;
    const i = c % g.nx, j = Math.floor(c / g.nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= g.nx || b >= g.nz) continue;
      const n = b * g.nx + a;
      if (!g.free[n] || done[n] || (di && dj && (!g.free[j * g.nx + a] || !g.free[b * g.nx + i]))) continue;
      const w = cost[c] + (di && dj ? 1.4142 : 1);
      if (w < cost[n]) { cost[n] = w; prev[n] = c; push([w + h(n), n]); }
    }
  }
  if (cost[e] === Infinity) return null;
  const pts = [];
  for (let c = e; c !== -1; c = prev[c]) pts.unshift({ x: g.x0 + ((c % g.nx) + 0.5) * CELL, z: g.z0 + (Math.floor(c / g.nx) + 0.5) * CELL });
  if (!blocked(to.x, to.z, g.world, g.r - 0.035)) pts.push({ x: to.x, z: to.z });
  const out = [];
  let a = { x: from.x, z: from.z };
  for (let i = 0; i < pts.length;) {
    let k = pts.length - 1;
    while (k > i && !clear(g, a, pts[k])) k--;
    out.push(pts[k]); a = pts[k]; i = k + 1;
  }
  return out;
}

/** Shortest turn from one heading to another, in radians (−π…π). */
export const turnTo = (from, to) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
/** Smooth approach that behaves the same at any frame rate. */
export const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
