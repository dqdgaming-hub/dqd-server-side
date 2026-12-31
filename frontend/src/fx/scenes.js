/**
 * Which effects each festival uses, back to front.
 *   decor  stays still (hung along the top, standing on the booking bar): also shown on decoration-only days
 *   live   the moving part: only on the five days before a festival and the day itself
 */
import * as L from "./layers";

const petal = (s, w, h, form, more) => ({ s, w, h, form, ...more });
const paper = (tint, w = 9, h = 13) => ({ s: "paper", w, h, form: "foil", tint, fall: 72, spin: 0.85 });
const GOLD = [1, 0.74, 0.3], ROSE = [0.96, 0.46, 0.5], SKY = [0.3, 0.68, 0.94], SILVER = [0.86, 0.9, 0.96], LEAF = [0.2, 0.62, 0.36];
const TRICOLOUR = [petal("saffron", 17, 19), petal("white0", 16, 18, "thin"), petal("green", 17, 19)];
const PINE = { span: 330, sag: 30 };

export const SCENES = {
  christmas: { decor: [["garland", { kind: "pine", ...PINE }], ["lights", { ...PINE, spacing: 33, gap: 7, size: 0.78, cable: false }]], live: [["snow"]] },
  new_year: { decor: [["lights", { span: 300, sag: 26 }]], live: [["fireworks", { every: 5.2, gold: 0.24 }], ["tumblers", { kinds: [paper(GOLD), paper(SILVER, 8, 11), paper([0.98, 0.86, 0.56], 5, 18)], n: 15 }], ["motes", { n: 12, colour: GOLD, up: -7, size: 2.4, twinkles: true }]] },
  republic_day: { decor: [], live: [["flypast", { every: 24 }], ["tumblers", { kinds: TRICOLOUR, n: 22 }]] },
  independence_day: { decor: [], live: [["flypast", { every: 34 }], ["kites", { n: 2 }], ["tumblers", { kinds: TRICOLOUR, n: 18 }]] },
  valentines_day: { decor: [], live: [["bokeh", { n: 9 }], ["tumblers", { kinds: [petal("rose0", 25, 24, "velvet"), petal("rose1", 26, 25, "velvet"), petal("rose0", 22, 21, "velvet"), petal("rose2", 23, 22, "velvet")], n: 27 }]] },
  ramadan: { decor: [["moonAndStars"], ["lanterns"]], live: [["motes", { n: 16, colour: GOLD, up: 9, size: 2.5, twinkles: true }]] },
  eid_ul_fitr: { decor: [["moonAndStars"], ["lights", { span: 280, sag: 20, spacing: 25, size: 0.9 }], ["lanterns"]], live: [["motes", { n: 15, colour: GOLD, up: 7, size: 2.6, twinkles: true }], ["tumblers", { kinds: [paper(GOLD, 6, 9), paper(LEAF, 6, 9), paper(SILVER, 6, 9)], n: 12 }]] },
  eid_al_adha: { decor: [["moonAndStars"], ["lanterns"]], live: [["motes", { n: 18, colour: GOLD, up: 8, size: 2.6, twinkles: true }]] },
  vishu: { decor: [["racemes"]], live: [["tumblers", { kinds: [petal("konnaPetal", 17, 18), petal("konnaPetal", 15, 16, "thin"), petal("konna", 21, 21, "thin", { fall: 74, spin: 0.7 })], n: 27 }]] },
  easter: { decor: [], live: [["motes", { n: 14, colour: [1, 0.9, 0.62], up: 5, size: 2.4 }], ["tumblers", { kinds: [petal("sakura0", 15, 19), petal("sakura1", 15, 19), petal("white0", 13, 15, "thin")], n: 29 }], ["butterflies", { n: 3, kinds: ["wingWhite", "wingMonarch"] }]] },
  onam: { decor: [["garland", { kind: "marigold", span: 300, sag: 27 }]], live: [["tumblers", { kinds: [petal("mari0", 15, 20), petal("mari1", 15, 20), petal("mum0", 12, 21, "thin"), petal("white0", 14, 16, "thin"), petal("rose0", 18, 17, "velvet"), petal("jasmine", 17, 17, "thin", { fall: 70, spin: 0.7 })], n: 28 }]] },
  vijayadashami: { decor: [["garland", { kind: "marigold", span: 300, sag: 24 }], ["diyas"]], live: [["motes", { n: 18, up: 24 }], ["tumblers", { kinds: [petal("mari0", 15, 20), petal("mari1", 15, 20)], n: 17 }]] },
  diwali: { decor: [["lights", { span: 280, sag: 23, spacing: 25 }], ["diyas"]], live: [["skyLanterns", { n: 7 }], ["fireworks", { every: 7.5, gold: 0.42, size: 0.92 }], ["motes", { n: 16, up: 24 }]] },
  halloween: { decor: [["mist", { gain: 0.42 }], ["pumpkins"]], live: [["bats"], ["tumblers", { kinds: [petal("leafA", 25, 25, "leaf"), petal("leafB", 24, 24, "leaf"), petal("leafC", 23, 23, "leaf")], n: 15, settleTime: 10 }]] },
  kerala_piravi: { decor: [["fronds"]], live: [["tumblers", { kinds: [petal("konnaPetal", 16, 17), petal("jasmine", 17, 17, "thin", { fall: 68, spin: 0.7 }), petal("mari0", 14, 19)], n: 20 }], ["butterflies", { n: 3, kinds: ["wingPeacock"] }]] },
  annual_function: { decor: [["lights", { span: 300, sag: 24 }]], live: [["fireworks", { every: 9, gold: 0.1, size: 0.86 }], ["balloons", { n: 5 }], ["tumblers", { kinds: [paper(GOLD), paper(ROSE), paper(SKY), paper(SILVER), paper(LEAF)], n: 30 }]] },
};

