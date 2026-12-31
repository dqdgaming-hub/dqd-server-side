import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { fmtDate, fmtHours, fmtTime, inr } from "../lib/format";
import { groupSlots, startsAt } from "../lib/times";

/** Pickers shared by the customer booking page (QuickBook) and the staff form (StaffBooking). */

/** − 2 + for players, or − 1 hr 30 min + for a length (step and show). */
export function Stepper({ value, min = 1, max, step = 1, show = (v) => v, onChange, label }) {
  return (
    <div className="qb-stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label="Less"><Minus size={20} /></button>
      <b aria-live="polite">{show(value)}</b>
      <button type="button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label="More"><Plus size={20} /></button>
    </div>
  );
}

export function DayStrip({ days, value, onChange, today }) {
  const box = useRef(null);
  useEffect(() => { // bring the chosen day into view inside its own strip (never scrolls the page)
    const el = box.current?.querySelector(".on");
    if (el) box.current.scrollTo({ left: el.offsetLeft - box.current.clientWidth / 2 + el.offsetWidth / 2, behavior: "smooth" });
  }, [value]);
  return (
    <div className="qb-days" ref={box} role="group" aria-label="Day">
      {days.map((iso, i) => {
        const d = new Date(`${iso}T00:00:00`);
        const first = i === 0 || d.getDate() === 1;
        return (
          <button key={iso} type="button" className={iso === value ? "on" : ""} aria-pressed={iso === value} aria-label={fmtDate(iso, { weekday: "long", day: "numeric", month: "long" })} onClick={() => onChange(iso)}>
            <small>{iso === today ? "Today" : i === 1 ? "Tomorrow" : fmtDate(iso, { weekday: "short" })}</small>
            <b>{d.getDate()}</b>
            <small className={first ? "month" : ""}>{fmtDate(iso, { month: "short" })}</small>
          </button>
        );
      })}
    </div>
  );
}

export function TimeGrid({ slots, time, onPick, site, date, dim }) {
  const open = (slots || []).filter((s) => !s.past);
  const roomy = Math.max(0, ...open.map((s) => s.free_screens || 0)) > 1;
  const next = open.find((s) => s.available)?.time;
  return (
    <div className={`qb-times ${dim ? "dim" : ""}`} aria-busy={dim || undefined}>
      {groupSlots(open, site).map((g) => (
        <section key={g.label}>
          <h4>{g.label}{g.label === "After midnight" && <small> {fmtDate(startsAt(date, g.slots[0].time, site), { weekday: "short", day: "numeric", month: "short" })}</small>}</h4>
          <div className="qb-grid">
            {g.slots.map((s) => (
              <button key={s.time} type="button" disabled={!s.available} className={s.time === time ? "on" : ""} aria-pressed={s.time === time} onClick={() => onPick(s.time)}
                aria-label={`${fmtTime(s.time)}${s.available ? s.happy_hour ? `, ${s.happy_hour}% off` : "" : ", fully booked"}`}>
                {fmtTime(s.time)}
                {s.available && (s.happy_hour ? <i className="off">{s.happy_hour}% off</i> : roomy && s.free_screens === 1 ? <i className="last">1 left</i> : s.time === next ? <i>Next free</i> : null)}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Slots for the chosen day. The old list stays on screen (dimmed) while a new one loads, so nothing jumps. */
export function useSlots(kind, item, date, hours) {
  const [state, setState] = useState({ slots: null, anyTime: true, loading: true, error: "" });
  const [turn, setTurn] = useState(0);
  const id = item?.id;
  useEffect(() => {
    if (!id || !date || kind === "event") return undefined;
    const stop = new AbortController();
    setState((s) => ({ ...s, loading: true, error: "" }));
    api.get("/slots", { params: { kind, id, date, hours }, signal: stop.signal })
      .then((r) => setState({ slots: r.data.slots, anyTime: r.data.any_time !== false, loading: false, error: "", key: `${date}|${hours}` }))
      .catch((e) => { if (!stop.signal.aborted) setState({ slots: [], anyTime: true, loading: false, error: e.message }); });
    return () => stop.abort();
  }, [kind, id, date, hours, turn]);
  return { ...state, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

/** Session lengths as chips: [{ hours, price? }]. */
export function Lengths({ options, value, onChange }) {
  return (
    <div className="qb-lengths" role="group" aria-label="Length">
      {options.map((o) => (
        <button key={o.hours} type="button" className={o.hours === value ? "on" : ""} aria-pressed={o.hours === value} onClick={() => onChange(o.hours)}>{fmtHours(o.hours)}{o.price != null && <small>{inr(o.price)} each</small>}</button>
      ))}
    </div>
  );
}
