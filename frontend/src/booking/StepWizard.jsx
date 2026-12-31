import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Gamepad2, LayoutGrid, Package, Search, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { ItemArt, LucideIcon } from "../components/ui";
import { clean, fmtDate, inr } from "../lib/format";

/**
 * One-question-at-a-time layout for the staff "New booking" modal: each step fits the modal without scrolling,
 * and choosing an option moves straight on to the next step. StaffBooking owns all booking state; this only
 * decides which step is showing and renders the pickers for type → category → item.
 *
 * steps: [{ key, label, render(), ready?, auto? }] for the steps after the item is chosen (customer, date, time, confirm).
 */

const KINDS = [
  { value: "game", label: "Games", icon: Gamepad2, noun: (n) => `${n} game${n === 1 ? "" : "s"}` },
  { value: "event", label: "Events", icon: Trophy, noun: (n) => `${n} upcoming` },
  { value: "combo", label: "Combo packs", icon: Package, noun: (n) => `${n} pack${n === 1 ? "" : "s"}` },
  { value: "space", label: "Theatre", icon: Clapperboard, noun: (n) => `${n} room${n === 1 ? "" : "s"}` },
];
const PICK = { game: ["Game", "Pick a game"], event: ["Event", "Pick an event"], combo: ["Pack", "Pick a combo pack"], space: ["Room", "Pick a room"] };
const ART = { event: "trophy", combo: "package", space: "clapperboard" };

const priceOf = (kind, it) => (kind === "event" ? fmtDate(it.date) : kind === "combo" ? inr(it.price) : kind === "space" ? `${inr(it.hourly_rate)}/hr` : `${inr(it.default_rate)}/player/hr`);

