import assert from "node:assert/strict";
import { test } from "node:test";
import { holdFor, LOADER_MIN, prefetch, registerRoutes, routeFor } from "./lazy.js";

test("a loader that never showed holds nothing; a just-shown one stays up for the minimum", () => {
  assert.equal(holdFor(1000, 0), 0);
  assert.equal(holdFor(1000, 1000), LOADER_MIN);
  assert.equal(holdFor(1100, 1000), LOADER_MIN - 100);
  assert.equal(holdFor(5000, 1000), 0);
});

test("prefetch picks the longest matching route and loads it once", async () => {
  const calls = [];
  const a = () => { calls.push("admin"); return Promise.resolve({}); };
  const b = () => { calls.push("crud"); return Promise.resolve({}); };
  const home = () => { calls.push("home"); return Promise.resolve({}); };
  registerRoutes([["/admin", a], ["/admin/games", [a, b]], ["/", home]]);
  assert.equal(routeFor("/admin/games/12?x=1")[0], "/admin/games");
  assert.equal(routeFor("/administrator"), null);
  assert.equal(routeFor("/")[0], "/");
  assert.equal(routeFor("/about"), null);
  prefetch("/admin/games");
  prefetch("/admin/games");
  prefetch("/admin");
  assert.deepEqual(calls, ["admin", "crud"]);
  assert.equal(prefetch("/nowhere"), false);
});
