/**
 * Posters & invites: the editor's data model, kept free of React, Konva and the DOM so it can be unit-tested.
 *
 * A scene is plain JSON: { version, background: { paint, image }, layers: [...] }. Layers are drawn bottom → top.
 * A paint is { type: "solid", color } | { type: "linear", stops: [a, b], angle } | { type: "radial", stops: [a, b] }.
 * Colours come from the design tokens at runtime (see theme.js); nothing here hard-codes a hex value.
 * Layers may carry roles (fillRole / strokeRole) naming a palette colour, so a theme can recolour them later.
 */

export const SIZES = [
  { key: "a4p", label: "A4 portrait", w: 1240, h: 1754, hint: "Print, 150 dpi" },
  { key: "a4l", label: "A4 landscape", w: 1754, h: 1240, hint: "Print, 150 dpi" },
  { key: "igsq", label: "Instagram square", w: 1080, h: 1080, hint: "Feed post" },
  { key: "igpt", label: "Instagram portrait", w: 1080, h: 1350, hint: "Feed post, 4:5" },
  { key: "story", label: "Instagram story", w: 1080, h: 1920, hint: "Stories and reels" },
  { key: "wa", label: "WhatsApp status", w: 1080, h: 1920, hint: "Status, 9:16" },
];
export const SIZE_MIN = 200;
export const SIZE_MAX = 2000;

export const FONTS = [
  { family: "Barlow Condensed", weights: [500, 600, 700, 800, 900], note: "DQD display" },
  { family: "Inter", weights: [400, 500, 600, 700, 800], note: "DQD body" },
  { family: "Bebas Neue", weights: [400] },
  { family: "Oswald", weights: [400, 500, 600, 700] },
  { family: "Montserrat", weights: [400, 500, 600, 700, 800, 900] },
  { family: "Poppins", weights: [400, 500, 600, 700, 800] },
  { family: "Playfair Display", weights: [400, 600, 700, 800] },
  { family: "Pacifico", weights: [400] },
  { family: "Georgia", weights: [400, 700], system: true },
  { family: "Arial", weights: [400, 700], system: true },
];
/** Google Fonts stylesheet for the editor's fonts (Barlow Condensed and Inter extra weights, plus the rest). */
export function fontsHref() {
  const fams = FONTS.filter((f) => !f.system).map((f) => `family=${f.family.replace(/ /g, "+")}:wght@${f.weights.join(";")}`);
  return `https://fonts.googleapis.com/css2?${fams.join("&")}&display=swap`;
}

export const ROLES = ["bg", "bg2", "surface", "text", "muted", "primary", "primaryInk", "onPrimary", "success", "warn", "danger", "star"];
export const ROLE_LABEL = {
  bg: "Background", bg2: "Background 2", surface: "Surface", text: "Text", muted: "Muted text", primary: "Accent",
  primaryInk: "Accent text", onPrimary: "On accent", success: "Green", warn: "Yellow", danger: "Red", star: "Gold",
};

export const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

/* ───────── paints ───────── */
export const solid = (color) => ({ type: "solid", color });
export const linear = (a, b, angle = 90) => ({ type: "linear", stops: [a, b], angle });
export const radial = (a, b) => ({ type: "radial", stops: [a, b] });

