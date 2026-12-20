import assert from "node:assert/strict";
import { test } from "node:test";
import { nextMidnight, nyPhase, pad2, previewOffset, split } from "./newyear.js";

const ist = (s) => Date.parse(`${s}+05:30`);
const MID = ist("2027-01-01T00:00:00");

test("midnight is 12:00 AM IST on 1 January", () => {
  assert.equal(nextMidnight(ist("2026-12-05T12:00:00")), MID);
  assert.equal(nextMidnight(ist("2026-12-31T23:59:59")), MID);
  assert.equal(nextMidnight(MID), ist("2028-01-01T00:00:00"));
});

test("phases across 31 December", () => {
  assert.equal(nyPhase(ist("2026-12-30T23:59:59")).phase, "off");
  assert.equal(nyPhase(ist("2026-12-31T00:00:00")).phase, "eve");
  assert.equal(nyPhase(ist("2026-12-31T18:59:59")).phase, "eve");
  assert.equal(nyPhase(ist("2026-12-31T19:00:00")).phase, "final");
  assert.equal(nyPhase(ist("2026-12-31T23:59:59")).phase, "final");
  assert.equal(nyPhase(MID).phase, "off"); // back to normal at midnight
  assert.equal(nyPhase(ist("2026-12-31T19:00:00")).year, 2027);
});

test("phase follows Kochi time, not the browser's", () => {
  // 31 Dec 20:00 UTC is already 1 Jan 01:30 in Kochi
  assert.equal(nyPhase(Date.parse("2026-12-31T20:00:00Z")).phase, "off");
  // 31 Dec 14:00 UTC is 19:30 in Kochi
  assert.equal(nyPhase(Date.parse("2026-12-31T14:00:00Z")).phase, "final");
});

test("split rounds up and ends at zero", () => {
  assert.deepEqual(split(5 * 3600000), { h: 5, m: 0, s: 0, total: 18000 });
  assert.deepEqual(split(1), { h: 0, m: 0, s: 1, total: 1 });
  assert.deepEqual(split(-50), { h: 0, m: 0, s: 0, total: 0 });
  assert.equal(pad2(7), "07");
});

test("?ny= preview shifts the clock and is remembered for the tab", () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const now = ist("2026-12-05T10:00:00");
  const off = previewOffset("?ny=300", store, now);
  assert.equal(nyPhase(now + off).phase, "final");
  assert.equal(nyPhase(now + off).msLeft, 300 * 60000);
  assert.equal(previewOffset("", store, now), off);
  assert.equal(previewOffset("?ny=off", store, now), 0);
  assert.equal(previewOffset("", store, now), 0);
  assert.equal(previewOffset("?ny=abc", store, now), 0);
});
