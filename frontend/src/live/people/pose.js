/**
 * How the people move: joint angles worked out from time and walking speed.  Pure numbers, tested in people.test.js.
 *
 * Walking starts from the feet: each foot stays put on the floor while it carries weight, then swings forward, and
 * the knee and hip angles follow from where the foot is.  That is why nobody slides, at any speed.
 */
import { BONES, LEG } from "./shape.js";

const I = Object.fromEntries(BONES.map((b, i) => [b, i * 3]));
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** Angles for every joint (x, y, z each) plus how far the hips are from standing height. */
export const makePose = () => ({ r: new Float32Array(BONES.length * 3), x: 0, y: 0, z: 0 });
const set = (p, bone, x, y = 0, z = 0) => { const o = I[bone]; p.r[o] = x; p.r[o + 1] = y; p.r[o + 2] = z; };
export function blend(out, a, b, k) {
  for (let i = 0; i < out.r.length; i++) out.r[i] = mix(a.r[i], b.r[i], k);
  out.x = mix(a.x, b.x, k); out.y = mix(a.y, b.y, k); out.z = mix(a.z, b.z, k);
  return out;
}

/** Hip, knee and ankle so that the ankle ends up `f` metres ahead of the hip, `h` above the floor, foot tilted by `tilt`. */
function placeFoot(p, K, hipY, f, h, tilt, turn = 0, side = 0) {
  const { thigh, shin } = LEG, down = Math.max(0.05, hipY - h), d = Math.min(Math.hypot(f, down), thigh + shin - 0.004);
  const knee = Math.PI - Math.acos(clamp((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin), -1, 1));
  const hip = Math.atan2(f, down) + Math.acos(clamp((thigh * thigh + d * d - shin * shin) / (2 * thigh * d), -1, 1));
  set(p, "leg" + K, hip, turn, side); set(p, "shin" + K, -knee); set(p, "foot" + K, tilt - (hip - knee), 0, -side);
  return { hip, knee };
}

/** Seconds for two steps, and the share of that time a foot is on the floor. */
export const stride = (v) => ({ T: clamp(1.27 - 0.31 * v, 0.6, 1.2), s: mix(0.61, 0.4, smooth(1.7, 2.5, v)) });

/** Where a foot is (relative to the hip) at a moment of its cycle: 0 = heel touches down. */
export function foot(ph, v) {
  const { T, s } = stride(v), reach = v * T * s, front = reach * 0.41, back = reach * 0.59, run = smooth(1.7, 2.5, v), A = LEG.ankle;
  const roll = (q) => ({ up: 0.105 * Math.sin(q) + A * Math.cos(q) - A, on: 0.105 * (1 - Math.cos(q)) + A * Math.sin(q) }); // heel lifts, toes stay
  if (ph < s) { // on the floor: moves back exactly as fast as the body moves on
    const k = ph / s, z = front - reach * k, heel = (1 - smooth(0, 0.17, k)) * mix(0.3, 0.1, run) * smooth(0.1, 0.8, v), off = smooth(0.62, 1, k) * mix(0.62, 0.75, run) * smooth(0.1, 0.9, v), r = roll(off);
    return { f: z + r.on, h: A + r.up + Math.sin(heel) * 0.07, tilt: heel - off, down: true };
  }
  const k = (ph - s) / (1 - s), e = k * k * (3 - 2 * k), off = mix(0.62, 0.75, run) * smooth(0.1, 0.9, v), r = roll(off), lift = (0.045 + 0.05 * smooth(0.3, 1.4, v) + 0.17 * run) * Math.sin(Math.PI * k ** 0.8);
  return { f: mix(-back + r.on, front, e), h: A + r.up * (1 - k) ** 2 + lift + Math.sin(0.3 * k) * 0.05 * smooth(0.1, 0.8, v), tilt: mix(-off, mix(0.3, 0.1, run) * smooth(0.1, 0.8, v), smooth(0.05, 0.85, k)), down: false };
}

