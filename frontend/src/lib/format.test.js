import assert from "node:assert/strict";
import test from "node:test";
import { inr, plural } from "./format.js";

test("one seat, three seats", () => {
  assert.deepEqual([plural(1, "seat"), plural(3, "seat"), plural(0, "seat"), plural(undefined, "seat"), plural("1", "player has", "players have")],
    ["1 seat", "3 seats", "0 seats", "0 seats", "1 player has"]);
});

test("money, also below zero", () => {
  assert.deepEqual([inr(1250), inr("99.5", 2), inr(-34249), inr(null)], ["₹1,250", "₹99.50", "−₹34,249", "₹0"]);
});
