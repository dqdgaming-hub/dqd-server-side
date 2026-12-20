// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeTableSim, makeTurns } from "./tableSim.js";

const table = (rack, extra = {}) => makeTableSim(rack, { hw: 0.6, hd: 1.2, pockets: [[-0.6, -1.2], [0.6, 1.2]], pocketR: 0.06, ...extra });

test("a struck ball moves, slows down and stops", () => {
  const sim = table([{ x: 0, z: 0.8, r: 0.03, cue: true }, { x: 0, z: -0.5, r: 0.03 }]);
  sim.shoot();
  assert.ok(sim.moving());
  for (let i = 0; i < 400 && sim.moving(); i++) sim.step(1 / 30);
  assert.equal(sim.moving(), false);
  const [cue, ball] = sim.bodies;
  assert.notEqual(ball.z, -0.5, "the target ball was hit and moved");
  for (const b of [cue, ball]) if (b.on) assert.ok(Math.abs(b.x) <= 0.6 && Math.abs(b.z) <= 1.2, "stays on the table");
});

test("balls in a pocket are potted; the cue ball comes back", () => {
  const sim = table([{ x: 0, z: 0, r: 0.03, cue: true }, { x: 0.5, z: 1.1, r: 0.03 }]);
  const [cue, ball] = sim.bodies;
  ball.vx = 1; ball.vz = 1;
  cue.x = -0.5; cue.z = -1.1; cue.vx = -1; cue.vz = -1;
  for (let i = 0; i < 60; i++) sim.step(1 / 30);
  assert.equal(ball.on, false);
  assert.equal(cue.on, true);
  assert.deepEqual([cue.x, cue.z], [0, 0]);
});

test("turns keep shooting and re-rack when few balls are left", () => {
  const sim = table([{ x: 0, z: 0.8, r: 0.03, cue: true }, { x: 0, z: -0.5, r: 0.03 }]);
  const turns = makeTurns(sim, { aim: 0.5, rerackBelow: 1, rerackPause: 0.5 });
  sim.bodies[1].on = false; // everything potted
  for (let i = 0; i < 40; i++) turns.tick(1 / 30, true);
  assert.equal(sim.bodies[1].on, true, "re-racked");
  const before = sim.bodies.map((b) => [b.x, b.z]);
  for (let i = 0; i < 40; i++) turns.tick(1 / 30, false); // not playing: nothing moves
  assert.deepEqual(sim.bodies.map((b) => [b.x, b.z]), before);
});