/** Konva fill props for a paint over a local box {x, y, w, h} (the shape's own coordinates). */
export function paintProps(paint, box) {
  if (!paint) return { fillEnabled: false };
  if (paint.type === "solid") return { fill: paint.color, fillPriority: "color", fillEnabled: true };
  const [a, b] = paint.stops || [];
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (paint.type === "radial") {
    return {
      fillPriority: "radial-gradient", fillEnabled: true,
      fillRadialGradientStartPoint: { x: cx, y: cy }, fillRadialGradientEndPoint: { x: cx, y: cy },
      fillRadialGradientStartRadius: 0, fillRadialGradientEndRadius: Math.hypot(box.w, box.h) / 2,
      fillRadialGradientColorStops: [0, a, 1, b],
    };
  }
  const rad = ((paint.angle ?? 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const half = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2;
  return {
    fillPriority: "linear-gradient", fillEnabled: true,
    fillLinearGradientStartPoint: { x: round(cx - dx * half), y: round(cy - dy * half) },
    fillLinearGradientEndPoint: { x: round(cx + dx * half), y: round(cy + dy * half) },
    fillLinearGradientColorStops: [0, a, 1, b],
  };
}

/** CSS for a paint (swatches in the side panel). */
export function paintCss(paint) {
  if (!paint) return "transparent";
  if (paint.type === "solid") return paint.color;
  const [a, b] = paint.stops || [];
  if (paint.type === "radial") return `radial-gradient(circle, ${a}, ${b})`;
  return `linear-gradient(${(paint.angle ?? 90) + 90}deg, ${a}, ${b})`;
}

/* ───────── images ───────── */
/** Crop rectangle (source pixels) that covers a frame of fw × fh. zoom ≥ 1 crops tighter; fx/fy (0–1) pick the focus. */
export function coverCrop(nw, nh, fw, fh, zoom = 1, fx = 0.5, fy = 0.5) {
  if (!nw || !nh || !fw || !fh) return undefined;
  const scale = Math.max(fw / nw, fh / nh) * Math.max(1, zoom);
  const cw = Math.min(nw, fw / scale);
  const ch = Math.min(nh, fh / scale);
  return { x: round((nw - cw) * clamp(fx, 0, 1)), y: round((nh - ch) * clamp(fy, 0, 1)), width: round(cw), height: round(ch) };
}

/** Fit a picture of nw × nh inside max × max, keeping its shape. */
export function fitInside(nw, nh, max) {
  const s = Math.min(1, max / Math.max(nw, nh));
  return { width: Math.round(nw * s), height: Math.round(nh * s) };
}

/** CSS filter string for an image layer's adjustments (Konva applies it on the cached node). */
export function imageFilter(f = {}) {
  const parts = [];
  if (f.brightness != null && f.brightness !== 1) parts.push(`brightness(${f.brightness})`);
  if (f.contrast != null && f.contrast !== 1) parts.push(`contrast(${f.contrast})`);
  if (f.saturate != null && f.saturate !== 1) parts.push(`saturate(${f.saturate})`);
  if (f.grayscale) parts.push("grayscale(1)");
  if (f.blur) parts.push(`blur(${f.blur}px)`);
  return parts.join(" ");
}

/* ───────── layers ───────── */
const base = (type, name, extra) => ({ id: uid(), type, name, x: 0, y: 0, rotation: 0, opacity: 1, visible: true, locked: false, ...extra });

/** A new layer of `type`, centred on a W × H page and coloured from palette P. */
export function makeLayer(type, W, H, P, extra = {}) {
  const u = Math.min(W, H) / 100;
  switch (type) {
    case "text": {
      const width = Math.round(W * 0.7);
      return base("text", "Text", {
        x: Math.round((W - width) / 2), y: Math.round(H / 2 - 8 * u), width, text: "Your headline", fontFamily: "Barlow Condensed",
        fontSize: Math.round(12 * u), fontWeight: 800, italic: false, align: "center", lineHeight: 1.05, letterSpacing: 0,
        fill: P.text, fillRole: "text", shadow: { enabled: false, color: P.bg, blur: 12, offsetX: 0, offsetY: 4, opacity: 0.5 },
        stroke: { enabled: false, color: P.bg, width: 4 }, ...extra,
      });
    }
    case "rect": {
      const w = Math.round(W * 0.4);
      const h = Math.round(H * 0.2);
      return base("rect", "Rectangle", { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), width: w, height: h, cornerRadius: Math.round(2 * u),
        fill: solid(P.primary), fillRole: "primary", stroke: { enabled: false, color: P.text, width: 4 }, ...extra });
    }
    case "circle":
      return base("circle", "Circle", { x: Math.round(W / 2), y: Math.round(H / 2), radiusX: Math.round(15 * u), radiusY: Math.round(15 * u),
        fill: solid(P.primary), fillRole: "primary", stroke: { enabled: false, color: P.text, width: 4 }, ...extra });
    case "line":
      return base("line", "Line", { x: Math.round(W * 0.25), y: Math.round(H / 2), points: [0, 0, Math.round(W * 0.5), 0], strokeColor: P.text,
        strokeRole: "text", strokeWidth: Math.max(2, Math.round(0.8 * u)), dash: false, ...extra });
    case "star":
      return base("star", "Star", { x: Math.round(W / 2), y: Math.round(H / 2), numPoints: 5, innerRadius: Math.round(7 * u), outerRadius: Math.round(16 * u),
        fill: solid(P.warn), fillRole: "warn", stroke: { enabled: false, color: P.text, width: 4 }, ...extra });
    case "logo": {
      const h = Math.round(18 * u);
      const w = Math.round(h * 1.08);
      return base("logo", "DQD logo", { x: Math.round((W - w) / 2), y: Math.round(6 * u), width: w, height: h, variant: "dark", ...extra });
    }
    case "qr": {
      const size = Math.round(26 * u);
      return base("qr", "QR code", { x: Math.round(W - size - 6 * u), y: Math.round(H - size - 6 * u), size, fg: P.bg, bg: P.text, fgRole: "bg",
        bgRole: "text", margin: 2, ...extra });
    }
    case "image":
      return base("image", "Picture", { width: 400, height: 300, src: "", fileId: null, natural: null, crop: { zoom: 1, fx: 0.5, fy: 0.5 },
        cornerRadius: 0, filters: { brightness: 1, contrast: 1, saturate: 1, blur: 0, grayscale: false }, ...extra });
    default:
      throw new Error(`Unknown layer type: ${type}`);
  }
}

export const TYPE_LABEL = { text: "Text", rect: "Rectangle", circle: "Circle", line: "Line", star: "Star", logo: "DQD logo", qr: "QR code",
  image: "Picture", group: "Group" };

/** Deep copy with fresh ids (groups copy their children too). */
export function cloneLayer(layer, dx = 0, dy = 0) {
  const copy = JSON.parse(JSON.stringify(layer));
  const renew = (l) => { l.id = uid(); (l.children || []).forEach(renew); };
  renew(copy);
  copy.x += dx;
  copy.y += dy;
  return copy;
}

export function updateLayer(layers, id, patch) {
  return layers.map((l) => (l.id === id ? { ...l, ...(typeof patch === "function" ? patch(l) : patch) } : l));
}

export function removeLayers(layers, ids) {
  const set = new Set(ids);
  return layers.filter((l) => !set.has(l.id));
}

/** Copies of `ids`, each placed right above its original, nudged by `offset`. Returns { layers, ids }. */
export function duplicateLayers(layers, ids, offset = 20) {
  const set = new Set(ids);
  const out = [];
  const fresh = [];
  for (const l of layers) {
    out.push(l);
    if (set.has(l.id)) {
      const c = cloneLayer(l, offset, offset);
      c.name = `${l.name} copy`;
      out.push(c);
      fresh.push(c.id);
    }
  }
  return { layers: out, ids: fresh };
}

/** Move layers up / down one step, or to the top / bottom of the stack (index 0 is the bottom). */
export function reorder(layers, ids, dir) {
  const set = new Set(ids);
  const picked = layers.filter((l) => set.has(l.id));
  const rest = layers.filter((l) => !set.has(l.id));
  if (!picked.length) return layers;
  if (dir === "top") return [...rest, ...picked];
  if (dir === "bottom") return [...picked, ...rest];
  const arr = [...layers];
  if (dir === "up") {
    for (let i = arr.length - 2; i >= 0; i--) {
      if (set.has(arr[i].id) && !set.has(arr[i + 1].id)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    }
  } else {
    for (let i = 1; i < arr.length; i++) {
      if (set.has(arr[i].id) && !set.has(arr[i - 1].id)) [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
    }
  }
  return arr;
}

/** Put `ids` in a group at the position of the top-most one. The group sits at 0,0 so children keep their coordinates. */
export function groupLayers(layers, ids) {
  const set = new Set(ids);
  const children = layers.filter((l) => set.has(l.id));
  if (children.length < 2) return { layers, id: null };
  const top = Math.max(...children.map((c) => layers.indexOf(c)));
  const group = base("group", "Group", { children });
  const out = [];
  layers.forEach((l, i) => {
    if (i === top) out.push(group);
    else if (!set.has(l.id)) out.push(l);
  });
  return { layers: out, id: group.id };
}

/**
 * Replace a group by its children. `place(child)` returns the child's transform in page coordinates
 * ({x, y, rotation, scaleX, scaleY}); the editor computes it with Konva so rotated or scaled groups come apart cleanly.
 */
export function ungroupLayer(layers, id, place) {
  const out = [];
  const ids = [];
  for (const l of layers) {
    if (l.id !== id || l.type !== "group") { out.push(l); continue; }
    for (const c of l.children) {
      const t = place ? place(c, l) : { x: c.x + l.x, y: c.y + l.y };
      out.push({ ...c, ...t, opacity: (c.opacity ?? 1) * (l.opacity ?? 1) });
      ids.push(c.id);
    }
  }
  return { layers: out, ids };
}

/* ───────── align, distribute, snap ───────── */
/**
 * How far to move each box to align them. rects: [{x, y, width, height}] in page coordinates.
 * With one box it aligns to `page` ({x, y, width, height}); with more it aligns to their combined bounds.
 */
export function alignDeltas(rects, mode, page) {
  if (!rects.length) return [];
  const area = rects.length === 1 ? page : bounds(rects);
  return rects.map((r) => {
    switch (mode) {
      case "left": return { dx: area.x - r.x, dy: 0 };
      case "hcenter": return { dx: area.x + area.width / 2 - (r.x + r.width / 2), dy: 0 };
      case "right": return { dx: area.x + area.width - (r.x + r.width), dy: 0 };
      case "top": return { dx: 0, dy: area.y - r.y };
      case "vcenter": return { dx: 0, dy: area.y + area.height / 2 - (r.y + r.height / 2) };
      case "bottom": return { dx: 0, dy: area.y + area.height - (r.y + r.height) };
      default: return { dx: 0, dy: 0 };
    }
  });
}

/** Even gaps between 3+ boxes along x ("h") or y ("v"). The first and last boxes stay put. */
export function distributeDeltas(rects, axis) {
  const n = rects.length;
  const out = rects.map(() => ({ dx: 0, dy: 0 }));
  if (n < 3) return out;
  const pos = axis === "h" ? "x" : "y";
  const size = axis === "h" ? "width" : "height";
  const order = rects.map((r, i) => i).sort((a, b) => rects[a][pos] - rects[b][pos]);
  const first = rects[order[0]];
  const last = rects[order[n - 1]];
  const total = order.reduce((s, i) => s + rects[i][size], 0);
  const gap = (last[pos] + last[size] - first[pos] - total) / (n - 1);
  let cursor = first[pos] + first[size] + gap;
  for (let k = 1; k < n - 1; k++) {
    const i = order[k];
    const d = cursor - rects[i][pos];
    out[i] = axis === "h" ? { dx: d, dy: 0 } : { dx: 0, dy: d };
    cursor += rects[i][size] + gap;
  }
  return out;
}

export function bounds(rects) {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.width));
  const y2 = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: x2 - x, height: y2 - y };
}

