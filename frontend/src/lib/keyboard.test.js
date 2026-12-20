import assert from "node:assert/strict";
import { test } from "node:test";
import { comfortablyVisible, keyboardInset, KEYBOARD_MIN } from "./keyboard.js";

test("keyboard inset is what the visible area lost at the bottom", () => {
  assert.equal(keyboardInset(800, 460, 0), 340);
  assert.equal(keyboardInset(800, 460, 40), 300); // iOS panned the page up by 40px
  assert.equal(keyboardInset(800, 820, 0), 0);
  assert.ok(keyboardInset(800, 740) < KEYBOARD_MIN); // the URL bar moving isn't a keyboard
});

test("a field is comfortably visible only clear of the sticky header and footer", () => {
  assert.equal(comfortablyVisible({ top: 200, bottom: 244 }, 460), true);
  assert.equal(comfortablyVisible({ top: 40, bottom: 84 }, 460), false);   // under the top bar
  assert.equal(comfortablyVisible({ top: 400, bottom: 444 }, 460), false); // under a sticky save bar
  assert.equal(comfortablyVisible({ top: 400, bottom: 444 }, 460, 72, 10), true);
});
