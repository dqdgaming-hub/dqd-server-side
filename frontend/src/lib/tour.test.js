import assert from "node:assert/strict";
import { test } from "node:test";
import { markTourDone, placeCard, tourDone, tourKey, tourSteps } from "./tour.js";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test("completion is remembered per user and per role", () => {
  const store = memory();
  const u = { id: 7 };
  assert.equal(tourDone(u, "user", store), false);
  markTourDone(u, "user", store);
  assert.equal(tourDone(u, "user", store), true);
  assert.equal(tourDone(u, "admin", store), false);
  assert.equal(tourDone({ id: 8 }, "user", store), false);
  assert.notEqual(tourKey(u, "user"), tourKey(u, "admin"));
});

test("blocked storage never nags", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(tourDone({ id: 1 }, "user", broken), true);
  assert.doesNotThrow(() => markTourDone({ id: 1 }, "user", broken));
});

test("both tours are short: 4 to 7 steps, each with a title and text", () => {
  for (const a of ["user", "admin"]) {
    const steps = tourSteps(a);
    assert.ok(steps.length >= 4 && steps.length <= 7, `${a}: ${steps.length} steps`);
    for (const s of steps) assert.ok(s.title && s.body);
  }
});

const view = { w: 375, h: 812 };
const card = { w: 340, h: 220 };

test("card goes below a header button and stays on screen", () => {
  const p = placeCard({ left: 320, top: 10, right: 360, bottom: 50, width: 40, height: 40 }, card, view);
  assert.equal(p.placement, "bottom");
  assert.ok(p.left >= 12 && p.left + card.w <= view.w - 12 + 0.5);
  assert.equal(p.top, 64);
});

test("card goes above the phone tab bar", () => {
  const p = placeCard({ left: 10, top: 720, right: 365, bottom: 800, width: 355, height: 80 }, card, view);
  assert.equal(p.placement, "top");
  assert.ok(p.top + card.h <= 720);
});

test("card sits beside a full-height sidebar", () => {
  const p = placeCard({ left: 0, top: 0, right: 260, bottom: 800, width: 260, height: 800 }, card, { w: 1280, h: 800 });
  assert.equal(p.placement, "right");
  assert.equal(p.left, 274);
});

test("no target: centred", () => {
  const p = placeCard(null, card, view);
  assert.equal(p.placement, "center");
  assert.equal(p.top, (view.h - card.h) / 2);
});
