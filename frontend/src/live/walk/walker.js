/**
 * The visitor: turns key presses (or the on-screen arrows) into walking, follows routes to a place, and decides where
 * the camera stands — behind the person, or at eye height.  Pure maths, tested in walk.test.js.
 */
import { stride } from "../people/pose.js";
import { EYE, groundAt, placeAt, START } from "./plan.js";
import { ease, route, sight, step, turnTo } from "./steer.js";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const SPEED = { walk: 1.8, run: 3.2, back: 1.1, side: 1.2, turn: 2.1 };
const FAR = 2.75, PITCH = 0.2; // how far behind the person the camera is, and how much it looks down

/** @param world solids() @param grid makeGrid(world) */
export function makeWalker(world, grid) {
  const me = {
    x: START.x, y: 0, z: START.z, yaw: START.yaw, v: 0, side: 0, spin: 0, ph: 0, // where the person is and how they move
    look: { yaw: 0, pitch: 0 }, far: FAR, eye: false, held: {}, path: null, place: null, hold: 0,
    cam: { x: START.x, y: EYE, z: START.z + 3, yaw: START.yaw, pitch: 0, far: FAR },
  };
  const press = (k, on) => { if (on) { me.held[k] = true; me.path = null; me.arrive = null; } else delete me.held[k]; };

  function settle() { // camera straight to its place, no gliding
    me.cam.yaw = me.yaw; me.cam.far = me.eye ? 0 : me.far; me.look.yaw = 0; me.look.pitch = 0; camera(1);
  }
  function put(spot) { me.x = spot.x; me.z = spot.z; me.yaw = spot.yaw; me.y = groundAt(me.x, me.z); me.v = 0; me.path = null; me.place = placeAt(me.x, me.z); settle(); }
  /** Walk to a spot (see SPOTS) or a point on the floor; `then` runs on arrival. Returns false when there is no way. */
  function goTo(spot, then) {
    const way = route(grid, me, spot);
    if (!way) return false;
    me.path = way; me.end = spot.yaw; me.arrive = then || null; me.run = way.length > 2 || Math.hypot(spot.x - me.x, spot.z - me.z) > 5;
    return true;
  }
  const busy = () => !!me.path || !!Object.keys(me.held).length || Math.abs(me.v) > 0.02 || Math.abs(me.spin) > 0.02 || Math.abs(me.side) > 0.02;

  /** One moment: @param people others on their feet. Returns { hit } — what was bumped into. */
  function tick(dt, people = []) {
    if (me.still) { me.v = me.side = me.spin = 0; me.place = placeAt(me.x, me.z); camera(dt); return { hit: null }; } // sitting or busy with something: see doing.js
    const h = me.held;
    let want = 0, side = 0, spin = 0, hit = null;
    if (me.path) {
      const to = me.path[0], d = Math.hypot(to.x - me.x, to.z - me.z), last = me.path.length === 1, off = turnTo(me.yaw, Math.atan2(-(to.x - me.x), -(to.z - me.z)));
      if (d < (last ? 0.1 : 0.24)) { me.path.shift(); if (!me.path.length) { me.path = null; me.goal = me.end; } } else {
        spin = clamp(off * 5, -3.2, 3.2);
        want = Math.min(me.run ? 2.1 : SPEED.walk, last ? 0.35 + d * 1.5 : 9) * Math.max(0, Math.cos(clamp(off, -1.5, 1.5))) ** 2;
      }
    } else {
      want = h.up ? (h.run ? SPEED.run : SPEED.walk) : h.down ? -SPEED.back : 0;
      side = ((h.right2 ? 1 : 0) - (h.left2 ? 1 : 0)) * SPEED.side;
      spin = ((h.left ? 1 : 0) - (h.right ? 1 : 0)) * SPEED.turn;
      if (want < 0) spin *= 0.8;
      if (want || side || spin) me.goal = undefined;
    }
    if (me.goal !== undefined) { // arrived: turn to face the place
      const off = turnTo(me.yaw, me.goal);
      spin = clamp(off * 4.5, -2.6, 2.6);
      if (Math.abs(off) < 0.02) { me.yaw = me.goal; me.goal = undefined; spin = 0; const f = me.arrive; me.arrive = null; f?.(); }
    }
    me.spin = ease(me.spin, spin, 11, dt); me.v = ease(me.v, want, want ? 7 : 10, dt); me.side = ease(me.side, side, 9, dt);
    me.yaw += me.spin * dt;
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw), dx = (-s * me.v + c * me.side) * dt, dz = (-c * me.v - s * me.side) * dt;
    if (Math.abs(dx) + Math.abs(dz) > 1e-6) {
      const was = { x: me.x, z: me.z }, q = step(me, dx, dz, world, { people: me.path ? [] : people });
      me.x = q.x; me.z = q.z; hit = q.hit;
      const real = Math.hypot(me.x - was.x, me.z - was.z) / dt, asked = Math.hypot(dx, dz) / dt;
      if (real < asked * 0.6) { me.v *= 0.75; if (me.path && (me.hold += dt) > 1.2) { me.path = null; me.hold = 0; } } else me.hold = 0; // stuck: give up
    }
    const sp = Math.hypot(me.v, me.side);
    if (sp > 0.02) me.ph += dt / stride(sp).T;
    me.y = ease(me.y, groundAt(me.x, me.z), 9, dt); me.place = placeAt(me.x, me.z);
    if (!me.dragging && me.path) { me.look.yaw = ease(me.look.yaw, 0, 2.4, dt); me.look.pitch = ease(me.look.pitch, 0, 1.4, dt); } else if (h.up && Math.abs(me.look.yaw) > 0.001) { // walking on: the person turns to where you are looking
      const part = me.look.yaw * (1 - Math.exp(-7 * dt)); me.yaw += part; me.look.yaw -= part;
    }
    camera(dt);
    return { hit };
  }

  function camera(dt) {
    const k = me.cam, snap = dt >= 1, to = (a, b, r) => (snap ? b : ease(a, b, r, dt));
    k.yaw = to(k.yaw, k.yaw + turnTo(k.yaw, me.yaw + me.look.yaw), me.eye ? 26 : 9); k.pitch = to(k.pitch, me.look.pitch, 16);
    const far = me.eye ? 0 : me.far;
    if (far < 0.02 && k.far < 0.35) k.far = to(k.far, 0, 12);
    const tilt = clamp((me.eye ? 0 : PITCH) - k.pitch, -0.95, 1.2), s = Math.sin(k.yaw), c = Math.cos(k.yaw), flat = Math.cos(tilt);
    // stop in front of walls (three rays, so corners don't slice through the picture) and under the ceiling
    const head = { x: me.x, z: me.z };
    let free = 1;
    if (far) for (const q of [0, -0.13, 0.13]) free = Math.min(free, sight(head, { x: me.x + Math.sin(k.yaw + q) * far * flat, z: me.z + Math.cos(k.yaw + q) * far * flat }, world));
    const room = far * free;
    k.far = room < k.far ? to(k.far, room, 22) : to(k.far, room, 5);
    const near = clamp(k.far / 0.9, 0, 1), top = me.y + EYE - 0.06 - (me.low || 0), over = Math.min(k.far * flat, 1.1) * 0.2; // over the shoulder
    k.x = me.x + s * k.far * flat + c * over; k.z = me.z + c * k.far * flat - s * over;
    k.y = Math.min(top + Math.sin(tilt) * k.far + 0.1 * near, 2.68 + (me.z > 5.6 ? 1.5 : 0)); k.tilt = tilt;
    k.bob = me.eye ? Math.sin(me.ph * Math.PI * 4) * 0.011 * Math.min(1, Math.abs(me.v)) : 0;
    k.seen = clamp((k.far - 0.45) / 0.3, 0, 1); // hide the person when the camera is almost in their head
  }
  return { me, press, tick, goTo, put, settle, busy, stop() { me.held = {}; me.path = null; me.arrive = null; me.goal = undefined; }, drag(dx, dy) { if (me.eye) { me.yaw += dx; me.cam.yaw += dx; me.goal = undefined; } else me.look.yaw += dx; me.look.pitch = clamp(me.look.pitch + dy, -1.0, 0.75); }, turnBy(a) { me.yaw += a; me.goal = undefined; me.path = null; } };
}

/** The first point where a line of sight meets the floor or something solid: { x, z, y, what } or null (sky). */
export function aimAt(from, dir, world, reach = 24) {
  const inside = (s, x, y, z) => y < s.y1 && (s.rx ? ((x - s.x) / s.rx) ** 2 + ((z - s.z) / s.rz) ** 2 < 1 : x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  for (let t = 0.3; t < reach; t += 0.06) {
    const x = from.x + dir.x * t, y = from.y + dir.y * t, z = from.z + dir.z * t;
    if (y <= groundAt(x, z) + 0.01) return { x, y: 0, z, what: "floor" };
    for (const s of world) if (inside(s, x, y, z)) return { x, y, z, what: s };
  }
  return null;
}