/** Snap lines (x for vertical guides, y for horizontal) from other boxes and the page: edges and centres. */
export function snapTargets(others, page) {
  const xs = [page.x, page.x + page.width / 2, page.x + page.width];
  const ys = [page.y, page.y + page.height / 2, page.y + page.height];
  for (const r of others) {
    xs.push(r.x, r.x + r.width / 2, r.x + r.width);
    ys.push(r.y, r.y + r.height / 2, r.y + r.height);
  }
  return { xs, ys };
}

/** Nearest snap for a moving box within `threshold`. Returns { dx, dy, guides: [{ axis: "x"|"y", at }] }. */
export function snapBox(rect, targets, threshold) {
  const pick = (edges, lines) => {
    let best = null;
    for (const e of edges) {
      for (const t of lines) {
        const d = t - e;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t };
      }
    }
    return best;
  };
  const bx = pick([rect.x, rect.x + rect.width / 2, rect.x + rect.width], targets.xs);
  const by = pick([rect.y, rect.y + rect.height / 2, rect.y + rect.height], targets.ys);
  const guides = [];
  if (bx) guides.push({ axis: "x", at: bx.at });
  if (by) guides.push({ axis: "y", at: by.at });
  return { dx: bx ? bx.d : 0, dy: by ? by.d : 0, guides };
}