/** @param ph position in the walking cycle (0…1), @param v metres per second (negative = backwards), @param turn radians per second */
export function walk(p, ph, v, turn = 0) {
  const back = v < 0, sp = Math.max(Math.abs(v), 0.001), run = smooth(1.7, 2.5, sp), k = smooth(0.05, 0.7, sp), cyc = (((back ? 1 - ph : ph) % 1) + 1) % 1;
  const a = cyc * TAU, drop = 0.022 * k + 0.035 * run;
  p.y = -drop + (mix(0.019, 0.034, run) * -Math.cos(a * 2 + mix(0.35, 1.0, run))) * k;
  p.x = 0.018 * Math.sin(a + 0.3) * k * (1 - run); p.z = 0;
  const hipY = LEG.hip + p.y, yaw = 0.075 * Math.cos(a) * k;
  for (const [K, o, s] of [["R", 0, 1], ["L", 0.5, -1]]) {
    const q = foot((cyc + o) % 1, sp);
    placeFoot(p, K, hipY, q.f + s * Math.sin(yaw) * -0.09, q.h, q.tilt, -yaw, s * 0.012 - p.x * 0.9);
  }
  const lean = mix(0.035, 0.16, run) * k * (back ? -0.4 : 1), bank = clamp(turn * 0.045 * sp, -0.12, 0.12);
  set(p, "hips", 0, yaw, 0.028 * Math.sin(a) * k + bank * 0.4); set(p, "spine", -lean * 0.6, -yaw * 1.1, -0.02 * Math.sin(a) * k); set(p, "chest", -lean * 0.4, -yaw * 0.9 - 0.05 * Math.cos(a) * k, bank * 0.5);
  set(p, "neck", lean * 0.45, yaw * 0.5 + clamp(turn * 0.1, -0.25, 0.25)); set(p, "head", lean * 0.4 + 0.012 * Math.cos(a * 2) * k, yaw * 0.4 + clamp(turn * 0.12, -0.3, 0.3), -bank * 0.5);
  const amp = mix(0.42, 0.72, run) * k * (back ? 0.5 : 1);
  for (const [K, o, s] of [["R", 0.5, 1], ["L", 0, -1]]) { // each arm goes with the opposite leg
    const c = Math.cos(a + o * TAU - 0.12);
    set(p, "arm" + K, amp * c * (c > 0 ? 0.85 : 1) + run * 0.12, 0, s * (0.05 + 0.05 * run) - s * 0.03 * Math.max(0, c) * k);
    set(p, "fore" + K, mix(0.14, 1.35, run) + (0.22 + 0.25 * run) * Math.max(0, c) * k, -s * 0.25 * run, -s * 0.08 * Math.max(0, c) * k); set(p, "hand" + K, 0.06 * c * k, 0, 0);
  }
  return p;
}

/** Standing about: weight on one leg, then the other, breathing, a look around. */
export function stand(p, t, n = 0) {
  const sway = Math.sin(t * 0.33 + n * 2.1), w = smooth(-0.5, 0.5, sway) * 2 - 1, br = Math.sin(t * 1.5 + n);
  p.x = 0.024 * w; p.y = -0.012; p.z = 0.004 * br;
  placeFoot(p, "R", LEG.hip + p.y - 0.008 * -w, w > 0 ? 0.012 : 0.05, LEG.ankle, 0, -0.14, -p.x * 0.95); placeFoot(p, "L", LEG.hip + p.y - 0.008 * w, w > 0 ? 0.05 : 0.012, LEG.ankle, 0, 0.14, -p.x * 0.95);
  set(p, "hips", 0, 0, 0.03 * w); set(p, "spine", -0.012 + 0.006 * br, 0, -0.024 * w); set(p, "chest", 0.012 + 0.01 * br, 0, -0.012 * w);
  const g = Math.sin(t * 0.21 + n * 5) + 0.6 * Math.sin(t * 0.13 + n * 3);
  set(p, "neck", 0, 0.16 * g); set(p, "head", 0.02 + 0.03 * Math.sin(t * 0.4 + n), 0.2 * g, 0.03 * w);
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.02 + 0.012 * br, 0, s * (0.06 + 0.008 * br)); set(p, "fore" + K, 0.16 + 0.02 * br, 0, -s * 0.05); set(p, "hand" + K, 0.04); }
  return p;
}

