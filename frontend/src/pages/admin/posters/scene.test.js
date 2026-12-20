import assert from "node:assert/strict";
import { test } from "node:test";

import {
  alignDeltas, applyPalette, bakeScale, blankScene, checkSize, coverCrop, createHistory, distributeDeltas, duplicateLayers, exportScale,
  groupLayers, imageFilter, makeLayer, paintProps, pushHistory, redo, reorder, SIZES, snapBox, snapTargets, undo, ungroupLayer,
} from "./scene.js";
import TEMPLATES from "./templates.js";

// Stand-in palette: the editor reads the real one from the design tokens at runtime.
const P = Object.fromEntries(["bg", "bg2", "surface", "text", "muted", "primary", "primaryInk", "onPrimary", "success", "warn", "danger", "star"]
  .map((k) => [k, `var-${k}`]));
const P2 = Object.fromEntries(Object.keys(P).map((k) => [k, `other-${k}`]));

test("canvas presets cover the required sizes", () => {
  const keys = SIZES.map((s) => s.key);
  for (const k of ["a4p", "a4l", "igsq", "story", "wa"]) assert.ok(keys.includes(k));
  assert.deepEqual(checkSize(1080, 1350), {});
  assert.ok(checkSize(100, 1350).width);
  assert.ok(checkSize(1080, 5000).height);
});

test("cover crop keeps the frame's shape and stays inside the picture", () => {
  const c = coverCrop(2000, 1000, 500, 500);
  assert.deepEqual(c, { x: 500, y: 0, width: 1000, height: 1000 });
  const z = coverCrop(2000, 1000, 500, 500, 2, 0, 1);
  assert.equal(z.width, 500);
  assert.equal(z.x, 0);
  assert.equal(z.y, 500);
});

test("linear gradient runs along the angle across the box", () => {
  const p = paintProps({ type: "linear", stops: ["a", "b"], angle: 0 }, { x: 0, y: 0, w: 100, h: 50 });
  assert.deepEqual(p.fillLinearGradientStartPoint, { x: 0, y: 25 });
  assert.deepEqual(p.fillLinearGradientEndPoint, { x: 100, y: 25 });
  assert.equal(paintProps({ type: "solid", color: "c" }, { x: 0, y: 0, w: 1, h: 1 }).fill, "c");
});

test("image filter string only lists changed adjustments", () => {
  assert.equal(imageFilter({ brightness: 1, contrast: 1, blur: 0 }), "");
  assert.equal(imageFilter({ brightness: 1.2, blur: 3, grayscale: true }), "brightness(1.2) grayscale(1) blur(3px)");
});

test("align and distribute", () => {
  const rects = [{ x: 10, y: 0, width: 20, height: 10 }, { x: 50, y: 30, width: 40, height: 10 }];
  assert.deepEqual(alignDeltas(rects, "left"), [{ dx: 0, dy: 0 }, { dx: -40, dy: 0 }]);
  assert.deepEqual(alignDeltas([rects[0]], "hcenter", { x: 0, y: 0, width: 100, height: 100 }), [{ dx: 30, dy: 0 }]);
  const three = [{ x: 0, y: 0, width: 10, height: 10 }, { x: 15, y: 0, width: 10, height: 10 }, { x: 90, y: 0, width: 10, height: 10 }];
  const d = distributeDeltas(three, "h");
  assert.equal(three[1].x + d[1].dx, 45);
  assert.deepEqual(d[0], { dx: 0, dy: 0 });
});

test("snap finds the nearest edge or centre within the threshold", () => {
  const targets = snapTargets([{ x: 100, y: 100, width: 50, height: 50 }], { x: 0, y: 0, width: 400, height: 400 });
  const r = snapBox({ x: 97, y: 300, width: 20, height: 20 }, targets, 5);
  assert.equal(r.dx, 3);
  assert.deepEqual(r.guides[0], { axis: "x", at: 100 });
  assert.equal(snapBox({ x: 60, y: 60, width: 10, height: 10 }, targets, 2).guides.length, 0);
});

