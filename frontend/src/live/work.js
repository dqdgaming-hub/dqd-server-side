/**
 * Asks live.worker.js for something and returns a promise.  Two workers side by side: one for the light, one for
 * patterns and people, so that nobody waits for somebody else's sums.  Without worker support the same code runs on
 * the page, a piece at a time — /live still works, it just takes a moment longer to settle.
 */
const lanes = new Map(), waiting = new Map();
let failed = false, next = 1;

const JOBS = {
  light: () => import("./light/run.js").then((m) => m.light), surface: () => import("./scene/surfaces.js").then((m) => m.paint), person: () => import("./people/shape.js").then((m) => m.shape),
  hand: () => import("./people/handShape.js").then((m) => m.hand), pad: () => import("./people/handShape.js").then((m) => m.controller),
};
const here = (kind, args) => JOBS[kind]().then((job) => job(...args));
function giveUp() {
  failed = true;
  for (const w of lanes.values()) w.terminate();
  lanes.clear();
  for (const [id, w] of waiting) { waiting.delete(id); here(w.kind, w.args).then(w.done, w.fail); }
}
function lane(name) {
  if (failed) return null;
  if (!lanes.has(name)) {
    try {
      const w = new Worker(new URL("./live.worker.js", import.meta.url), { type: "module" });
      w.onmessage = ({ data }) => { const q = waiting.get(data.id); waiting.delete(data.id); q?.done(data.out); };
      w.onerror = giveUp;
      lanes.set(name, w);
    } catch { giveUp(); }
  }
  return lanes.get(name) || null;
}
export function work(kind, ...args) {
  const w = lane(kind === "light" && (navigator.hardwareConcurrency || 4) > 2 ? "light" : "rest");
  if (!w) return here(kind, args);
  return new Promise((done, fail) => { const id = next++; waiting.set(id, { kind, args, done, fail }); w.postMessage({ id, kind, args }); });
}
/** Leaving /live: stop the workers and forget what they were doing. */
export function stopWork() { for (const w of lanes.values()) w.terminate(); lanes.clear(); waiting.clear(); }
