/** The view from above: turn, zoom and move around the building, fly to a zone, lower the walls that are in the way. */
import { FLOOR, STATIONS, VIEWS, ZONES } from "../layout.js";
import { ease, turnTo } from "../walk/steer.js";
import { fitBox } from "./frame.js";

const RAD = Math.PI / 180, W = FLOOR.width / 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const FOV = 30; // a long lens: the building looks like a model, not stretched
/** Room to look at around each place: [x0, x1, z0, z1] and which zone's direction to use. */
const NEAR = {
  "PS5-01": ["ps5", -8, -6.1, -5.5, -2.2], "PS5-02": ["ps5", -6.2, -4.3, -5.5, -2.2], "PS5-03": ["ps5", -4.4, -2.5, -5.5, -2.2],
  "STREAM-01": ["theatre", ...VIEWS.theatre.box], "POOL-01": ["pool", ...VIEWS.pool.box], "COUNTER-01": ["counter", ...VIEWS.counter.box], "KITCHEN-01": ["counter", -1.9, 2.5, -5.5, -2.4],
};

export function makeOrbit() {
  const now = { theta: 0.5, phi: 0.8, dist: 30, x: 0, y: 0, z: 0 }, goal = { ...now }, home = {};
  let key = "overview", phone = false, tx = 0.4, ty = 0.27, tyFree = 0.27, rate = 4, free = false, spin = 0, sway = true, clock = 0, base = 0;

  function frame(k) {
    const n = NEAR[k], v = VIEWS[n ? n[0] : k] || VIEWS.overview, o = phone && v.phone ? { ...v, ...v.phone } : v, b = n ? n.slice(1) : o.box, whole = k === "overview" || k === "top";
    const theta = o.turn * RAD, phi = Math.min(o.tilt, 89.5) * RAD, f = fitBox({ x0: b[0], x1: b[1], z0: b[2], z1: b[3], y0: 0, y1: whole ? 2 : 1.5 }, theta, phi, tx * 0.96, tyFree);
    return { theta, phi, dist: Math.max(f.dist, 4.5), x: f.at[0], y: f.at[1], z: f.at[2] };
  }
  /** @param k a view, or a place's code @param snap no flight */
  function show(k, snap = false) {
    key = VIEWS[k] || NEAR[k] ? k : "overview"; free = false; spin = 0; sway = key === "overview" && sway;
    const f = frame(key); f.theta = goal.theta + turnTo(goal.theta, f.theta); base = f.theta;
    Object.assign(goal, f); Object.assign(home, f); rate = 3.6;
    if (snap) Object.assign(now, goal);
  }
  const touch = () => { sway = false; free = true; rate = 16; };
  return {
    now, show, key: () => key,
    /** Picture size changed. @param free height that no button covers (pixels): the building has to fit in there */
    size(w, h, isPhone, clear = h) { ty = Math.tan((FOV / 2) * RAD); tx = (ty * w) / h; tyFree = (ty * clear) / h; phone = isPhone; if (!free) { const s = sway; show(key, true); sway = s; } },
    turn(dx, dy) { touch(); goal.theta -= dx; goal.phi = clamp(goal.phi + dy, 0.2, 1.56); },
    /** Let go while still moving: it runs on a little. */
    fling(v) { spin = clamp(v, -3, 3); },
    zoom(k) { touch(); goal.dist = clamp(goal.dist * k, 4.5, home.dist * 1.35 + 6); },
    /** Move sideways and forwards, as a share of the picture's height. */
    pan(dx, dy) {
      touch();
      const k = goal.dist * ty * 2, c = Math.cos(goal.theta), s = Math.sin(goal.theta), up = 1 / Math.max(0.35, Math.sin(goal.phi));
      goal.x = clamp(goal.x - (dx * c + dy * up * s) * k, -W - 2, W + 2); goal.z = clamp(goal.z + (dx * s - dy * up * c) * k, -7, 11);
    },
    /** Dive towards the door, or come back up from it. */
    dive(k) { goal.dist = home.dist * k; rate = 3; },
    /** Returns whether the camera is still moving. */
    tick(dt, still) {
      clock += dt;
      if (spin) { goal.theta -= spin * dt; spin = ease(spin, 0, 3.2, dt); if (Math.abs(spin) < 0.02) spin = 0; }
      if (sway && !still) goal.theta = base - (1 - Math.cos(clock * 0.16)) * 0.06; // only to this side: on the other one the neighbour's house would have to make room
      let off = 0;
      for (const p in now) { const d = goal[p] - now[p]; now[p] = ease(now[p], goal[p], rate, dt); if (!(sway && p === "theta")) off = Math.max(off, Math.abs(d)); }
      return off > 0.002 || spin !== 0;
    },
    place(camera) {
      const c = Math.cos(now.phi), dx = Math.sin(now.theta) * c, dz = Math.cos(now.theta) * c;
      camera.position.set(now.x + dx * now.dist, now.y + Math.sin(now.phi) * now.dist, now.z + dz * now.dist);
      camera.rotation.set(-now.phi, now.theta, 0, "YXZ");
    },
    /** How high each wall may stand: front, right, back, left, theatre, ceiling. Those between you and the room are low. */
    cuts(out, dt) {
      const top = now.phi > 1.25, s = Math.sin(now.theta), c = Math.cos(now.theta), high = (d) => (top ? 1.1 : d > 0.12 ? 0.32 : 2.8), inside = key === "theatre" || key === "STREAM-01";
      [high(c), high(s), high(-c), high(-s), top ? 1.1 : inside ? 1.3 : 0.95, -1].forEach((h, i) => { out[i] = dt ? ease(out[i], h, 6, dt) : h; });
    },
  };
}
/** What a tap from above can hit: boxes [x0, x1, y1, z0, z1] around the places. */
export const HIT = Object.fromEntries(Object.keys(STATIONS).map((c) => {
  const p = STATIONS[c];
  if (c.startsWith("PS5")) return [c, [p.x - 0.88, p.x + 0.88, 1.9, -FLOOR.depth / 2, p.z + 1.5]];
  if (c === "STREAM-01") return [c, [ZONES.theatre.x0, ZONES.theatre.x1, 1.4, ZONES.theatre.z0, ZONES.theatre.z1]];
  if (c === "POOL-01") return [c, [p.x - 0.9, p.x + 0.9, 1, p.z - 1.5, p.z + 1.5]];
  if (c === "COUNTER-01") return [c, [p.x - 2.6, p.x + 2.6, 1.2, p.z - 1.3, p.z + 1.8]];
  return [c, [-1.86, 2.46, 2.1, -FLOOR.depth / 2, -2.54]];
}));
/** The nearest place on a ray { from, dir }, or null. */
export function hitPlace(from, dir) {
  let best = null, near = Infinity;
  for (const [code, [x0, x1, y1, z0, z1]] of Object.entries(HIT)) {
    let a = 0, b = Infinity;
    for (const [o, d, lo, hi] of [[from.x, dir.x, x0, x1], [from.y, dir.y, 0, y1], [from.z, dir.z, z0, z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { a = Infinity; } continue; }
      const p = (lo - o) / d, q = (hi - o) / d; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
    }
    if (a <= b && a < near) { near = a; best = code; }
  }
  return best;
}
