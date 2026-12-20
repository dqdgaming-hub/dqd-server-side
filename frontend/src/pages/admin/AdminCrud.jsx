import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Ban, CheckCircle2, Crown, Download, Gauge, KeyRound, Lock, Pencil, Plus, Radio, Search, ShieldCheck, ShieldMinus, ShieldPlus, Snowflake, Trash2, Unlock, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, Button, Empty, Field, ImagePicker, ItemArt, LucideIcon, Modal, Segmented, Skeleton, SkeletonTable, StatusPill } from "../../components/ui";
import { api, download } from "../../lib/api";
import { useAuth, useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { clean, DAYS, fmtDate, fmtDateTime, fmtMinutes, fmtTime, inr } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import PersonDetail from "./PersonDetail";

import Select from "../../components/Select";
/* ───────────────────────── field widgets ───────────────────────── */
function useOptions(kind) {
  const [opts, setOpts] = useState([]);
  useEffect(() => {
    if (kind === "games") api.get("/admin/games").then((r) => setOpts(r.data.map((g) => ({ value: g.id, label: clean(g.title) })))).catch(() => {});
    if (kind === "categories") api.get("/admin/categories").then((r) => setOpts(r.data.map((c) => ({ value: c.id, label: c.name, icon: c.icon })))).catch(() => {});
  }, [kind]);
  return opts;
}

function MultiPick({ value = [], onChange, source }) {
  const opts = useOptions(source);
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  if (!opts.length) return <span className="hint">Add some games first.</span>;
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      {opts.map((o) => (
        <button type="button" key={o.value} onClick={() => toggle(o.value)} className={`pill ${value.includes(o.value) ? "ice" : ""}`} style={{ cursor: "pointer", padding: "7px 12px" }}>
          {value.includes(o.value) && <CheckCircle2 size={13} />} {o.label}
        </button>
      ))}
    </div>
  );
}

function CategoryPick({ value, onChange }) {
  const opts = useOptions("categories");
  const sorted = useMemo(() => [...opts].sort((x, y) => String(x.label).localeCompare(String(y.label))), [opts]);
  return (
    <div className="cat-pick" role="radiogroup" aria-label="Category">
      {sorted.map((o) => {
        const [name, extra] = String(o.label).split(/\s*\((.+)\)\s*$/);
        const on = value === o.value;
        return (
          <button type="button" role="radio" aria-checked={on} key={o.value} onClick={() => onChange(o.value)} className={`cat-opt ${on ? "on" : ""}`} title={o.label}>
            <span className="cat-ic"><LucideIcon name={o.icon} size={15} /></span>
            <span className="cat-txt"><b>{name}</b>{extra && <small>{extra}</small>}</span>
            {on && <CheckCircle2 size={15} className="cat-check" />}
          </button>
        );
      })}
    </div>
  );
}

function DaysPick({ value = [], onChange }) {
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      <button type="button" className={`pill ${!value.length ? "mint" : ""}`} style={{ cursor: "pointer", padding: "7px 12px" }} onClick={() => onChange([])}>Every day</button>
      {DAYS.map((d, i) => (
        <button type="button" key={d} className={`pill ${value.includes(i) ? "ice" : ""}`} style={{ cursor: "pointer", padding: "7px 12px" }}
          onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i].sort())}>{d}</button>
      ))}
    </div>
  );
}

function TagsInput({ value = [], onChange, placeholder }) {
  const [t, setT] = useState("");
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(""); };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row"><input className="input" value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /><button type="button" className="btn" onClick={add}><Plus size={15} /></button></div>
      <div className="row wrap" style={{ gap: 6 }}>{value.map((v) => <span key={v} className="pill mint">{v}<button type="button" onClick={() => onChange(value.filter((x) => x !== v))} style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0 }} aria-label={`Remove ${v}`}><X size={12} /></button></span>)}</div>
    </div>
  );
}

const durLabel = fmtMinutes;
const DURATIONS = Array.from({ length: 12 }, (_, i) => (i + 1) * 30); // 30 min … 6 hrs

/** Price per player for each session length (30 min ₹60, 1 hr ₹100, 2 hrs ₹160 …). */
function DurationPrices({ value = [], onChange, base }) {
  const add = () => {
    const used = value.map((r) => Number(r.minutes));
    const next = [60, 30, 120, 90, 180, ...DURATIONS].find((m) => !used.includes(m));
    if (next) onChange([...value, { minutes: next, price: next === 60 && base ? base : "" }].sort((a, b) => a.minutes - b.minutes));
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      {value.map((r, i) => (
        <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="row">
          <Select className="select" style={{ width: 150 }} value={r.minutes} aria-label="Session length"
            onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, minutes: Number(e.target.value) } : x)))}>
            {DURATIONS.map((m) => <option key={m} value={m} disabled={m !== Number(r.minutes) && value.some((x) => Number(x.minutes) === m)}>{durLabel(m)}</option>)}
          </Select>
          <div className="input-wrap" style={{ flex: 1 }}><span style={{ position: "absolute", left: 14, top: 12, color: "var(--muted)" }}>₹</span><input className="input" style={{ paddingLeft: 30 }} type="number" min="0" step="1" placeholder="Price per player" aria-label={`Price for ${durLabel(r.minutes)}`} value={r.price} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} /></div>
          <button type="button" className="btn icon ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove price"><X size={16} /></button>
        </motion.div>
      ))}
      {value.length < DURATIONS.length && <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={add}><Plus size={14} /> Add a price</button>}
      {value.length > 0 && <p className="hint" style={{ margin: 0 }}>Lengths you don't list are priced by combining these (3 hrs = 2 hrs + 1 hr), or at the default rate per hour.</p>}
    </div>
  );
}

