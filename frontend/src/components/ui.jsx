import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ImagePlus, Info as InfoIcon, Maximize2, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { avatarSrc } from "../lib/avatars";
import { fileSrcSet } from "../lib/files";
import { clean, initials, STATUS_TONE } from "../lib/format";
import { useSeen } from "../lib/view";
import { iconFor } from "./icons";
import SeasonLogo from "./SeasonLogo";

/* ───────── Logo: the original DQD artwork, recoloured per theme (ice tones on dark, deep teal on light) ─────────
 * While a festival is live the mark wears its season art (Santa hat, party hat, diya…): see SeasonLogo.jsx.
 * `festive={false}` keeps it plain (e.g. the loading spinner). */
export function LogoMark({ size = 38, className = "", festive = true }) {
  return (
    <span className={`brand-mark ${className}`} style={{ width: size * 1.08, height: size, "--logo-size": `${size}px` }}>
      <img className="logo-on-dark" src="/logo-dark.png" alt="" width={size * 1.08} height={size} />
      <img className="logo-on-light" src="/logo-light.png" alt="" width={size * 1.08} height={size} />
      {festive && <SeasonLogo size={size} />}
    </span>
  );
}

export function Logo({ size = 38, word = true }) {
  return (
    <span className="row" style={{ gap: 10 }} aria-label="DQD Gaming Hub">
      <LogoMark size={size} />
      {word && (
        <span className="brand-word">
          <b style={{ fontSize: size * 0.5 }}>DQD</b>
          <small style={{ fontSize: Math.max(8, size * 0.22) }}>GAMING HUB</small>
        </span>
      )}
    </span>
  );
}

/* ───────── i-button tooltip ─────────
 * Hover opens it with a mouse; a tap toggles it on touch screens; Escape or tapping elsewhere closes it.
 * The bubble is nudged sideways so it never runs off the edge of the screen. */
