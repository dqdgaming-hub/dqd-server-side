import assert from "node:assert/strict";
import { test } from "node:test";
import { STATIONS, VIEWS } from "./layout.js";
import { GROUND, groundLight, townLight } from "./light/town.js";
import { RANGE } from "./light/bake.js";
import { makeOrbit } from "./scene/orbit.js";
import { CAFE, CROSSING, groundY, high, HOUSES, LAMPS, litWindows, openShop, PALMS, PARKED, POLES, ROAD, roomFor, SHOP_HOURS, slotOf, THINGS, TREES } from "./town.js";
import { OUTSIDE } from "./walk/plan.js";

const name = (h) => `house at ${h.x0}, ${h.z0}`, meet = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
const ROADS = { main: [-99, 99, ...ROAD.main], side: [...ROAD.side, -99, 99], lane: [-99, 99, ...ROAD.lane] }, box = (h) => [h.x0, h.x1, h.z0, h.z1];

test("every house stands on its own plot: not on a road, the café, its pavement or another house", () => {
  HOUSES.forEach((h, i) => {
    assert.ok(h.x1 > h.x0 && h.z1 > h.z0, name(h));
    for (const [r, b] of Object.entries(ROADS)) assert.ok(!meet(box(h), b), `${name(h)} is on the ${r} road`);
    assert.ok(!meet(box(h), CAFE), `${name(h)} is in the café`); assert.ok(!meet(box(h), [OUTSIDE.x0, OUTSIDE.x1, 5.6, OUTSIDE.z1]), `${name(h)} is on the pavement`);
    HOUSES.slice(i + 1).forEach((o) => assert.ok(!meet(box(h), box(o)), `${name(h)} and ${name(o)}`));
    for (const s of ["south", "north", "east", "west"]) for (const n of h[s] || []) assert.ok(SHOP_HOURS[n], `no shop called ${n}`);
  });
});

test("trees, lamps, poles and parked cars are not inside a house, and lamps don't stand on a road", () => {
  const free = (x, z, r, what) => HOUSES.forEach((h) => assert.ok(!meet([x - r, x + r, z - r, z + r], box(h)), `${what} at ${x}, ${z} is in the ${name(h)}`));
  for (const [x, z] of [...TREES, ...PALMS]) free(x, z, 0.3, "tree"); for (const [x, z] of LAMPS) { free(x, z, 0.1, "lamp"); assert.equal(groundY(x, z), 0, `lamp at ${x}, ${z}`); } for (const x of POLES.x) { free(x, POLES.z, 0.1, "pole"); assert.equal(groundY(x, POLES.z), 0); }
  const half = { car: [0.86, 1.95], auto: [0.64, 1.27], scooter: [0.25, 0.8] };
  for (const [kind, x, z, turn] of PARKED) {
    const [a, b] = half[kind], c = Math.cos(turn), s = Math.sin(turn), corners = [[a, b], [a, -b], [-a, b], [-a, -b]].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]);
    assert.equal(new Set(corners.map(([q, r]) => groundY(q, r))).size, 1, `${kind} at ${x}, ${z} stands on a kerb`);
    for (const [q, r] of corners) { free(q, r, 0.01, kind); assert.ok(!meet([q, q, r, r].map((v, i) => v + (i % 2 ? 0.01 : -0.01)), CAFE), `${kind} at ${x}, ${z} is in the café`); }
  }
  assert.ok(CROSSING[0] < 0 && CROSSING[1] > 0, "the crossing leads to the door");
});

test("everything that can sink has its own number", () => {
  const all = [...HOUSES.map((_, i) => slotOf("house", i)), ...TREES.map((_, i) => slotOf("tree", i)), ...PALMS.map((_, i) => slotOf("palm", i)), ...OUTSIDE.trees.map((_, i) => slotOf("own", i)), ...OUTSIDE.lamps.map((_, i) => slotOf("lamp", i)), slotOf("wires")];
  assert.deepEqual(all, all.map((_, i) => i + 1)); assert.equal(THINGS.length, all.length + 1);
  assert.equal(THINGS[slotOf("house", 3)].box[0], HOUSES[3].x0); assert.ok(THINGS[slotOf("house", 3)].h >= high(HOUSES[3]));
});

