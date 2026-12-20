/* Konva renderers for each layer type. Loaded only with the editor (lazy route), so Konva never reaches other pages. */
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { Ellipse, Group, Image as KImage, Line, Rect, Star, Text } from "react-konva";
import { coverCrop, imageFilter, paintProps } from "./scene.js";

const images = new Map();
export function loadImage(src) {
  if (!images.has(src)) {
    images.set(src, new Promise((resolve, reject) => {
      const img = new window.Image();
      img.crossOrigin = "anonymous"; // keeps the canvas exportable (the API sends CORS headers for /api/files)
      img.onload = () => resolve(img);
      img.onerror = () => { images.delete(src); reject(new Error("Image failed to load")); };
      img.src = src;
    }));
  }
  return images.get(src);
}

export function useImg(src) {
  const [img, setImg] = useState(null);
  useEffect(() => {
    let live = true;
    if (!src) { setImg(null); return undefined; }
    loadImage(src).then((i) => live && setImg(i)).catch(() => live && setImg(null));
    return () => { live = false; };
  }, [src]);
  return img;
}

/** QR code drawn on an offscreen canvas (any CSS colour works, including transparent). */
export function useQr(text, fg, bg, margin) {
  const [canvas, setCanvas] = useState(null);
  useEffect(() => {
    if (!text) { setCanvas(null); return; }
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const total = n + margin * 2;
    const cell = Math.max(4, Math.ceil(1024 / total));
    const c = document.createElement("canvas");
    c.width = c.height = total * cell;
    const g = c.getContext("2d");
    if (bg && bg !== "transparent") { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.fillStyle = fg;
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
      if (qr.modules.data[r * n + col]) g.fillRect((col + margin) * cell, (r + margin) * cell, cell, cell);
    }
    setCanvas(c);
  }, [text, fg, bg, margin]);
  return canvas;
}

export function shadowProps(s) {
  if (!s?.enabled) return { shadowEnabled: false };
  return { shadowEnabled: true, shadowColor: s.color, shadowBlur: s.blur, shadowOffsetX: s.offsetX, shadowOffsetY: s.offsetY, shadowOpacity: s.opacity };
}

function strokeProps(st) {
  return st?.enabled ? { stroke: st.color, strokeWidth: st.width, strokeEnabled: true } : { strokeEnabled: false };
}