export function Info({ children, size = 12, label = "More info", className = "", wide = false }) {
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const [below, setBelow] = useState(false);
  const tip = useRef(null);
  const pointer = useRef("");
  const id = useId();
  useLayoutEffect(() => {
    if (!open || !tip.current) { setDx(0); setBelow(false); return; }
    // Keep the tip inside the viewport and inside any scroll box around it (e.g. a table header in .table-wrap clips it).
    const pad = 10;
    let box = { left: 0, right: innerWidth, top: 0 };
    for (let el = tip.current.parentElement?.parentElement; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        const b = el.getBoundingClientRect();
        box = { left: Math.max(box.left, b.left), right: Math.min(box.right, b.right), top: Math.max(box.top, b.top) };
      }
    }
    const r = tip.current.getBoundingClientRect();
    setDx(r.left < box.left + pad ? box.left + pad - r.left : r.right > box.right - pad ? box.right - pad - r.right : 0);
    setBelow(r.top < box.top + pad);
  }, [open]);
  const mouse = (e) => e.pointerType === "mouse";
  return (
    <span className={`info ${className}`} onPointerEnter={(e) => mouse(e) && setOpen(true)} onPointerLeave={(e) => mouse(e) && setOpen(false)}>
      <button type="button" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
        onPointerDown={(e) => { pointer.current = e.pointerType; }}
        onClick={(e) => { e.preventDefault(); const p = pointer.current; pointer.current = ""; setOpen((o) => (p === "mouse" ? true : !o)); }}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        onBlur={() => setOpen(false)}>
        <InfoIcon size={size} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.span ref={tip} id={id} className={`tip ${wide ? "wide" : ""} ${below ? "below" : ""}`} role="tooltip"
            initial={{ opacity: 0, x: "calc(-50% + 0px)", y: 6 }} animate={{ opacity: 1, x: `calc(-50% + ${dx}px)`, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.15 }}>
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/* ───────── form field ───────── */
export function Field({ label, info, error, hint, children, className = "", required }) {
  return (
    <div className={`field ${className}`}>
      {label && (
        <label>
          {label}
          {required && <span style={{ color: "var(--danger)" }}>*</span>}
          {info && <Info>{info}</Info>}
        </label>
      )}
      {children}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Bubbly button with a built-in loader: pass `loading` while a request runs. */
export function Button({ loading, children, className = "", ...rest }) {
  return (
    <button className={`btn ${className}`} {...rest} disabled={!!(loading || rest.disabled)} aria-busy={loading ? "true" : undefined}>
      <AnimatePresence initial={false}>
        {loading && (
          <motion.span key="sp" className="btn-spinner" initial={{ width: 0, opacity: 0, marginRight: -8 }} animate={{ width: 16, opacity: 1, marginRight: 0 }} exit={{ width: 0, opacity: 0, marginRight: -8 }} />
        )}
      </AnimatePresence>
      <span className="btn-label">{children}</span>
    </button>
  );
}

export function Segmented({ value, onChange, options, layoutId }) {
  const id = useId(), bar = useRef(null);
  useEffect(() => { // more choices than fit: fade the side where they go on
    const el = bar.current, look = () => {
      const left = el.scrollLeft > 6, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 6;
      el.dataset.more = left && right ? "both" : left ? "left" : right ? "right" : "";
    };
    const size = new ResizeObserver(look);
    size.observe(el); el.addEventListener("scroll", look, { passive: true });
    return () => { size.disconnect(); el.removeEventListener("scroll", look); };
  }, [options.length]);
  useEffect(() => { // and keep the chosen one in sight
    const el = bar.current, on = el.scrollWidth > el.clientWidth + 6 && el.querySelector("button.on");
    if (on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);
  return (
    <div className="segmented" role="tablist" ref={bar}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {value === o.value && <motion.span layoutId={layoutId || id} className="seg-bg" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ───────── modal (bottom sheet on phones) ───────── */
export function Modal({ open, onClose, title, subtitle, children, footer, wide, icon, className = "", role = "dialog" }) {
  const layer = useRef(null);
  useEffect(() => {
    if (!open) return;
    // Escape closes only the top-most window (a confirm opened over a form must not close the form too).
    const k = (e) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll(".overlay");
      if (layer.current && all.length && all[all.length - 1] !== layer.current) return;
      onClose?.();
    };
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div ref={layer} className={`overlay ${className}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div className={`modal ${wide ? "wide" : ""}`} role={role} aria-modal="true" aria-label={title}
            initial={{ opacity: 0, y: 40, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: "spring", bounce: 0.18, duration: 0.45 }}>
            <div className="modal-head">
              {icon && <span className="avatar" style={{ borderRadius: 14 }}>{icon}</span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ fontSize: 20 }}>{title}</h3>
                {subtitle && <p className="muted" style={{ fontSize: 13.5, marginTop: 3 }}>{subtitle}</p>}
              </div>
              <button className="btn icon ghost sm" onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="modal-body">{children}</div>
            {footer && <div className="modal-foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function StatusPill({ status, label }) {
  const tone = STATUS_TONE[status] || "";
  return (
    <span className={`pill ${tone}`}>
      <span className={`dot ${status === "pending" ? "live" : ""}`} />
      {label || String(status || "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}
    </span>
  );
}

/** Profile picture: the uploaded photo, otherwise the account's cartoon avatar. */
export function Avatar({ user, size = 38, ring }) {
  const src = avatarSrc(user);
  return (
    <span className={`avatar ${src ? "has-img" : ""} ${ring ? "ring" : ""}`} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {src ? <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" /> : initials(user?.full_name)}
    </span>
  );
}

export function Empty({ icon = "Ghost", title, children, action }) {
  const I = iconFor(icon);
  return (
    <div className="empty">
      <div className="ico"><I size={28} /></div>
      <h3 style={{ fontSize: 18, color: "var(--text)" }}>{title}</h3>
      {children && <p style={{ marginTop: 6, maxWidth: 420, marginInline: "auto" }}>{children}</p>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

/** Shimmer placeholder. It fades in after ~180 ms (app.css), so fast loads never flash it. */
export function Skeleton({ h = 120, w = "100%", r, className = "", style }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" style={{ height: h, width: w, borderRadius: r, ...style }} />;
}

/** Placeholder shaped like a table: a header bar and `rows` lines with `cols` cells. */
export function SkeletonTable({ rows = 6, cols = 4 }) {
  return (
    <div className="table-wrap skel-table" role="status" aria-label="Loading">
      <div className="skel-row head">{Array.from({ length: cols }, (_, i) => <Skeleton key={i} h={12} w={`${40 + ((i * 23) % 40)}%`} r={6} />)}</div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="skel-row">
          {Array.from({ length: cols }, (_, i) => <Skeleton key={i} h={i ? 14 : 34} w={i ? `${50 + ((r * 17 + i * 29) % 45)}%` : 34} r={i ? 6 : 10} style={i ? undefined : { flex: "none" }} />)}
        </div>
      ))}
    </div>
  );
}

/** Placeholder shaped like a grid of cards (picture, title, line of text). */
export function SkeletonCards({ count = 6, min = 240, art = true }) {
  return (
    <div className="skel-cards" role="status" aria-label="Loading" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}px), 1fr))` }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card skel-card">
          {art && <Skeleton h="auto" r={14} style={{ aspectRatio: "16/10" }} />}
          <Skeleton h={18} w="70%" r={6} />
          <Skeleton h={12} w="45%" r={6} />
        </div>
      ))}
    </div>
  );
}

/** Placeholder for a row of Stat tiles. */
export function SkeletonStats({ count = 4 }) {
  return (
    <div className="skel-stats" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card stat"><Skeleton h={12} w="55%" r={6} /><Skeleton h={28} w="40%" r={8} style={{ marginTop: 12 }} /><Skeleton h={10} w="65%" r={6} style={{ marginTop: 8 }} /></div>
      ))}
    </div>
  );
}

/* ───────── click to expand: long text, lists, JSON or log details ─────────
 * Shows a compact preview (`height` px, fading out) with a "Show more" button when the content is taller.
 * On phones (`sheet`, default on) the button opens the full content in a Modal (bottom sheet) instead. */
export function Expandable({ children, height = 120, title = "Details", moreLabel = "Show more", lessLabel = "Show less", sheet = true, className = "" }) {
  const body = useRef(null);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState(false);
  const id = useId();
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    const check = () => setTall(el.scrollHeight > height + 12);
    check();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [height, children]);
  const clamped = tall && !open;
  const toggle = () => {
    if (sheet && window.matchMedia?.("(max-width: 640px)").matches) { setModal(true); return; }
    setOpen((o) => !o);
  };
  return (
    <div className={`xbox ${clamped ? "clamped" : ""} ${className}`}>
      <div id={id} ref={body} className="xbox-body" style={clamped ? { maxHeight: height } : undefined}>{children}</div>
      {tall && (
        <button type="button" className="xbox-btn" aria-expanded={open || modal} aria-controls={id} onClick={toggle}>
          <span className="xbox-more">{open ? lessLabel : moreLabel}</span>
          {sheet && <Maximize2 size={13} className="xbox-sheet-ic" aria-hidden="true" />}
          <ChevronDown size={14} className="xbox-caret" aria-hidden="true" />
        </button>
      )}
      {sheet && <Modal open={modal} onClose={() => setModal(false)} title={title}><div className="xbox-full">{children}</div></Modal>}
    </div>
  );
}

export function LucideIcon({ name, size = 18, ...rest }) {
  const I = iconFor(name);
  return <I size={size} {...rest} />;
}

/* ───────── item artwork: real image, or a branded fallback image (also used if the image fails to load) ───────── */
const KIND_BY_ICON = { clapperboard: "space", "utensils-crossed": "food", trophy: "event", package: "combo" };

/** Stock photo for any item without its own image — picked by category so it always matches. */
const CATEGORY_PHOTO = {
  ps5: "ps5", ps4: "ps5", xbox: "xbox", "nintendo-switch": "switch", "pc-gaming": "pc", vr: "vr", "racing-sim": "sim",
  "flight-sim": "sim", "motion-sim": "sim", esports: "esports", retro: "retro", "board-games": "board", "card-games": "cards",
  pool: "table", "table-games": "table", "party-games": "cards", "mobile-gaming": "controller", kids: "board-2",
};
const ROTATION = ["controller", "ps5", "keyboard", "pc", "xbox", "switch"];
export function fallbackImage(kind, item) {
  if (kind === "food") return "/images/food.webp";
  if (kind === "space") return "/images/space.webp";
  if (kind === "event") return "/images/event.webp";
  if (kind === "combo") return "/images/combo.webp";
  const slug = CATEGORY_PHOTO[item?.category_slug] || null;
  if (slug) return `/images/cat/${slug}.webp`;
  const seed = [...String(item?.title || item?.name || item?.id || "x")].reduce((a, c) => a + c.charCodeAt(0), 0);
  return `/images/cat/${ROTATION[seed % ROTATION.length]}.webp`;
}

/** Plain <img> that swaps to a fallback picture when src is missing or fails to load. */
export function FallbackImg({ src, fallback, alt = "", ...rest }) {
  const [cur, setCur] = useState(src || fallback);
  useEffect(() => setCur(src || fallback), [src, fallback]);
  return <img src={cur} alt={alt} loading="lazy" decoding="async" onError={() => { if (cur !== fallback) setCur(fallback); }} {...rest} />;
}

export function ItemArt({ item, icon, kind, ratio = "16/10", radius = 20, children, eager, alt }) {
  const k = kind || KIND_BY_ICON[icon] || (item?.space_type === "streaming" ? "space" : item?.category && item?.price !== undefined && item?.is_veg !== undefined ? "food" : "game");
  const fb = fallbackImage(k, item);
  const [src, setSrc] = useState(item?.image_url || fb);
  useEffect(() => setSrc(item?.image_url || fb), [item?.image_url, fb]);
  return (
    <div style={{ position: "relative", aspectRatio: ratio, borderRadius: radius, overflow: "hidden", background: "var(--surface-2)" }}>
      <img src={src} srcSet={fileSrcSet(src)} sizes={fileSrcSet(src) ? "(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 400px" : undefined}
        alt={alt ?? clean(item?.title || item?.name || "")} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async"
        onError={() => { if (src !== fb) setSrc(fb); }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      {children}
    </div>
  );
}

/* ───────── image picker (uploads go to the API encrypted) ───────── */
export function ImagePicker({ value, onChange, label = "Cover image" }) {
  const ref = useRef();
  const [preview, setPreview] = useState(value || null);
  useEffect(() => setPreview(value || null), [value]);
  return (
    <Field label={label} info="JPG, PNG or WebP up to 8 MB. Images are stored encrypted in the database.">
      <div onClick={() => ref.current?.click()} role="button" tabIndex={0}
        style={{ cursor: "pointer", border: "1.5px dashed var(--line-strong)", borderRadius: 18, padding: 10, display: "flex", alignItems: "center", gap: 14, background: "var(--surface-2)" }}>
        <div style={{ width: 92, height: 64, borderRadius: 12, overflow: "hidden", background: "var(--surface-3)", display: "grid", placeItems: "center", flex: "0 0 auto" }}>
          {preview ? <img src={preview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImagePlus size={22} className="muted" />}
        </div>
        <div>
          <div style={{ fontWeight: 650 }}>{preview ? "Change image" : "Upload image"}</div>
          <div className="hint">Tap to choose a file</div>
        </div>
        {preview && (
          <button type="button" className="btn sm ghost" style={{ marginLeft: "auto" }} onClick={(e) => { e.stopPropagation(); setPreview(null); onChange(null, true); }}>
            Remove
          </button>
        )}
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setPreview(URL.createObjectURL(f));
        onChange(f, false);
      }} />
    </Field>
  );
}

/** Fades in with a small rise, a little before it is scrolled into view. `i` staggers neighbours. CSS does the moving (`.reveal`). */
export function Reveal({ children, i = 0, as: Tag = "div", className = "", style, ...rest }) {
  const ref = useSeen();
  return <Tag ref={ref} className={`reveal ${className}`} style={{ "--i": i, ...style }} {...rest}>{children}</Tag>;
}

/** Section heading. `page` renders it as the page's <h1> at page-title size. */
export function SectionHead({ eyebrow, title, sub, action, page }) {
  const H = page ? "h1" : "h2";
  return (
    <div className={`row between wrap ${page ? "page-head" : ""}`} style={{ marginBottom: 26, alignItems: "flex-end", gap: 16 }}>
      <Reveal>
        {eyebrow && <div className="eyebrow" style={{ marginBottom: 8 }}>{eyebrow}</div>}
        <H style={{ fontSize: page ? "var(--fs-h1)" : "var(--fs-h2)" }}>{title}</H>
        {sub && <p className="muted" style={{ marginTop: 12, maxWidth: 560 }}>{sub}</p>}
      </Reveal>
      {action}
    </div>
  );
}
