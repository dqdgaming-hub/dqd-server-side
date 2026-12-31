/** Where a struck ball would go: sums for the aiming line at the pool table and the carrom board.  No three.js in here. */

/** How far from (x, z) in direction (dx, dz) until something `r` thick touches the cushion. */
export function toWall(x, z, dx, dz, r, hw, hd) {
  const a = dx > 1e-9 ? (hw - r - x) / dx : dx < -1e-9 ? (-hw + r - x) / dx : Infinity, b = dz > 1e-9 ? (hd - r - z) / dz : dz < -1e-9 ? (-hd + r - z) / dz : Infinity;
  return Math.max(0, Math.min(a, b));
}
/** The first body a ball of radius r meets on its way: { t, body } or null. */
function meets(bodies, x, z, dx, dz, r, skip) {
  let t = Infinity, body = null;
  for (const b of bodies) {
    if (!b.on || skip.includes(b)) continue;
    const ox = b.x - x, oz = b.z - z, ahead = ox * dx + oz * dz, sum = b.r + r, off = ox * ox + oz * oz - ahead * ahead;
    if (ahead <= 0 || off >= sum * sum) continue;
    const q = ahead - Math.sqrt(sum * sum - off);
    if (q < t) { t = q; body = b; }
  }
  return body && { t: Math.max(0, t), body };
}

/**
 * @param bodies of the table (tableSim.js) @param cue the ball that is struck @param a direction in radians
 * @returns { x, z: where it is when it touches, body: what it hits or null, to: [dx, dz, metres] the hit ball's way, own: [dx, dz] its own way after }
 */
export function guide(bodies, cue, a, { hw, hd }) {
  const dx = Math.cos(a), dz = Math.sin(a), hit = meets(bodies, cue.x, cue.z, dx, dz, cue.r, [cue]), wall = toWall(cue.x, cue.z, dx, dz, cue.r, hw, hd);
  if (!hit || hit.t > wall) return { x: cue.x + dx * wall, z: cue.z + dz * wall, body: null };
  const x = cue.x + dx * hit.t, z = cue.z + dz * hit.t, b = hit.body, l = Math.hypot(b.x - x, b.z - z) || 1, nx = (b.x - x) / l, nz = (b.z - z) / l, full = dx * nx + dz * nz;
  const next = meets(bodies, b.x, b.z, nx, nz, b.r, [cue, b]), far = Math.min(next ? next.t : Infinity, toWall(b.x, b.z, nx, nz, b.r, hw, hd));
  return { x, z, body: b, to: [nx, nz, far * Math.min(1, full * 1.4)], own: [dx - full * nx, dz - full * nz] };
}

/** The easiest ball to pocket: { a, body, score } — or simply the nearest one (score 0) when nothing is easy. */
export function easiest(bodies, cue, pockets, table) {
  let best = null, score = -Infinity, near = null, nd = Infinity;
  for (const b of bodies) {
    if (!b.on || b === cue) continue;
    const d = Math.hypot(b.x - cue.x, b.z - cue.z); if (d < nd) { nd = d; near = b; }
    for (const [px, pz] of pockets) {
      const l = Math.hypot(px - b.x, pz - b.z) || 1e-6, ux = (px - b.x) / l, uz = (pz - b.z) / l, gx = b.x - ux * (b.r + cue.r), gz = b.z - uz * (b.r + cue.r), gd = Math.hypot(gx - cue.x, gz - cue.z) || 1e-6, vx = (gx - cue.x) / gd, vz = (gz - cue.z) / gd, cut = vx * ux + vz * uz;
      if (cut < 0.3 || Math.abs(gx) > table.hw - cue.r || Math.abs(gz) > table.hd - cue.r) continue;
      const m = meets(bodies, cue.x, cue.z, vx, vz, cue.r, [cue, b]), n = meets(bodies, b.x, b.z, ux, uz, b.r, [cue, b]);
      if ((m && m.t < gd) || (n && n.t < l - b.r)) continue; // something in the way
      const s = cut / (0.35 + gd * 0.4 + l); if (s > score) { score = s; best = { a: Math.atan2(vz, vx), body: b, score: s }; }
    }
  }
  return best || (near && { a: Math.atan2(near.z - cue.z, near.x - cue.x), body: near, score: 0 });
}
