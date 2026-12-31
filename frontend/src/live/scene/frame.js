/** Pure sums for the view from above: how far away the camera must be, and where labels go so they don't overlap. */

/**
 * Camera distance and aim so that a box { x0, x1, y0, y1, z0, z1 } just fills the picture.
 * @param theta direction of the camera around the box (0 = from the entrance side, + = from the right)
 * @param phi how steeply it looks down (radians above the horizon) @param tx, ty half-width and half-height of the view at 1 m
 */
export function fitBox(box, theta, phi, tx, ty) {
  const f = [-Math.sin(theta) * Math.cos(phi), -Math.sin(phi), -Math.cos(theta) * Math.cos(phi)], r = [Math.cos(theta), 0, -Math.sin(theta)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], c = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let A = -Infinity, B = -Infinity, C = -Infinity, E = -Infinity;
  for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1]) {
    const p = [x - c[0], y - c[1], z - c[2]], a = dot(p, r) / tx, b = dot(p, u) / ty, d = dot(p, f);
    A = Math.max(A, a - d); B = Math.max(B, -a - d); C = Math.max(C, b - d); E = Math.max(E, -b - d);
  }
  const ox = (tx * (A - B)) / 2, oy = (ty * (C - E)) / 2;
  return { dist: Math.max((A + B) / 2, (C + E) / 2), at: [0, 1, 2].map((i) => c[i] + r[i] * ox + u[i] * oy) };
}

/**
 * Nudge labels apart. list: [{ x, y, w, h, fixed? }] — x, y = middle of the bottom edge, in pixels; changed in place.
 * They stay inside width × height minus `inset` { top, bottom, side }.
 */
export function spread(list, width, height, inset = { top: 4, bottom: 4, side: 4 }, gap = 4) {
  const keep = (l) => { l.x = Math.min(width - inset.side - l.w / 2, Math.max(inset.side + l.w / 2, l.x)); l.y = Math.min(height - inset.bottom, Math.max(inset.top + l.h, l.y)); };
  list.forEach(keep);
  for (let pass = 0; pass < 14; pass++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x), oy = a.y > b.y ? b.y - (a.y - a.h) + gap : a.y - (b.y - b.h) + gap;
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) { const s = a.x <= b.x ? -1 : 1; a.x += (s * ox) / 2; b.x -= (s * ox) / 2; } else { const s = a.y <= b.y ? -1 : 1; a.y += (s * oy) / 2; b.y -= (s * oy) / 2; }
      keep(a); keep(b);
    }
    if (!moved) break;
  }
  return list;
}
