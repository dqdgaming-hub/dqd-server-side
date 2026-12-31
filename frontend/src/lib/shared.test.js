import assert from "node:assert/strict";
import { test } from "node:test";
import { forNextVisit, fromLastVisit, isPlayer, isShared } from "./shared.js";

const token = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;

test("only answers that are the same for everybody are asked for without sign-in", () => {
  for (const url of ["/site", "/home", "/season", "/stats", "/menu", "/categories", "/live", "/reviews", "/slots", "/health", "/catalog/game", "/catalog/event/0b0e0d3a-1111-4222-8333-444455556666"]) assert.ok(isShared("get", url), url);
  for (const url of ["/auth/me", "/me/bookings", "/me/notifications", "/quote", "/posters/new-year", "/admin/live", "/reviews/qr", "/home/x", "/catalog/", "/track/visit"]) assert.ok(!isShared("get", url), url);
  assert.ok(!isShared("post", "/home"));
});

test("a player's token is recognised, staff and broken tokens keep the sign-in", () => {
  assert.equal(isPlayer(token({ role: "user", note: "ÿÿÿ???>>>" })), true);
  assert.equal(isPlayer(token({ role: "admin" })), false);
  assert.equal(isPlayer(token({ role: "super_admin" })), false);
  assert.equal(isPlayer(token({})), false);
  for (const t of ["", "abc", null, undefined]) assert.equal(isPlayer(t), false);
});

test("the copy for the next visit leaves out what was only true that day", () => {
  const now = Date.UTC(2026, 11, 31, 12), day = 86400000;
  const home = {
    games: [{ id: 1 }], site: { open_hour: 15, closed_today: true, season: { key: "christmas" } },
    events: [{ id: "over", date: "2026-12-30" }, { id: "today", date: "2026-12-31" }, { id: "long", date: "2026-12-28", end_date: "2027-01-02" }],
    happy_hours: [{ id: 5, live_now: true }], menu: [{ id: 9 }],
  };
  const again = fromLastVisit(forNextVisit(home, now - 2 * day), "2026-12-31", now);
  assert.deepEqual(again.events.map((e) => e.id), ["today", "long"]);
  assert.deepEqual(again.site, { open_hour: 15, closed_today: false, season: null });
  assert.equal(again.happy_hours[0].live_now, false);
  assert.deepEqual([again.games, again.menu], [home.games, home.menu]);
});

test("no copy, an old one, one from the future or a damaged one is not used", () => {
  const now = Date.UTC(2026, 11, 31), kept = (at) => forNextVisit({ games: [], site: {} }, at);
  assert.equal(fromLastVisit(null, "2026-12-31", now), null);
  assert.equal(fromLastVisit(kept(now - 8 * 86400000), "2026-12-31", now), null);
  assert.equal(fromLastVisit("{}", "2026-12-31", now), null);
  assert.equal(fromLastVisit('{"at":1}', "2026-12-31", now), null);
  assert.throws(() => fromLastVisit("{half", "2026-12-31", now)); // lib/home.js treats that like no copy
  assert.ok(fromLastVisit(kept(now - 1000), "2026-12-31", now));
});
