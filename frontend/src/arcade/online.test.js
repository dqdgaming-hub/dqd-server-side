import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE_LENGTH, cleanCode, isCode, LinkError, newCode } from "./online.js";

test("game codes are 4 easy-to-read letters", () => {
  let n = 0;
  const rand = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 500; i++) {
    const code = newCode(rand);
    assert.equal(code.length, CODE_LENGTH);
    assert.ok(isCode(code), code);
    assert.ok(!/[IO]/.test(code), `${code} has a letter that reads like a number`);
  }
});

test("typed codes are cleaned up", () => {
  assert.equal(cleanCode(" ab-c d "), "ABCD");
  assert.equal(cleanCode("ktpmz"), "KTPM");
  assert.equal(cleanCode(null), "");
  assert.ok(isCode(cleanCode("kt pm")));
  assert.ok(!isCode("KTP"));
  assert.ok(!isCode("KTPO"), "O is never in a code");
});

test("connection errors read well for players", () => {
  assert.match(new LinkError("peer-unavailable").message, /No game with that code/);
  assert.match(new LinkError("socket-closed").message, /internet connection/);
  assert.match(new LinkError("full").message, /full \(6 players\)/);
  assert.equal(new LinkError("weird").message, "Couldn't connect. Try again.");
});