/* ───────── resize: bake a transformer's scale into the layer's own size ───────── */
export function bakeScale(layer, sx, sy) {
  const ax = Math.abs(sx);
  const ay = Math.abs(sy);
  switch (layer.type) {
    case "text": {
      const out = { width: Math.max(20, Math.round(layer.width * ax)) };
      if (Math.abs(ay - 1) > 0.001) out.fontSize = Math.max(4, round(layer.fontSize * ay, 1));
      return out;
    }
    case "rect":
    case "image":
    case "logo":
      return { width: Math.max(4, Math.round(layer.width * ax)), height: Math.max(4, Math.round(layer.height * ay)) };
    case "qr":
      return { size: Math.max(24, Math.round(layer.size * Math.max(ax, ay))) };
    case "circle":
      return { radiusX: Math.max(2, Math.round(layer.radiusX * ax)), radiusY: Math.max(2, Math.round(layer.radiusY * ay)) };
    case "star": {
      const s = Math.max(ax, ay);
      return { innerRadius: Math.max(2, Math.round(layer.innerRadius * s)), outerRadius: Math.max(3, Math.round(layer.outerRadius * s)) };
    }
    case "line":
      return { points: layer.points.map((v, i) => Math.round(v * (i % 2 ? ay : ax))) };
    default: // groups keep their scale
      return { scaleX: round((layer.scaleX ?? 1) * sx, 4), scaleY: round((layer.scaleY ?? 1) * sy, 4) };
  }
}