export default function StepWizard({ kind, setKind, item, onPick, catalog, steps, step, setStep, picked }) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");

  const groups = useMemo(() => {
    const games = catalog.game || [];
    const cats = catalog.categories || [];
    const known = cats.map((c) => ({ c, games: games.filter((g) => g.category === c.id) })).filter((x) => x.games.length);
    const rest = games.filter((g) => !cats.some((c) => c.id === g.category));
    return rest.length ? [...known, { c: { id: "other", slug: "other", name: "More games", icon: "gamepad-2" }, games: rest }] : known;
  }, [catalog]);

  const all = [
    { key: "type", label: "Type", title: "What are you booking?" },
    ...(kind === "game" && groups.length > 1 ? [{ key: "category", label: "Category", title: "Pick a category" }] : []),
    { key: "item", label: PICK[kind][0], title: PICK[kind][1] },
    ...steps,
  ];
  const idx = Math.max(0, all.findIndex((s) => s.key === step));
  const cur = all[idx];
  const go = (k) => { setStep(k); setQ(""); };
  const next = all[idx + 1];
  const back = all[idx - 1];
  const itemIdx = all.findIndex((s) => s.key === "item");
  // A step is reachable once everything before it is chosen.
  const reachable = (i) => i <= idx || (!!item && all.slice(itemIdx + 1, i).every((s) => s.ready !== false));

  const fromRate = (list) => Math.min(...list.map((g) => Number(g.default_rate) || 0));
  const list = kind !== "game" ? catalog[kind] || [] : cat === "all" ? catalog.game || [] : groups.find((x) => x.c.slug === cat)?.games || [];
  const needle = q.trim().toLowerCase();
  const items = needle ? list.filter((it) => clean(it.title || it.name).toLowerCase().includes(needle)) : list;

  const pickKind = (k) => {
    if (k !== kind) { setKind(k); setCat("all"); onPick(null); }
    go(k === "game" && groups.length > 1 ? "category" : "item");
  };

  let body;
  if (step === "type") {
    body = !catalog.game ? (
      <div className="wiz-tiles">{[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 112, borderRadius: 18 }} />)}</div>
    ) : (
      <div className="wiz-tiles">
        {KINDS.map(({ value, label, icon: I, noun }) => {
          const n = (catalog[value] || []).length;
          return (
            <button key={value} type="button" className={`wiz-tile ${kind === value && item ? "on" : ""}`} disabled={!n} onClick={() => pickKind(value)}>
              <span className="wiz-tile-ic"><I size={24} /></span>
              <b>{label}</b>
              <small>{n ? noun(n) : "None right now"}</small>
            </button>
          );
        })}
      </div>
    );
  } else if (step === "category") {
    const options = [{ c: { id: "all", slug: "all", name: "All games", icon: "layout-grid" }, games: catalog.game || [] }, ...groups];
    body = (
      <div className="wiz-tiles cats">
        {options.map(({ c, games }) => (
          <button key={c.id} type="button" className={`wiz-tile row-tile ${cat === c.slug && item ? "on" : ""}`} onClick={() => { setCat(c.slug); go("item"); }}>
            <span className="wiz-tile-ic">{c.id === "all" ? <LayoutGrid size={20} /> : <LucideIcon name={c.icon} size={20} />}</span>
            <span className="wiz-tile-text">
              <b>{c.name}</b>
              <small>{games.length} game{games.length === 1 ? "" : "s"} · from {inr(fromRate(games))}</small>
            </span>
            <ArrowRight size={16} className="wiz-go" aria-hidden="true" />
          </button>
        ))}
      </div>
    );
  } else if (step === "item") {
    body = (
      <div className="stack" style={{ gap: 12 }}>
        {list.length > 6 && (
          <div className="input-wrap"><Search size={17} /><input className="input" autoFocus placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
        )}
        {!items.length ? <p className="muted">Nothing matches “{q}”.</p> : (
          <div className="wiz-items">
            {items.map((it) => (
              <button key={it.id} type="button" className={`wiz-item ${item?.id === it.id ? "on" : ""}`} onClick={() => { onPick(it); go(all[itemIdx + 1].key); }}>
                <span className="wiz-item-art"><ItemArt item={it} ratio="1/1" radius={12} icon={ART[kind]} /></span>
                <span className="wiz-tile-text">
                  <b>{clean(it.title || it.name)}</b>
                  <small>{priceOf(kind, it)}</small>
                </span>
                {item?.id === it.id ? <Check size={18} className="wiz-go" /> : <ArrowRight size={16} className="wiz-go" aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  } else {
    body = cur.render();
  }

  return (
    <div className="wiz">
      <ol className="wiz-steps" aria-label="Booking steps">
        {all.map((s, i) => (
          <li key={s.key} className={i === idx ? "on" : i < idx || (s.key !== "confirm" && reachable(i + 1)) ? "done" : ""}>
            <button type="button" disabled={i === idx || !reachable(i)} onClick={() => go(s.key)} aria-current={i === idx ? "step" : undefined}>
              <span className="wiz-dot">{i !== idx && (i < idx || (s.key !== "confirm" && reachable(i + 1))) ? <Check size={12} /> : i + 1}</span>
              <span className="wiz-step-label">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="wiz-head">
        <span className="hint">Step {idx + 1} of {all.length}</span>
        <h4>{cur.title || cur.label}</h4>
        {picked.length > 0 && step !== "type" && <p className="wiz-picked">{picked.filter(Boolean).join(" · ")}</p>}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} className="wiz-body" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>
          {body}
        </motion.div>
      </AnimatePresence>
      {(back || next) && idx > 0 && <div className="wiz-nav">
        {back ? <button type="button" className="btn ghost" onClick={() => go(back.key)}><ArrowLeft size={16} /> Back</button> : <span />}
        {next && idx > itemIdx && !cur.auto && (
          <button type="button" className="btn primary" disabled={cur.ready === false} onClick={() => go(next.key)}>Next <ArrowRight size={16} /></button>
        )}
      </div>}
    </div>
  );
}
