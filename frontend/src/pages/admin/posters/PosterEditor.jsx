/**
 * Posters & invites designer (admin). Konva canvas with layers, snapping, align/distribute, groups, undo/redo,
 * zoom/pan (wheel, pinch, hand tool) and touch support. Loaded lazily on /admin/posters/:id only.
 */
import Konva from "konva";
import {
  ArrowLeft, Circle, Download, Hand, ImagePlus, LayoutTemplate, Layers, Magnet, Maximize, Minus, MousePointer2, Palette, QrCode, Redo2, Save, Send,
  SlidersHorizontal, Square, SquareMousePointer, Star, Type, Undo2, ZoomIn, ZoomOut, Image as ImageIcon, Plus,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Group, Layer, Rect, Stage, Transformer } from "react-konva";
import { Button, Modal } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useToast } from "../../../lib/context";
import { Background, LayerNode, loadImage } from "./nodes.jsx";
import { ArrangeBar, Inspector, LayersList, PagePanel, SelectionActions } from "./panels.jsx";
import PublishModal from "./PublishModal.jsx";
import {
  alignDeltas, applyPalette, bakeScale, blankScene, createHistory, distributeDeltas, duplicateLayers, exportScale, fitInside, fontsHref,
  groupLayers, makeLayer, pushHistory, redo as redoH, removeLayers, reorder, snapBox, snapTargets, undo as undoH, ungroupLayer, updateLayer,
  cloneLayer,
} from "./scene.js";
import TEMPLATES from "./templates.js";
import { readPalettes, token } from "./theme.js";

Konva.hitOnDragEnabled = true; // lets a second finger start a pinch while the first one drags

const KEEP_RATIO = new Set(["image", "logo", "qr", "star", "group"]);
const round = (v) => Math.round(v * 100) / 100;
const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

function initialScene(poster, P) {
  const sc = poster.scene && Array.isArray(poster.scene.layers) ? poster.scene : blankScene(P);
  return { version: 1, ...sc, width: poster.width, height: poster.height };
}