test("from above nothing ever stands between you and the café", () => {
  const spots = []; for (const s of Object.values(STATIONS)) spots.push([s.x, s.z]); for (const x of [-7.9, 0, 7.9]) for (const z of [-5.4, 0, 5.4]) spots.push([x, z]);
  const camera = { position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { set() {} } };
  let seen = 0;
  for (const [w, h, phone] of [[1100, 680, false], [390, 480, true]]) for (const v of Object.keys(VIEWS)) for (const turn of [0, 1.3, 2.6, 3.9, 5.2]) for (const tilt of [0.25, 0.6, 1.1]) {
    const o = makeOrbit(); o.size(w, h, phone, h - 90); o.show(v, true); if (turn) { o.now.theta = turn; o.now.phi = tilt; } o.place(camera);
    const c = camera.position;
    for (const t of THINGS) {
      if (!t) continue;
      const top = t.h * roomFor(t, c) + 0.001, [x0, x1, z0, z1] = t.box;
      if (top < 0.35) continue;
      for (const [x, z] of spots) { // straight from the camera to a place on the café's floor
        const d = [x - c.x, -c.y, z - c.z]; let lo = 0, hi = 1;
        for (const [p, q, a, b] of [[c.x, d[0], x0, x1], [c.y, d[1], 0, top], [c.z, d[2], z0, z1]]) { if (Math.abs(q) < 1e-9) { if (p < a || p > b) hi = -1; continue; } const m = (a - p) / q, n = (b - p) / q; lo = Math.max(lo, Math.min(m, n)); hi = Math.min(hi, Math.max(m, n)); }
        assert.ok(lo >= hi - 1e-6, `${v} ${turn}/${tilt}: something at ${t.box.map((q) => q.toFixed(0))} hides ${x}, ${z}`); seen++;
      }
    }
  }
  assert.ok(seen > 10000);
});

test("shops keep their hours, windows light up in the evening", () => {
  assert.ok(openShop("tea", 6) && !openShop("tea", 23.5) && openShop("medicals", 22.9) && !openShop("textiles", 21));
  assert.ok(Object.keys(SHOP_HOURS).every((s) => !openShop(s, 1)), "at one in the morning only the café is open");
  assert.equal(litWindows(12), 0); assert.ok(litWindows(20.5) > 0.4); assert.ok(litWindows(2) < 0.15); for (let h = 0; h < 24; h += 0.25) assert.ok(litWindows(h) >= 0 && litWindows(h) <= 1, `${h}`);
});

test("light on the ground: sun, shadows, street lamps", () => {
  const at = (g, x, z) => { const o = (Math.floor(((z - GROUND[1]) / GROUND[3]) * g.h) * g.w + Math.floor(((x - GROUND[0]) / GROUND[2]) * g.w)) * 4; return { light: (g.data[o + 1] / 255) ** 2 * RANGE, open: g.data[o + 3] / 255 }; };
  const t0 = performance.now(), noon = groundLight({ hour: 12.3, open: true }, 1), ms = performance.now() - t0, night = groundLight({ hour: 21, open: true }, 1), morning = groundLight({ hour: 8, open: true }, 1);
  assert.equal(noon.data.length, noon.w * noon.h * 4); assert.ok(ms < 1500, `${ms.toFixed(0)} ms`);
  assert.ok(at(noon, 3, 14).light > at(night, 3, 14).light * 2, "the road is brighter at noon");
  assert.ok(at(night, 13.6, 11).light > at(night, 0, -23).light * 3, "bright under a lamp, dark in the lane");
  assert.ok(at(noon, 12.4, 8.2).open < 0.4 && at(noon, 3, 14).open > 0.98, "it is dark under a car");
  const h = HOUSES[1], shade = at(morning, h.x1 + 1.5, (h.z0 + h.z1) / 2).light, sun = at(morning, 9, 14).light;
  assert.ok(sun > 0 && shade < sun, `morning: ${shade.toFixed(2)} behind a house, ${sun.toFixed(2)} on the road`);
  const wall = townLight({ hour: 12, open: true }, new Float32Array([0, 5, 21.2, 0, 5, 21.2]), new Int8Array([0, 0, -127, 0, 0, 127, 0, 0]));
  assert.equal(wall.length, 8); assert.ok(wall[0] > 20 && wall[7] === 255);
});
