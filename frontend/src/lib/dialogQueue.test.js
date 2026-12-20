import assert from "node:assert/strict";
import { test } from "node:test";
import { createDialogQueue, dismissValue, normalise } from "./dialogQueue.js";

test("a string becomes the message, with defaults for the kind", () => {
  const o = normalise("confirm", "Delete it?");
  assert.equal(o.message, "Delete it?");
  assert.equal(o.confirmLabel, "Confirm");
  assert.equal(o.cancelLabel, "Cancel");
  assert.equal(o.kind, "confirm");
  assert.equal(normalise("alert", { title: "Saved" }).confirmLabel, "OK");
});

test("dismissing resolves confirm to false, prompt to null and alert to undefined", () => {
  assert.equal(dismissValue("confirm"), false);
  assert.equal(dismissValue("prompt"), null);
  assert.equal(dismissValue("alert"), undefined);
});

test("confirm resolves with the answer and only one dialog shows at a time", async () => {
  const q = createDialogQueue();
  const seen = [];
  q.subscribe((d) => seen.push(d && d.message));
  const a = q.open("confirm", "First?");
  const b = q.open("prompt", { message: "Second?", defaultValue: "x" });
  assert.equal(q.current().message, "First?");
  assert.equal(q.pending(), 1);
  q.settle(true);
  assert.equal(await a, true);
  assert.equal(q.current().message, "Second?");
  q.dismiss();
  assert.equal(await b, null);
  assert.equal(q.current(), null);
  assert.deepEqual(seen, ["First?", "Second?", null]);
});

test("closing a confirm without an answer means no", async () => {
  const q = createDialogQueue();
  const p = q.open("confirm", { title: "Delete?", danger: true });
  assert.equal(q.current().danger, true);
  q.settle(undefined);
  assert.equal(await p, false);
});

test("prompt resolves with the text typed", async () => {
  const q = createDialogQueue();
  const p = q.open("prompt", { label: "Name" });
  q.settle("Arcade night");
  assert.equal(await p, "Arcade night");
});