/** Sitting on something `seat` metres high. The hips go down to it; feet stay on the floor `floor` below. */
function seated(p, seat, spread = 0.1, legF = 0.4, lean = 0.12) {
  p.x = 0; p.z = 0; p.y = seat + 0.085 - LEG.hip;
  for (const [K, s] of [["R", 1], ["L", -1]]) placeFoot(p, K, seat + 0.085, legF + 0.02 * s, LEG.ankle, 0, -s * spread, 0);
  set(p, "hips", 0.06); set(p, "spine", lean * 0.7); set(p, "chest", lean * 0.3 - 0.05);
}
/** On the sofa with a controller, leaning into the game now and then. */
export function play(p, t, n = 0, seat = 0.47) {
  const into = smooth(0.2, 0.9, Math.sin(t * 0.37 + n * 1.9)), j = Math.sin(t * 2.3 + n * 4) * into;
  seated(p, seat, 0.14 + 0.05 * (n % 3), 0.42 - 0.08 * into, mix(0.2, -0.22, into));
  set(p, "neck", mix(-0.08, 0.12, into), 0.03 * j); set(p, "head", mix(-0.05, 0.06, into), 0.05 * j, 0.03 * j);
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.5 + 0.16 * into + 0.02 * j * s, s * 0.32, s * 0.02); set(p, "fore" + K, 1.32 - 0.1 * into, 0, -s * 0.36); set(p, "hand" + K, 0.18 + 0.05 * Math.sin(t * (5 + s) + n), 0, -s * 0.1); }
  return p;
}
/** Watching a film: sunk into the seat, arms on the rests. */
export function watch(p, t, n = 0, seat = 0.5) {
  seated(p, seat, 0.12, 0.4, 0.24);
  const g = Math.sin(t * 0.17 + n * 3), br = Math.sin(t * 1.3 + n);
  set(p, "neck", -0.1, 0.06 * g); set(p, "head", -0.06 + 0.02 * br, 0.1 * g, 0.05 * Math.sin(t * 0.11 + n));
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.3 + 0.01 * br, 0, s * 0.2); set(p, "fore" + K, 1.0, 0, -s * 0.12); set(p, "hand" + K, -0.1); }
  return p;
}
/** In the racing seat: both hands on the wheel, steering through the bends. Returns the wheel's angle too. */
export function drive(p, t, n = 0, seat = 0.42) {
  const st = Math.sin(t * 0.9 + n) * 0.5 + Math.sin(t * 2.1 + n * 2) * 0.22;
  seated(p, seat, 0.05, 0.62, 0.22);
  p.steer = st;
  set(p, "neck", -0.1, -0.12 * st); set(p, "head", -0.08, -0.14 * st, 0.05 * st);
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.98 + 0.16 * st * s, s * 0.16, 0); set(p, "fore" + K, 0.62 - 0.12 * st * s, 0, -s * 0.3); set(p, "hand" + K, 0.1, 0, -st * 0.5); }
  return p;
}
/** Bent over the table for a shot (`aim` 0…1 how far down, `pull` cue drawn back in metres), or upright with the cue. */
export function cue(p, t, n = 0, aim = 1, pull = 0) {
  stand(p, t, n);
  if (aim <= 0) { set(p, "armR", 0.35, 0, 0.12); set(p, "foreR", 1.25, 0, -0.1); return p; }
  const q = stand(makePose(), t, n);
  p.y = -0.07; p.z = 0.1; p.x = 0;
  placeFoot(p, "R", LEG.hip + p.y, -0.16, LEG.ankle, 0, -0.35, 0.05); placeFoot(p, "L", LEG.hip + p.y, 0.3, LEG.ankle, 0, 0.1, 0);
  set(p, "hips", -0.42, -0.2); set(p, "spine", -0.36, -0.1); set(p, "chest", -0.22, -0.12); set(p, "neck", 0.42, 0.18); set(p, "head", 0.46, 0.18);
  set(p, "armL", 1.86, 0.1, 0.1); set(p, "foreL", 0.12, 0, 0.1); set(p, "handL", -0.2);
  set(p, "armR", -0.1 - pull * 1.8, 0, 0.18); set(p, "foreR", 1.5 - pull * 2.4, 0, -0.06); set(p, "handR", 0);
  return blend(p, q, { r: p.r.slice(), x: p.x, y: p.y, z: p.z }, smooth(0, 1, aim));
}
/** Tapping at a laptop on the counter. */
export function type(p, t, n = 0, seat = 0.64) {
  seated(p, seat, 0.06, 0.3, -0.05);
  const up = smooth(0.75, 0.95, Math.sin(t * 0.45 + n)), tap = 1 - up;
  set(p, "neck", mix(-0.24, 0.02, up)); set(p, "head", mix(-0.2, 0.02, up), 0.25 * up * Math.sin(t * 0.7));
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.52, 0, s * 0.03); set(p, "fore" + K, 1.12, 0, -s * 0.2); set(p, "hand" + K, -0.12 + 0.09 * tap * Math.sin(t * 11 + s * 1.7), 0, 0); }
  return p;
}
/** At the stove: one hand stirs, the other holds the pan and tosses it when `toss` runs 0 → 1. */
export function cook(p, t, toss = 0) {
  stand(p, t, 2);
  set(p, "spine", -0.09); set(p, "neck", -0.16); set(p, "head", -0.2, 0.1 * Math.sin(t * 0.5));
  set(p, "armL", 0.62 + 0.3 * toss, 0, -0.06); set(p, "foreL", 0.95 + 0.25 * toss, 0, 0.12); set(p, "handL", 0.05 + 0.35 * toss);
  set(p, "armR", 0.66 + 0.05 * Math.sin(t * 5), 0, 0.02 + 0.06 * Math.cos(t * 5)); set(p, "foreR", 0.92 + 0.08 * Math.cos(t * 5), 0, -0.16); set(p, "handR", 0.1);
  return p;
}
/** Chopping at the kitchen table. */
export function chop(p, t) {
  stand(p, t, 1);
  const k = Math.max(0, Math.sin(t * 9)) * smooth(-0.2, 0.2, Math.sin(t * 1.1));
  set(p, "spine", -0.12); set(p, "neck", -0.2); set(p, "head", -0.24);
  set(p, "armR", 0.55 + 0.1 * k, 0, 0.04); set(p, "foreR", 1.05 + 0.16 * k, 0, -0.3); set(p, "handR", -0.2 * k); set(p, "armL", 0.62, 0, -0.02); set(p, "foreL", 0.92, 0, 0.34); set(p, "handL", -0.1);
  return p;
}
/** At the carrom board, on a stool: `k` 0 = watching, 1 = bent forward with a finger at the striker. */
export function carrom(p, t, n = 0, k = 0, seat = 0.46) {
  seated(p, seat, 0.16, 0.34, mix(0.02, -0.34, k));
  set(p, "neck", mix(-0.14, 0.1, k), 0.08 * Math.sin(t * 0.5 + n) * (1 - k)); set(p, "head", mix(-0.16, 0.04, k), 0.14 * Math.sin(t * 0.37 + n * 2) * (1 - k));
  set(p, "armL", mix(0.5, 0.62, k), 0, -0.12); set(p, "foreL", mix(0.95, 0.8, k), 0, 0.3); set(p, "handL", 0.05);
  set(p, "armR", mix(0.5, 1.12, k), 0, mix(0.1, -0.04, k)); set(p, "foreR", mix(0.95, 0.5, k), 0, mix(-0.3, -0.12, k)); set(p, "handR", mix(0.05, -0.5, k));
  return p;
}
/** On a bar stool, looking at a phone or reaching for a drink. */
export function perch(p, t, n = 0, seat = 0.78) {
  seated(p, seat, 0.12, 0.3, -0.02);
  for (const K of ["L", "R"]) { p.r[I["leg" + K]] = 1.18; p.r[I["shin" + K]] = -1.3; p.r[I["foot" + K]] = 0.05; }
  const sip = smooth(0.9, 0.98, Math.sin(t * 0.31 + n * 2));
  set(p, "neck", mix(-0.22, 0.06, sip)); set(p, "head", mix(-0.24, 0.14, sip), 0.1 * Math.sin(t * 0.23 + n));
  set(p, "armR", mix(0.55, 0.92, sip), 0, 0.02); set(p, "foreR", mix(1.35, 2.1, sip), 0, -0.36); set(p, "armL", 0.62, 0, -0.04); set(p, "foreL", 0.92, 0, 0.22);
  return p;
}
/** Resting on a bench or a stool, hands on the knees. */
export function rest(p, t, n = 0, seat = 0.47) {
  const high = seat > 0.6, br = Math.sin(t * 1.4 + n), g = Math.sin(t * 0.21 + n * 5);
  seated(p, seat, 0.13, 0.4, 0.05);
  if (high) for (const K of ["L", "R"]) { p.r[I["leg" + K]] = 1.18; p.r[I["shin" + K]] = -1.3; p.r[I["foot" + K]] = 0.05; } // feet on the ring of the stool
  set(p, "neck", -0.02, 0.14 * g); set(p, "head", 0.01 * br, 0.18 * g, 0.02 * g);
  for (const [K, s] of [["R", 1], ["L", -1]]) { set(p, "arm" + K, 0.46 + 0.01 * br, 0, s * 0.1); set(p, "fore" + K, high ? 0.75 : 0.6, 0, -s * 0.16); set(p, "hand" + K, -0.12); }
  return p;
}
/** At the wash basin: bent forward a little, both hands under the tap. */
export function washing(p, t) {
  stand(p, t, 1);
  set(p, "spine", -0.12); set(p, "neck", -0.1); set(p, "head", -0.12, 0.05 * Math.sin(t * 0.7));
  for (const [K, s] of [["R", 1], ["L", -1]]) { const j = 0.07 * Math.sin(t * 7.5 + s); set(p, "arm" + K, 0.6 + j, 0, -s * 0.12); set(p, "fore" + K, 0.92 - j, 0, -s * 0.72); set(p, "hand" + K, 0.1); }
  return p;
}
/** A drink in the right hand, on top of whatever else the person is doing: `k` 0 = carried, 1 = at the mouth. */
export function sip(p, k) {
  const put = (bone, x, y, z) => { const o = I[bone]; p.r[o] = x; p.r[o + 1] = y; p.r[o + 2] = z; };
  put("armR", mix(0.34, 1.02, k), 0, mix(0.06, 0.12, k)); put("foreR", mix(1.28, 2.02, k), 0, mix(-0.12, -0.5, k)); put("handR", mix(0.06, 0.2, k), 0, 0);
  p.r[I.head] += 0.22 * k; p.r[I.neck] += 0.12 * k;
  return p;
}
/** A goalkeeper: ready on his toes, or stretched out towards a corner. `k` = { stretch, lean } from play/penalty.js. */
export function diving(p, t, k) {
  const s = smooth(0, 1, k.stretch), air = Math.min(1, Math.abs(k.lean) * 1.25), to = k.lean > 0 ? "L" : "R", j = Math.sin(t * 6.5) * (1 - s);
  p.x = 0; p.z = 0; p.y = mix(-0.17 + 0.014 * j, -0.02, s);
  for (const [K, q] of [["R", 1], ["L", -1]]) {
    placeFoot(p, K, LEG.hip + p.y, 0.02, LEG.ankle + 0.03 * Math.max(0, j * q), 0, -q * 0.3, q * 0.21);
    const low = K === to, fly = (bone, x, y, z) => { const o = I[bone + K]; p.r[o] = mix(p.r[o], x, air); p.r[o + 1] = mix(p.r[o + 1], y, air); p.r[o + 2] = mix(p.r[o + 2], z, air); };
    fly("leg", low ? 0.85 : 0.08, 0, q * (low ? 0.02 : 0.34)); fly("shin", low ? -1.25 : -0.3, 0, 0); fly("foot", -0.35, 0, 0);
    set(p, "arm" + K, mix(0.6, 2.86, s), 0, q * mix(0.55, 0.05, s)); set(p, "fore" + K, mix(1.0, 0.1, s), 0, -q * mix(0.1, 0.02, s)); set(p, "hand" + K, mix(-0.35, -0.1, s));
  }
  set(p, "hips", -0.16 * (1 - s)); set(p, "spine", -0.22 * (1 - s) + 0.06 * s); set(p, "chest", -0.08 * (1 - s) + 0.08 * s); set(p, "neck", 0.24); set(p, "head", 0.2 * (1 - s), 0, 0);
  return p;
}
/** Hello! Lifts the right hand on top of whatever else the person is doing. */
export function wave(p, t, k = 1) {
  const o = I.armR, q = I.foreR, h = I.handR;
  p.r[o] = mix(p.r[o], 0.9, k); p.r[o + 1] = mix(p.r[o + 1], 0, k); p.r[o + 2] = mix(p.r[o + 2], 0.42, k);
  p.r[q] = mix(p.r[q], 1.75, k); p.r[q + 2] = mix(p.r[q + 2], 0.3 * Math.sin(t * 8), k); p.r[h + 2] = mix(p.r[h + 2], 0.25 * Math.sin(t * 8 + 0.6), k);
  return p;
}
/** Turn the head towards something `yaw` radians to the side (− = right) and `pitch` up. */
export function glance(p, yaw, pitch, k) {
  const a = clamp(yaw, -1.05, 1.05);
  p.r[I.neck + 1] = mix(p.r[I.neck + 1], a * 0.42, k); p.r[I.head + 1] = mix(p.r[I.head + 1], a * 0.58, k); p.r[I.head] = mix(p.r[I.head], clamp(pitch, -0.35, 0.4), k); p.r[I.neck] = mix(p.r[I.neck], 0, k * 0.7);
  return p;
}
/** Looking at a phone, or chatting with a hand in the air. */
export function chat(p, t, n = 0) {
  stand(p, t, n);
  if (n % 2) { set(p, "armR", 0.42, 0.2, 0.05); set(p, "foreR", 1.75, 0, -0.3); set(p, "handR", 0.1, 0, 0); set(p, "neck", -0.22); set(p, "head", -0.24, 0.02 * Math.sin(t)); }
  else { const w = smooth(0, 0.7, Math.sin(t * 0.8 + n)); set(p, "armR", 0.3 + 0.18 * w, 0, 0.14); set(p, "foreR", 0.4 + w * (1.1 + 0.12 * Math.sin(t * 5)), 0, -0.1); set(p, "handR", 0.1, 0, 0.2 * Math.sin(t * 5) * w); set(p, "head", 0.03 * Math.sin(t * 2.1) * w, 0.1 * Math.sin(t * 0.6)); }
  return p;
}
