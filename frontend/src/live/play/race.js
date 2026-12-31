/**
 * The night drive on the racing rig: 45 seconds, as far as you can, round the traffic.  Rules and state only; the
 * picture is drawn in ../scene/screens.js.  Sideways everything is in road units: the kerb is at ±1.7.
 */
export const TIME = 45, TOP = 62, EDGE = 1.7, LANES = [-1.1, 0, 1.1];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** How much the road bends `at` metres from the start: −1 … 1, straight at first. */
export const bendAt = (at) => clamp((at - 120) / 260, 0, 1) * clamp(0.75 * Math.sin(at * 0.0052) + 0.5 * Math.sin(at * 0.0113 + 1.3) + 0.25 * Math.sin(at * 0.021 + 4), -1.1, 1.1);

export function makeRace(rnd = Math.random) {
  const me = { phase: "drive", left: TIME, at: 0, v: 0, x: 0, steer: 0, bend: 0, bump: 0, cars: [], passed: 0, note: "" };
  let way = 0, finger = null, t = 0;
  const car = (at) => ({ at, x: LANES[Math.floor(rnd() * 3)], v: 20 + rnd() * 11, tone: Math.floor(rnd() * 5) });
  Object.assign(me, {
    start() { Object.assign(me, { phase: "drive", left: TIME, at: 0, v: 0, x: 0, steer: 0, bend: 0, bump: 0, passed: 0, note: "", cars: [car(130), car(215), car(300), car(390)] }); t = 0; way = 0; finger = null; },
    /** @param x −1 left … 1 right */
    turn(x) { way = x; },
    /** Steering with a finger or the mouse: −1 … 1, null = let go. */
    drag(x) { finger = x === null ? null : clamp(x, -1, 1); },
    tick(dt) {
      if (me.phase === "end") { me.v = ease(me.v, 0, 1.4, dt); me.at += me.v * dt; me.steer = ease(me.steer, 0, 4, dt); me.bend = bendAt(me.at + 40); return true; }
      t += dt; me.left = Math.max(0, me.left - dt); me.steer = ease(me.steer, finger ?? way, finger === null ? 6 : 12, dt); me.bump = ease(me.bump, 0, 4, dt);
      const q = me.v / TOP, off = Math.abs(me.x) > EDGE - 0.12, top = off ? 24 : TOP;
      me.v = me.v < top ? Math.min(top, me.v + (TOP * 1.12 - me.v) * 0.34 * dt) : ease(me.v, top, 1.6, dt); me.at += me.v * dt; me.bend = ease(me.bend, bendAt(me.at + 40), 3, dt);
      me.x = clamp(me.x + (me.steer * 2.5 * Math.min(1, q * 1.6) - me.bend * q * q * 0.95) * dt, -2.35, 2.35); if (off && q > 0.2) me.bump = Math.max(me.bump, 0.25);
      for (const c of me.cars) {
        c.at += c.v * dt; const d = c.at - me.at;
        if (d < 4.6 && d > -1 && Math.abs(c.x - me.x) < 0.56 && me.v > c.v) { me.v = c.v * 0.55; me.bump = 1; c.at = me.at + 5.4; c.v = 33; me.note = "Mind the traffic!"; me.hit = t; }
        if (d < -6) { me.passed += 1; Object.assign(c, car(Math.max(...me.cars.map((o) => o.at)) + 70 + rnd() * 70)); }
      }
      if (me.note && t - (me.hit || 0) > 1.6) me.note = "";
      if (!me.left) me.phase = "end";
      return true;
    },
  });
  me.start();
  return me;
}
