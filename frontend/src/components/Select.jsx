import { Check, ChevronDown, Plus } from "lucide-react";
import { Children, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Themed dropdown used everywhere instead of the browser's native <select>.
 *
 * Drop-in: accepts the same children (<option>, <optgroup>) and calls onChange({ target: { value, name } }),
 * so existing `onChange={(e) => set(e.target.value)}` code keeps working. Values are strings, like a native select.
 * Keyboard: ↑ ↓ Home End to move, Enter / Space to pick, Esc to close, type letters to jump.
 * The list renders in a portal with fixed positioning, so modals and scrolling tables never clip it.
 */
function textOf(node) {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf(node.props.children);
  return "";
}

function collect(children, out = []) {
  Children.forEach(children, (ch) => {
    if (!isValidElement(ch)) return;
    if (ch.type === "option") {
      const label = textOf(ch.props.children);
      out.push({ value: ch.props.value !== undefined && ch.props.value !== null ? String(ch.props.value) : label, label, disabled: !!ch.props.disabled });
    } else if (ch.type === "optgroup") {
      out.push({ group: ch.props.label });
      collect(ch.props.children, out);
    } else if (ch.props?.children) {
      collect(ch.props.children, out);
    }
  });
  return out;
}

export default function Select({ value, onChange, children, options, className = "", style, disabled, name, id, placeholder = "Choose…", ...rest }) {
  const opts = useMemo(
    () => (options ? options.map((o) => (Array.isArray(o) ? { value: String(o[0]), label: o[1] } : { ...o, value: String(o.value) })) : collect(children)),
    [options, children],
  );
  const items = useMemo(() => opts.filter((o) => !o.group), [opts]);
  const val = value === undefined || value === null ? "" : String(value);
  const current = items.find((o) => o.value === val);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const list = useRef(null);
  const typed = useRef({ s: "", t: 0 });
  const listId = useId();

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const want = Math.min(320, items.length * 42 + 12);
    const below = window.innerHeight - r.bottom - 10;
    const above = r.top - 10;
    const up = below < Math.min(want, 220) && above > below;
    setPos({
      left: Math.min(r.left, window.innerWidth - Math.max(r.width, 200) - 8),
      width: Math.max(r.width, 200),
      top: up ? undefined : r.bottom + 6,
      bottom: up ? window.innerHeight - r.top + 6 : undefined,
      maxHeight: Math.max(150, Math.min(320, up ? above : below)),
      up,
    });
  }, [items.length]);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!btn.current?.contains(e.target) && !list.current?.contains(e.target)) setOpen(false); };
    const reflow = (e) => { if (!list.current?.contains(e.target)) place(); };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", reflow, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", reflow, true);
    };
  }, [open, place]);
  useEffect(() => {
    if (open && active >= 0) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = (o) => {
    if (!o || o.disabled) return;
    setOpen(false);
    btn.current?.focus();
    if (o.value !== val) onChange?.({ target: { value: o.value, name }, currentTarget: { value: o.value, name } });
  };
  const show = () => {
    if (disabled || !items.length) return;
    setActive(Math.max(0, items.indexOf(current)));
    setOpen(true);
  };
  const step = (d) => {
    if (!items.length) return;
    let i = active;
    for (let k = 0; k < items.length; k++) {
      i = (i + d + items.length) % items.length;
      if (!items[i].disabled) break;
    }
    setActive(i);
  };
  const onKeyDown = (e) => {
    if (disabled) return;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); if (open) step(1); else show(); break;
      case "ArrowUp": e.preventDefault(); if (open) step(-1); else show(); break;
      case "Home": if (open) { e.preventDefault(); setActive(0); } break;
      case "End": if (open) { e.preventDefault(); setActive(items.length - 1); } break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (open && active >= 0) choose(items[active]); else show();
        break;
      case "Escape": if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } break;
      case "Tab": setOpen(false); break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey) {
          const now = Date.now();
          typed.current.s = (now - typed.current.t > 700 ? "" : typed.current.s) + e.key.toLowerCase();
          typed.current.t = now;
          const i = items.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.s));
          if (i >= 0) { if (open) setActive(i); else choose(items[i]); }
        }
    }
  };

  return (
    <>
      <button type="button" ref={btn} id={id} name={name} className={`select sel ${open ? "open" : ""} ${className}`} style={style} disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown} {...rest}>
        <span className={`sel-value ${current ? "" : "placeholder"}`}>{current ? current.label : placeholder}</span>
        <ChevronDown size={16} className="sel-caret" aria-hidden="true" />
      </button>
      {open && pos && createPortal(
        <ul ref={list} id={listId} role="listbox" className={`sel-list ${pos.up ? "up" : ""}`} aria-label={rest["aria-label"]}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxHeight: pos.maxHeight }}>
          {opts.map((o, k) => {
            if (o.group) return <li key={`g${k}`} className="sel-group" role="presentation">{o.group}</li>;
            const i = items.indexOf(o);
            const on = o.value === val;
            return (
              <li key={`${o.value}-${k}`} id={`${listId}-${i}`} data-i={i} role="option" aria-selected={on} aria-disabled={o.disabled || undefined}
                className={`sel-opt ${i === active ? "active" : ""} ${on ? "on" : ""} ${o.disabled ? "off" : ""}`}
                onPointerEnter={() => setActive(i)} onClick={() => choose(o)}>
                <span>{o.label || " "}</span>
                {on && <Check size={15} aria-hidden="true" />}
              </li>
            );
          })}
        </ul>,
        document.body,
      )}
    </>
  );
}

