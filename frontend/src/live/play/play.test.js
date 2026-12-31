// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeTableSim } from "../tableSim.js";
import { easiest, guide } from "./guide.js";
import { GOAL, KICKS, makePenalty } from "./penalty.js";
import { bendAt, EDGE, makeRace, TIME } from "./race.js";
import { CARROM, makeShots, POOL } from "./shots.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const table = { hw: 0.62, hd: 1.24, pockets: [[-0.63, -1.25], [0.63, -1.25], [-0.63, 1.25], [0.63, 1.25], [-0.66, 0], [0.66, 0]] };
const pool = (balls) => makeTableSim([...balls.map(([x, z]) => ({ x, z, r: 0.028 })), { x: 0, z: 0.75, r: 0.028, cue: true }], { ...table, pocketR: 0.06, friction: 0.9, roll: 0.06, cushion: 0.78, speed: [1.6, 2.6] });
const run = (g, sim, sec, fn) => { for (let t = 0; t < sec; t += 1 / 60) { g.tick(1 / 60); if (sim.moving()) sim.step(1 / 60); if (fn?.()) return; } };
const shoot = (g, sim, hold = 0.8) => { g.press(true); run(g, sim, hold); g.press(false); run(g, sim, 25, () => g.phase === "aim" || g.phase === "end"); };

test("the aiming line shows what will really be hit, and where that ball goes", () => {
  const sim = pool([[0.1, -0.3], [-0.4, 0.2]]), cue = sim.bodies.at(-1), ball = sim.bodies[0], a = Math.atan2(ball.z - cue.z, ball.x - cue.x) + 0.02, g = guide(sim.bodies, cue, a, table);
  assert.equal(g.body, ball);
  assert.ok(Math.abs(Math.hypot(ball.x - g.x, ball.z - g.z) - 0.056) < 1e-6, "the two balls touch");
  const was = { x: ball.x, z: ball.z };
  cue.vx = Math.cos(a) * 2.4; cue.vz = Math.sin(a) * 2.4;
  for (let i = 0; i < 400 && Math.hypot(ball.x - was.x, ball.z - was.z) < 0.15; i++) sim.step(1 / 240);
  assert.ok(ball.x !== was.x, "it was hit");
  const l = Math.hypot(ball.x - was.x, ball.z - was.z);
  assert.ok(((ball.x - was.x) / l) * g.to[0] + ((ball.z - was.z) / l) * g.to[1] > 0.995, "it rolls where the line said");
  assert.equal(guide(sim.bodies, cue, Math.PI / 2, table).body, null, "nothing behind the white ball");
});

test("the easiest ball really can be potted", () => {
  const sim = pool([[0.45, -1.0], [0, -0.1]]), g = makeShots(sim, table, POOL);
  g.start();
  const e = easiest(sim.bodies, g.cue, table.pockets, table);
  assert.ok(e.score > 0);
  g.turn(e.a - g.a); shoot(g, sim, 0.9);
  assert.equal(g.potted, 1, "potted by following the line"); assert.equal(g.left, POOL.shots, "a potted ball gives another shot");
});

test("a round of pool ends after the last shot; a short tap doesn't shoot", () => {
  const sim = pool([[0.3, -0.5], [-0.3, -0.6], [0.1, -0.9]]), g = makeShots(sim, table, POOL);
  g.start(); g.press(true); run(g, sim, 0.05); g.press(false);
  assert.equal(g.phase, "aim"); assert.match(g.note, /Hold/);
  for (let i = 0; i < 30 && g.phase !== "end"; i++) { g.turn(0.5); shoot(g, sim, 0.4); }
  assert.equal(g.phase, "end");
  g.start(); assert.equal(g.phase, "aim"); assert.equal(g.left, POOL.shots); assert.equal(sim.left(), 3);
});

