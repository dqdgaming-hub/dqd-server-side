// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { STATIONS } from "../layout.js";
import { solids, SPOTS, START } from "./plan.js";
import { blocked, makeGrid, route, turnTo } from "./steer.js";
import { sameSeat, thingsFor, USES, within } from "./things.js";

const world = solids(), grid = makeGrid(world), all = thingsFor();

test("everything that can be used can be reached on foot", () => {
  assert.ok(all.length > 25);
  for (const t of all) {
    assert.ok(USES[t.use], t.use);
    for (const p of [t.from, t.stand]) {
      if (!p) continue;
      assert.equal(blocked(p.x, p.z, world), false, `${t.id}: ${p.x.toFixed(2)}, ${p.z.toFixed(2)} is inside something`);
      const way = route(grid, START, p); assert.ok(way, `${t.id}: no way there`); const end = way.at(-1); assert.ok(Math.hypot(end.x - p.x, end.z - p.z) < 0.12, `${t.id}: route stops short`);
    }
    if (t.seat) assert.ok(Math.hypot(t.from.x - t.seat.x, t.from.z - t.seat.z) < 0.85, `${t.id}: one step to the seat`);
  }
});

test("standing next to something offers it, rather what is in front of you", () => {
  for (const t of all) { const p = t.stand || t.from; if (!p) continue; const got = within(all, { x: p.x, z: p.z, yaw: p.yaw }); assert.ok(got, t.id); assert.equal(got.use, t.use, `${t.id} → ${got.id}`); }
  assert.equal(within(all, START), null);
  const s = SPOTS["PS5-02"]; assert.equal(within(all, s).id, "PS5-02/sofa"); assert.equal(within(all, SPOTS["POOL-01"]).id, "pool"); assert.equal(within(all, SPOTS.carrom).id, "carrom"); assert.equal(within(all, SPOTS["COUNTER-01"]).use, "stool"); assert.equal(within(all, SPOTS["STREAM-01"]).use, "film"); assert.equal(within(all, SPOTS.drinks).id, "drink");
});

test("what customers are using is theirs; a closed café can still be tried", () => {
  const by = { "PS5-02": { status: "occupied", modes: ["ps5"] }, "POOL-01": { status: "occupied" }, "PS5-03": { status: "available", frozen: true }, "PS5-01": { status: "reserved", modes: ["ps5"] } }, ids = (o) => thingsFor(by, o).map((t) => t.id);
  assert.ok(!ids(true).some((i) => /^(PS5-02|PS5-03|pool)/.test(i))); assert.ok(ids(true).includes("PS5-01/sofa")); assert.ok(!ids(true).includes("PS5-01/rig"), "no racing seat there");
  assert.ok(ids(false).includes("pool"));
});

test("seats that are taken are skipped", () => {
  const s = SPOTS["COUNTER-01"], first = within(all, s), second = within(all, s, (q) => sameSeat(q, first.seat));
  assert.notEqual(first.id, second.id); assert.equal(second.use, "stool");
});

test("people sit the right way round", () => {
  const face = (seat, at) => Math.abs(turnTo(seat.yaw, Math.atan2(-(at.x - seat.x), -(at.z - seat.z))));
  const of = (use) => all.filter((t) => t.use === use);
  for (const t of of("play")) assert.ok(face(t.seat, { x: STATIONS[t.code].x, z: -5.4 }) < 0.4); for (const t of of("film")) assert.ok(face(t.seat, { x: -2.8, z: t.seat.z }) < 0.01); for (const t of of("stool")) assert.ok(face(t.seat, STATIONS["COUNTER-01"]) < 0.7); assert.ok(face(of("carrom")[0].seat, SPOTS.carrom) < 0.3);
});