/**
 * Type-or-pick text field: the same text box searches the suggestions and accepts a new value.
 * options: strings, plus { group: "Heading" } markers. onChange(text) gets the plain string.
 * Keyboard: ↑ ↓ to move, Enter to pick (or keep what's typed), Esc to close.
 */
export function Combobox({ value, onChange, options = [], placeholder = "Type or pick…", maxLength = 60, className = "", addLabel = "Add", ...rest }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(null); // what the user is typing (null = show every suggestion)
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const list = useRef(null);
  const listId = useId();
  const val = value || "";
  const q = (query ?? "").trim().toLowerCase();

  // filter the suggestions; keep a group heading only if something under it matches
  const shown = useMemo(() => {
    const out = [];
    let head = null;
    for (const o of options) {
      if (typeof o === "object" && o?.group) { head = o.group; continue; }
      if (q && !String(o).toLowerCase().includes(q)) continue;
      if (out.some((x) => x.value?.toLowerCase() === String(o).toLowerCase())) continue; // no duplicates across groups
      if (head) { out.push({ group: head }); head = null; }
      out.push({ value: String(o) });
    }
    const typed = (query ?? "").trim();
    if (typed && !out.some((x) => x.value?.toLowerCase() === typed.toLowerCase())) out.unshift({ value: typed, add: true });
    return out;
  }, [options, q, query]);
  const items = useMemo(() => shown.filter((o) => !o.group), [shown]);

  const place = useCallback(() => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 10;
    const above = r.top - 10;
    const up = below < 200 && above > below;
    setPos({ left: r.left, width: r.width, top: up ? undefined : r.bottom + 6, bottom: up ? window.innerHeight - r.top + 6 : undefined,
      maxHeight: Math.max(150, Math.min(300, up ? above : below)), up });
  }, []);
  useLayoutEffect(() => { if (open) place(); }, [open, place, shown.length]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target) && !list.current?.contains(e.target)) close(); };
    const reflow = (e) => { if (!list.current?.contains(e.target)) place(); };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", reflow, true);
    return () => { document.removeEventListener("pointerdown", outside, true); window.removeEventListener("resize", place); window.removeEventListener("scroll", reflow, true); };
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && active >= 0) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [open, active]);

  function close() { setOpen(false); setQuery(null); setActive(-1); }
  const pick = (text) => { onChange?.(text); close(); };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { if (open) { e.preventDefault(); if (active >= 0 && items[active]) pick(items[active].value); else if (query !== null) pick(query.trim()); else close(); } }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); e.stopPropagation(); close(); } }
    else if (e.key === "Tab") { if (query !== null && query.trim()) onChange?.(query.trim()); close(); }
  };

  return (
    <>
      <div ref={box} className={`input-wrap combo ${open ? "open" : ""} ${className}`}>
        <input className="input" role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined} maxLength={maxLength} placeholder={placeholder}
          value={query ?? val} onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(-1); }} onKeyDown={onKeyDown} {...rest} />
        <button type="button" className="combo-caret" tabIndex={-1} aria-label="Show suggestions" onClick={() => (open ? close() : (setOpen(true), box.current?.querySelector("input")?.focus()))}>
          <ChevronDown size={16} className="sel-caret" aria-hidden="true" />
        </button>
      </div>
      {open && pos && shown.length > 0 && createPortal(
        <ul ref={list} id={listId} role="listbox" className={`sel-list ${pos.up ? "up" : ""}`}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxHeight: pos.maxHeight }}>
          {shown.map((o, k) => {
            if (o.group) return <li key={`g${k}`} className="sel-group" role="presentation">{o.group}</li>;
            const i = items.indexOf(o);
            const on = !o.add && o.value.toLowerCase() === val.toLowerCase();
            return (
              <li key={`${o.value}-${k}`} id={`${listId}-${i}`} data-i={i} role="option" aria-selected={on}
                className={`sel-opt ${i === active ? "active" : ""} ${on ? "on" : ""}`}
                onPointerEnter={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(o.value)}>
                <span>{o.add ? <><Plus size={14} style={{ verticalAlign: -2 }} /> {addLabel} “{o.value}”</> : o.value}</span>
                {on && <Check size={15} aria-hidden="true" />}
              </li>
            );
          })}
        </ul>,
        document.body,
      )}
    </>
  );
}
