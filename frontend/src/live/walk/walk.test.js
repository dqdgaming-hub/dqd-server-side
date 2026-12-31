import assert from "node:assert/strict";
import { test } from "node:test";
import { STATIONS } from "../layout.js";
import { BODY, groundAt, placeAt, solids, SPOTS, START, THEATRE } from "./plan.js";
import { blocked, clear, makeGrid, route, sight, step, turnTo } from "./steer.js";
import { aimAt, makeWalker } from "./walker.js";

const world = solids();
const grid = makeGrid(world);

test("every place can be stood at and reached on foot from the street", () => {
  for (const s of Object.values(SPOTS)) {
    assert.equal(blocked(s.x, s.z, world), false, `${s.key} is inside something`);
    const path = route(grid, START, s);
    assert.ok(path, `no way to ${s.key}`);
    const end = path.at(-1);
    assert.ok(Math.hypot(end.x - s.x, end.z - s.z) < 0.25, `${s.key}: route stops short`);
    let a = START;
    for (const p of path) { assert.ok(clear(grid, a, p), `${s.key}: route cuts through something`); a = p; }
  }
});

test("routes between places inside work too", () => {
  for (const a of ["PS5-01", "STREAM-01", "POOL-01"]) for (const b of ["carrom", "COUNTER-01", "PS5-03", "KITCHEN-01"]) assert.ok(route(grid, SPOTS[a], SPOTS[b]), `${a} → ${b}`);
});

test("the mini theatre's door is opposite the first PS5 bay", () => {
  const ps5 = STATIONS["PS5-01"], [x0, x1] = THEATRE.door;
  assert.ok(x0 < ps5.x && ps5.x < x1);
  const path = route(grid, SPOTS["PS5-01"], SPOTS["STREAM-01"]), long = path.reduce((s, p, i) => s + Math.hypot(p.x - (path[i - 1] || SPOTS["PS5-01"]).x, p.z - (path[i - 1] || SPOTS["PS5-01"]).z), 0);
  assert.ok(long < 6.6, `straight in from the PS5 bay, not all the way round (${long.toFixed(1)} m)`);
  assert.equal(blocked(-2.6, 1.7, world), true, "the old doorway beside the counter is a wall now");
});

test("standing at a spot shows that place's card", () => {
  for (const code of Object.keys(STATIONS)) assert.equal(placeAt(SPOTS[code].x, SPOTS[code].z), code);
  assert.equal(placeAt(SPOTS.carrom.x, SPOTS.carrom.z), "carrom");
  assert.equal(placeAt(START.x, START.z), null);
});

test("nobody walks through walls, furniture or off the pavement, whatever they press", () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const s of Object.values(SPOTS)) {
    let p = { x: s.x, z: s.z }, a = rnd() * 6.3;
    for (let i = 0; i < 700; i++) {
      if (rnd() < 0.05) a = rnd() * 6.3;
      const stride = rnd() < 0.02 ? 0.4 : 0.06; // now and then a very slow frame
      p = step(p, Math.cos(a) * stride, Math.sin(a) * stride, world);
      assert.equal(blocked(p.x, p.z, world, BODY - 0.03), false, `stuck in something at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} from ${s.key}`);
    }
  }
});

test("walking into a wall slides along it", () => {
  const p = step({ x: 7.5, z: 3 }, 0.5, 0.4, world); // the right-hand wall
  assert.ok(p.z > 3.3 && p.x < 8);
});

test("the kitchen is staff only", () => {
  let p = SPOTS["KITCHEN-01"], hit = null;
  for (let i = 0; i < 40; i++) { const q = step(p, 0, -0.08, world); hit = q.hit || hit; p = q; }
  assert.ok(p.z > -2.6);
  assert.ok(hit.staff);
});

test("the camera stops in front of walls but looks over sofas", () => {
  assert.ok(sight({ x: 7, z: 0 }, { x: 11, z: 0 }, world) < 0.3);
  assert.equal(sight({ x: 0, z: 3.4 }, { x: 0, z: 3.4 }, world), 1);
  const s = STATIONS["PS5-02"];
  assert.equal(sight({ x: s.x + 0.3, z: -2.4 }, { x: s.x + 0.3, z: -4.4 }, world), 1);
});

test("theatre riser and turning helpers", () => {
  assert.ok(groundAt(STATIONS["STREAM-01"].x - 0.7, 3.5) > 0.1);
  assert.equal(groundAt(0, 3), 0);
  assert.ok(Math.abs(turnTo(3, -3) - 0.2832) < 0.01);
});

test("the visitor walks, turns, follows a route and turns to the place on arrival", () => {
  const w = makeWalker(world, grid), run = (s, fn) => { for (let t = 0; t < s; t += 1 / 60) { w.tick(1 / 60); fn?.(); } };
  w.press("up", true); run(1); w.press("up", false); run(0.5);
  assert.ok(w.me.z < START.z - 0.9, "walks towards the door"); assert.ok(Math.abs(w.me.v) < 0.05, "stops");
  const yaw = w.me.yaw; w.press("left", true); run(0.5); w.press("left", false); run(0.4);
  assert.ok(w.me.yaw > yaw + 0.6 && w.me.yaw < yaw + 1.5, "left arrow turns left");
  let there = false;
  assert.ok(w.goTo(SPOTS["POOL-01"], () => { there = true; }));
  run(14);
  assert.ok(there, "arrived"); assert.equal(w.me.place, "POOL-01");
  assert.ok(Math.hypot(w.me.x - SPOTS["POOL-01"].x, w.me.z - SPOTS["POOL-01"].z) < 0.15); assert.ok(Math.abs(turnTo(w.me.yaw, SPOTS["POOL-01"].yaw)) < 0.03);
});

test("the camera never ends up inside a wall or above the ceiling", () => {
  const w = makeWalker(world, grid), rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);
  for (const key of Object.keys(SPOTS)) {
    w.put(SPOTS[key]);
    for (let i = 0; i < 240; i++) {
      if (i % 30 === 0) { w.stop(); w.press(["up", "down", "left", "right"][Math.floor(rnd() * 4)], true); w.drag(rnd() - 0.5, rnd() - 0.5); }
      w.tick(1 / 30);
      const c = w.me.cam;
      assert.ok(!world.some((s) => s.wall && c.x > s.x0 && c.x < s.x1 && c.z > s.z0 && c.z < s.z1), `${key}: camera at ${c.x.toFixed(2)}, ${c.z.toFixed(2)}`);
      assert.ok(c.y > 0.2 && (c.z > 5.6 || c.y < 2.75), `${key}: camera height ${c.y.toFixed(2)}`);
    }
  }
});

test("tapping the floor gives a point to walk to, tapping a wall doesn't", () => {
  const eye = { x: 0, y: 1.6, z: 4.4 }, n = (x, y, z) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; };
  assert.equal(aimAt(eye, n(-0.6, -1.0, -0.4), world).what, "floor");
  assert.ok(aimAt(eye, n(1, 0.05, 0), world).what.wall);
  assert.equal(aimAt({ x: 0, y: 1.6, z: 8 }, n(0, 0.6, 1), world), null);
});
