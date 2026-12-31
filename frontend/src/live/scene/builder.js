/**
 * Collects hundreds of boxes, cylinders and rods into a handful of big meshes, one per material, so a phone draws the
 * whole café in a few dozen steps instead of several hundred.
 *
 * A "skin" is [bucket, colour]: the bucket picks the material (matte, satin, metal, wood, fabric, glow …, see
 * materials.js), the colour is stored per corner.  UVs are in metres, so wood grain and cloth have the same size everywhere.
 */
import * as THREE from "three";

const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), local = new THREE.Matrix4(), full = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
const colours = new Map();
const rgb = (c) => { let x = colours.get(c); if (!x) { const k = new THREE.Color(c); colours.set(c, (x = [k.r, k.g, k.b])); } return x; };

class Bucket {
  constructor(lit) { this.n = 0; this.f = 0; this.lit = lit; this.size(1024, 3072); }
  size(verts, faces) {
    const grow = (a, T, len) => { const b = new T(len); if (a) b.set(a); return b; };
    this.pos = grow(this.pos, Float32Array, verts * 3); this.nor = grow(this.nor, Float32Array, verts * 3); this.uv = grow(this.uv, Float32Array, verts * 2); this.col = grow(this.col, Float32Array, verts * 3);
    this.cut = grow(this.cut, Uint8Array, verts);
    if (this.lit) this.uv1 = grow(this.uv1, Float32Array, verts * 2);
    this.idx = grow(this.idx, Uint32Array, faces);
  }
  room(verts, faces) {
    if ((this.n + verts) * 3 > this.pos.length || this.f + faces > this.idx.length) this.size(Math.max(this.pos.length / 3 * 2, this.n + verts), Math.max(this.idx.length * 2, this.f + faces));
  }
}

export class Builder {
  /** @param round segments on rounded edges (2 = smooth, 1 = lighter for phones) */
  constructor(round = 2) {
    this.round = round; this.buckets = new Map(); this.m = new THREE.Matrix4(); this.tag = ""; this.no = 255;
    this.step = 0.5; // big faces are cut into pieces of this size (metres), so that the light can change across them
    this.shift = 0; this.only = null; // for the street: added to every u (see townShader.js), and one bucket for everything
  }

