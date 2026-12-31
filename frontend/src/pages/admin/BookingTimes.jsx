import { CalendarClock, Plus, X } from "lucide-react";
import { useState } from "react";
import { fieldErrors } from "../../booking/request";
import Select from "../../components/Select";
import { Button, Field, Segmented } from "../../components/ui";
import { api } from "../../lib/api";
import { useToast } from "../../lib/context";
import { DAYS, fmtDate, fmtTime, isoDate } from "../../lib/format";
import { businessToday, nextDays, nightMinutes, openWindow, ownTimeLabel, startTimes } from "../../lib/times";
import { Panel } from "./AdminCore";

/**
 * Admin → Settings → Booking times: which start times customers can pick (website, player dashboard, WhatsApp requests).
 * A regular gap, any number of the venue's own times, and whether customers may type another time.
 */

const GAPS = [{ value: 60, label: "Every hour" }, { value: 30, label: "Every 30 min" }, { value: 15, label: "Every 15 min" }, { value: 0, label: "Only my own times" }];
const WHEN = [{ value: "all", label: "Every day" }, { value: "days", label: "Some days" }, { value: "date", label: "One date" }];
const sameRow = (a, b) => a.time === b.time && (a.date || "") === (b.date || "") && (a.days || []).join() === (b.days || []).join();

export default function BookingTimes({ s, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [time, setTime] = useState("");
  const [when, setWhen] = useState("all");
  const [days, setDays] = useState([]);
  const [date, setDate] = useState("");

  const own = s.custom_times || [];
  const site = { open_hour: s.open_hour, close_hour: s.close_hour, booking: { slot_minutes: s.slot_minutes, times: own } };
  const today = businessToday(site);
  const [look, setLook] = useState(today);
  const w = openWindow(site);
  const shown = startTimes(site, look);
  const onlyOwn = new Set(shown.filter((t) => !startTimes({ ...site, booking: { ...site.booking, times: [] } }, look).includes(t)));
  const closed = (t) => { const m = nightMinutes(t, w); return m < w.open || m >= w.close; };

  const save = async (what, patch, done) => {
    setBusy(what); setErr("");
    try {
      const r = await api.patch("/admin/site-settings", patch);
      onSaved(r.data);
      toast.ok(done);
      return true;
    } catch (e) {
      setErr(Object.values(fieldErrors(e))[0] || e.message);
      return false;
    } finally { setBusy(""); }
  };

  const add = async (e) => {
    e.preventDefault();
    if (!time) { setErr("Pick a time first."); return; }
    if (when === "days" && !days.length) { setErr("Tap the days this time is for."); return; }
    if (when === "date" && !date) { setErr("Pick the date this time is for."); return; }
    const row = { time, days: when === "days" ? [...days].sort((a, b) => a - b) : [], date: when === "date" ? date : null };
    if (own.some((x) => sameRow(x, row))) { setErr("You already have that one."); return; }
    if (await save("add", { custom_times: [...own, row] }, `${fmtTime(time)} added. Customers can pick it now.`)) setTime("");
  };
  const remove = (row) => save("remove", { custom_times: own.filter((x) => !sameRow(x, row)) }, `${fmtTime(row.time)} removed`);

  return (
    <Panel title={<><CalendarClock size={16} /> Booking times</>} info="The start times customers can pick on the booking page and in WhatsApp requests. Staff can always book any minute from Bookings → New booking.">
      <div className="stack" style={{ gap: 20 }}>
        <Field label="Offer a start time">
          <div className="bt-gap"><Segmented value={s.slot_minutes} onChange={(v) => v !== s.slot_minutes && save("gap", { slot_minutes: v }, "Start times updated")} layoutId="slotgap" options={GAPS} /></div>
        </Field>

        <div>
          <div className="bt-label">My own times</div>
          {own.length ? (
            <ul className="bt-own">
              {own.map((row) => (
                <li key={`${row.time}|${row.date}|${row.days}`} className={closed(row.time) ? "closed" : ""}>
                  <span><b>{fmtTime(row.time)}</b><small>{closed(row.time) ? "Outside opening hours" : ownTimeLabel(row)}</small></span>
                  <button type="button" disabled={!!busy} onClick={() => remove(row)} aria-label={`Remove ${fmtTime(row.time)}, ${ownTimeLabel(row)}`}><X size={16} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="hint">None yet. Add the odd ones here, like 6:45 PM on Fridays or an early start on a holiday.</p>}
        </div>

        <form className="bt-add" onSubmit={add} noValidate>
          <Field label="Add a time"><input className="input" type="time" value={time} onChange={(e) => { setTime(e.target.value); setErr(""); }} /></Field>
          <Field label="For"><div><Segmented value={when} onChange={(v) => { setWhen(v); setErr(""); }} layoutId="owntimewhen" options={WHEN} /></div></Field>
          {when === "date" && <Field label="Date"><input className="input" type="date" min={isoDate(new Date())} value={date} onChange={(e) => { setDate(e.target.value); setErr(""); }} /></Field>}
          {when === "days" && (
            <Field label="Days">
              <div className="bt-days" role="group" aria-label="Days">
                {DAYS.map((d, i) => (
                  <button key={d} type="button" className={days.includes(i) ? "on" : ""} aria-pressed={days.includes(i)} onClick={() => { setDays((x) => (x.includes(i) ? x.filter((n) => n !== i) : [...x, i])); setErr(""); }}>{d}</button>
                ))}
              </div>
            </Field>
          )}
          <Button type="submit" className="primary" loading={busy === "add"} disabled={!!busy}><Plus size={16} /> Add time</Button>
        </form>
        {err && <p className="qb-note bad" role="alert">{err}</p>}

        <label className="check">
          <input type="checkbox" checked={!!s.any_time} disabled={!!busy} onChange={(e) => save("any", { any_time: e.target.checked }, e.target.checked ? "Customers can type any start time" : "Customers pick from the list only")} />
          <span>Customers can also type any other start time while we're open</span>
        </label>

        <div className="bt-look">
          <div className="row between wrap" style={{ gap: 10 }}>
            <div className="bt-label" style={{ margin: 0 }}>What customers see</div>
            <Select className="select" style={{ width: 190 }} value={look} onChange={(e) => setLook(e.target.value)} aria-label="Day to preview">
              {nextDays(14, new Date(`${today}T12:00:00`)).map((d, i) => <option key={d} value={d}>{i === 0 ? "Today" : i === 1 ? "Tomorrow" : fmtDate(d, { weekday: "long", day: "numeric", month: "short" })}</option>)}
            </Select>
          </div>
          {shown.length ? <ul className="bt-times">{shown.map((t) => <li key={t} className={onlyOwn.has(t) ? "own" : ""}>{fmtTime(t)}</li>)}</ul>
            : <p className="hint">No start times on this day{s.any_time ? ", so customers type their own" : ". Add one above, or choose a regular gap"}.</p>}
        </div>
      </div>
    </Panel>
  );
}