/** Cache a node when it has CSS filters (Konva applies filters to the cached bitmap). */
function useFilterCache(ref, filter, deps) {
  useEffect(() => {
    const n = ref.current;
    if (!n) return;
    if (filter) { n.cache({ pixelRatio: 2.5 }); } else n.clearCache();
    n.getLayer()?.batchDraw();
  }, [filter, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
}

function PictureNode({ l, common, nodeRef }) {
  const img = useImg(l.src);
  const ref = useRef(null);
  const nat = l.natural || (img ? { w: img.naturalWidth, h: img.naturalHeight } : null);
  const crop = nat ? coverCrop(nat.w, nat.h, l.width, l.height, l.crop?.zoom, l.crop?.fx, l.crop?.fy) : undefined;
  const filter = imageFilter(l.filters);
  useFilterCache(ref, filter, [img, l.width, l.height, JSON.stringify(crop), l.cornerRadius]);
  if (!img) {
    return <Rect {...common} ref={nodeRef} width={l.width} height={l.height} cornerRadius={l.cornerRadius} fill="rgba(128,128,128,.25)" dash={[10, 8]} stroke="rgba(128,128,128,.6)" />;
  }
  return <KImage {...common} ref={(n) => { ref.current = n; nodeRef?.(n); }} image={img} width={l.width} height={l.height} crop={crop}
    cornerRadius={l.cornerRadius} filters={filter ? [filter] : []} />;
}

function LogoNode({ l, common, nodeRef }) {
  const img = useImg(l.variant === "light" ? "/logo-light.png" : "/logo-dark.png");
  if (!img) return <Rect {...common} ref={nodeRef} width={l.width} height={l.height} />;
  return <KImage {...common} ref={nodeRef} image={img} width={l.width} height={l.height} />;
}

function QrNode({ l, common, nodeRef, url }) {
  const canvas = useQr(url, l.fg, l.bg, l.margin ?? 2);
  if (!canvas) return <Rect {...common} ref={nodeRef} width={l.size} height={l.size} fill={l.bg} />;
  return <KImage {...common} ref={nodeRef} image={canvas} width={l.size} height={l.size} />;
}

/** One layer. `common` carries position, events and refs; children of groups get no events of their own. */
export function LayerNode({ l, common, nodeRef, url, fontTick, renderChild }) {
  switch (l.type) {
    case "text":
      return <Text key={fontTick} {...common} ref={nodeRef} text={l.text} width={l.width} fontFamily={`"${l.fontFamily}", sans-serif`}
        fontStyle={`${l.italic ? "italic " : ""}${l.fontWeight || 400}`} fontSize={l.fontSize} fill={l.fill} align={l.align} lineHeight={l.lineHeight}
        letterSpacing={l.letterSpacing} wrap="word" fillAfterStrokeEnabled {...strokeProps(l.stroke)} {...shadowProps(l.shadow)} />;
    case "rect":
      return <Rect {...common} ref={nodeRef} width={l.width} height={l.height} cornerRadius={l.cornerRadius}
        {...paintProps(l.fill, { x: 0, y: 0, w: l.width, h: l.height })} {...strokeProps(l.stroke)} {...shadowProps(l.shadow)} />;
    case "circle":
      return <Ellipse {...common} ref={nodeRef} radiusX={l.radiusX} radiusY={l.radiusY}
        {...paintProps(l.fill, { x: -l.radiusX, y: -l.radiusY, w: l.radiusX * 2, h: l.radiusY * 2 })} {...strokeProps(l.stroke)} {...shadowProps(l.shadow)} />;
    case "star":
      return <Star {...common} ref={nodeRef} numPoints={l.numPoints} innerRadius={l.innerRadius} outerRadius={l.outerRadius}
        {...paintProps(l.fill, { x: -l.outerRadius, y: -l.outerRadius, w: l.outerRadius * 2, h: l.outerRadius * 2 })} {...strokeProps(l.stroke)} {...shadowProps(l.shadow)} />;
    case "line":
      return <Line {...common} ref={nodeRef} points={l.points} stroke={l.strokeColor} strokeWidth={l.strokeWidth} lineCap="round" lineJoin="round"
        dash={l.dash ? [l.strokeWidth * 2.5, l.strokeWidth * 2] : undefined} hitStrokeWidth={Math.max(24, l.strokeWidth)} {...shadowProps(l.shadow)} />;
    case "image":
      return <PictureNode l={l} common={{ ...common, ...shadowProps(l.shadow) }} nodeRef={nodeRef} />;
    case "logo":
      return <LogoNode l={l} common={common} nodeRef={nodeRef} />;
    case "qr":
      return <QrNode l={l} common={common} nodeRef={nodeRef} url={url} />;
    case "group":
      return <Group {...common} ref={nodeRef}>{l.children.map(renderChild)}</Group>;
    default:
      return null;
  }
}

/** Page background: a paint, plus an optional cover image with opacity, blur and brightness. */
export function Background({ bg, W, H }) {
  const im = bg?.image;
  const img = useImg(im?.src);
  const ref = useRef(null);
  const nat = im?.natural || (img ? { w: img.naturalWidth, h: img.naturalHeight } : null);
  const crop = nat ? coverCrop(nat.w, nat.h, W, H, im?.zoom, im?.fx, im?.fy) : undefined;
  const filter = im ? imageFilter({ blur: im.blur, brightness: im.brightness }) : "";
  useFilterCache(ref, filter, [img, W, H, JSON.stringify(crop)]);
  return (
    <>
      <Rect x={0} y={0} width={W} height={H} listening={false} {...paintProps(bg?.paint, { x: 0, y: 0, w: W, h: H })} />
      {img && <KImage ref={ref} x={0} y={0} width={W} height={H} image={img} crop={crop} opacity={im.opacity ?? 1} listening={false} filters={filter ? [filter] : []} />}
    </>
  );
}
