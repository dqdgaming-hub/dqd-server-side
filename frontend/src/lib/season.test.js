import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countdownLabel, greetingAt, previewKey, SEASON_LOOK, seasonMode } from "./season.js";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

test("effects follow the phase unless the visitor chose otherwise", () => {
  const xmas = { key: "christmas", phase: "decor" };
  assert.equal(seasonMode(xmas, null), "decor");
  assert.equal(seasonMode({ ...xmas, phase: "live" }, null), "live");
  assert.equal(seasonMode(xmas, "live"), "live");
  assert.equal(seasonMode({ ...xmas, phase: "live" }, "off"), "off");
  assert.equal(seasonMode(null, null), "off");
  assert.equal(seasonMode({ key: "unknown", phase: "live" }, null), "off");
});

test("Happy New Year waits for midnight in Kochi", () => {
  const ny = { key: "new_year", greeting: "Happy New Year", greeting_before: "The countdown is on", greet_from: "2027-01-01T00:00:00+05:30" };
  assert.equal(greetingAt(ny, Date.parse("2026-12-31T23:59:59+05:30")), "The countdown is on");
  assert.equal(greetingAt(ny, Date.parse("2027-01-01T00:00:00+05:30")), "Happy New Year");
  assert.equal(greetingAt({ greeting: "Happy Onam", greet_from: null }), "Happy Onam");
});

test("days to go", () => {
  assert.deepEqual([5, 1, 0, null].map((days_left) => countdownLabel({ days_left })), ["5 days to go", "Tomorrow", "Today", ""]);
});

test("?season= previews a festival for this tab only", () => {
  const s = memory();
  assert.equal(previewKey("", s), "");
  assert.equal(previewKey("?season=onam", s), "onam");
  assert.equal(previewKey("?page=2", s), "onam", "kept while browsing in the same tab");
  assert.equal(previewKey("?season=nonsense", s), "onam");
  assert.equal(previewKey("?season=off", s), "");
  assert.equal(previewKey("", s), "");
});

test("every festival has a scene, and every scene's art exists", () => {
  const read = (f) => readFileSync(new URL(`../fx/${f}`, import.meta.url), "utf8");
  const scenes = read("scenes.js"), art = read("paint.js");
  for (const [key, look] of Object.entries(SEASON_LOOK)) {
    assert.match(scenes, new RegExp(`\\n  ${key}: \\{`), `scene for ${key}`);
    for (const name of [look.emblem, look.hat].filter(Boolean)) assert.match(art, new RegExp(`\\b${name}: cell\\(`), `${name} is painted`);
  }
});
