import assert from "node:assert/strict";
import { test } from "node:test";
import { bake, half, RANGE } from "./bake.js";
import { ambient, blockers, daylight, kochiHour, lamps } from "./rig.js";
import { GRIDS, job, SURFACES } from "./job.js";

const lum = (s, x, y) => { const o = (Math.round(y * (s.h - 1)) * s.w + Math.round(x * (s.w - 1))) * 4; return s.data[o] + s.data[o + 1] + s.data[o + 2]; };
const lamp = { p: [0, 2, 0], u: [0.2, 0, 0], v: [0, 0, 0.2], n: [0, -1, 0], c: [1, 1, 1], s: 4 };
const floor = { name: "f", o: [-2, 0, -2], u: [4, 0, 0], v: [0, 0, 4], n: [0, 1, 0], res: 8, back: [0, 0, 0] };
const grid = { min: [-2, 0, -2], max: [2, 2.2, 2], res: [6, 4, 6], amb: [0, 0, 0] };
const roof = { name: "r", o: [-2, 2.2, -2], u: [4, 0, 0], v: [0, 0, 4], n: [0, -1, 0], res: 3, back: [0, 0, 0] };

test("light falls off away from a lamp and things throw shadows", () => {
  const at = (boxes, s = [floor]) => bake({ boxes, lamps: [lamp], surfaces: s, grids: [grid] }).surfaces;
  const bare = at([]).f, box = at([{ x0: 0.5, x1: 0.8, y0: 0, y1: 1, z0: -1, z1: 1 }]).f;
  assert.ok(lum(bare, 0.5, 0.5) > lum(bare, 0.05, 0.05) * 1.5);
  assert.ok(lum(box, 0.75, 0.5) < lum(bare, 0.75, 0.5) * 0.6, "behind the box is dark");
  assert.ok(lum(box, 0.3, 0.5) > lum(bare, 0.3, 0.5) * 0.8, "the other side isn't");
  // the ceiling only gets light when the floor throws some back: then about a tenth of what the floor gets
  assert.equal(lum(at([], [floor, roof]).r, 0.5, 0.5), 0);
  const both = at([], [{ ...floor, back: [0.4, 0.4, 0.4] }, roof]), linear = (s) => (lum(s, 0.5, 0.5) / 765) ** 2.2, share = linear(both.r) / linear(both.f);
  assert.ok(share > 0.02 && share < 0.25, `the ceiling gets ${(share * 100).toFixed(1)}% of the floor's light`);
});

test("the whole café bakes, in sensible brightness", () => {
  const t0 = performance.now();
  const out = bake(job({ open: true, hour: 20, on: ["PS5-01"] }));
  const ms = performance.now() - t0;
  assert.equal(out.probes.length, GRIDS.length);
  GRIDS.forEach((g, i) => assert.equal(out.probes[i].length, g.res[0] * g.res[1] * 7 * (g.res[2] + 2) * 4));
  for (const s of SURFACES) assert.ok(out.surfaces[s.name].data.length, s.name);
  const f = out.surfaces.floor;
  let sum = 0, burnt = 0;
  for (let i = 0; i < f.data.length; i += 4) { sum += f.data[i + 1]; if (f.data[i + 1] > 252) burnt++; }
  const mean = sum / (f.data.length / 4);
  assert.ok(mean > 45 && mean < 200, `floor brightness ${mean.toFixed(0)}`);
  assert.ok(burnt / (f.data.length / 4) < 0.02, "no burnt-out patches");
  assert.ok(ms < 6000, `took ${ms.toFixed(0)} ms`);
});

test("closed is darker than open; noon is brighter at the front than midnight", () => {
  const small = (state) => { const j = job(state, 0.3); return bake(j).surfaces.floor; };
  const mean = (s) => s.data.reduce((a, v, i) => a + (i % 4 === 3 ? 0 : v), 0);
  const shut = mean(small({ open: false, hour: 1 })) / mean(small({ open: true, hour: 1 }));
  assert.ok(shut > 0.5 && shut < 0.9, `closed: dimmer, but you can still look around (${shut.toFixed(2)})`);
  assert.ok(lum(small({ open: true, hour: 12 }), 0.78, 0.97) > lum(small({ open: true, hour: 0 }), 0.78, 0.97) * 1.2);
});

test("helpers", () => {
  assert.equal(half(1), 0x3c00);
  assert.equal(half(-2), 0xc000);
  assert.equal(half(0), 0);
  assert.ok(RANGE > 1);
  assert.equal(kochiHour(Date.UTC(2026, 0, 1, 6, 30)), 12);
  assert.ok(daylight(13).strength > daylight(18.4).strength && daylight(18.4).strength > daylight(23).strength);
  assert.ok(lamps({ open: true }).length > 20 && blockers().length > 30 && ambient().inside.length === 3);
});
