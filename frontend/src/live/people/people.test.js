import assert from "node:assert/strict";
import { test } from "node:test";
import { foot, makePose, play, stand, stride, walk } from "./pose.js";
import { BONES, look, PARENT, shape, STAFF, VISITOR } from "./shape.js";

test("every look builds a clean mesh", () => {
  for (const o of [VISITOR, STAFF.counter, STAFF.chef, ...Array.from({ length: 24 }, (_, i) => look(i))]) {
    const s = shape(o, 0.6), n = s.position.length / 3;
    assert.ok(n > 1200 && n < 4500, `${n} points`);
    for (const k of ["position", "normal", "color", "skinWeight"]) assert.ok(s[k].every(Number.isFinite), k);
    assert.ok(s.index.every((i) => i < n));
    assert.ok(s.skinIndex.every((i) => i < BONES.length));
    for (let i = 0; i < n; i++) {
      assert.ok(Math.abs(s.skinWeight[i * 4] + s.skinWeight[i * 4 + 1] + s.skinWeight[i * 4 + 2] + s.skinWeight[i * 4 + 3] - 1) < 1e-4);
      assert.ok(Math.abs(Math.hypot(s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]) - 1) < 1e-3);
    }
    const ys = s.position.filter((_, i) => i % 3 === 1);
    assert.ok(Math.min(...ys) > -0.01 && Math.min(...ys) < 0.02, "stands on the floor");
    assert.ok(Math.max(...ys) > 1.7 && Math.max(...ys) < 1.82);
  }
  assert.equal(PARENT.length, BONES.length);
});

test("a foot on the floor doesn't slide: it moves back exactly as fast as the person walks", () => {
  for (const v of [0.5, 1, 1.45, 2.6]) {
    const { T, s } = stride(v);
    for (let ph = 0.15 * s; ph < 0.6 * s; ph += 0.01) { // flat part of the step
      const a = foot(ph, v), b = foot(ph + 0.001, v);
      assert.ok(Math.abs((a.f - b.f) / (0.001 * T) - v) < 0.03 * v, `${v} m/s`);
      assert.ok(Math.abs(a.h - 0.085) < 0.004, "flat on the floor");
    }
  }
});

test("walking is smooth all the way round, and both feet never float when walking", () => {
  for (const v of [0.6, 1.45, -0.8, 2.6]) {
    let prev = walk(makePose(), 0, v).r.slice();
    for (let i = 1; i <= 200; i++) {
      const r = walk(makePose(), i / 200, v).r;
      for (let j = 0; j < r.length; j++) { assert.ok(Number.isFinite(r[j])); assert.ok(Math.abs(r[j] - prev[j]) < 0.13, `jump of ${Math.abs(r[j] - prev[j]).toFixed(2)} in ${BONES[Math.floor(j / 3)]} at ${v} m/s`); }
      prev = r.slice();
      if (v > 0 && v < 1.6) assert.ok(foot((i / 200) % 1, v).down || foot((i / 200 + 0.5) % 1, v).down);
    }
  }
});

test("standing and sitting", () => {
  assert.ok(Math.abs(stand(makePose(), 3, 1).y) < 0.03);
  assert.ok(play(makePose(), 3, 1, 0.47).y < -0.3);
});
