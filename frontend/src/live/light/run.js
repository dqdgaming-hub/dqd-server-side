/** One full light calculation, packed the way the scene wants it: { atlas, probes, points, ground }. */
import { bake } from "./bake.js";
import { atlasFor, compose, job } from "./job.js";
import { groundLight, townLight } from "./town.js";

let last = null;
/**
 * @param state { open, hour, on } @param scale 1 or less (coarser, for phones)
 * @param points corners that need light: [{ pos, nor, town }], `town` for everything around the café
 * @param draft a quick first go
 * Asked again for the same moment, only the points are worked out (atlas and probes are null then).
 */
export function light(state, scale, points, draft = false) {
  const key = JSON.stringify([state, scale, draft]), each = (p) => (p.town ? townLight(state, p.pos, p.nor) : last.more(p));
  if (last?.key === key) return { atlas: null, probes: null, ground: null, points: points.map(each) };
  const j = job(state, scale, draft), out = bake({ ...j, points: [] });
  last = { key, more: out.more };
  return { atlas: compose(out.surfaces, atlasFor(scale)), probes: out.probes, res: j.grids.map((g) => g.res), points: points.map(each), ground: groundLight(state, scale < 1 ? 1.4 : 2) };
}
