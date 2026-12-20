/* Side-panel controls for the poster editor: inspector fields, layers list, page and theme settings. */
import {
  AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignLeft,
  AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ChevronDown, ChevronsDown, ChevronsUp, ChevronUp, Circle,
  Copy, Eye, EyeOff, Group, Image as ImageIcon, ImagePlus, Italic, Lock, LockOpen, Minus, QrCode, RotateCcw, Square, Star, Trash2, Type, Ungroup,
} from "lucide-react";
import { useState } from "react";
import Select from "../../../components/Select";
import { Field, Segmented } from "../../../components/ui";
import { FONTS, paintCss, ROLE_LABEL, SIZE_MAX, SIZE_MIN, SIZES, solid, TYPE_LABEL } from "./scene.js";

export const TYPE_ICON = { text: Type, rect: Square, circle: Circle, line: Minus, star: Star, logo: ImageIcon, qr: QrCode, image: ImageIcon, group: Group };

/** #rrggbb for <input type="color"> from any CSS colour (falls back to black). */
let probe;
export function toHex(c) {
  if (/^#[0-9a-f]{6}$/i.test(c || "")) return c;
  if (/^#[0-9a-f]{3}$/i.test(c || "")) return `#${c.slice(1).split("").map((x) => x + x).join("")}`;
  try {
    probe ||= document.createElement("canvas").getContext("2d");
    probe.fillStyle = "#000000";
    probe.fillStyle = c || "#000000";
    return /^#/.test(probe.fillStyle) ? probe.fillStyle : "#000000";
  } catch { return "#000000"; }
}

export function Slider({ label, value, min, max, step = 1, onChange, suffix = "" }) {
  return (
    <label className="pe-slider">
      <span>{label}<b>{Number(value ?? 0).toFixed(step < 1 ? 2 : 0).replace(/\.00$/, "")}{suffix}</b></span>
      <input type="range" min={min} max={max} step={step} value={value ?? 0} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Num({ label, value, onChange, min, max, step = 1 }) {
  return (
    <label className="pe-num">
      <span>{label}</span>
      <input className="input" type="number" inputMode="decimal" value={Number.isFinite(value) ? Math.round(value * 100) / 100 : ""} min={min} max={max} step={step}
        onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}

export function ColorField({ label, value, onChange, allowClear }) {
  const clear = value === "transparent";
  return (
    <div className="pe-color">
      <span>{label}</span>
      <div className="row" style={{ gap: 6 }}>
        <input type="color" aria-label={`${label} colour`} value={toHex(clear ? "#000000" : value)} onChange={(e) => onChange(e.target.value)} />
        <input className="input" value={value || ""} onChange={(e) => onChange(e.target.value)} aria-label={`${label} value`} spellCheck={false} />
        {allowClear && <button type="button" className={`btn sm ${clear ? "outline" : "ghost"}`} onClick={() => onChange(clear ? "#ffffff" : "transparent")}>None</button>}
      </div>
    </div>
  );
}

/** Solid colour, linear or radial gradient. */
export function PaintField({ label, paint, onChange }) {
  const p = paint || solid("#000000");
  const stops = p.stops || [p.color, p.color];
  const setType = (type) => onChange(type === "solid" ? solid(stops[0]) : { type, stops: p.type === "solid" ? [p.color, p.color] : stops, angle: p.angle ?? 90 });
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row between"><span className="pe-label">{label}</span><span className="pe-swatch" style={{ background: paintCss(p) }} /></div>
      <Segmented value={p.type} onChange={setType} options={[{ value: "solid", label: "Solid" }, { value: "linear", label: "Linear" }, { value: "radial", label: "Radial" }]} />
      {p.type === "solid"
        ? <ColorField label="Colour" value={p.color} onChange={(c) => onChange(solid(c))} />
        : <>
          <ColorField label="From" value={stops[0]} onChange={(c) => onChange({ ...p, stops: [c, stops[1]] })} />
          <ColorField label="To" value={stops[1]} onChange={(c) => onChange({ ...p, stops: [stops[0], c] })} />
          {p.type === "linear" && <Slider label="Angle" value={p.angle ?? 90} min={0} max={360} onChange={(a) => onChange({ ...p, angle: a })} suffix="°" />}
        </>}
    </div>
  );
}

function Section({ title, children, action }) {
  return (
    <section className="pe-sec">
      <div className="row between"><h4>{title}</h4>{action}</div>
      {children}
    </section>
  );
}

function Toggle({ label, checked, onChange }) {
  return <label className="check"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>;
}

function ShadowFields({ value, onChange }) {
  const s = value || { enabled: false, color: "#000000", blur: 12, offsetX: 0, offsetY: 4, opacity: 0.5 };
  const set = (k, v) => onChange({ ...s, [k]: v });
  return (
    <Section title="Shadow" action={<Toggle label="On" checked={s.enabled} onChange={(v) => set("enabled", v)} />}>
      {s.enabled && <>
        <ColorField label="Colour" value={s.color} onChange={(v) => set("color", v)} />
        <Slider label="Blur" value={s.blur} min={0} max={80} onChange={(v) => set("blur", v)} />
        <div className="pe-pair"><Num label="Offset X" value={s.offsetX} onChange={(v) => set("offsetX", v)} /><Num label="Offset Y" value={s.offsetY} onChange={(v) => set("offsetY", v)} /></div>
        <Slider label="Opacity" value={s.opacity} min={0} max={1} step={0.05} onChange={(v) => set("opacity", v)} />
      </>}
    </Section>
  );
}

function OutlineFields({ value, onChange, title = "Outline" }) {
  const s = value || { enabled: false, color: "#000000", width: 4 };
  const set = (k, v) => onChange({ ...s, [k]: v });
  return (
    <Section title={title} action={<Toggle label="On" checked={s.enabled} onChange={(v) => set("enabled", v)} />}>
      {s.enabled && <>
        <ColorField label="Colour" value={s.color} onChange={(v) => set("color", v)} />
        <Slider label="Width" value={s.width} min={1} max={40} onChange={(v) => set("width", v)} />
      </>}
    </Section>
  );
}

export function ArrangeBar({ count, onAlign, onDistribute }) {
  const b = (mode, I, label) => <button key={mode} type="button" className="btn icon sm ghost" title={label} aria-label={label} onClick={() => onAlign(mode)}><I size={16} /></button>;
  return (
    <Section title={count > 1 ? `Align ${count} items` : "Align to page"}>
      <div className="row wrap" style={{ gap: 2 }}>
        {b("left", AlignStartVertical, "Align left")}{b("hcenter", AlignCenterVertical, "Align centre")}{b("right", AlignEndVertical, "Align right")}
        {b("top", AlignStartHorizontal, "Align top")}{b("vcenter", AlignCenterHorizontal, "Align middle")}{b("bottom", AlignEndHorizontal, "Align bottom")}
        {count > 2 && <>
          <button type="button" className="btn icon sm ghost" title="Distribute horizontally" aria-label="Distribute horizontally" onClick={() => onDistribute("h")}><AlignHorizontalDistributeCenter size={16} /></button>
          <button type="button" className="btn icon sm ghost" title="Distribute vertically" aria-label="Distribute vertically" onClick={() => onDistribute("v")}><AlignVerticalDistributeCenter size={16} /></button>
        </>}
      </div>
    </Section>
  );
}

/** Everything about the one selected layer. `set(patch, key)` records an undo step (same key = merged). */
export function Inspector({ l, set, url, onReplaceImage, textRef, onCopyUrl }) {
  const fill = (paint) => set({ fill: paint, fillRole: null, fillStops: null }, `fill-${l.id}`);
  const font = FONTS.find((f) => f.family === l.fontFamily) || FONTS[0];
  return (
    <>
      <Section title="Position and size">
        <div className="pe-pair"><Num label="X" value={l.x} onChange={(v) => set({ x: v }, `x-${l.id}`)} /><Num label="Y" value={l.y} onChange={(v) => set({ y: v }, `y-${l.id}`)} /></div>
        {"width" in l && l.type !== "text" && <div className="pe-pair">
          <Num label="Width" value={l.width} min={4} onChange={(v) => set({ width: Math.max(4, v) }, `w-${l.id}`)} />
          <Num label="Height" value={l.height} min={4} onChange={(v) => set({ height: Math.max(4, v) }, `h-${l.id}`)} />
        </div>}
        {l.type === "text" && <Num label="Box width" value={l.width} min={20} onChange={(v) => set({ width: Math.max(20, v) }, `w-${l.id}`)} />}
        {l.type === "qr" && <Num label="Size" value={l.size} min={24} onChange={(v) => set({ size: Math.max(24, v) }, `s-${l.id}`)} />}
        {l.type === "circle" && <div className="pe-pair">
          <Num label="Radius X" value={l.radiusX} min={2} onChange={(v) => set({ radiusX: Math.max(2, v) }, `rx-${l.id}`)} />
          <Num label="Radius Y" value={l.radiusY} min={2} onChange={(v) => set({ radiusY: Math.max(2, v) }, `ry-${l.id}`)} />
        </div>}
        <Slider label="Rotation" value={l.rotation} min={-180} max={180} onChange={(v) => set({ rotation: v }, `rot-${l.id}`)} suffix="°" />
        <Slider label="Opacity" value={l.opacity} min={0} max={1} step={0.05} onChange={(v) => set({ opacity: v }, `op-${l.id}`)} />
      </Section>

      {l.type === "text" && <>
        <Section title="Text">
          <textarea ref={textRef} className="textarea" rows={3} value={l.text} onChange={(e) => set({ text: e.target.value }, `text-${l.id}`)} aria-label="Text" />
          <Field label="Font">
            <Select className="select" value={l.fontFamily} onChange={(e) => {
              const f = FONTS.find((x) => x.family === e.target.value);
              const w = f.weights.includes(l.fontWeight) ? l.fontWeight : f.weights.reduce((a, b) => (Math.abs(b - l.fontWeight) < Math.abs(a - l.fontWeight) ? b : a));
              set({ fontFamily: f.family, fontWeight: w });
            }}>
              {FONTS.map((f) => <option key={f.family} value={f.family}>{f.family}{f.note ? ` (${f.note})` : ""}</option>)}
            </Select>
          </Field>
          <div className="pe-pair">
            <Field label="Weight">
              <Select className="select" value={String(l.fontWeight)} onChange={(e) => set({ fontWeight: Number(e.target.value) })}>
                {font.weights.map((w) => <option key={w} value={String(w)}>{w}</option>)}
              </Select>
            </Field>
            <Num label="Size" value={l.fontSize} min={4} onChange={(v) => set({ fontSize: Math.max(4, v) }, `fs-${l.id}`)} />
          </div>
          <div className="row between wrap" style={{ gap: 8 }}>
            <Segmented value={l.align} onChange={(v) => set({ align: v })} options={[
              { value: "left", icon: <AlignLeft size={15} />, label: "Left" }, { value: "center", icon: <AlignCenter size={15} />, label: "Centre" },
              { value: "right", icon: <AlignRight size={15} />, label: "Right" }]} />
            <button type="button" className={`btn icon sm ${l.italic ? "outline" : "ghost"}`} aria-pressed={!!l.italic} aria-label="Italic" title="Italic"
              onClick={() => set({ italic: !l.italic })}><Italic size={16} /></button>
          </div>
          <ColorField label="Colour" value={l.fill} onChange={(c) => set({ fill: c, fillRole: null }, `fill-${l.id}`)} />
          <Slider label="Line height" value={l.lineHeight} min={0.6} max={2.5} step={0.05} onChange={(v) => set({ lineHeight: v }, `lh-${l.id}`)} />
          <Slider label="Letter spacing" value={l.letterSpacing} min={-10} max={60} onChange={(v) => set({ letterSpacing: v }, `ls-${l.id}`)} />
        </Section>
        <OutlineFields value={l.stroke} onChange={(v) => set({ stroke: v }, `stroke-${l.id}`)} />
      </>}

      {["rect", "circle", "star"].includes(l.type) && <>
        <Section title="Fill"><PaintField label="Fill" paint={l.fill} onChange={fill} /></Section>
        {l.type === "rect" && <Section title="Corners"><Slider label="Rounded corners" value={l.cornerRadius} min={0} max={Math.round(Math.min(l.width, l.height) / 2)} onChange={(v) => set({ cornerRadius: v }, `cr-${l.id}`)} /></Section>}
        {l.type === "star" && <Section title="Star">
          <Slider label="Points" value={l.numPoints} min={3} max={24} onChange={(v) => set({ numPoints: v }, `np-${l.id}`)} />
          <Slider label="Inner size" value={Math.round((l.innerRadius / l.outerRadius) * 100)} min={10} max={95} suffix="%"
            onChange={(v) => set({ innerRadius: Math.round((l.outerRadius * v) / 100) }, `ir-${l.id}`)} />
        </Section>}
        <OutlineFields value={l.stroke} onChange={(v) => set({ stroke: v }, `stroke-${l.id}`)} />
      </>}

      {l.type === "line" && <Section title="Line">
        <ColorField label="Colour" value={l.strokeColor} onChange={(c) => set({ strokeColor: c, strokeRole: null }, `sc-${l.id}`)} />
        <Slider label="Thickness" value={l.strokeWidth} min={1} max={60} onChange={(v) => set({ strokeWidth: v }, `sw-${l.id}`)} />
        <Toggle label="Dashed" checked={l.dash} onChange={(v) => set({ dash: v })} />
      </Section>}

      {l.type === "image" && <>
        <Section title="Picture" action={<button type="button" className="btn sm" onClick={onReplaceImage}><ImagePlus size={14} /> Replace</button>}>
          <Slider label="Crop zoom" value={l.crop?.zoom ?? 1} min={1} max={4} step={0.05} onChange={(v) => set({ crop: { ...l.crop, zoom: v } }, `cz-${l.id}`)} />
          <Slider label="Focus left–right" value={Math.round((l.crop?.fx ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => set({ crop: { ...l.crop, fx: v / 100 } }, `cx-${l.id}`)} />
          <Slider label="Focus top–bottom" value={Math.round((l.crop?.fy ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => set({ crop: { ...l.crop, fy: v / 100 } }, `cy-${l.id}`)} />
          <Slider label="Rounded corners" value={l.cornerRadius} min={0} max={Math.round(Math.min(l.width, l.height) / 2)} onChange={(v) => set({ cornerRadius: v }, `cr-${l.id}`)} />
          {l.natural && <button type="button" className="btn sm ghost" onClick={() => set({ height: Math.round(l.width * (l.natural.h / l.natural.w)), crop: { zoom: 1, fx: 0.5, fy: 0.5 } })}>
            <RotateCcw size={14} /> Reset crop</button>}
        </Section>
        <Section title="Adjust">
          <Slider label="Brightness" value={l.filters?.brightness ?? 1} min={0.2} max={2} step={0.05} onChange={(v) => set({ filters: { ...l.filters, brightness: v } }, `fb-${l.id}`)} />
          <Slider label="Contrast" value={l.filters?.contrast ?? 1} min={0.2} max={2} step={0.05} onChange={(v) => set({ filters: { ...l.filters, contrast: v } }, `fc-${l.id}`)} />
          <Slider label="Saturation" value={l.filters?.saturate ?? 1} min={0} max={2} step={0.05} onChange={(v) => set({ filters: { ...l.filters, saturate: v } }, `fs-${l.id}`)} />
          <Slider label="Blur" value={l.filters?.blur ?? 0} min={0} max={30} onChange={(v) => set({ filters: { ...l.filters, blur: v } }, `fbl-${l.id}`)} suffix=" px" />
          <Toggle label="Black and white" checked={l.filters?.grayscale} onChange={(v) => set({ filters: { ...l.filters, grayscale: v } })} />
        </Section>
      </>}

      {l.type === "logo" && <Section title="DQD logo">
        <Segmented value={l.variant} onChange={(v) => set({ variant: v })} options={[{ value: "dark", label: "On dark" }, { value: "light", label: "On light" }]} />
      </Section>}

      {l.type === "qr" && <Section title="QR code">
        <p className="hint" style={{ margin: 0 }}>Opens this poster's public page:</p>
        <button type="button" className="pe-url" onClick={onCopyUrl} title="Copy link">{url}</button>
        <ColorField label="Dots" value={l.fg} onChange={(c) => set({ fg: c, fgRole: null }, `qf-${l.id}`)} />
        <ColorField label="Background" value={l.bg} allowClear onChange={(c) => set({ bg: c, bgRole: null }, `qb-${l.id}`)} />
        <Slider label="Quiet zone" value={l.margin ?? 2} min={0} max={4} onChange={(v) => set({ margin: v }, `qm-${l.id}`)} />
        <p className="hint" style={{ margin: 0 }}>Keep strong contrast between dots and background so phones can scan it.</p>
      </Section>}

      {["text", "rect", "circle", "star", "line", "image"].includes(l.type) && <ShadowFields value={l.shadow} onChange={(v) => set({ shadow: v }, `sh-${l.id}`)} />}
    </>
  );
}

export function LayersList({ layers, selected, onSelect, onToggle, onRename }) {
  const [editing, setEditing] = useState(null);
  const rows = [...layers].reverse();
  if (!rows.length) return <p className="hint">No layers yet. Add text, shapes or a template from the Add tab.</p>;
  return (
    <ul className="pe-layers" aria-label="Layers, top first">
      {rows.map((l) => {
        const I = TYPE_ICON[l.type] || Square;
        const on = selected.includes(l.id);
        return (
          <li key={l.id} className={`pe-layer ${on ? "on" : ""} ${l.visible ? "" : "off"}`}>
            <button type="button" className="pe-layer-main" onClick={(e) => onSelect(l.id, e.shiftKey || e.ctrlKey || e.metaKey)}
              onDoubleClick={() => setEditing(l.id)} aria-pressed={on} title="Click to select, Shift-click to add, double-click to rename">
              <I size={15} />
              {editing === l.id
                ? <input className="input" autoFocus defaultValue={l.name} onClick={(e) => e.stopPropagation()} aria-label="Layer name"
                  onBlur={(e) => { onRename(l.id, e.target.value.trim() || l.name); setEditing(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setEditing(null); }} />
                : <span>{l.name || TYPE_LABEL[l.type]}</span>}
            </button>
            <button type="button" className="btn icon sm ghost" onClick={() => onToggle(l.id, "visible")} aria-label={l.visible ? "Hide" : "Show"} title={l.visible ? "Hide" : "Show"}>
              {l.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
            <button type="button" className="btn icon sm ghost" onClick={() => onToggle(l.id, "locked")} aria-label={l.locked ? "Unlock" : "Lock"} title={l.locked ? "Unlock" : "Lock"}>
              {l.locked ? <Lock size={15} /> : <LockOpen size={15} />}</button>
          </li>
        );
      })}
    </ul>
  );
}

export function SelectionActions({ count, single, onOrder, onGroup, onUngroup, onDuplicate, onDelete, onToggle }) {
  if (!count) return null;
  const b = (label, I, fn, danger) => <button type="button" className={`btn icon sm ${danger ? "danger" : "ghost"}`} title={label} aria-label={label} onClick={fn}><I size={16} /></button>;
  return (
    <div className="pe-actions row wrap">
      {b("Bring to front", ChevronsUp, () => onOrder("top"))}{b("Bring forward", ChevronUp, () => onOrder("up"))}
      {b("Send backward", ChevronDown, () => onOrder("down"))}{b("Send to back", ChevronsDown, () => onOrder("bottom"))}
      {count > 1 && b("Group (Ctrl+G)", Group, onGroup)}
      {single?.type === "group" && b("Ungroup (Ctrl+Shift+G)", Ungroup, onUngroup)}
      {single && b(single.locked ? "Unlock" : "Lock", single.locked ? LockOpen : Lock, () => onToggle(single.id, "locked"))}
      {single && b(single.visible ? "Hide" : "Show", single.visible ? EyeOff : Eye, () => onToggle(single.id, "visible"))}
      {b("Duplicate (Ctrl+D)", Copy, onDuplicate)}{b("Delete", Trash2, onDelete, true)}
    </div>
  );
}

export function PagePanel({ scene, setSize, setBackground, palettes, paletteKey, setPaletteKey, custom, setCustom, onApplyTheme, onBgImage }) {
  const [w, setW] = useState(scene.width);
  const [h, setH] = useState(scene.height);
  const [errs, setErrs] = useState({});
  const preset = SIZES.find((s) => s.w === scene.width && s.h === scene.height)?.key || "custom";
  const bg = scene.background || {};
  const im = bg.image;
  const setIm = (patch, key) => setBackground({ ...bg, image: { ...im, ...patch } }, key);
  const pal = paletteKey === "custom" ? custom : palettes[paletteKey];
  const apply = () => {
    const e = {};
    if (!(w >= SIZE_MIN && w <= SIZE_MAX)) e.width = `${SIZE_MIN}–${SIZE_MAX} px`;
    if (!(h >= SIZE_MIN && h <= SIZE_MAX)) e.height = `${SIZE_MIN}–${SIZE_MAX} px`;
    setErrs(e);
    if (!Object.keys(e).length) setSize(w, h);
  };
  return (
    <>
      <Section title="Page size">
        <Select className="select" value={preset} onChange={(e) => { const s = SIZES.find((x) => x.key === e.target.value); if (s) { setW(s.w); setH(s.h); setSize(s.w, s.h); } }}>
          {SIZES.map((s) => <option key={s.key} value={s.key}>{s.label} · {s.w}×{s.h}</option>)}
          <option value="custom">Custom size</option>
        </Select>
        <div className="pe-pair">
          <Field label="Width (px)" error={errs.width}><input className="input" type="number" value={w} onChange={(e) => setW(Number(e.target.value))} /></Field>
          <Field label="Height (px)" error={errs.height}><input className="input" type="number" value={h} onChange={(e) => setH(Number(e.target.value))} /></Field>
        </div>
        <button type="button" className="btn sm" onClick={apply} disabled={w === scene.width && h === scene.height}>Apply size</button>
      </Section>
      <Section title="Theme">
        <Segmented value={paletteKey} onChange={setPaletteKey} options={[{ value: "dark", label: "DQD Graphite" }, { value: "light", label: "DQD Paper" }, { value: "custom", label: "Custom" }]} />
        <div className="pe-palette" aria-label="Theme colours">
          {Object.entries(pal || {}).filter(([k]) => ROLE_LABEL[k]).map(([k, v]) => (paletteKey === "custom"
            ? <label key={k} className="pe-chip" title={ROLE_LABEL[k]}><input type="color" value={toHex(v)} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} aria-label={ROLE_LABEL[k]} /><small>{ROLE_LABEL[k]}</small></label>
            : <span key={k} className="pe-chip" title={ROLE_LABEL[k]}><i style={{ background: v }} /><small>{ROLE_LABEL[k]}</small></span>))}
        </div>
        <p className="hint" style={{ margin: 0 }}>The DQD themes use the website's own colours. Applying a theme recolours the background and every layer you haven't coloured by hand.</p>
        <button type="button" className="btn sm primary" onClick={onApplyTheme}>Apply theme to design</button>
      </Section>
      <Section title="Background">
        <PaintField label="Background" paint={bg.paint} onChange={(p) => setBackground({ ...bg, paint: p, roles: null }, "bg-paint")} />
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="btn sm" onClick={onBgImage}><ImagePlus size={14} /> {im ? "Change picture" : "Background picture"}</button>
          {im && <button type="button" className="btn sm ghost" onClick={() => setBackground({ ...bg, image: null })}>Remove picture</button>}
        </div>
        {im && <>
          <Slider label="Picture opacity" value={im.opacity ?? 1} min={0} max={1} step={0.05} onChange={(v) => setIm({ opacity: v }, "bg-op")} />
          <Slider label="Blur" value={im.blur ?? 0} min={0} max={30} onChange={(v) => setIm({ blur: v }, "bg-blur")} suffix=" px" />
          <Slider label="Brightness" value={im.brightness ?? 1} min={0.2} max={2} step={0.05} onChange={(v) => setIm({ brightness: v }, "bg-br")} />
          <Slider label="Zoom" value={im.zoom ?? 1} min={1} max={4} step={0.05} onChange={(v) => setIm({ zoom: v }, "bg-zoom")} />
          <Slider label="Focus left–right" value={Math.round((im.fx ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => setIm({ fx: v / 100 }, "bg-fx")} />
          <Slider label="Focus top–bottom" value={Math.round((im.fy ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => setIm({ fy: v / 100 }, "bg-fy")} />
        </>}
      </Section>
    </>
  );
}