  /** Run fn with everything it adds placed at x, y, z and turned by ry (radians). */
  at(x, y, z, ry, fn, rx = 0, rz = 0, s = 1) {
    const was = this.m.clone();
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)));
    fn(this);
    this.m.copy(was);
    return this;
  }
  /** Run fn with its parts belonging to wall `no` (see CUT in building.js), so the overview can lower that wall. */
  on(no, fn) { const was = [this.tag, this.no]; this.tag = "#cut"; this.no = no; fn(this); [this.tag, this.no] = was; return this; }

  bucket(name, lit = false) {
    const key = this.only || name + this.tag;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = new Bucket(lit)));
    return b;
  }
  place(x, y, z, rx, ry, rz) { local.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one); full.multiplyMatrices(this.m, local); nm.getNormalMatrix(full); }
  vert(b, x, y, z, nx, ny, nz, u, w, c) {
    const i = b.n++, j = i * 3;
    v.set(x, y, z).applyMatrix4(full); n.set(nx, ny, nz).applyMatrix3(nm).normalize();
    b.pos[j] = v.x; b.pos[j + 1] = v.y; b.pos[j + 2] = v.z; b.nor[j] = n.x; b.nor[j + 1] = n.y; b.nor[j + 2] = n.z; b.col[j] = c[0]; b.col[j + 1] = c[1]; b.col[j + 2] = c[2];
    b.uv[i * 2] = u + this.shift; b.uv[i * 2 + 1] = w; b.cut[i] = this.no;
    return i;
  }
  quads(b, base, cols, rows) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = base + r * (cols + 1) + c, d = a + cols + 1;
      b.idx[b.f++] = a; b.idx[b.f++] = a + 1; b.idx[b.f++] = d; b.idx[b.f++] = a + 1; b.idx[b.f++] = d + 1; b.idx[b.f++] = d;
    }
  }
  /** One rectangle: centre o, half-edges a and b (its front is a × b), cut into pieces so the light can change across it. */
  sheet(skin, o, a, b, step = this.step) {
    const la = Math.hypot(...a) * 2, lb = Math.hypot(...b) * 2, cols = Math.max(1, Math.min(24, Math.ceil(la / step))), rows = Math.max(1, Math.min(24, Math.ceil(lb / step)));
    const k = this.bucket(skin[0]), c = rgb(skin[1]), swap = lb > la, N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    k.room((cols + 1) * (rows + 1), cols * rows * 6);
    const base = k.n;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= cols; i++) {
      const s = (i / cols) * 2 - 1, t = (r / rows) * 2 - 1, uu = (s * la) / 2, vv = (t * lb) / 2;
      this.vert(k, o[0] + a[0] * s + b[0] * t, o[1] + a[1] * s + b[1] * t, o[2] + a[2] * s + b[2] * t, N[0], N[1], N[2], swap ? vv : uu, swap ? uu : vv, c);
    }
    this.quads(k, base, cols, rows);
  }
  /** One flat piece: corner o, edges a and b (its front is a × b), pattern coordinates uv = [u0, v0, u1, v1]. */
  piece(skin, o, a, b, uv, cols = 1, rows = 1) {
    full.copy(this.m); nm.getNormalMatrix(full);
    const k = this.bucket(skin[0]), c = rgb(skin[1]), N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    k.room((cols + 1) * (rows + 1), cols * rows * 6);
    const base = k.n;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= cols; i++) { const s = i / cols, t = r / rows; this.vert(k, o[0] + a[0] * s + b[0] * t, o[1] + a[1] * s + b[1] * t, o[2] + a[2] * s + b[2] * t, N[0], N[1], N[2], uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t, c); }
    this.quads(k, base, cols, rows);
    return this;
  }
  /** A flat shape with corners pts = [[x, y, z, u, v], …], counter-clockwise seen from its front. */
  poly(skin, pts) {
    full.copy(this.m); nm.getNormalMatrix(full);
    const k = this.bucket(skin[0]), c = rgb(skin[1]), [p, q, r] = pts, a = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], b = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    k.room(pts.length, (pts.length - 2) * 3);
    const base = k.n;
    for (const t of pts) this.vert(k, t[0], t[1], t[2], a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], t[3] || 0, t[4] || 0, c);
    for (let i = 2; i < pts.length; i++) { k.idx[k.f++] = base; k.idx[k.f++] = base + i - 1; k.idx[k.f++] = base + i; }
    return this;
  }
  /** A flat disc facing +x (side 1) or −x (side −1). */
  disc(skin, r, x, y, z, side, seg = 12) {
    return this.poly(skin, Array.from({ length: seg }, (_, i) => { const a = (-side * i * Math.PI * 2) / seg; return [x, y + Math.sin(a) * r, z + Math.cos(a) * r]; }));
  }
  /**
   * A body made of cross-sections (cars): rings = [[[x, y], …], …] at the places zs, from the bottom up on the right
   * side; the left side is its mirror image.  skin(i, j) = [skin, shift] of the piece between ring i and i + 1.
   * `ends`: the same for the flat piece that closes it at the front (−z) and at the back, null = open.
   */
  loft(zs, rings, skin, ends = []) {
    full.copy(this.m); nm.getNormalMatrix(full);
    const rows = zs.length, cols = rings[0].length, P = (i, j) => { const a = rings[Math.max(0, Math.min(rows - 1, i))][Math.max(0, Math.min(cols - 1, j))]; return [a[0], a[1], zs[Math.max(0, Math.min(rows - 1, i))]]; };
    const N = (i, j) => { const a = P(i - 1, j), b = P(i + 1, j), c = P(i, j - 1), d = P(i, j + 1), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; if (j === cols - 1) { w[0] = -1; w[1] = 0; w[2] = 0; } return [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]; };
    const was = this.shift;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const s = skin(i, j); if (!s) continue;
      const k = this.bucket(s[0][0]), c = rgb(s[0][1]); this.shift = was + (s[1] || 0);
      for (const m of [1, -1]) {
        k.room(4, 6);
        const base = k.n;
        for (const [q, r] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) { const p = P(q, r), n1 = N(q, r); this.vert(k, p[0] * m, p[1], p[2], n1[0] * m, n1[1], n1[2], p[2], p[1], c); }
        k.idx.set(m > 0 ? [base, base + 2, base + 1, base + 1, base + 2, base + 3] : [base, base + 1, base + 2, base + 1, base + 3, base + 2], k.f); k.f += 6;
      }
    }
    ends.forEach((s, back) => {
      if (!s) return;
      const i = back ? rows - 1 : 0, k = this.bucket(s[0][0]), c = rgb(s[0][1]), line = [...rings[i].map(([x, y]) => [x, y]), ...rings[i].slice(0, -1).reverse().map(([x, y]) => [-x, y])]; this.shift = was + (s[1] || 0);
      k.room(line.length, (line.length - 2) * 3);
      const base = k.n; for (const [x, y] of line) this.vert(k, x, y, zs[i], 0, 0, back ? 1 : -1, x, y, c);
      for (let j = 2; j < line.length; j++) { k.idx[k.f++] = base; k.idx[k.f++] = base + (back ? j - 1 : j); k.idx[k.f++] = base + (back ? j : j - 1); }
    });
    this.shift = was;
    return this;
  }
  /** w × h × d box; `skip` leaves out faces nobody sees ("d" bottom, "b" back, "u" top, "f" front, "l", "r"). */
  box(skin, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, skip = "") {
    this.place(x, y, z, rx, ry, rz);
    const X = w / 2, Y = h / 2, Z = d / 2, s = skin[0] === "glow" || skin[0] === "night" ? 9 : this.step;
    if (!skip.includes("r")) this.sheet(skin, [X, 0, 0], [0, 0, -Z], [0, Y, 0], s);
    if (!skip.includes("l")) this.sheet(skin, [-X, 0, 0], [0, 0, Z], [0, Y, 0], s);
    if (!skip.includes("u")) this.sheet(skin, [0, Y, 0], [X, 0, 0], [0, 0, -Z], s);
    if (!skip.includes("d")) this.sheet(skin, [0, -Y, 0], [X, 0, 0], [0, 0, Z], s);
    if (!skip.includes("f")) this.sheet(skin, [0, 0, Z], [X, 0, 0], [0, Y, 0], s);
    if (!skip.includes("b")) this.sheet(skin, [0, 0, -Z], [-X, 0, 0], [0, Y, 0], s);
    return this;
  }
  /** Box with soft edges (upholstery, plastic, anything hands touch). */
  soft(skin, w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, puff = 0) {
    this.place(x, y, z, rx, ry, rz);
    const H = [w / 2, h / 2, d / 2], R = Math.min(r, ...H.map((a) => a * 0.98)), S = this.round, k = this.bucket(skin[0]), c = rgb(skin[1]);
    const line = (half) => { const out = [], add = this.step > 1 ? 0 : Math.max(0, Math.min(3, Math.ceil((half * 2) / 0.45) - 1)); for (let i = 0; i <= S; i++) out.push([-half + R, -Math.tan((Math.PI / 4) * (1 - i / S))]); for (let i = 1; i <= add; i++) out.push([(-half + R) + ((half - R) * 2 * i) / (add + 1), 0]); for (let i = 0; i <= S; i++) out.push([half - R, Math.tan((Math.PI / 4) * (i / S))]); return out; };
    for (const [ax, au, av, sg] of [[0, 2, 1, -1], [0, 2, 1, 1], [1, 0, 2, -1], [1, 0, 2, 1], [2, 0, 1, 1], [2, 0, 1, -1]]) {
      const U = line(H[au]), V = line(H[av]);
      k.room(U.length * V.length, (U.length - 1) * (V.length - 1) * 6);
      const base = k.n, N = [0, 0, 0], P = [0, 0, 0], long = H[av] > H[au];
      for (const [pv, tv] of V) for (const [pu, tu] of U) {
        N[ax] = sg; N[au] = tu; N[av] = tv;
        const l = Math.hypot(...N); N[0] /= l; N[1] /= l; N[2] /= l;
        P[ax] = sg * (H[ax] - R); P[au] = pu; P[av] = pv;
        const belly = puff ? puff * (1 - (pu / H[au]) ** 2) * (1 - (pv / H[av]) ** 2) * sg : 0; // cushions bulge a little
        const uu = pu + tu * R, vv = pv + tv * R;
        this.vert(k, P[0] + N[0] * R + (ax === 0 ? belly : 0), P[1] + N[1] * R + (ax === 1 ? belly : 0), P[2] + N[2] * R + (ax === 2 ? belly : 0), N[0], N[1], N[2], long ? vv : uu, long ? uu : vv, c);
      }
      // keep the outside facing out: (u × v) must point along the face
      const cross = au === 2 && av === 1 ? -1 : au === 0 && av === 2 ? -1 : 1, good = cross * sg > 0, cols = U.length - 1, rows = V.length - 1;
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const a = base + i * (cols + 1) + j, d2 = a + cols + 1;
        if (good) { k.idx[k.f++] = a; k.idx[k.f++] = a + 1; k.idx[k.f++] = d2; k.idx[k.f++] = a + 1; k.idx[k.f++] = d2 + 1; k.idx[k.f++] = d2; }
        else { k.idx[k.f++] = a; k.idx[k.f++] = d2; k.idx[k.f++] = a + 1; k.idx[k.f++] = a + 1; k.idx[k.f++] = d2; k.idx[k.f++] = d2 + 1; }
      }
    }
    return this;
  }
  /**
   * A turned shape around the y axis: pts = [[radius, height], …] from bottom to top.  A third value of 1 makes that
   * point a sharp edge.  sx / sz stretch it into an oval.
   */
  turn(skin, pts, seg, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sz = 1) {
    this.place(x, y, z, rx, ry, rz);
    const k = this.bucket(skin[0]), c = rgb(skin[1]), rows = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[i - 1], next = pts[i + 1], sl = (a, b) => { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
      const A = prev && sl(prev, pts[i]), B = next && sl(pts[i], next);
      if (A && B && pts[i][2]) rows.push([pts[i], A, 1], [pts[i], B, 0]);
      else { const N = A && B ? [A[0] + B[0], A[1] + B[1]] : A || B; rows.push([pts[i], N, 0]); }
    }
    k.room(rows.length * (seg + 1), rows.length * seg * 6);
    const base = k.n;
    let len = 0;
    rows.forEach(([p, N], r) => {
      if (r) len += Math.hypot(p[0] - rows[r - 1][0][0], p[1] - rows[r - 1][0][1]);
      const flat = skin[0] === "wood" && Math.abs(N[1]) > 0.8; // the top of a stool or a round table is cut from straight boards
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, s = Math.sin(a), co = Math.cos(a); this.vert(k, s * p[0] * sx, p[1], co * p[0] * sz, (s * N[0]) / sx, N[1], (co * N[0]) / sz, flat ? s * p[0] : len, flat ? co * p[0] : (i / seg) * Math.PI * 2 * p[0], c); }
    });
    for (let r = 0; r < rows.length - 1; r++) {
      if (rows[r][2]) continue; // both halves of a sharp edge sit on the same spot
      for (let i = 0; i < seg; i++) { const a = base + r * (seg + 1) + i, d = a + seg + 1; k.idx[k.f++] = a; k.idx[k.f++] = a + 1; k.idx[k.f++] = d; k.idx[k.f++] = a + 1; k.idx[k.f++] = d + 1; k.idx[k.f++] = d; }
    }
    return this;
  }
  /** Cylinder standing on y (centre at x, y, z), with flat ends. */
  cyl(skin, rTop, rBottom, h, seg = 14, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.turn(skin, [[0, -h / 2], [rBottom, -h / 2, 1], [rTop, h / 2, 1], [0, h / 2]], seg, x, y, z, rx, ry, rz); }
  ball(skin, r, x = 0, y = 0, z = 0, seg = 12, sx = 1, sy = 1, sz = 1) {
    const rows = Math.max(4, Math.round(seg * 0.6));
    return this.turn(skin, Array.from({ length: rows + 1 }, (_, i) => { const a = (i / rows) * Math.PI; return [Math.sin(a) * r, -Math.cos(a) * r * sy]; }), seg, x, y, z, 0, 0, 0, sx, sz);
  }
  /** Straight round bar from a to b. */
  rod(skin, a, b, r, seg = 8, r2 = r) {
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = dir.length();
    q.setFromUnitVectors(up, dir.normalize()); e.setFromQuaternion(q);
    return this.cyl(skin, r2, r, h, seg, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z);
  }
  /** Bent bar or cable through a list of points. */
  pipe(skin, pts, r, seg = 7, steps = pts.length * 4) {
    return this.geom(skin, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "centripetal"), steps, r, seg));
  }
  /** Any three.js geometry. */
  geom(skin, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.place(x, y, z, rx, ry, rz);
    const k = this.bucket(skin[0]), c = rgb(skin[1]), P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, I = g.index, count = I ? I.count : P.count;
    k.room(P.count, count);
    const base = k.n;
    for (let i = 0; i < P.count; i++) this.vert(k, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), T ? T.getX(i) : 0, T ? T.getY(i) : 0, c);
    for (let i = 0; i < count; i++) k.idx[k.f++] = base + (I ? I.getX(i) : i);
    g.dispose();
    return this;
  }
  /** A picture or sign from a sheet of pictures: w × h, facing +z, showing the part uv = [u0, v0, u1, v1]. */
  decal(bucket, w, h, uv, x, y, z, ry = 0, rx = 0, rz = 0, color = "#ffffff", bend = 0) {
    this.place(x, y, z, rx, ry, rz);
    const k = this.bucket(bucket), c = rgb(color), cols = bend ? 10 : 2;
    k.room((cols + 1) * 2, cols * 6);
    const base = k.n;
    for (const t of [0, 1]) for (let i = 0; i <= cols; i++) { const s = i / cols, a = (s - 0.5) * bend; this.vert(k, bend ? Math.sin(a) * (w / bend) : (s - 0.5) * w, (t - 0.5) * h, bend ? (Math.cos(a) - 1) * (w / bend) : 0, Math.sin(a), 0, Math.cos(a), uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t, c); }
    this.quads(k, base, cols, 1);
    return this;
  }
  /**
   * Part of a big flat surface that has its own light map: surface = { o, u, v, n } (see light/job.js), a and b from
   * a0…a1 and b0…b1 in metres along u and v.  `atlas` says where its light sits in the shared texture.
   */
  flat(skin, s, atlas, a0, a1, b0, b1, off = 0) {
    full.copy(this.m); nm.getNormalMatrix(full);
    const k = this.bucket(skin[0], true), c = rgb(skin[1]), lu = Math.hypot(...s.u), lv = Math.hypot(...s.v), R = atlas.rects[s.name];
    const cross = [s.u[1] * s.v[2] - s.u[2] * s.v[1], s.u[2] * s.v[0] - s.u[0] * s.v[2], s.u[0] * s.v[1] - s.u[1] * s.v[0]], good = cross[0] * s.n[0] + cross[1] * s.n[1] + cross[2] * s.n[2] > 0;
    k.room(4, 6);
    const base = k.n;
    for (const [a, b] of [[a0, b0], [a1, b0], [a0, b1], [a1, b1]]) {
      const p = [0, 1, 2].map((i) => s.o[i] + (s.u[i] / lu) * a + (s.v[i] / lv) * b + s.n[i] * off), i = this.vert(k, p[0], p[1], p[2], s.n[0], s.n[1], s.n[2], a, b, c);
      k.uv1[i * 2] = (R.x + (a / lu) * R.w) / atlas.w; k.uv1[i * 2 + 1] = (R.y + (b / lv) * R.h) / atlas.h;
    }
    k.idx.set(good ? [base, base + 1, base + 2, base + 1, base + 3, base + 2] : [base, base + 2, base + 1, base + 1, base + 2, base + 3], k.f);
    k.f += 6;
    return this;
  }
  /** The whole surface except the holes ([a0, a1, b0, b1] in metres: doors, windows). */
  wall(skin, s, atlas, holes = [], span = [0, Math.hypot(...s.u), 0, Math.hypot(...s.v)]) {
    const cuts = (i, lo, hi) => [...new Set([lo, hi, ...holes.flatMap((h) => [h[i], h[i + 1]])])].filter((x) => x >= lo && x <= hi).sort((x, y) => x - y);
    const A = cuts(0, span[0], span[1]), B = cuts(2, span[2], span[3]);
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < A.length - 1; i++) {
      const ca = (A[i] + A[i + 1]) / 2, cb = (B[j] + B[j + 1]) / 2;
      if (!holes.some((h) => ca > h[0] && ca < h[1] && cb > h[2] && cb < h[3])) this.flat(skin, s, atlas, A[i], A[i + 1], B[j], B[j + 1]);
    }
    return this;
  }

  /** Turn everything collected into meshes: material(name) gives the material for a bucket. */
  meshes(material, group = new THREE.Group()) { for (const m of this.each(material)) group.add(m); return group; }
  /** The same one at a time, so that a phone can take a breath between two of them. */
  *each(material) {
    for (const [name, b] of this.buckets) {
      if (!b.f) continue;
      const g = new THREE.BufferGeometry(), nor = new Int8Array(b.n * 4);
      for (let i = 0; i < b.n; i++) for (let j = 0; j < 3; j++) nor[i * 4 + j] = Math.round(b.nor[i * 3 + j] * 127);
      g.setAttribute("position", new THREE.BufferAttribute(b.pos.slice(0, b.n * 3), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
      g.setAttribute("uv", new THREE.BufferAttribute(b.uv.slice(0, b.n * 2), 2));
      if (b.lit) g.setAttribute("uv1", new THREE.BufferAttribute(b.uv1.slice(0, b.n * 2), 2));
      const col = new Uint8Array(b.n * 4); // stored as square roots: dark colours keep their detail
      for (let i = 0; i < b.n; i++) { for (let j = 0; j < 3; j++) col[i * 4 + j] = Math.round(Math.sqrt(Math.min(1, b.col[i * 3 + j])) * 255); col[i * 4 + 3] = b.cut[i]; }
      g.setAttribute("tint", new THREE.BufferAttribute(col, 4, true));
      g.setIndex(new THREE.BufferAttribute(b.n < 65536 ? new Uint16Array(b.idx.subarray(0, b.f)) : b.idx.slice(0, b.f), 1));
      const m = new THREE.Mesh(g, material(name));
      m.name = name; m.matrixAutoUpdate = false;
      this.buckets.delete(name);
      yield m;
    }
  }
}