const board = { hw: 0.4, hd: 0.4, pockets: [[-0.385, -0.385], [0.385, -0.385], [-0.385, 0.385], [0.385, 0.385]] };
test("carrom: the striker stays on the line and off the coins, friends take turns in between", () => {
  const coins = [[0, 0, "queen"], [0.3, 0.02, "light"], [-0.2, 0.2, "dark"], [-0.25, -0.2, "light"]].map(([x, z, tone]) => ({ x, z, r: 0.016, tone }));
  const sim = makeTableSim([...coins, { x: 0, z: 0.3, r: 0.0205, cue: true, tone: "striker" }], { ...board, pocketR: 0.034, friction: 2.4, roll: 0.12, cushion: 0.6, speed: [0.8, 1.2] });
  const played = [], g = makeShots(sim, board, CARROM, { count: () => 3, play: (k) => { played.push(k); g.cue.vx = -0.4; } });
  g.start();
  for (const s of [-1, -0.05, 0, 0.02, 0.05, 1]) { g.slideTo(s); assert.equal(g.cue.x, 0.3); assert.ok(Math.abs(g.cue.z) <= CARROM.reach + 0.006); for (const c of sim.bodies) if (c !== g.cue) assert.ok(Math.hypot(c.x - g.cue.x, c.z - g.cue.z) > c.r + g.cue.r, "not on top of a coin"); }
  g.slideTo(0.2); g.turn(1.2 - g.a); // away from everything
  g.press(true); run(g, sim, 0.3); g.press(false); run(g, sim, 12, () => g.phase === "friend");
  assert.equal(g.phase, "friend"); assert.equal(g.lean(g.friend) >= 0, true);
  run(g, sim, 12, () => g.phase === "aim"); assert.deepEqual(played, [0]); assert.equal(g.left, CARROM.shots - 1);
  assert.equal(g.lean(0), 0);
});

test("penalties: aim and power decide, five kicks make a round", () => {
  const score = (x, y, hold, rounds = 60) => { let n = 0; const g = makePenalty(seeded(11)); for (let r = 0; r < rounds; r++) { g.start(); while (g.phase !== "end") { if (g.phase === "aim") { g.move(x - g.aim.x, y - g.aim.y); g.press(true); for (let t = 0; t < hold; t += 1 / 60) g.tick(1 / 60); g.press(false); } g.tick(1 / 60); } assert.equal(g.marks.length, KICKS); n += g.goals; } return n / (rounds * KICKS); };
  const [corner, middle, wild, tame] = [score(3.1, 1.9, 0.85), score(0, 0.9, 0.85), score(3.1, 1.9, 3), score(2.2, 0.6, 0.2)];
  assert.ok(corner > 0.6, `a good shot into the corner mostly goes in (${corner})`); assert.ok(corner < 0.98);
  assert.ok(middle < corner - 0.2, `straight at the keeper is a bad idea (${middle})`); assert.ok(wild < 0.35, `too hard goes over (${wild})`); assert.ok(tame < corner - 0.15, `too soft is easy to save (${tame})`);
  const g = makePenalty(); g.start(); for (let i = 0; i < 50; i++) g.move(1, 1); assert.ok(g.aim.x <= GOAL.w + 0.3 && g.aim.y <= GOAL.h + 0.2);
});

test("racing: steering keeps the car on the road, letting go doesn't, and the clock runs out", () => {
  const drive = (steer) => { const r = makeRace(seeded(5)); let wild = 0; for (let t = 0; t < TIME + 1; t += 1 / 60) { r.turn(steer(r)); r.tick(1 / 60); if (Math.abs(r.x) > EDGE) wild++; assert.ok(Number.isFinite(r.at) && Math.abs(r.x) < 2.4); } assert.equal(r.phase, "end"); return { at: r.at, wild, passed: r.passed }; };
  const good = drive((r) => { const next = r.cars.filter((c) => c.at > r.at && c.at - r.at < 90).sort((a, b) => a.at - b.at)[0], want = next && Math.abs(next.x - r.x) < 0.7 ? (next.x > 0 ? -0.2 : next.x < 0 ? 0.2 : 1.1) : r.x; return Math.max(-1, Math.min(1, (want - r.x) * 3 + r.bend * 0.38)); }), lazy = drive(() => 0);
  assert.ok(good.at > 1900 && good.passed > 8, `a careful driver gets far (${good.at.toFixed(0)} m, ${good.passed} passed)`); assert.ok(lazy.at < good.at * 0.75 && lazy.wild > 100, `hands off ends beside the road (${lazy.at.toFixed(0)} m)`);
  assert.equal(bendAt(60), 0); for (let s = 0; s < 4000; s += 7) assert.ok(Math.abs(bendAt(s)) <= 1.1);
});
