import assert from "node:assert/strict";
import { test } from "node:test";
import { fitBox, spread } from "./frame.js";

test("the building fills the picture without being cut off, on phones and wide screens", () => {
  const box = { x0: -8.3, x1: 8.3, y0: 0, y1: 2.8, z0: -5.8, z1: 6 };
  for (const aspect of [0.8, 1, 1.9]) for (const theta of [-1.4, 0, 0.5, 1.57, 3]) for (const phi of [0.6, 0.9, 1.5]) {
    const ty = Math.tan(0.28), tx = ty * aspect, { dist, at } = fitBox(box, theta, phi, tx, ty), f = [-Math.sin(theta) * Math.cos(phi), -Math.sin(phi), -Math.cos(theta) * Math.cos(phi)], r = [Math.cos(theta), 0, -Math.sin(theta)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    let mx = 0, my = 0;
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1]) {
      const p = [x - at[0] + f[0] * dist, y - at[1] + f[1] * dist, z - at[2] + f[2] * dist], d = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
      mx = Math.max(mx, Math.abs((p[0] * r[0] + p[2] * r[2]) / d / tx)); my = Math.max(my, Math.abs((p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / d / ty));
    }
    assert.ok(mx < 1.001 && my < 1.001, "nothing cut off"); assert.ok(Math.max(mx, my) > 0.999, "fills one direction");
  }
});

test("labels move apart and stay in the picture", () => {
  const list = [{ x: 60, y: 80, w: 90, h: 34 }, { x: 80, y: 86, w: 90, h: 34 }, { x: 100, y: 78, w: 90, h: 34 }, { x: 380, y: 10, w: 90, h: 34 }];
  spread(list, 390, 400);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    assert.ok(a.x - a.w / 2 >= 3.9 && a.x + a.w / 2 <= 386.1 && a.y - a.h >= 3.9, "inside");
    for (let j = i + 1; j < list.length; j++) { const b = list[j]; assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1 || Math.min(a.y, b.y) <= Math.max(a.y, b.y) - 33, "apart"); }
  }
});
