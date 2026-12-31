/** Runs the festival effects (engine.js) or the New Year's Eve scene (night.js) off the page's own thread. */
import { createEngine } from "./engine";
import { createNight } from "./night";

let engine = null;
self.onmessage = ({ data: m }) => {
  if (m.type !== "init") { engine?.handle(m); return; }
  try { engine = m.scene === "night" ? createNight(m.canvas, m) : createEngine(m.canvas, m); } catch (e) { self.postMessage({ type: "failed", reason: String(e?.message || e) }); return; }
  if (!engine) { self.postMessage({ type: "failed", reason: "no WebGL 2 here" }); return; }
  engine.start();
  self.postMessage({ type: "ready" });
};