function Widget({ f, form, set, onPicked, disabled }) {
  const v = form[f.key];
  switch (f.type) {
    case "textarea": return <textarea className="textarea" value={v ?? ""} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
    case "number": case "money": return <input className="input" type="number" min={f.min ?? 0} step={f.type === "money" ? "1" : "1"} value={v ?? ""} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
    case "select": return <Select className="select" value={v ?? ""} disabled={disabled} onChange={(e) => set(f.key, e.target.value)}>{f.options.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</Select>;
    case "categories": return <CategoryPick value={v} onChange={(x) => { set(f.key, x); onPicked?.(); }} />;
    case "games": return <MultiPick value={v || []} onChange={(x) => set(f.key, x)} source="games" />;
    case "days": return <DaysPick value={v || []} onChange={(x) => set(f.key, x)} />;
    case "tags": return <TagsInput value={v || []} onChange={(x) => set(f.key, x)} placeholder={f.placeholder} />;
    case "durationPrices": return <DurationPrices value={v || []} onChange={(x) => set(f.key, x)} base={form.default_rate} />;
    case "time": return <input className="input" type="time" value={(v || "").slice(0, 5)} onChange={(e) => set(f.key, e.target.value)} />;
    case "date": return <input className="input" type="date" value={v || ""} onChange={(e) => set(f.key, e.target.value)} />;
    case "check": return <label className="check"><input type="checkbox" checked={!!v} onChange={(e) => set(f.key, e.target.checked)} /> {f.checkLabel}</label>;
    default: return <input className="input" value={v ?? ""} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
  }
}

function toFormData(form, fields, image, removeImage) {
  const fd = new FormData();
  for (const f of fields) {
    if (f.type === "image") continue;
    let v = form[f.key];
    if (Array.isArray(v)) v = JSON.stringify(v);
    else if (typeof v === "boolean") v = v ? "true" : "false";
    else if (v === null || v === undefined) v = "";
    fd.append(f.key, v);
  }
  if (image) fd.append("image", image);
  if (removeImage) fd.append("remove_image", "true");
  return fd;
}

/* ───────────────────────── generic CRUD page ───────────────────────── */
export function CrudPage({ cfg }) {
  const confirm = useConfirm();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState({});
  const [image, setImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const toast = useToast();
  useSeo({ title: cfg.title, noindex: true });
  const load = useCallback(() => api.get(cfg.endpoint, { params: { q } }).then((r) => setRows(r.data)).catch(() => setRows([])), [cfg.endpoint, q]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const open = (row) => {
    setErrors({}); setImage(null); setRemoveImage(false); setStep(0); setReached(row ? 99 : 0);
    setForm(row ? cfg.fromRow(row) : { ...cfg.defaults });
    setEdit(row || "new");
  };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    if (steps) { // check every step's required fields, and open the first step with a gap
      const gap = steps.findIndex((st) => missing(st.fields).length);
      if (gap >= 0) { flagMissing(steps[gap].fields); setStep(gap); return; }
    }
    setBusy(true); setErrors({});
    try {
      const fd = toFormData(form, cfg.fields, image, removeImage);
      if (edit === "new") await api.post(cfg.endpoint, fd); else await api.patch(`${cfg.endpoint}/${edit.id}`, fd);
      toast.ok(`${cfg.noun} saved`); setEdit(null); load();
    } catch (ex) {
      const fe = Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setErrors(fe);
      if (steps) { const at = steps.findIndex((st) => st.fields.some((f) => fe[f.key])); if (at >= 0) setStep(at); }
      toast.error(ex.message);
    } finally { setBusy(false); }
  };
  const toggle = async (row) => { try { await api.post(`${cfg.endpoint}/${row.id}/toggle`); load(); } catch (ex) { toast.error(ex.message); } };
  const remove = async (row) => {
    if (!(await confirm({ title: `Delete “${clean(row.title || row.name)}”?`, message: "This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    try { await api.delete(`${cfg.endpoint}/${row.id}`); toast.ok("Deleted"); load(); } catch (ex) { toast.error(ex.message); }
  };
  const visible = cfg.fields.filter((f) => !f.show || f.show(form));
  // Optional one-question-at-a-time form (cfg.steps): same fields, grouped into short steps.
  const steps = cfg.steps?.map((st) => ({ ...st, fields: st.keys.map((k) => visible.find((f) => f.key === k)).filter(Boolean) }));
  const missing = (fields) => fields.filter((f) => f.required && (form[f.key] === "" || form[f.key] === null || form[f.key] === undefined));
  const flagMissing = (fields) => setErrors(Object.fromEntries(missing(fields).map((f) => [f.key, f.type === "categories" ? "Pick a category to continue." : `Add the ${f.label.toLowerCase()} to continue.`])));
  const goTo = (i) => { setStep(i); setReached((r) => Math.max(r, i)); };
  const next = () => {
    if (missing(steps[step].fields).length) { flagMissing(steps[step].fields); return; }
    setErrors({}); goTo(step + 1);
  };
  const last = steps ? step === steps.length - 1 : true;
  const renderField = (f, autoNext) => f.type === "image" ? (
    <div key={f.key} className="full"><ImagePicker value={edit !== "new" && edit?.image_url && !removeImage ? edit.image_url : null} onChange={(file, removed) => { setImage(file); setRemoveImage(!!removed); }} /></div>
  ) : (
    <Field key={f.key} label={f.label} info={f.info} required={f.required} error={errors[f.key]} hint={f.lockedHint?.(edit) || f.hint} className={f.full ? "full" : ""}>
      <Widget f={f} form={form} set={set} onPicked={autoNext} disabled={!!f.lockedHint?.(edit)} />
    </Field>
  );
  return (
    <div className="stack" style={{ gap: 14 }}>
      {cfg.intro && <p className="muted" style={{ maxWidth: 720 }}>{cfg.intro}</p>}
      <div className="row wrap between" style={{ gap: 10 }}>
        <div className="input-wrap" style={{ flex: "1 1 240px", maxWidth: 420 }}><Search size={17} /><input className="input" placeholder={`Search ${cfg.title.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn primary" onClick={() => open(null)}><Plus size={16} /> Add {cfg.noun.toLowerCase()}</button>
      </div>
      {!rows ? <SkeletonTable rows={5} cols={3} /> : !rows.length ? <Empty icon={cfg.emptyIcon || "PackagePlus"} title={`No ${cfg.title.toLowerCase()} yet`} action={<button className="btn primary" onClick={() => open(null)}><Plus size={16} /> Add the first one</button>} /> : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 290px), 1fr))", gap: 14 }}>
          {rows.map((r, i) => {
            const active = r.status ? r.status === "active" : r.is_active;
            return (
              <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }} className="card" style={{ padding: 10, opacity: active ? 1 : 0.65, display: "flex", flexDirection: "column" }}>
                {cfg.hasImage && <ItemArt item={r} ratio="16/9" radius={14} icon={cfg.icon} />}
                <div style={{ padding: "10px 4px 2px", flex: 1 }}>
                  <div className="row between" style={{ alignItems: "flex-start" }}>
                    <b style={{ fontSize: 16 }}>{clean(r.title || r.name)}</b>
                    <StatusPill status={r.status || (r.is_active ? "active" : "suspended")} label={r.status ? undefined : r.is_active ? "Active" : "Paused"} />
                  </div>
                  <div className="hint" style={{ marginTop: 4 }}>{cfg.summary(r)}</div>
                  {cfg.badges && <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>{cfg.badges(r)}</div>}
                  {(r.updated_by_name || r.created_by_name) && <div className="audit-line">{r.updated_at && r.updated_by_name ? `Updated by ${r.updated_by_name} · ${fmtDateTime(r.updated_at)}` : `Added by ${r.created_by_name} · ${fmtDateTime(r.created_at)}`}</div>}
                </div>
                <div className="row" style={{ gap: 6, padding: "8px 4px 2px" }}>
                  <button className="btn sm" onClick={() => open(r)}><Pencil size={14} /> Edit</button>
                  {cfg.switchLabels ? (
                    <button type="button" role="switch" aria-checked={active} className={`switch sm ${active ? "" : "on"}`} onClick={() => toggle(r)}
                      title={active ? "Switch off for maintenance" : "Put back in service"}>
                      <span className="switch-knob" /><span className="switch-label">{active ? cfg.switchLabels[0] : cfg.switchLabels[1]}</span>
                    </button>
                  ) : <button className="btn sm ghost" onClick={() => toggle(r)}>{active ? <><Ban size={14} /> {cfg.suspendLabel || "Suspend"}</> : <><CheckCircle2 size={14} /> Activate</>}</button>}
                  <div className="spacer" />
                  {cfg.canDelete && !cfg.canDelete(r)
                    ? <span className="pill" title="Fixed place on the live café floor: rename it or switch it to Maintenance instead"><Lock size={12} /> Fixed</span>
                    : <button className="btn icon sm danger" onClick={() => remove(r)} aria-label={`Delete ${clean(r.title || r.name)}`}><Trash2 size={14} /></button>}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit === "new" ? `Add ${cfg.noun.toLowerCase()}` : `Edit ${cfg.noun.toLowerCase()}`} subtitle={cfg.formHint}
        footer={steps ? (
          <>
            {step > 0 ? <button className="btn ghost" style={{ marginRight: "auto" }} onClick={() => goTo(step - 1)}><ArrowLeft size={16} /> Back</button>
              : <button className="btn ghost" style={{ marginRight: "auto" }} onClick={() => setEdit(null)}>Cancel</button>}
            {!last && <button className={`btn ${edit === "new" ? "primary" : ""}`} onClick={next}>Next <ArrowRight size={16} /></button>}
            {(last || edit !== "new") && <Button className="primary" loading={busy} onClick={save}>Save {cfg.noun.toLowerCase()}</Button>}
          </>
        ) : <><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><Button className="primary" loading={busy} onClick={save}>Save {cfg.noun.toLowerCase()}</Button></>}>
        {steps ? (
          <div className="wiz">
            <ol className="wiz-steps" aria-label="Form steps">
              {steps.map((st, i) => (
                <li key={st.label} className={i === step ? "on" : i <= reached && !missing(st.fields).length ? "done" : ""}>
                  <button type="button" disabled={i === step || i > reached} onClick={() => goTo(i)} aria-current={i === step ? "step" : undefined}>
                    <span className="wiz-dot">{i !== step && i <= reached && !missing(st.fields).length ? <CheckCircle2 size={12} /> : i + 1}</span>
                    <span className="wiz-step-label">{st.label}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="wiz-head">
              <span className="hint">Step {step + 1} of {steps.length}</span>
              <h4>{steps[step].title}</h4>
              {steps[step].hint && <p className="wiz-picked" style={{ whiteSpace: "normal" }}>{steps[step].hint}</p>}
            </div>
            <motion.form key={step} onSubmit={(e) => { e.preventDefault(); if (last) save(e); else next(); }} className="form-grid wiz-body"
              initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
              {steps[step].fields.map((f) => renderField(f, edit === "new" && f.type === "categories" ? () => { setErrors({}); goTo(step + 1); } : undefined))}
              <button type="submit" hidden />
            </motion.form>
          </div>
        ) : (
          <form onSubmit={save} className="form-grid">
            {visible.map((f) => renderField(f))}
            <button type="submit" hidden />
          </form>
        )}
      </Modal>
    </div>
  );
}

const pick = (row, keys) => Object.fromEntries(keys.map((k) => [k, row[k] ?? ""]));

const MENU_CATS = [["burgers", "Burgers"], ["loaded", "Loaded fries & nachos"], ["fries", "Fries & sides"], ["snacks", "Snacks & bites"], ["sandwiches", "Sandwiches & wraps"], ["mojitos", "Mojitos & mocktails"], ["iced_tea", "Iced tea & coolers"], ["shakes", "Shakes"], ["coffee", "Coffee & hot drinks"], ["soft_drinks", "Soft drinks & water"], ["desserts", "Desserts"]];

export const CRUD = {
  menu: {
    title: "Food & drinks", noun: "Menu item", endpoint: "/admin/menu", hasImage: true, icon: "utensils-crossed", emptyIcon: "UtensilsCrossed", suspendLabel: "Hide",
    intro: "Everything players can order while they play. Hidden items stay saved but disappear from the website — handy when something is out of stock.",
    defaults: { name: "", category: "burgers", description: "", price: "", original_price: "", is_veg: true, spicy: false, popular: false, sort_order: 0 },
    fromRow: (r) => pick(r, ["name", "category", "description", "price", "original_price", "is_veg", "spicy", "popular", "sort_order"]),
    summary: (r) => `${r.category_label} · ${inr(r.price)}${r.original_price ? ` (was ${inr(r.original_price)})` : ""} · ${r.is_veg ? "Veg" : "Non-veg"}${r.popular ? " · Popular" : ""}`,
    fields: [
      { key: "image", type: "image" },
      { key: "name", label: "Item name", required: true, placeholder: "e.g. Loaded Cheese Fries" },
      { key: "price", label: "Selling price (₹)", type: "money", required: true },
      { key: "original_price", label: "Original price (₹)", type: "money", info: "Optional. Fill this to show a discount — it appears struck through next to the selling price." },
      { key: "category", label: "Category", type: "select", options: MENU_CATS, full: true },
      { key: "description", label: "Short description", full: true, placeholder: "Crispy fries, cheese sauce, jalapeños" },
      { key: "is_veg", label: "Food type", type: "check", checkLabel: "Vegetarian" },
      { key: "spicy", label: "Taste", type: "check", checkLabel: "Spicy" },
      { key: "popular", label: "Highlight", type: "check", checkLabel: "Show as Popular" },
      { key: "sort_order", label: "Order in list", type: "number", info: "Lower numbers show first within a category." },
    ],
  },
  games: {
    title: "Games", noun: "Game", endpoint: "/admin/games", hasImage: true, emptyIcon: "Gamepad2",
    intro: "Each game has a default price per player per hour. Add hourly rates to make some hours cheaper (e.g. mornings). Pick the screens that run each game on the Screens page.",
    defaults: { title: "", category: "", description: "", default_rate: "", loyalty_points: 0, min_players: 1, max_players: 4, featured: false, duration_prices: [] },
    fromRow: (r) => ({ ...pick(r, ["title", "category", "description", "default_rate", "loyalty_points", "min_players", "max_players", "featured"]), duration_prices: (r.duration_prices || []).map((p) => ({ minutes: p.minutes, price: Number(p.price) })) }),
    summary: (r) => `${r.category_name} · ${r.duration_prices?.length ? r.duration_prices.map((p) => `${durLabel(p.minutes)} ${inr(p.price)}`).join(" · ") : `${inr(r.default_rate)}/hr`} per player · up to ${r.max_players} · ${r.screens_count} screen${r.screens_count === 1 ? "" : "s"}`,
    fields: [
      { key: "image", type: "image" },
      { key: "title", label: "Game title", required: true, placeholder: "e.g. PS5 · EA FC 26" },
      { key: "default_rate", label: "Default rate per hour (₹)", type: "money", required: true, info: "Price per player for one hour. Used for any length not covered by the prices by length below." },
      { key: "loyalty_points", label: "Loyalty points per hour", type: "number", info: "Points a registered player earns for each hour played. They're added automatically once the approved booking is completed. 0 = none." },
      { key: "category", label: "Category", type: "categories", required: true, full: true, info: "Categories are fixed. Pick the closest one." },
      { key: "description", label: "Description", type: "textarea", full: true, placeholder: "What makes this setup fun?" },
      { key: "min_players", label: "Min players", type: "number" },
      { key: "max_players", label: "Players at once", type: "number", info: "How many can play at the same time. Groups of up to 10 can still book — the others take turns." },
      { key: "duration_prices", label: "Prices by length", type: "durationPrices", full: true, info: "Set a price per player for each session length, e.g. 30 min ₹60, 1 hr ₹100, 2 hrs ₹160. Players see these lengths when booking. Use Happy hours for time-of-day discounts." },
      { key: "featured", label: "Highlight", type: "check", checkLabel: "Show as “Hot” on the website", full: true },
    ],
    steps: [
      { label: "Category", title: "Which category is it?", hint: "Tap one to continue.", keys: ["category"] },
      { label: "Details", title: "Name and photo", keys: ["title", "image", "description"] },
      { label: "Players", title: "Players and points", keys: ["min_players", "max_players", "loyalty_points"] },
      { label: "Price", title: "Price by length", hint: "Add a price for each session length you offer. Prices are per player.", keys: ["default_rate", "duration_prices", "featured"] },
    ],
  },
  screens: {
    title: "Screens & spaces", noun: "Screen", endpoint: "/admin/screens", hasImage: true, icon: "monitor", switchLabels: ["In service", "Maintenance"],
    intro: "A screen is a bookable station (TV, sim rig, pool table, theatre). PS5 Station 1–3, the theatre and the Pool Table are fixed places on the live café floor: rename one here and the new name shows on the live floor and in Live café (they can't be deleted or change type). Their seats show there too, bookings on them update it automatically, and switching one to Maintenance freezes it on the live view with a maintenance badge. Add more screens any time.",
    defaults: { space_type: "gaming", name: "", description: "", capacity: 4, games: [], hourly_rate: 0, amenities: [], runs_simulator: false },
    fromRow: (r) => ({ ...pick(r, ["space_type", "name", "description", "capacity", "hourly_rate"]), games: r.games, amenities: r.amenities || [], runs_simulator: !!r.runs_simulator }),
    summary: (r) => r.space_type === "streaming"
      ? `Streaming space · ${r.capacity} seats · ${Number(r.hourly_rate) > 0 ? `${inr(r.hourly_rate)}/hr` : "set a price to show it on the website"}`
      : `${r.space_type === "table" ? "Table game · " : ""}${r.capacity} ${r.space_type === "table" ? "players" : "seats"} · ${r.game_titles.length ? r.game_titles.map(clean).join(", ") : "no games yet"}${r.runs_simulator ? " · also simulator games" : ""}`,
    canDelete: (r) => !r.live_code,
    badges: (r) => (r.live_code || r.runs_simulator) ? (
      <>
        {r.runs_simulator && <span className="pill" title="Simulator games can be booked on this screen; it runs as a simulator for that booking only"><Gauge size={12} /> Runs simulator</span>}
        {r.live_code && <span className="pill ice" title="Shown on the live café floor"><Radio size={12} /> Live café · {r.live_code}</span>}
        {r.live_code && r.status !== "active" && <span className="pill warn"><Snowflake size={12} /> Frozen on live view</span>}
      </>
    ) : null,
    fields: [
      { key: "space_type", label: "Type", type: "select", lockedHint: (row) => (row?.live_code ? "Fixed place on the live café floor — the type stays the same. You can rename it." : ""), options: [["gaming", "Gaming screen / station"], ["table", "Table game (pool / snooker)"], ["streaming", "Streaming space (private screening room)"]], full: true, info: "Streaming spaces are rented privately by the hour for the whole room — guests watch their own content. Table games work like gaming screens (pick the pool / snooker games it runs)." },
      { key: "name", label: "Name", required: true, placeholder: "e.g. Screen 1 or Match Lounge" },
      { key: "capacity", label: "Seats", type: "number", info: "Max people in one booking on this screen." },
      { key: "image", type: "image", show: (f) => f.space_type === "streaming" },
      { key: "hourly_rate", label: "Price per hour (₹)", type: "money", show: (f) => f.space_type === "streaming", info: "For the whole room, regardless of group size." },
      { key: "games", label: "Games on this screen", type: "games", full: true, show: (f) => f.space_type !== "streaming" },
      { key: "runs_simulator", label: "Simulator", type: "check", checkLabel: "Can also run simulator games", full: true, show: (f) => f.space_type === "gaming",
        info: "Simulator games can then be booked on this screen whenever it's free (after the dedicated sim rig is full). It runs as a simulator just for that booking and shows as Simulator on the live floor; the rest of the time it books normal games." },
      { key: "description", label: "Description", type: "textarea", full: true, placeholder: "65\" 1080P, recliners, Dolby Atmos…" },
      { key: "amenities", label: "Amenities", type: "tags", full: true, show: (f) => f.space_type === "streaming", placeholder: "e.g. Full HD projector — press Enter" },
    ],
  },
  events: {
    title: "Events", noun: "Event", endpoint: "/admin/events", hasImage: true, icon: "trophy", emptyIcon: "Trophy",
    intro: "Events appear first on the home page with a countdown and seat meter. Bookings close automatically when seats run out.",
    defaults: { title: "", tagline: "", description: "", date: "", end_date: "", start_time: "16:00", end_time: "20:00", price: "", capacity: 20, prize: "", games: [] },
    fromRow: (r) => ({ ...pick(r, ["title", "tagline", "description", "date", "end_date", "start_time", "end_time", "price", "capacity", "prize"]), games: r.games }),
    summary: (r) => `${fmtDate(r.date)} · ${fmtTime(r.start_time)} · ${inr(r.price)}/player · ${r.seats_left}/${r.capacity} seats left`,
    fields: [
      { key: "image", type: "image" },
      { key: "title", label: "Event name", required: true },
      { key: "tagline", label: "Tagline", placeholder: "1v1 knockout · ₹10,000 prize pool" },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "end_date", label: "Ends on (multi-day)", type: "date", info: "Leave empty for a one-day event." },
      { key: "start_time", label: "Starts", type: "time", required: true },
      { key: "end_time", label: "Ends", type: "time", required: true },
      { key: "price", label: "Entry per player (₹)", type: "money", required: true },
      { key: "capacity", label: "Total seats", type: "number" },
      { key: "prize", label: "Prize", placeholder: "Trophy + ₹5,000" },
      { key: "games", label: "Games played", type: "games", full: true },
      { key: "description", label: "Details & rules", type: "textarea", full: true },
    ],
  },
  combos: {
    title: "Combo packs", noun: "Combo", endpoint: "/admin/combos", hasImage: true, icon: "package",
    intro: "A combo is a fixed-price bundle: a set number of hours for a group, plus perks. It's booked with the same date & time flow.",
    defaults: { title: "", description: "", price: "", original_price: "", duration_hours: 2, loyalty_points: 0, max_players: 4, games: [], perks: [] },
    fromRow: (r) => ({ ...pick(r, ["title", "description", "price", "original_price", "duration_hours", "loyalty_points", "max_players"]), games: r.games, perks: r.perks || [] }),
    summary: (r) => `${inr(r.price)}${r.original_price ? ` (was ${inr(r.original_price)})` : ""} · ${r.duration_hours}h · up to ${r.max_players}`,
    fields: [
      { key: "image", type: "image" },
      { key: "title", label: "Pack name", required: true },
      { key: "price", label: "Pack price (₹)", type: "money", required: true },
      { key: "original_price", label: "Was (₹)", type: "money", info: "Optional. Shows a strike-through price and the % saved." },
      { key: "duration_hours", label: "Hours included", type: "number" },
      { key: "loyalty_points", label: "Loyalty points per booking", type: "number", info: "Points a registered player earns when this pack is booked and approved." },
      { key: "max_players", label: "Max players", type: "number" },
      { key: "games", label: "Games included", type: "games", full: true, info: "Used to pick a free screen for the booking." },
      { key: "perks", label: "Perks", type: "tags", full: true, placeholder: "e.g. Popcorn & 4 drinks — press Enter" },
      { key: "description", label: "Description", type: "textarea", full: true },
    ],
  },
  happyHours: {
    title: "Happy hours", noun: "Happy hour", endpoint: "/admin/happy-hours", suspendLabel: "Pause",
    intro: "Happy hours discount game bookings automatically for every hour that starts inside the window. If two overlap, the bigger discount wins.",
    defaults: { title: "", description: "", days: [], start_time: "10:00", end_time: "13:00", discount_percent: 20, games: [] },
    fromRow: (r) => ({ ...pick(r, ["title", "description", "start_time", "end_time", "discount_percent"]), days: r.days, games: r.games }),
    summary: (r) => `-${r.discount_percent}% · ${fmtTime(r.start_time)}–${fmtTime(r.end_time)} · ${r.days.length ? r.days.map((d) => DAYS[d]).join(", ") : "every day"}${r.live_now ? " · LIVE" : ""}`,
    fields: [
      { key: "title", label: "Name", required: true, placeholder: "Morning Warm-up" },
      { key: "discount_percent", label: "Discount %", type: "number", required: true },
      { key: "start_time", label: "From", type: "time", required: true },
      { key: "end_time", label: "To", type: "time", required: true },
      { key: "days", label: "Days", type: "days", full: true },
      { key: "games", label: "Only on these games", type: "games", full: true, info: "Leave empty to apply to every game." },
      { key: "description", label: "Short description", full: true },
    ],
  },
};

/* ───────────────────────── customers & staff ───────────────────────── */
/** `canManage(u)` false hides Update / Suspend / Delete for that row; `moreActions(u)` adds buttons before them. */
function PeopleTable({ rows, onView, onEdit, onToggle, onDelete, onUnlock, extra, canManage = () => true, moreActions, iconOnlyActions = false }) {
  return (
    <div className="table-wrap">
      <table className="t people-t">
        <thead><tr><th>Person</th><th className="hide-sm">Mobile</th><th className="hide-sm">Joined</th>{extra?.head}<th>Status</th><th className="t-actions">Actions</th></tr></thead>
        <tbody>
          {rows.map((u) => {
            const locked = u.hard_locked || (u.locked_until && new Date(u.locked_until) > new Date());
            return (
              <tr key={u.id} className="click" onClick={() => onView(u)}>
                <td><div className="row"><Avatar user={u} size={36} /><div style={{ minWidth: 0 }}><b>{u.full_name}</b><div className="hint">{u.email || "No email"}</div></div></div></td>
                <td className="hide-sm">{u.phone || "—"}</td>
                <td className="hide-sm">{fmtDate(u.created_at, { day: "numeric", month: "short", year: "numeric" })}</td>
                {extra?.cell(u)}
                <td>
                  <div className="row wrap" style={{ gap: 4 }}>
                    <StatusPill status={u.status} />
                    {u.hard_locked && <span className="pill danger"><Lock size={11} /> Locked</span>}
                    {!u.hard_locked && locked && <span className="pill warn"><Lock size={11} /> Timeout</span>}
                  </div>
                </td>
                <td className="t-actions" onClick={(e) => e.stopPropagation()}>
                  <div className="act-group">
                    {locked && <button className={`btn sm${iconOnlyActions ? " icon" : ""}`} title="Unlock sign-in" aria-label={`Unlock sign-in for ${u.full_name}`} onClick={() => onUnlock(u)}><Unlock size={14} />{!iconOnlyActions && <span className="hide-sm">Unlock</span>}</button>}
                    {moreActions?.(u)}
                    {canManage(u) && <>
                      <button className={`btn sm${iconOnlyActions ? " icon" : ""}`} title="Update" aria-label={`Update ${u.full_name}`} onClick={() => onEdit(u)}><Pencil size={14} />{!iconOnlyActions && <span className="hide-sm">Update</span>}</button>
                      <button className={`btn sm ${u.status === "active" ? "" : "primary"}${iconOnlyActions ? " icon" : ""}`} title={u.status === "active" ? "Suspend" : "Activate"} aria-label={`${u.status === "active" ? "Suspend" : "Activate"} ${u.full_name}`} onClick={() => onToggle(u)}>{u.status === "active" ? <Ban size={14} /> : <CheckCircle2 size={14} />}{!iconOnlyActions && <span className="hide-sm">{u.status === "active" ? "Suspend" : "Activate"}</span>}</button>
                      <button className={`btn sm danger${iconOnlyActions ? " icon" : ""}`} title="Delete" aria-label={`Delete ${u.full_name}`} onClick={() => onDelete(u)}><Trash2 size={14} />{!iconOnlyActions && <span className="hide-sm">Delete</span>}</button>
                    </>}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function usePeople(endpoint, params) {
  const [rows, setRows] = useState(null);
  const load = useCallback(() => api.get(endpoint, { params }).then((r) => setRows(r.data.results || r.data)).catch(() => setRows([])), [endpoint, JSON.stringify(params)]); // eslint-disable-line
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  return [rows, load];
}

/** One-time card for a temporary password that couldn't be emailed. */
function TempPasswordCard({ info, onClose }) {
  const toast = useToast();
  if (!info) return null;
  const copy = () => navigator.clipboard?.writeText(info.password).then(() => toast.ok("Copied")).catch(() => {});
  return (
    <Modal open onClose={onClose} title="Temporary password" subtitle={info.name} icon={<KeyRound size={18} />}
      footer={<><button className="btn" onClick={copy}>Copy</button><button className="btn primary" onClick={onClose}>Done</button></>}>
      <p className="muted">{info.name} has no email address, so share this password with them yourself (in person or on WhatsApp). It is shown only once — they can change it from their profile after signing in.</p>
      <div className="temp-pw">{info.password}</div>
    </Modal>
  );
}

function usePeopleActions(base, load, label) {
  const toast = useToast();
  const confirm = useConfirm();
  const [temp, setTemp] = useState(null);
  const act = async (u, op) => {
    try { await api.post(`${base}/${u.id}/${op}`); toast.ok(op === "unlock" ? "Sign-in unlocked" : op === "toggle" ? (u.status === "active" ? `${u.full_name} suspended` : `${u.full_name} activated`) : "Updated"); load(); }
    catch (e) { toast.error(e.message); }
  };
  const remove = async (u) => {
    if (!(await confirm({ title: `Delete ${u.full_name}'s ${label} account?`, message: `This can't be undone.${label === "customer" ? " Their bookings stay as guest bookings." : ""}`, confirmLabel: "Delete account", danger: true }))) return false;
    try { await api.delete(`${base}/${u.id}`); toast.ok("Account deleted"); load(); return true; } catch (e) { toast.error(e.message); return false; }
  };
  const resetPassword = async (u) => {
    if (!(await confirm({ title: "Reset password?", message: `Send ${u.full_name} a new temporary password? Their current password stops working.`, confirmLabel: "Send new password" }))) return;
    try {
      const r = await api.post(`${base}/${u.id}/reset-password`);
      if (r.data.temp_password) setTemp({ name: u.full_name, password: r.data.temp_password });
      else toast.ok(`New temporary password emailed to ${u.email}`);
      load();
    } catch (e) { toast.error(e.message); }
  };
  const created = (data, name) => {
    if (data.temp_password) setTemp({ name, password: data.temp_password });
    else toast.ok(`Account created — sign-in details emailed to ${data.email}`);
  };
  return { act, remove, resetPassword, created, temp, clearTemp: () => setTemp(null) };
}

export function AdminCustomers() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [rows, load] = usePeople("/admin/customers", { q, status });
  const [edit, setEdit] = useState(null);
  const [view, setView] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const people = usePeopleActions("/admin/customers", load, "customer");
  const [exporting, setExporting] = useState(false);
  useSeo({ title: "Customers", noindex: true });
  // One CSV: every registered player plus guests without an account (WhatsApp requests, guest bookings, players, Google sign-ins).
  const exportCsv = async () => {
    setExporting(true);
    try {
      const name = await download("/admin/customers/export", "dqd-contacts.csv");
      toast.ok(`Downloaded ${name}`);
    } catch (e) { toast.error(e.message || "Couldn't build the file. Try again."); } finally { setExporting(false); }
  };
  const open = (u) => { setForm(u ? { first_name: u.first_name, last_name: u.last_name, email: u.email || "", phone: u.phone || "", gender: u.gender || "", dob: u.dob || "" } : { first_name: "", last_name: "", email: "", phone: "", dob: "" }); setEdit(u || "new"); };
  const save = async () => {
    setBusy(true);
    try {
      if (edit === "new") {
        const r = await api.post("/admin/customers", { ...form, dob: form.dob || null });
        people.created(r.data, r.data.full_name);
      } else {
        await api.patch(`/admin/customers/${edit.id}`, { ...form, dob: form.dob || null });
        toast.ok("Customer updated");
      }
      setEdit(null); load();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const f = (k) => ({ value: form[k] ?? "", onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="toolbar">
        <div className="input-wrap toolbar-search"><Search size={17} /><input className="input" placeholder="Search name, email, mobile" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Segmented value={status} onChange={setStatus} options={[{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }]} layoutId="custst" />
        <div className="row wrap toolbar-end" style={{ gap: 8 }}>
          <Button loading={exporting} onClick={exportCsv} title="Every registered player and every guest contact, one row per person"><Download size={16} /> Download CSV</Button>
          <button className="btn primary" onClick={() => open(null)}><Plus size={16} /> Add customer</button>
        </div>
      </div>
      {!rows ? <SkeletonTable rows={6} cols={5} /> : !rows.length ? <Empty icon="Users" title="No customers found" /> : (
        <PeopleTable rows={rows} onView={(u) => setView(u.id)} onEdit={open} onToggle={(u) => people.act(u, "toggle")} onUnlock={(u) => people.act(u, "unlock")} onDelete={people.remove}
          extra={{ head: <><th className="hide-sm">Bookings</th><th className="hide-sm">Points</th></>, cell: (u) => <><td className="hide-sm">{u.bookings_count}</td><td className="hide-sm mono">{u.loyalty_points}</td></> }} />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add customer" : `Update ${edit?.full_name}`}
        subtitle={edit === "new" ? "A temporary password is created automatically — emailed if you add an email, otherwise shown to you once." : "Changes apply immediately."}
        footer={<>{edit !== "new" && <button className="btn" style={{ marginRight: "auto" }} onClick={() => people.resetPassword(edit)}><KeyRound size={15} /> Reset password</button>}<button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><Button className="primary" loading={busy} onClick={save}>{edit === "new" ? "Add customer" : "Save changes"}</Button></>}>
        <div className="form-grid">
          <Field label="First name" required><input className="input" autoFocus {...f("first_name")} /></Field>
          <Field label="Last name"><input className="input" {...f("last_name")} /></Field>
          <Field label="Mobile" info="Mobile or email is required — either can be used to sign in."><input className="input" inputMode="tel" {...f("phone")} /></Field>
          <Field label="Email" hint={edit === "new" ? "We'll email their temporary password here." : ""}><input className="input" type="email" {...f("email")} /></Field>
          {edit !== "new" && (
            <Field label="Gender"><Select className="select" {...f("gender")}><option value="">Not set</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option><option value="prefer_not">Prefer not to say</option></Select></Field>
          )}
          <Field label="Date of birth" info="Optional — unlocks their birthday treat."><input className="input" type="date" max={new Date().toISOString().slice(0, 10)} {...f("dob")} /></Field>
        </div>
      </Modal>
      <PersonDetail id={view} onClose={() => setView(null)} />
      <TempPasswordCard info={people.temp} onClose={people.clearTemp} />
    </div>
  );
}

export function AdminStaff() {
  const confirm = useConfirm();
  const [rows, load] = usePeople("/admin/staff", {});
  const [perms, setPerms] = useState([]);
  const [edit, setEdit] = useState(null);
  const [view, setView] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { user } = useAuth();
  const people = usePeopleActions("/admin/staff", load, "staff");
  useSeo({ title: "Staff & permissions", noindex: true });
  useEffect(() => { api.get("/admin/permissions").then((r) => setPerms(r.data)).catch(() => {}); }, []);
  const open = (u) => { setForm(u ? { first_name: u.first_name, last_name: u.last_name, email: u.email, phone: u.phone || "", dob: u.dob || "", permissions: u.permissions || [] } : { first_name: "", last_name: "", email: "", phone: "", dob: "", permissions: ["dashboard", "bookings", "scanner", "live"] }); setEdit(u || "new"); };
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...form, dob: form.dob || null };
      if (edit === "new") { const r = await api.post("/admin/staff", body); people.created(r.data, r.data.full_name); }
      else { await api.patch(`/admin/staff/${edit.id}`, body); toast.ok("Staff updated"); }
      setEdit(null); load();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  // Sections staff can be given (super-admin-only ones are listed too, locked, so the list mirrors the sidebar).
  const grantable = useMemo(() => perms.filter((p) => !p.locked), [perms]);
  const groups = useMemo(() => perms.reduce((acc, p) => { const g = p.group || "Other"; (acc[g] ||= []).push(p); return acc; }, {}), [perms]);
  const allOn = useMemo(() => grantable.length && grantable.every((p) => form.permissions?.includes(p.key)), [grantable, form.permissions]);
  const toggle = (key, on) => setForm({ ...form, permissions: on ? [...new Set([...(form.permissions || []), key])] : (form.permissions || []).filter((x) => x !== key) });
  const toggleGroup = (items, on) => {
    const keys = items.filter((p) => !p.locked).map((p) => p.key);
    setForm({ ...form, permissions: on ? [...new Set([...(form.permissions || []), ...keys])] : (form.permissions || []).filter((x) => !keys.includes(x)) });
  };
  // Super admins first, then staff; newest first inside each group (server order).
  const sorted = useMemo(() => rows && [...rows].sort((a, b) => (b.role === "super_admin") - (a.role === "super_admin")), [rows]);
  const [roleBusy, setRoleBusy] = useState(null);
  const setRole = async (u, role) => {
    const promote = role === "super_admin";
    const ok = await confirm(promote
      ? { title: `Make ${u.full_name} a super admin?`, message: "They get every section, including Staff & permissions and Firewall, and can promote or demote other super admins.", confirmLabel: "Make super admin" }
      : { title: `Make ${u.full_name} staff again?`, message: "They go back to the sections ticked for them before and lose super admin access.", confirmLabel: "Make staff", danger: true });
    if (!ok) return;
    setRoleBusy(u.id);
    try {
      await api.post(`/admin/staff/${u.id}/role`, { role });
      toast.ok(promote ? `${u.full_name} is now a super admin` : `${u.full_name} is now staff`);
      load();
    } catch (e) { toast.error(e.message); } finally { setRoleBusy(null); }
  };
  if (user?.role !== "super_admin") return <Empty icon="ShieldX" title="Super admin only" />;
  const f = (k) => ({ value: form[k] ?? "", onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const isMe = (u) => u.id === user?.id;
  const isSuper = (u) => u.role === "super_admin";
  const roleButton = (u) => {
    const promote = !isSuper(u);
    const text = promote ? "Promote" : "Make staff";
    const tip = promote ? (u.status === "active" ? "Make super admin" : "Activate them first to make them a super admin") : "Remove super admin access";
    return (
      <Button className="sm icon ghost" title={tip} aria-label={`${text}: ${u.full_name}`} disabled={(promote && u.status !== "active") || roleBusy === u.id}
        loading={roleBusy === u.id} onClick={(e) => { e.stopPropagation(); setRole(u, promote ? "super_admin" : "admin"); }}>
        {roleBusy !== u.id && (promote ? <ShieldPlus size={14} /> : <ShieldMinus size={14} />)}
      </Button>
    );
  };
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="toolbar">
        <p className="muted" style={{ maxWidth: 640, flex: 1 }}>Staff sign in on the same page and only see the sections you allow. New staff get a temporary password by email; admins confirm sign-in with a one-time code. Use Promote to make someone a super admin with full access, and Make staff to take it back.</p>
        <button className="btn primary toolbar-end" onClick={() => open(null)}><Plus size={16} /> Add staff</button>
      </div>
      {!sorted ? <SkeletonTable rows={4} cols={4} /> : !sorted.length ? <Empty icon="UserPlus" title="No staff yet">Add your front-desk team and pick what each person can manage.</Empty> : (
        <PeopleTable rows={sorted} onView={(u) => setView(u.id)} onEdit={open} onToggle={(u) => people.act(u, "toggle")} onUnlock={(u) => people.act(u, "unlock")} onDelete={people.remove}
          iconOnlyActions
          canManage={(u) => !isMe(u) && !isSuper(u)}
          moreActions={(u) => isMe(u)
            ? <span className="pill" title="Change your own details from My profile. Another super admin can change your role.">You</span>
            : roleButton(u)}
          extra={{ head: <th className="hide-sm">Access</th>, cell: (u) => (
            <td className="hide-sm">
              <div className="stack" style={{ gap: 6, alignItems: "flex-start" }}>
                {isSuper(u)
                  ? <span className="pill lime" title="Full access to every section"><Crown size={12} /> Super Admin</span>
                  : <span className="pill ice"><ShieldCheck size={12} /> {u.permissions.filter((k) => grantable.some((p) => p.key === k)).length} of {grantable.length || "…"}</span>}
              </div>
            </td>
          ) }} />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit === "new" ? "Add staff admin" : `Update ${edit?.full_name}`} subtitle={edit === "new" ? "They'll get an email with a temporary password." : "Changes apply on their next page load."}
        footer={<>{edit !== "new" && <button className="btn" style={{ marginRight: "auto" }} onClick={() => people.resetPassword(edit)}><KeyRound size={15} /> Reset password</button>}<button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><Button className="primary" loading={busy} onClick={save}>{edit === "new" ? "Add staff" : "Save changes"}</Button></>}>
        <div className="form-grid">
          <Field label="First name" required><input className="input" autoFocus {...f("first_name")} /></Field>
          <Field label="Last name"><input className="input" {...f("last_name")} /></Field>
          <Field label="Email (sign-in)" required hint={edit === "new" ? "Their temporary password is sent here." : ""}><input className="input" type="email" {...f("email")} /></Field>
          <Field label="Mobile"><input className="input" inputMode="tel" {...f("phone")} /></Field>
          <Field label="Date of birth" info="Used to send an automatic birthday wish" className="full"><input className="input" type="date" {...f("dob")} /></Field>
          <Field label="What can they access?" className="full" info="Same sections and names as the admin sidebar. Turn on only what this person needs.">
            <div className="stack" style={{ gap: 12 }}>
              <label className="check"><input type="checkbox" checked={!!allOn} onChange={(e) => setForm({ ...form, permissions: e.target.checked ? grantable.map((p) => p.key) : [] })} /> <b>Everything</b> <span className="hint">({grantable.length} sections)</span></label>
              {Object.entries(groups).map(([group, items]) => {
                const open = items.filter((p) => !p.locked);
                const on = open.length > 0 && open.every((p) => form.permissions?.includes(p.key));
                return (
                  <div key={group} className="stack" style={{ gap: 6 }}>
                    <label className="check side-group-label" style={{ margin: 0 }}>
                      {open.length > 0 && <input type="checkbox" checked={on} onChange={(e) => toggleGroup(items, e.target.checked)} aria-label={`All of ${group}`} />}
                      {group}
                    </label>
                    <div className="perm-grid">
                      {items.map((p) => (
                        <label key={p.key} className={`check perm-opt ${form.permissions?.includes(p.key) ? "on" : ""} ${p.locked ? "locked" : ""}`} title={p.hint}>
                          {p.locked ? <Lock size={16} aria-hidden /> : <input type="checkbox" checked={form.permissions?.includes(p.key) || false} onChange={(e) => toggle(p.key, e.target.checked)} />}
                          <span className="stack" style={{ gap: 2 }}>
                            <b style={{ fontWeight: 600 }}>{p.label}</b>
                            <small className="hint">{p.locked ? "Super admin only" : p.hint}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="hint" style={{ margin: 0 }}>My profile is always available.</p>
            </div>
          </Field>
        </div>
        {edit !== "new" && edit?.last_login && <p className="hint" style={{ marginTop: 12 }}>Last sign-in {fmtDateTime(edit.last_login)}</p>}
      </Modal>
      <PersonDetail id={view} onClose={() => setView(null)} />
      <TempPasswordCard info={people.temp} onClose={people.clearTemp} />
    </div>
  );
}