export default function PosterEditor({ poster, onChange, onBack }) {
  const toast = useToast();
  const palettes = useMemo(() => readPalettes(), []);
  const [paletteKey, setPaletteKey] = useState("dark");
  const [custom, setCustom] = useState(() => ({ ...palettes.dark }));
  const P = paletteKey === "custom" ? custom : palettes[paletteKey];

  const [hist, setHist] = useState(() => createHistory(initialScene(poster, palettes.dark)));
  const scene = hist.present;
  const W = scene.width;
  const H = scene.height;
  const [name, setName] = useState(poster.name);
  const [selected, setSelected] = useState([]);
  const [tab, setTab] = useState("add");
  const [tool, setTool] = useState("select");
  const [multi, setMulti] = useState(false);
  const [snap, setSnap] = useState(true);
  const [view, setView] = useState({ zoom: 0.3, x: 0, y: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [fontTick, setFontTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [space, setSpace] = useState(false);
  const savedRef = useRef(JSON.stringify(initialScene(poster, palettes.dark)) + poster.name);

  const wrapRef = useRef(null);
  const stageRef = useRef(null);
  const pageRef = useRef(null);
  const uiRef = useRef(null);
  const trRef = useRef(null);
  const guidesRef = useRef(null);
  const marqueeRef = useRef(null);
  const nodes = useRef(new Map());
  const fileRef = useRef(null);
  const fileTarget = useRef("layer");
  const textRef = useRef(null);
  const clip = useRef([]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const dragCtx = useRef(null);

  const layerById = useMemo(() => Object.fromEntries(scene.layers.map((l) => [l.id, l])), [scene.layers]);
  const sel = selected.filter((id) => layerById[id]);
  const single = sel.length === 1 ? layerById[sel[0]] : null;
  const dirty = JSON.stringify(scene) + name !== savedRef.current;

  /* ───────── history helpers ───────── */
  const commit = useCallback((fn, key) => setHist((h) => pushHistory(h, typeof fn === "function" ? fn(h.present) : fn, key)), []);
  const setLayers = useCallback((fn, key) => commit((s) => ({ ...s, layers: fn(s.layers) }), key), [commit]);
  const patchLayer = useCallback((id, patch, key) => setLayers((ls) => updateLayer(ls, id, patch), key), [setLayers]);
  const undo = () => setHist(undoH);
  const redo = () => setHist(redoH);

  /* ───────── fonts: load the editor's web fonts, redraw text once they arrive ───────── */
  useEffect(() => {
    if (!document.getElementById("pe-fonts")) {
      const link = document.createElement("link");
      link.id = "pe-fonts"; link.rel = "stylesheet"; link.href = fontsHref();
      document.head.appendChild(link);
    }
  }, []);
  const fontKeys = useMemo(() => {
    const out = new Set();
    const walk = (ls) => ls.forEach((l) => { if (l.type === "text") out.add(`${l.italic ? "italic " : ""}${l.fontWeight || 400} 48px "${l.fontFamily}"`); if (l.children) walk(l.children); });
    walk(scene.layers);
    return [...out].sort().join("|");
  }, [scene.layers]);
  useEffect(() => {
    if (!fontKeys || !document.fonts) return;
    let live = true;
    Promise.all(fontKeys.split("|").map((f) => document.fonts.load(f).catch(() => null))).then(() => live && setFontTick((t) => t + 1));
    return () => { live = false; };
  }, [fontKeys]);

  /* ───────── viewport ───────── */
  const fit = useCallback(() => {
    const { w, h } = box;
    if (!w || !h) return;
    const zoom = Math.max(0.05, Math.min((w - 48) / W, (h - 48) / H));
    setView({ zoom, x: (w - W * zoom) / 2, y: (h - H * zoom) / 2 });
  }, [box, W, H]);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitted = useRef("");
  // Fit when the page size or the canvas area changes (window resize, panel layout).
  useEffect(() => { const k = `${W}x${H}@${box.w}x${box.h}`; if (box.w && fitted.current !== k) { fitted.current = k; fit(); } }, [box.w, box.h, W, H, fit]);
  const zoomBy = (f, cx = box.w / 2, cy = box.h / 2) => setView((v) => {
    const zoom = Math.min(8, Math.max(0.05, v.zoom * f));
    const wx = (cx - v.x) / v.zoom;
    const wy = (cy - v.y) / v.zoom;
    return { zoom, x: cx - wx * zoom, y: cy - wy * zoom };
  });

  // Wheel: Ctrl/⌘ + wheel (and trackpad pinch) zooms at the pointer; plain wheel scrolls around the page.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    // Two-finger pinch / pan on touch screens.
    let pinch = null;
    const pts = (e) => [...e.touches].slice(0, 2).map((t) => ({ x: t.clientX, y: t.clientY }));
    const onStart = (e) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      nodes.current.forEach((n) => n.isDragging?.() && n.stopDrag());
      const [a, b] = pts(e);
      const r = el.getBoundingClientRect();
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), c: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }, v: viewRef.current };
    };
    const onMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const [a, b] = pts(e);
      const r = el.getBoundingClientRect();
      const c = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const zoom = Math.min(8, Math.max(0.05, pinch.v.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)));
      const wx = (pinch.c.x - pinch.v.x) / pinch.v.zoom;
      const wy = (pinch.c.y - pinch.v.y) / pinch.v.zoom;
      setView({ zoom, x: c.x - wx * zoom, y: c.y - wy * zoom });
    };
    const onEnd = (e) => { if (e.touches.length < 2) pinch = null; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: false });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    return () => {
      el.removeEventListener("wheel", onWheel); el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove); el.removeEventListener("touchend", onEnd);
    };
  }, [box.w, box.h]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────── selection & transformer ───────── */
  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const ns = sel.map((id) => layerById[id]).filter((l) => l && l.visible && !l.locked).map((l) => nodes.current.get(l.id)).filter(Boolean);
    tr.nodes(ns);
    tr.getLayer()?.batchDraw();
  });
  const trConfig = useMemo(() => {
    const t = single?.type;
    const anchors = t === "text" ? ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right"]
      : t === "line" ? ["middle-left", "middle-right"]
        : KEEP_RATIO.has(t) || sel.length > 1 ? ["top-left", "top-right", "bottom-left", "bottom-right"]
          : undefined;
    return { enabledAnchors: anchors, keepRatio: sel.length > 1 || KEEP_RATIO.has(t) };
  }, [single?.type, sel.length]);
  const chrome = useMemo(() => ({ accent: token("--primary") || "dodgerblue", fill: token("--surface-solid") || "white" }), []);

  const pick = (e, id) => {
    if (tool !== "select" || space) return;
    e.cancelBubble = true;
    const add = multi || e.evt?.shiftKey || e.evt?.ctrlKey || e.evt?.metaKey;
    setSelected((s) => (add ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : s.includes(id) ? s : [id]));
    if (!add && tab === "add") setTab("edit");
  };

  /* ───────── drag with snap guides ───────── */
  const drawGuides = (guides) => {
    const g = guidesRef.current;
    if (!g) return;
    g.destroyChildren();
    const sw = 1 / viewRef.current.zoom;
    guides.forEach((gd) => g.add(new Konva.Line({
      points: gd.axis === "x" ? [gd.at, -5000, gd.at, 5000] : [-5000, gd.at, 5000, gd.at], stroke: chrome.accent, strokeWidth: sw, dash: [4 * sw, 4 * sw], listening: false,
    })));
    g.getLayer()?.batchDraw();
  };
  const onDragStart = (e) => {
    const node = e.target;
    const id = node.id();
    const others = scene.layers.filter((l) => l.visible && l.id !== id && !sel.includes(l.id)).map((l) => nodes.current.get(l.id)?.getClientRect({ relativeTo: pageRef.current })).filter(Boolean);
    dragCtx.current = { id, targets: snapTargets(others, { x: 0, y: 0, width: W, height: H }) };
  };
  const onDragMove = (e) => {
    const node = e.target;
    if (!snap || !dragCtx.current || sel.length > 1 || node.id() !== dragCtx.current.id) return;
    const r = node.getClientRect({ relativeTo: pageRef.current });
    const s = snapBox(r, dragCtx.current.targets, 6 / viewRef.current.zoom);
    if (s.dx || s.dy) node.position({ x: node.x() + s.dx, y: node.y() + s.dy });
    drawGuides(s.guides);
  };
  const onDragEnd = () => {
    drawGuides([]);
    dragCtx.current = null;
    const moved = new Map();
    [...new Set([...sel])].forEach((id) => { const n = nodes.current.get(id); if (n) moved.set(id, { x: round(n.x()), y: round(n.y()) }); });
    setLayers((ls) => ls.map((l) => (moved.has(l.id) ? { ...l, ...moved.get(l.id) } : l)));
  };
  const onTransformEnd = () => {
    const ns = trRef.current?.nodes() || [];
    const patches = ns.map((n) => ({ id: n.id(), x: round(n.x()), y: round(n.y()), rotation: round(n.rotation()), sx: n.scaleX(), sy: n.scaleY() }));
    ns.forEach((n) => { if (layerById[n.id()]?.type !== "group") { n.scaleX(1); n.scaleY(1); } });
    setLayers((ls) => ls.map((l) => {
      const p = patches.find((x) => x.id === l.id);
      return p ? { ...l, x: p.x, y: p.y, rotation: p.rotation, ...bakeScale(l, p.sx, p.sy) } : l;
    }));
  };

  /* ───────── empty-canvas gestures: marquee select (mouse), pan (hand / space / touch) ───────── */
  const gesture = useRef(null);
  const onStageDown = (e) => {
    const stage = stageRef.current;
    const onEmpty = e.target === stage;
    const isTouch = e.evt.type.startsWith("touch") || e.evt.pointerType === "touch";
    if (e.evt.touches?.length > 1) return;
    const panMode = tool === "hand" || space || e.evt.button === 1 || (isTouch && onEmpty);
    if (!onEmpty && !panMode) return;
    const p0 = stage.getPointerPosition();
    if (panMode) {
      gesture.current = { kind: "pan", p0, v0: viewRef.current, moved: false };
    } else {
      const w0 = stage.getRelativePointerPosition();
      gesture.current = { kind: "marquee", w0, add: e.evt.shiftKey || multi, moved: false };
    }
  };
  const onStageMove = () => {
    const g = gesture.current;
    if (!g) return;
    const stage = stageRef.current;
    if (g.kind === "pan") {
      const p = stage.getPointerPosition();
      if (!p) return;
      g.moved = g.moved || Math.hypot(p.x - g.p0.x, p.y - g.p0.y) > 3;
      stage.position({ x: g.v0.x + p.x - g.p0.x, y: g.v0.y + p.y - g.p0.y });
      stage.batchDraw();
    } else {
      const w = stage.getRelativePointerPosition();
      g.moved = g.moved || Math.hypot(w.x - g.w0.x, w.y - g.w0.y) * viewRef.current.zoom > 4;
      g.rect = { x: Math.min(g.w0.x, w.x), y: Math.min(g.w0.y, w.y), width: Math.abs(w.x - g.w0.x), height: Math.abs(w.y - g.w0.y) };
      marqueeRef.current?.setAttrs({ ...g.rect, visible: g.moved, strokeWidth: 1 / viewRef.current.zoom });
      marqueeRef.current?.getLayer()?.batchDraw();
    }
  };
  const onStageUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "pan") {
      const s = stageRef.current;
      setView((v) => ({ ...v, x: s.x(), y: s.y() }));
      if (!g.moved) setSelected([]);
      return;
    }
    marqueeRef.current?.visible(false);
    if (!g.moved) { if (!g.add) setSelected([]); return; }
    const r = g.rect;
    const hit = scene.layers.filter((l) => {
      const n = nodes.current.get(l.id);
      if (!n || !l.visible) return false;
      const b = n.getClientRect({ relativeTo: pageRef.current });
      return b.x < r.x + r.width && b.x + b.width > r.x && b.y < r.y + r.height && b.y + b.height > r.y;
    }).map((l) => l.id);
    setSelected((s) => (g.add ? [...new Set([...s, ...hit])] : hit));
    if (hit.length && tab === "add") setTab("edit");
  };
  useEffect(() => {
    const up = () => gesture.current && onStageUp();
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  });

  /* ───────── actions ───────── */
  const add = (type, extra = {}) => {
    const l = makeLayer(type, W, H, P, extra);
    setLayers((ls) => [...ls, l]);
    setSelected([l.id]);
    setTab("edit");
    return l;
  };
  const del = () => { if (!sel.length) return; setLayers((ls) => removeLayers(ls, sel)); setSelected([]); };
  const dup = () => {
    if (!sel.length) return;
    let ids = [];
    setLayers((ls) => { const r = duplicateLayers(ls, sel, Math.round(Math.min(W, H) * 0.02)); ids = r.ids; return r.layers; });
    setTimeout(() => setSelected(ids), 0);
  };
  const order = (dir) => setLayers((ls) => reorder(ls, sel, dir));
  const group = () => {
    if (sel.length < 2) return;
    let id = null;
    setLayers((ls) => { const r = groupLayers(ls, sel); id = r.id; return r.layers; });
    setTimeout(() => id && setSelected([id]), 0);
  };
  const ungroup = () => {
    if (single?.type !== "group") return;
    const gNode = nodes.current.get(single.id);
    const gT = gNode ? gNode.getTransform().copy() : null;
    const place = (c) => {
      if (!gT) return { x: c.x + single.x, y: c.y + single.y };
      const t = gT.copy();
      t.translate(c.x, c.y); t.rotate(((c.rotation || 0) * Math.PI) / 180); t.scale(c.scaleX ?? 1, c.scaleY ?? 1);
      const d = t.decompose();
      return { x: round(d.x), y: round(d.y), rotation: round(d.rotation), scaleX: round(d.scaleX), scaleY: round(d.scaleY) };
    };
    let ids = [];
    setLayers((ls) => { const r = ungroupLayer(ls, single.id, place); ids = r.ids; return r.layers; });
    setTimeout(() => setSelected(ids), 0);
  };
  const toggle = (id, key) => patchLayer(id, (l) => ({ [key]: !l[key] }));
  const rectsOf = (ids) => ids.map((id) => nodes.current.get(id)?.getClientRect({ relativeTo: pageRef.current })).filter(Boolean);
  const moveBy = (ids, deltas, key) => setLayers((ls) => ls.map((l) => {
    const i = ids.indexOf(l.id);
    return i < 0 || l.locked ? l : { ...l, x: round(l.x + deltas[i].dx), y: round(l.y + deltas[i].dy) };
  }), key);
  const align = (mode) => { const ids = sel.filter((id) => nodes.current.get(id)); moveBy(ids, alignDeltas(rectsOf(ids), mode, { x: 0, y: 0, width: W, height: H })); };
  const distribute = (axis) => { const ids = sel.filter((id) => nodes.current.get(id)); moveBy(ids, distributeDeltas(rectsOf(ids), axis)); };
  const applyTheme = () => commit((s) => applyPalette(s, P));
  const applyTemplate = (t) => {
    const go = () => { const sc = t.build(W, H, P); commit((s) => ({ ...s, background: sc.background, layers: sc.layers })); setSelected([]); setConfirm(null); };
    if (scene.layers.length) setConfirm({ title: `Use "${t.label}"?`, body: "This replaces the current design. You can undo it with Ctrl+Z.", go });
    else go();
  };
  const setSize = (w, h) => commit((s) => ({ ...s, width: w, height: h }));

  /* ───────── pictures ───────── */
  const pickFile = (target) => { fileTarget.current = target; fileRef.current?.click(); };
  const upload = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error("Choose a picture (JPG, PNG, WebP, HEIC…)."); return; }
    const fd = new FormData();
    fd.append("image", file);
    try {
      const r = await api.post(`/admin/posters/${poster.id}/assets`, fd);
      const img = await loadImage(r.data.url);
      const natural = { w: img.naturalWidth, h: img.naturalHeight };
      const target = fileTarget.current;
      if (target === "bg") {
        commit((s) => ({ ...s, background: { ...s.background, image: { src: r.data.url, fileId: r.data.id, natural, opacity: 1, blur: 0, brightness: 1, zoom: 1, fx: 0.5, fy: 0.5 } } }));
      } else if (target === "replace" && single?.type === "image") {
        patchLayer(single.id, { src: r.data.url, fileId: r.data.id, natural, height: Math.round(single.width * (natural.h / natural.w)), crop: { zoom: 1, fx: 0.5, fy: 0.5 } });
      } else {
        const size = fitInside(natural.w, natural.h, Math.min(W, H) * 0.6);
        add("image", { ...size, x: Math.round((W - size.width) / 2), y: Math.round((H - size.height) / 2), src: r.data.url, fileId: r.data.id, natural, name: file.name.slice(0, 40) });
      }
      toast.ok("Picture added");
    } catch (ex) { toast.error(ex.message); }
  };

  /* ───────── render to PNG ───────── */
  const render = useCallback(async (pixelRatio) => {
    const stage = stageRef.current;
    const ui = uiRef.current;
    const prev = { s: stage.scaleX(), x: stage.x(), y: stage.y() };
    ui.hide();
    stage.scale({ x: 1, y: 1 });
    stage.position({ x: 0, y: 0 });
    try {
      return await stage.toBlob({ x: 0, y: 0, width: W, height: H, pixelRatio, mimeType: "image/png" });
    } finally {
      stage.scale({ x: prev.s, y: prev.s });
      stage.position({ x: prev.x, y: prev.y });
      ui.show();
      stage.batchDraw();
    }
  }, [W, H]);
  const renderForPublish = async () => {
    let s = exportScale(W, H);
    let blob = await render(s);
    while (blob && blob.size > 14.5 * 1024 * 1024 && s > 1) { s = Math.max(1, s * 0.75); blob = await render(s); }
    return blob;
  };
  const downloadPng = async (scale) => {
    setExportOpen(false);
    const blob = await render(scale);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${poster.slug}${scale > 1 ? `@${scale}x` : ""}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  /* ───────── save ───────── */
  const formData = async () => {
    const fd = new FormData();
    fd.append("name", name.trim() || poster.name);
    fd.append("width", String(W));
    fd.append("height", String(H));
    fd.append("scene", JSON.stringify(scene));
    const thumb = await render(Math.min(1, 480 / Math.max(W, H)));
    if (thumb) fd.append("thumbnail", new File([thumb], "thumb.png", { type: "image/png" }));
    return fd;
  };
  const markSaved = (data) => { savedRef.current = JSON.stringify(scene) + (name.trim() || poster.name); onChange?.(data); };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const r = await api.patch(`/admin/posters/${poster.id}`, await formData());
      markSaved(r.data);
      toast.ok("Draft saved");
    } catch (ex) {
      toast.error(ex.fields?.name || ex.fields?.scene || ex.message);
    } finally { setSaving(false); }
  };
  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* ───────── keyboard ───────── */
  const keys = useRef({});
  keys.current = { undo, redo, del, dup, group, ungroup, save, sel, setLayers, moveBy, layerById };
  useEffect(() => {
    const down = (e) => {
      const k = keys.current;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); k.save(); return; }
      if (typing) return;
      if (e.code === "Space") { setSpace(true); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) k.redo(); else k.undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); k.redo(); return; }
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); k.dup(); return; }
      if (mod && e.key.toLowerCase() === "g") { e.preventDefault(); if (e.shiftKey) k.ungroup(); else k.group(); return; }
      if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); setSelected(Object.keys(k.layerById)); return; }
      if (mod && e.key.toLowerCase() === "c" && k.sel.length) { clip.current = k.sel.map((id) => k.layerById[id]).filter(Boolean); return; }
      if (mod && e.key.toLowerCase() === "v" && clip.current.length) {
        e.preventDefault();
        const copies = clip.current.map((l) => cloneLayer(l, 24, 24));
        clip.current = copies;
        k.setLayers((ls) => [...ls, ...copies]);
        setSelected(copies.map((c) => c.id));
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && k.sel.length) { e.preventDefault(); k.del(); return; }
      if (e.key === "Escape") { setSelected([]); return; }
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d && k.sel.length) { e.preventDefault(); k.moveBy(k.sel, k.sel.map(() => ({ dx: d[0], dy: d[1] })), "nudge"); }
    };
    const up = (e) => { if (e.code === "Space") setSpace(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  /* ───────── layer rendering ───────── */
  const renderChild = (c) => <LayerNode key={c.id} l={c} url={poster.public_url} fontTick={fontTick} renderChild={renderChild}
    common={{ x: c.x, y: c.y, rotation: c.rotation, opacity: c.opacity, visible: c.visible, scaleX: c.scaleX ?? 1, scaleY: c.scaleY ?? 1, listening: false }} />;
  const renderLayer = (l) => {
    const common = {
      id: l.id, x: l.x, y: l.y, rotation: l.rotation || 0, opacity: l.opacity ?? 1, visible: l.visible, scaleX: l.scaleX ?? 1, scaleY: l.scaleY ?? 1,
      draggable: !l.locked && tool === "select" && !space,
      onMouseDown: (e) => pick(e, l.id), onTouchStart: (e) => pick(e, l.id),
      onDragStart, onDragMove, onDragEnd,
      onDblClick: () => l.type === "text" && (setTab("edit"), setTimeout(() => textRef.current?.focus(), 50)),
      onDblTap: () => l.type === "text" && (setTab("edit"), setTimeout(() => textRef.current?.focus(), 50)),
    };
    const ref = (n) => { if (n) nodes.current.set(l.id, n); else nodes.current.delete(l.id); };
    return <LayerNode key={l.id} l={l} common={common} nodeRef={ref} url={poster.public_url} fontTick={fontTick} renderChild={renderChild} />;
  };

  const cursor = tool === "hand" || space ? "grab" : "default";
  const TABS = [
    { value: "add", label: "Add", icon: <Plus size={15} /> },
    { value: "layers", label: "Layers", icon: <Layers size={15} /> },
    { value: "edit", label: "Edit", icon: <SlidersHorizontal size={15} /> },
    { value: "page", label: "Page", icon: <Palette size={15} /> },
  ];

  return (
    <div className="pe">
      <div className="pe-bar" role="toolbar" aria-label="Editor tools">
        <button type="button" className="btn icon sm ghost" onClick={() => (dirty ? setConfirm({ title: "Leave without saving?", body: "Your latest changes are not saved yet.", go: onBack, danger: true }) : onBack())}
          aria-label="Back to posters" title="Back to posters"><ArrowLeft size={18} /></button>
        <input className="input pe-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} aria-label="Poster name" />
        <span className={`pill ${poster.status === "published" ? (poster.has_unpublished_changes || dirty ? "warn" : "success") : ""}`}>
          {poster.status === "published" ? (poster.has_unpublished_changes || dirty ? "Published · changes not live" : "Published") : "Draft"}
        </span>
        <span className="pe-sep" />
        <button type="button" className="btn icon sm ghost" onClick={undo} disabled={!hist.past.length} aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)"><Undo2 size={17} /></button>
        <button type="button" className="btn icon sm ghost" onClick={redo} disabled={!hist.future.length} aria-label="Redo (Ctrl+Shift+Z)" title="Redo (Ctrl+Shift+Z)"><Redo2 size={17} /></button>
        <span className="pe-sep" />
        <button type="button" className={`btn icon sm ${tool === "select" ? "outline" : "ghost"}`} onClick={() => setTool("select")} aria-pressed={tool === "select"} aria-label="Select tool" title="Select (drag on the page to box-select)"><MousePointer2 size={17} /></button>
        <button type="button" className={`btn icon sm ${tool === "hand" ? "outline" : "ghost"}`} onClick={() => setTool("hand")} aria-pressed={tool === "hand"} aria-label="Hand tool" title="Pan (or hold Space)"><Hand size={17} /></button>
        <button type="button" className={`btn icon sm ${multi ? "outline" : "ghost"}`} onClick={() => setMulti((m) => !m)} aria-pressed={multi} aria-label="Multi-select" title="Tap to add to the selection (touch screens)"><SquareMousePointer size={17} /></button>
        <button type="button" className={`btn icon sm ${snap ? "outline" : "ghost"}`} onClick={() => setSnap((v) => !v)} aria-pressed={snap} aria-label="Snap guides" title="Snap to edges and centres"><Magnet size={17} /></button>
        <span className="pe-sep" />
        <button type="button" className="btn icon sm ghost" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" title="Zoom out"><ZoomOut size={17} /></button>
        <button type="button" className="btn sm ghost pe-zoom" onClick={fit} title="Fit to screen">{Math.round(view.zoom * 100)}%</button>
        <button type="button" className="btn icon sm ghost" onClick={() => zoomBy(1.2)} aria-label="Zoom in" title="Zoom in"><ZoomIn size={17} /></button>
        <button type="button" className="btn icon sm ghost" onClick={fit} aria-label="Fit to screen" title="Fit to screen"><Maximize size={16} /></button>
        <span className="pe-grow" />
        <div className="pe-menu">
          <button type="button" className="btn sm" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen}><Download size={15} /> PNG</button>
          {exportOpen && (
            <div className="pe-menu-list" role="menu">
              {[1, 2, 3].map((s) => <button key={s} type="button" role="menuitem" onClick={() => downloadPng(s)}>{s}× · {W * s}×{H * s} px</button>)}
            </div>
          )}
        </div>
        <Button className="sm" loading={saving} onClick={save} title="Save draft (Ctrl+S)"><Save size={15} /> {dirty ? "Save" : "Saved"}</Button>
        <button type="button" className="btn sm primary" onClick={() => setPublishOpen(true)}><Send size={15} /> {poster.status === "published" ? "Publish update" : "Publish"}</button>
      </div>

      <div className="pe-body">
        <div ref={wrapRef} className="pe-canvas" style={{ cursor }} onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); fileTarget.current = "layer"; upload(e.dataTransfer.files?.[0]); }}>
          {box.w > 0 && (
            <Stage ref={stageRef} width={box.w} height={box.h} scaleX={view.zoom} scaleY={view.zoom} x={view.x} y={view.y}
              onMouseDown={onStageDown} onTouchStart={onStageDown} onMouseMove={onStageMove} onTouchMove={onStageMove} onMouseUp={onStageUp} onTouchEnd={onStageUp}>
              <Layer>
                <Rect x={0} y={0} width={W} height={H} fill={chrome.fill} shadowColor="black" shadowBlur={30 / view.zoom} shadowOpacity={0.25} listening={false} />
                <Group ref={pageRef} clipX={0} clipY={0} clipWidth={W} clipHeight={H}>
                  <Background bg={scene.background} W={W} H={H} />
                  {scene.layers.map(renderLayer)}
                </Group>
              </Layer>
              <Layer ref={uiRef}>
                <Group ref={guidesRef} listening={false} />
                <Rect ref={marqueeRef} visible={false} stroke={chrome.accent} fill={chrome.accent} opacity={0.15} listening={false} />
                {sel.filter((id) => layerById[id]?.locked).map((id) => {
                  const r = nodes.current.get(id)?.getClientRect({ relativeTo: pageRef.current });
                  return r ? <Rect key={id} {...r} stroke={chrome.accent} strokeWidth={1.5 / view.zoom} dash={[6 / view.zoom, 4 / view.zoom]} listening={false} /> : null;
                })}
                <Transformer ref={trRef} {...trConfig} rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]} rotationSnapTolerance={5} flipEnabled={false}
                  anchorSize={coarse ? 22 : 10} anchorCornerRadius={coarse ? 11 : 3} borderStroke={chrome.accent} anchorStroke={chrome.accent} anchorFill={chrome.fill}
                  padding={2} ignoreStroke onTransformEnd={onTransformEnd}
                  boundBoxFunc={(o, n) => (Math.abs(n.width) < 8 || Math.abs(n.height) < 8 ? o : n)} />
              </Layer>
            </Stage>
          )}
          {!scene.layers.length && (
            <div className="pe-hint">Start with a template, or add text, shapes and pictures from the panel. Drop a picture here to add it.</div>
          )}
        </div>

        <aside className="pe-side card" aria-label="Design panel">
          <div className="pe-tabs"><SegmentTabs value={tab} onChange={setTab} options={TABS} /></div>
          <div className="pe-panel">
            {tab === "add" && (
              <>
                <section className="pe-sec">
                  <h4>Text</h4>
                  <div className="pe-add">
                    <button type="button" onClick={() => add("text", { text: "BIG HEADLINE" })}><Type size={18} /> Heading</button>
                    <button type="button" onClick={() => add("text", { text: "Subheading", fontFamily: "Inter", fontWeight: 700, fontSize: Math.round(Math.min(W, H) * 0.05), lineHeight: 1.2 })}><Type size={15} /> Subheading</button>
                    <button type="button" onClick={() => add("text", { text: "Add the details here: date, time and place.", fontFamily: "Inter", fontWeight: 500, fontSize: Math.round(Math.min(W, H) * 0.032), lineHeight: 1.35 })}><Type size={13} /> Body text</button>
                  </div>
                </section>
                <section className="pe-sec">
                  <h4>Shapes and elements</h4>
                  <div className="pe-add">
                    <button type="button" onClick={() => add("rect")}><Square size={17} /> Rectangle</button>
                    <button type="button" onClick={() => add("circle")}><Circle size={17} /> Circle</button>
                    <button type="button" onClick={() => add("line")}><Minus size={17} /> Line</button>
                    <button type="button" onClick={() => add("star")}><Star size={17} /> Star</button>
                    <button type="button" onClick={() => add("logo")}><ImageIcon size={17} /> DQD logo</button>
                    <button type="button" onClick={() => add("qr")}><QrCode size={17} /> QR code</button>
                    <button type="button" onClick={() => pickFile("layer")}><ImagePlus size={17} /> Picture</button>
                  </div>
                  <p className="hint" style={{ margin: 0 }}>The QR code always opens this poster's public page.</p>
                </section>
                <section className="pe-sec">
                  <h4><LayoutTemplate size={15} style={{ verticalAlign: -2 }} /> Templates</h4>
                  <div className="pe-templates">
                    {TEMPLATES.map((t) => (
                      <button key={t.key} type="button" className="pe-template" onClick={() => applyTemplate(t)}>
                        <b>{t.label}</b><small>{t.hint}</small>
                      </button>
                    ))}
                  </div>
                  <p className="hint" style={{ margin: 0 }}>Templates use the theme picked on the Page tab and fit any page size.</p>
                </section>
              </>
            )}
            {tab === "layers" && (
              <>
                <SelectionActions count={sel.length} single={single} onOrder={order} onGroup={group} onUngroup={ungroup} onDuplicate={dup} onDelete={del} onToggle={toggle} />
                <LayersList layers={scene.layers} selected={sel} onToggle={toggle} onRename={(id, v) => patchLayer(id, { name: v })}
                  onSelect={(id, addTo) => setSelected((s) => (addTo || multi ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]))} />
              </>
            )}
            {tab === "edit" && (
              !sel.length
                ? <p className="hint">Select something on the page to edit it. Shift-click (or turn on multi-select) to pick several, then align, group or distribute them.</p>
                : <>
                  <SelectionActions count={sel.length} single={single} onOrder={order} onGroup={group} onUngroup={ungroup} onDuplicate={dup} onDelete={del} onToggle={toggle} />
                  <ArrangeBar count={sel.length} onAlign={align} onDistribute={distribute} />
                  {single && <Inspector l={single} set={(patch, key) => patchLayer(single.id, patch, key)} url={poster.public_url} textRef={textRef}
                    onReplaceImage={() => pickFile("replace")}
                    onCopyUrl={() => navigator.clipboard?.writeText(poster.public_url).then(() => toast.ok("Link copied"), () => toast.error("Couldn't copy the link."))} />}
                </>
            )}
            {tab === "page" && (
              <PagePanel scene={scene} setSize={setSize} setBackground={(bg, key) => commit((s) => ({ ...s, background: bg }), key)} palettes={palettes}
                paletteKey={paletteKey} setPaletteKey={setPaletteKey} custom={custom} setCustom={setCustom} onApplyTheme={applyTheme} onBgImage={() => pickFile("bg")} />
            )}
          </div>
        </aside>
      </div>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title} footer={<>
        <button type="button" className="btn" onClick={() => setConfirm(null)}>Cancel</button>
        <button type="button" className={`btn ${confirm?.danger ? "danger" : "primary"}`} onClick={() => confirm?.go()}>Continue</button>
      </>}><p className="muted">{confirm?.body}</p></Modal>

      <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} poster={poster} name={name} renderPng={renderForPublish}
        formData={formData} onPublished={markSaved} downloadPng={() => downloadPng(Math.max(1, Math.round(exportScale(W, H))))} />
    </div>
  );
}

/** Compact tabs for the side panel (icons + short labels). */
function SegmentTabs({ value, onChange, options }) {
  return (
    <div className="pe-tablist" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.icon}<span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
