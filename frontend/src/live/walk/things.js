/**
 * What a visitor can do in the café besides walking: every seat, the games, the drinks machine and the wash basin.
 * Pure data worked out from the floor plan (no three.js), checked in things.test.js.
 *
 * Seats are { x, y, z, yaw, h }: y = height of the floor there, h = height of the seat.
 */
import { FIXTURES, STATIONS } from "../layout.js";
import { BENCH, CARROM, CINEMA, PS5_BAY, THEATRE } from "./plan.js";

const PI = Math.PI, facing = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
export const PS5 = ["PS5-01", "PS5-02", "PS5-03"];

/* ── seats, also used by the people in the café (people/crowd.js) ── */
export const hasRig = (s) => (s?.modes || ["ps5", "simulator"]).includes("simulator");
export const rigSeat = (code) => { const { dx, dz, ry } = PS5_BAY.rig; return { x: STATIONS[code].x + dx + Math.sin(ry) * 0.3, y: 0, z: STATIONS[code].z + dz + Math.cos(ry) * 0.3, yaw: ry, h: 0.4 }; };
export const sofaSeats = (code, rig) => (rig ? [-0.2, 0.22] : [-0.33, 0, 0.33]).map((dx) => ({ x: STATIONS[code].x + (rig ? PS5_BAY.sofa.dx : 0) + dx, y: 0, z: STATIONS[code].z + PS5_BAY.sofa.dz + 0.015, yaw: 0, h: 0.47 }));
/** The middle seats of the front row come first. */
export const cinemaSeats = () => THEATRE.rows.flatMap((dx, row) => [1, 2, 0, 3].map((i) => ({ x: STATIONS["STREAM-01"].x + dx - 0.03, y: row * THEATRE.riser, z: STATIONS["STREAM-01"].z + THEATRE.centre + THEATRE.cols[i], yaw: -PI / 2, h: 0.49 })));
export const barStool = (i) => { const a = PI * 1.5 + (i - 2.5) * 0.36, c = STATIONS["COUNTER-01"], x = c.x + Math.cos(a) * 2.45, z = c.z - Math.sin(a) * 1.55; return { x, y: 0, z, yaw: facing({ x, z }, { x: c.x + Math.cos(a) * 1.4, z: c.z }), h: 0.77 }; };
/** Round the carrom table; the last one is kept free for the visitor. */
export const carromStools = () => [[0, 0.72], [-0.72, 0], [0, -0.72], [0.72, 0]].map(([dx, dz]) => ({ x: CARROM.x + dx, y: 0, z: CARROM.z + dz, yaw: facing({ x: dx, z: dz }, { x: 0, z: 0 }), h: 0.458 }));

/** What the button says for each kind of thing: one word on phones, the whole line on a computer. */
export const USES = {
  play: ["Play", "Sit down and play"], drive: ["Drive", "Take the wheel"], film: ["Sit", "Sit down and watch"], stool: ["Sit", "Sit at the counter"], bench: ["Sit", "Sit down"],
  carrom: ["Play", "Join the carrom game"], pool: ["Play", "Take a cue and play"], drink: ["Drink", "Take a cold drink"], wash: ["Wash", "Wash your hands"],
};

/**
 * Everything that can be used right now.  Places where customers are playing are theirs; closed ones are fine to try.
 * @param by { code: station } @param open is the café open
 * @returns [{ id, use, code?, x, y, z (where its dot floats), from (where to stand before and after), seat or stand, look? (what you sit down for), near? }]
 */
export function thingsFor(by = {}, open = true) {
  const list = [], free = (c) => { const s = by[c]; return !s || !(s.frozen || s.status === "maintenance" || (open && s.status === "occupied")); };
  const sit = (id, use, seat, step, up, more) => list.push({ id, use, seat, x: seat.x, y: seat.y + seat.h + up, z: seat.z, from: { x: seat.x + step[0], z: seat.z + step[1], yaw: Math.atan2(-step[0], -step[1]) }, ...more });
  for (const code of PS5) {
    if (!free(code)) continue;
    const rig = hasRig(by[code]), s = rigSeat(code);
    sit(`${code}/sofa`, "play", sofaSeats(code, rig)[0], [0.1, 0.72], 0.5, { code });
    if (rig) sit(`${code}/rig`, "drive", s, [-0.08, 0.74], 0.75, { code });
  }
  if (free("STREAM-01")) cinemaSeats().forEach((s, i) => sit(`STREAM-01/${i}`, "film", s, [0.64, 0], 0.3, { code: "STREAM-01", reach: 1.5, look: CINEMA }));
  for (let i = 0; i < 6; i++) { const s = barStool(i), c = STATIONS["COUNTER-01"], l = Math.hypot(s.x - c.x, s.z - c.z); sit(`stool/${i}`, "stool", s, [((s.x - c.x) / l) * 0.5, ((s.z - c.z) / l) * 0.5], 0.18, { code: "COUNTER-01" }); }
  for (const x of [5.5, 6.5]) sit(`bench/${x}`, "bench", { x, y: 0, z: -5.24, yaw: PI, h: 0.485 }, [0, 0.66], 0.3);
  for (const z of [BENCH.z - 0.33, BENCH.z + 0.33]) sit(`lobby/${z}`, "bench", { x: BENCH.x - 0.02, y: 0, z, yaw: -PI / 2, h: 0.46 }, [0.64, 0], 0.3);
  sit("carrom", "carrom", carromStools()[3], [0.6, 0], 0.32, { near: { x: CARROM.x, z: CARROM.z, r: 2.1 } });
  const p = STATIONS["POOL-01"], v = FIXTURES.fridge, w = FIXTURES.washBasin;
  if (free("POOL-01")) list.push({ id: "pool", use: "pool", code: "POOL-01", x: p.x, y: 1.08, z: p.z, near: { x: p.x, z: p.z, w: 0.75, d: 1.4, r: 1.3 } });
  list.push({ id: "drink", use: "drink", x: v.x + 0.44, y: 1.3, z: v.z, stand: { x: v.x + 1.36, z: v.z - 0.1, yaw: PI / 2 } }); // clear of its door
  list.push({ id: "wash", use: "wash", x: w.x, y: 1.2, z: w.z + 0.42, stand: { x: w.x, z: w.z + 0.88, yaw: 0 } });
  return list;
}

const REACH = 1.2;
/** How far away a thing is for someone at `me`, less what counts as "next to it": 0 or below = can be used from here. */
function gap(t, me) {
  const n = t.near;
  if (n) return Math.hypot(Math.max(0, Math.abs(me.x - n.x) - (n.w || 0)), Math.max(0, Math.abs(me.z - n.z) - (n.d || 0))) - n.r;
  const to = (p) => Math.hypot(me.x - p.x, me.z - p.z);
  return Math.min(to(t), t.from ? to(t.from) : Infinity, t.stand ? to(t.stand) : Infinity) - (t.reach || REACH);
}
/**
 * The one thing the button offers: near enough, and rather in front of you than behind you.
 * @param me { x, z, yaw } @param taken (seat) → somebody sits there
 */
export function within(list, me, taken = () => false) {
  let best = null, score = Infinity;
  for (const t of list) {
    const g = gap(t, me);
    if (g > 0) continue;
    const s = g - 0.55 * Math.cos(facing(me, t) - me.yaw);
    if (s < score && !(t.seat && taken(t.seat))) { best = t; score = s; }
  }
  return best;
}
/** Is somebody sitting (or about to sit) on this seat? */
export const sameSeat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.3;