test("layer order, duplicate, group and ungroup", () => {
  const a = makeLayer("rect", 1000, 1000, P);
  const b = makeLayer("circle", 1000, 1000, P);
  const c = makeLayer("text", 1000, 1000, P);
  let layers = [a, b, c];
  assert.deepEqual(reorder(layers, [a.id], "top").map((l) => l.id), [b.id, c.id, a.id]);
  assert.deepEqual(reorder(layers, [c.id], "down").map((l) => l.id), [a.id, c.id, b.id]);
  assert.deepEqual(reorder(layers, [a.id], "up").map((l) => l.id), [b.id, a.id, c.id]);
  const dup = duplicateLayers(layers, [b.id]);
  assert.equal(dup.layers.length, 4);
  assert.equal(dup.layers[2].x, b.x + 20);
  assert.notEqual(dup.ids[0], b.id);
  const g = groupLayers(layers, [a.id, b.id]);
  assert.equal(g.layers.length, 2);
  assert.equal(g.layers[0].type, "group");
  assert.deepEqual(g.layers[0].children.map((l) => l.id), [a.id, b.id]);
  layers = g.layers.map((l) => (l.type === "group" ? { ...l, x: 5, y: 7, opacity: 0.5 } : l));
  const u = ungroupLayer(layers, g.id);
  assert.equal(u.layers.length, 3);
  assert.equal(u.layers[0].x, a.x + 5);
  assert.equal(u.layers[0].opacity, 0.5);
});

test("resizing bakes the scale into the layer's own size", () => {
  const t = makeLayer("text", 1000, 1000, P);
  assert.equal(bakeScale(t, 2, 1).width, t.width * 2);
  assert.equal(bakeScale(t, 1, 2).fontSize, t.fontSize * 2);
  const l = makeLayer("line", 1000, 1000, P);
  assert.equal(bakeScale(l, 0.5, 1).points[2], l.points[2] / 2);
  assert.deepEqual(bakeScale({ type: "group" }, 2, 3), { scaleX: 2, scaleY: 3 });
});

test("undo / redo, with quick edits of the same control merged", () => {
  let h = createHistory(1);
  h = pushHistory(h, 2, "slider", 1000);
  h = pushHistory(h, 3, "slider", 1200);
  h = pushHistory(h, 4, null, 5000);
  assert.deepEqual(h.past, [1, 3]);
  h = undo(h);
  assert.equal(h.present, 3);
  h = undo(h);
  assert.equal(h.present, 1);
  h = redo(h);
  assert.equal(h.present, 3);
  h = pushHistory(h, 9, null, 9000);
  assert.deepEqual(h.future, []);
});

test("templates fit any page and recolour with the theme", () => {
  for (const [W, H] of [[1240, 1754], [1754, 1240], [1080, 1080], [1080, 1920]]) {
    for (const t of TEMPLATES) {
      const sc = t.build(W, H, P);
      assert.ok(sc.layers.length > 3, t.key);
      assert.ok(sc.layers.some((l) => l.type === "qr"), `${t.key} has a QR code`);
      const re = applyPalette(sc, P2);
      const title = re.layers.find((l) => l.type === "text" && l.fillRole === "text");
      assert.equal(title.fill, "other-text");
      assert.ok(JSON.stringify(re.background).includes("other-"));
    }
  }
  assert.equal(TEMPLATES.length >= 4, true);
  assert.equal(blankScene(P).layers.length, 0);
});

test("hand-picked colours survive a theme change", () => {
  const sc = { ...blankScene(P), layers: [{ ...makeLayer("rect", 500, 500, P), fill: { type: "solid", color: "mine" }, fillRole: null }] };
  assert.equal(applyPalette(sc, P2).layers[0].fill.color, "mine");
});

test("export scale aims for about 2400 px", () => {
  assert.equal(exportScale(1200, 1200), 2);
  assert.equal(exportScale(300, 300), 3);
  assert.equal(exportScale(2000, 2000), 1.2);
});
