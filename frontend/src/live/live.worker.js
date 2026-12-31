/** Heavy one-off sums for /live — how the light falls, and the people's shapes — away from the page's own thread. */
import { light } from "./light/run.js";
import { controller, hand } from "./people/handShape.js";
import { shape } from "./people/shape.js";
import { paint } from "./scene/surfaces.js";

const JOBS = { surface: paint, person: shape, hand, pad: controller };

self.onmessage = ({ data: { id, kind, args } }) => {
  const move = [], keep = (o) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) move.push(v.buffer); };
  let out;
  if (kind === "light") { out = light(...args); keep(out); keep(out.probes || []); keep(out.points); keep(out.ground || {}); }
  else { out = JOBS[kind](...args); keep(out); }
  self.postMessage({ id, out }, move);
};