const BAT = Array.from({ length: 8 }, (_, i) => `bat${i}`);
const NEEDS = {
  snow: () => ["flake0", "flake1", "flake2", "flake3", "glow"], lights: () => ["bulb", "glow", "bar"],
  garland: (o) => (o.kind === "pine" ? ["pine", "baubleR", "baubleG"] : ["marigold", "marigoldY", "jasmine", "mango"]),
  tumblers: (o) => o.kinds.map((k) => k.s), lanterns: () => ["fanousA", "fanousB", "glow", "bar"], racemes: () => ["konna", "konnaBud", "bar"], fronds: () => ["frond"],
  diyas: () => ["diya", "glow"], pumpkins: () => ["pumpkin", "pumpkinGlow", "glow"], fireworks: () => ["glow", "puff0", "puff1"], skyLanterns: () => ["skyLantern", "glow"],
  balloons: () => ["balloonA", "balloonB", "balloonC", "bar"], motes: () => ["glow", "twinkle"], bokeh: () => ["bokeh"], moonAndStars: () => ["moon", "glow", "twinkle"], bats: () => BAT,
  butterflies: (o) => [...o.kinds, "wingBody"], flypast: () => ["jet", "puff0", "puff1"], kites: () => ["kite", "bar"], mist: () => [],
};

const QUIET = new Set(["snow", "tumblers", "motes", "butterflies", "bokeh"]);
/** Layers in drawing order: the still ones first, then what moves in front of them. quiet (staff pages): nothing that calls for attention. */
export const layersOf = (key, live, quiet) => [...(quiet ? [] : SCENES[key].decor), ...(live ? SCENES[key].live.filter(([n]) => !quiet || QUIET.has(n)) : [])];
export const spritesOf = (list) => list.flatMap(([n, o]) => NEEDS[n](o || {}));
export const makeLayer = ([name, opts], S, R) => L[name](S, R, opts || {});