/* ───────── themes ───────── */
/** Recolour every layer (and the background) that names a palette role. Layers coloured by hand keep their colours. */
export function applyPalette(scene, P) {
  const paint = (p, role) => (role && P[role] ? solid(P[role]) : p);
  const recolor = (l) => {
    const n = { ...l };
    if (l.fillRole && P[l.fillRole]) n.fill = l.type === "text" ? P[l.fillRole] : paint(l.fill, l.fillRole);
    if (l.strokeRole && P[l.strokeRole]) n.strokeColor = P[l.strokeRole];
    if (l.fgRole && P[l.fgRole]) n.fg = P[l.fgRole];
    if (l.bgRole && P[l.bgRole]) n.bg = P[l.bgRole];
    if (l.fillStops && P[l.fillStops[0]] && P[l.fillStops[1]] && l.fill?.type && l.fill.type !== "solid") {
      n.fill = { ...l.fill, stops: [P[l.fillStops[0]], P[l.fillStops[1]]] };
    }
    if (l.children) n.children = l.children.map(recolor);
    return n;
  };
  const bg = scene.background || {};
  const roles = bg.roles || ["bg", "bg2"];
  let bgPaint = bg.paint;
  if (bgPaint?.type === "solid") bgPaint = solid(P[roles[0]] || bgPaint.color);
  else if (bgPaint) bgPaint = { ...bgPaint, stops: [P[roles[0]] || bgPaint.stops[0], P[roles[1]] || bgPaint.stops[1]] };
  return { ...scene, background: { ...bg, paint: bgPaint }, layers: scene.layers.map(recolor) };
}

export function blankScene(P) {
  return { version: 1, background: { paint: linear(P.bg2, P.bg, 90), roles: ["bg2", "bg"], image: null }, layers: [] };
}

/* ───────── undo / redo ───────── */
export const HISTORY_LIMIT = 100;
export const MERGE_MS = 800;

export function createHistory(present) {
  return { past: [], present, future: [], key: null, at: 0 };
}

/** Record a new state. Edits with the same `key` within MERGE_MS (a slider drag, typing) become one undo step. */
export function pushHistory(h, next, key = null, now = Date.now()) {
  if (next === h.present) return h;
  if (key && h.key === key && now - h.at < MERGE_MS) return { ...h, present: next, future: [], at: now };
  const past = [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], key, at: now };
}

export function undo(h) {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], key: null, at: 0 };
}

export function redo(h) {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), key: null, at: 0 };
}

/** Export scale for the published PNG: about 2400 px on the long side, between 1× and 3×. */
export function exportScale(W, H, target = 2400) {
  return round(clamp(target / Math.max(W, H), 1, 3), 3);
}

export function checkSize(w, h) {
  const errs = {};
  const W = Number(w);
  const H = Number(h);
  if (!Number.isFinite(W) || W < SIZE_MIN || W > SIZE_MAX) errs.width = `Width must be ${SIZE_MIN}–${SIZE_MAX} px.`;
  if (!Number.isFinite(H) || H < SIZE_MIN || H > SIZE_MAX) errs.height = `Height must be ${SIZE_MIN}–${SIZE_MAX} px.`;
  return errs;
}
