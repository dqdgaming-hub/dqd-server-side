// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { bar, sculpt } from "./clay.js";
import { controller, hand, padShape } from "./handShape.js";

const closed = (m) => { const e = new Map(); for (let i = 0; i < m.index.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.index[i + k], b = m.index[i + ((k + 1) % 3)]; e.set(`${a}>${b}`, (e.get(`${a}>${b}`) || 0) + 1); } let bad = 0; for (const [k] of e) { const [a, b] = k.split(">"); if (!e.has(`${b}>${a}`)) bad++; } return bad; };

test("a sculpted bar is closed, smooth and exactly as thick as asked", () => {
  const f = bar([0, 0, 0], [0, 0.1, 0], 0.02, 0.012), m = sculpt(f, [-0.04, 0.04, -0.04, 0.14, -0.04, 0.04], 0.005);
  assert.equal(closed(m), 0);
  for (let i = 0; i < m.position.length; i += 3) { assert.ok(Math.abs(f(m.position[i], m.position[i + 1], m.position[i + 2])) < 0.0004); assert.ok(Math.abs(Math.hypot(m.normal[i], m.normal[i + 1], m.normal[i + 2]) - 1) < 1e-4); }
  let out = 0; for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => m.index[i + k] * 3), p = m.position, u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[0] * m.normal[a] + n[1] * m.normal[a + 1] + n[2] * m.normal[a + 2] > 0) out++; }
  assert.ok(out / (m.index.length / 3) > 0.995, "faces look outwards");
});

test("the hand and the controller are whole, coloured and small enough for a phone", () => {
  const h = hand({ skin: "#b57f58", top: "#23292f" }, 0.004), n = h.position.length / 3;
  assert.ok(n > 2500 && n < 6500, `${n} points`);
  for (const a of [h.position, h.normal, h.color, h.skinWeight]) assert.ok(a.every(Number.isFinite));
  for (let i = 0; i < n; i++) { const w = [0, 1, 2, 3].reduce((s, k) => s + h.skinWeight[i * 4 + k], 0); assert.ok(Math.abs(w - 1) < 1e-4); } assert.ok(h.skinIndex.every((b) => b < 17));
  const c = controller(0.004); assert.equal(closed(c), 0); assert.ok(c.position.length / 3 < 5000); assert.ok(padShape(0, 0, 0) < 0 && padShape(0, 0.05, 0) > 0.02);
});
