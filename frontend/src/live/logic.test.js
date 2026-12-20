// Run: npm test   (Node's built-in test runner — no extra dependencies)
import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedActions, fmtDuration, liveSocketUrl, matchesFilter, overallText, sessionSeconds, statusLabel, summarize } from "./logic.js";

const st = (code, kind, status, extra = {}) => ({ code, kind, status, players: 0, modes: [], ...extra });
const floor = [
  st("PS5-01", "ps5", "occupied", { players: 2, modes: ["ps5", "simulator"] }),
  st("PS5-02", "ps5", "available"),
  st("PS5-03", "ps5", "reserved"),
  st("STREAM-01", "stream", "maintenance"),
  st("POOL-01", "pool", "available"),
  st("KITCHEN-01", "kitchen", "occupied"),
];

test("summary counts only places visitors can use", () => {
  const s = summarize(floor);
  assert.equal(s.total, 5);
  assert.equal(s.available, 2);
  assert.equal(s.occupied, 1);
  assert.equal(s.reserved, 1);
  assert.equal(s.maintenance, 1);
  assert.equal(s.players, 2);
  assert.equal(s.overall, "open");
  assert.equal(summarize(floor.map((x) => ({ ...x, status: "closed" }))).overall, "closed");
  assert.equal(summarize(floor.map((x) => ({ ...x, status: "occupied" }))).overall, "full");
});

test("filters", () => {
  assert.deepEqual(floor.filter((x) => matchesFilter(x, "simulator")).map((x) => x.code), ["PS5-01"]);
  assert.deepEqual(floor.filter((x) => matchesFilter(x, "available")).map((x) => x.code), ["PS5-02", "POOL-01"]);
  assert.equal(floor.filter((x) => matchesFilter(x, "all")).length, floor.length);
});

test("session timing and formatting", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  const s = st("PS5-01", "ps5", "occupied", { session_started_at: "2026-11-28T11:25:00Z" });
  assert.equal(sessionSeconds(s, now), 35 * 60);
  assert.equal(fmtDuration(35 * 60), "35 min");
  assert.equal(fmtDuration(3600 + 5 * 60), "1h 05m");
  assert.equal(sessionSeconds({ ...s, status: "available" }, now), 0);
  assert.equal(fmtDuration(0), "—");
});

test("labels and allowed staff actions mirror the backend rules", () => {
  assert.equal(statusLabel(floor[5]), "Busy");
  assert.equal(statusLabel(floor[0]), "Occupied");
  assert.deepEqual(allowedActions(floor[0]), ["update", "end"]);
  assert.ok(!allowedActions(floor[0]).includes("maintenance")); // end the session first
  assert.ok(allowedActions(floor[2]).includes("start")); // reserved → start
  assert.deepEqual(allowedActions(floor[5]), ["available", "update", "close"]);
});

test("overall text and socket url", () => {
  assert.equal(overallText(summarize(floor), { open: true }), "2 of 5 free");
  assert.equal(overallText(summarize(floor), { open: false, closed_today: true }), "Closed today");
  assert.equal(liveSocketUrl("http://localhost:8000/api", "http://x"), "ws://localhost:8000/api/ws/live");
  assert.equal(liveSocketUrl("/api", "https://dqd.in"), "wss://dqd.in/api/ws/live");
});
