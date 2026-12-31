import { motion } from "framer-motion";
import { Box, Clock3, ExternalLink, Gamepad2, History, Minus, Play, Plus, Power, Square, Wrench, CalendarClock, Pencil, ChefHat, Snowflake, Ticket, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Stat } from "../../components/DashShell";
import { Button, Empty, Field, Modal, Segmented, Skeleton } from "../../components/ui";
import { allowedActions, fmtDuration, isService, MAX_GROUP, MODE_LABEL, overallText, sessionSeconds, STATUS, statusLabel } from "../../live/logic";
import { useLive } from "../../live/useLive";
import { api } from "../../lib/api";
import { useToast } from "../../lib/context";
import { fmtDateTime, plural } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import { Panel } from "./AdminCore";

import Select from "../../components/Select";
const EVENT_LABEL = {
  "station.session_started": "Session started", "station.session_ended": "Session ended", "station.session_updated": "Session updated",
  "station.reserved": "Reserved", "station.maintenance": "Maintenance", "station.status_changed": "Status changed",
  "streaming.status_changed": "Theatre updated", "pool_table.status_changed": "Pool table updated", "cafe.status_changed": "Counter / kitchen updated",
};
const ACTION_META = {
  start: { label: "Start session", icon: Play, tone: "primary" },
  update: { label: "Edit session", icon: Pencil, tone: "" },
  end: { label: "End session", icon: Square, tone: "danger" },
  reserve: { label: "Reserve", icon: CalendarClock, tone: "" },
  available: { label: "Set available", icon: Power, tone: "" },
  maintenance: { label: "Maintenance", icon: Wrench, tone: "" },
  close: { label: "Close", icon: Power, tone: "" },
  busy: { label: "Mark busy", icon: ChefHat, tone: "primary" },
};
const SERVICE_ACTION_LABEL = { available: "Open", busy: "Mark busy", update: "Update activity", close: "Close" };

/** "HH:MM" today (or tomorrow if already past) → ISO for expected_free_at. */
function timeToIso(t) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d < new Date()) d.setDate(d.getDate() + 1);
  return d.toISOString();
}
const isoToTime = (iso) => (iso ? new Date(iso).toTimeString().slice(0, 5) : "");
const fmtClock = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

function ActionModal({ station, action, onClose, onDone }) {
  const toast = useToast();
  const svc = isService(station);
  const [form, setForm] = useState(() => ({
    players: station.status === "occupied" ? station.players || 1 : 1,
    mode: station.mode || station.modes?.[0] || "",
    activity: action === "update" || svc ? station.activity || "" : "",
    until: isoToTime(station.expected_free_at),
    note: station.note || "",
  }));
  const [busy, setBusy] = useState(false);
  const needsSession = ["start", "update"].includes(action) && !svc;
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    const body = { version: station.version, note: form.note };
    if (needsSession) Object.assign(body, { players: form.players, mode: form.mode, activity: form.activity, expected_free_at: timeToIso(form.until) });
    if (action === "reserve") Object.assign(body, { activity: form.activity, expected_free_at: timeToIso(form.until) });
    if (action === "maintenance") Object.assign(body, { expected_free_at: timeToIso(form.until) });
    if (svc && ["busy", "update", "available"].includes(action)) body.activity = form.activity;
    try {
      await api.post(`/admin/live/${station.code}/${action}`, body);
      toast.ok(`${station.name}: ${(svc ? SERVICE_ACTION_LABEL[action] : ACTION_META[action].label).toLowerCase()} ✓`);
      onDone(); onClose();
    } catch (ex) {
      toast.error(ex.message);
      if (ex.response?.status === 409) { onDone(); onClose(); }
    } finally { setBusy(false); }
  };
  const title = svc ? SERVICE_ACTION_LABEL[action] : ACTION_META[action]?.label;
  return (
    <Modal open onClose={onClose} title={`${title} · ${station.name}`} subtitle={station.code} icon={<Gamepad2 size={18} />}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><Button className={action === "end" ? "danger" : "primary"} loading={busy} onClick={submit}>{title}</Button></>}>
      <form className="stack" onSubmit={submit}>
        {action === "end" && <p>End the session on <b>{station.name}</b>{station.session_started_at ? ` after ${fmtDuration(sessionSeconds(station))}` : ""}? It becomes available on the live floor straight away.</p>}
        {needsSession && (
          <>
            <Field label="Players">
              <div className="stepper-input">
                <button type="button" className="btn icon" onClick={() => setForm((f) => ({ ...f, players: Math.max(1, f.players - 1) }))} aria-label="Fewer players"><Minus size={16} /></button>
                <b>{form.players}</b><span className="hint">{station.capacity} seats · up to {MAX_GROUP}</span>
                <button type="button" className="btn icon" onClick={() => setForm((f) => ({ ...f, players: Math.min(MAX_GROUP, f.players + 1) }))} aria-label="More players"><Plus size={16} /></button>
              </div>
            </Field>
            {(station.modes || []).length > 1 && (
              <Field label="Mode"><Segmented value={form.mode} onChange={(v) => setForm({ ...form, mode: v })} layoutId={`mode-${station.code}`} options={station.modes.map((m) => ({ value: m, label: MODE_LABEL[m] || m }))} /></Field>
            )}
          </>
        )}
        {(needsSession || action === "reserve" || (svc && action !== "close")) && (
          <Field label={svc ? "What's happening (public)" : station.kind === "stream" ? "Movie / match title (optional, public)" : action === "reserve" ? "Reservation note (public)" : "Game (optional, public)"}
            hint={svc ? "e.g. Preparing 4 orders — never customer names." : "Shown on the live floor. Leave empty if you prefer."}>
            <input className="input" maxLength={120} value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })} placeholder={svc ? "Preparing 3 orders" : station.kind === "stream" ? "India vs Australia" : action === "reserve" ? "Booked for 7 PM" : "EA FC 26"} />
          </Field>
        )}
        {(needsSession || action === "reserve" || action === "maintenance") && (
          <Field label={action === "reserve" ? "Reserved until" : action === "maintenance" ? "Expected back at (optional)" : "Expected to finish (optional)"}>
            <input className="input" type="time" value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} />
          </Field>
        )}
        <Field label="Staff note (never public)"><input className="input" maxLength={160} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Controller 2 sticky" /></Field>
      </form>
    </Modal>
  );
}

function StationControl({ s, now, onAction }) {
  const st = STATUS[s.status] || STATUS.closed;
  const secs = sessionSeconds(s, now);
  const svc = isService(s);
  return (
    <motion.div layout className="card lc" style={{ "--st": st.color }}>
      <div className="lc-head">
        <div style={{ minWidth: 0 }}>
          <span className="lc-code">{s.code}</span>
          <h3>{s.name}</h3>
        </div>
        <span className="lv-chip" style={{ "--st": st.color, margin: 0 }}><i />{statusLabel(s).toUpperCase()}</span>
      </div>
      <div className="lc-facts">
        {!svc && <span><b>{s.status === "occupied" ? s.players : 0}</b> {s.status === "occupied" && s.players === 1 ? "player" : "players"} · {plural(s.capacity, "seat")}</span>}
        {s.status === "occupied" && !svc && <span><Clock3 size={13} /> {secs ? fmtDuration(secs) : "just started"}</span>}
        {(s.modes || []).length > 1 && <span><Gamepad2 size={13} /> {MODE_LABEL[s.mode] || "—"}</span>}
        {s.activity && <span className="lc-act">{s.activity}</span>}
        {s.status === "reserved" && s.starts_at && <span><CalendarClock size={13} /> starts {fmtClock(s.starts_at)}</span>}
        {s.expected_free_at && <span><CalendarClock size={13} /> {s.status === "reserved" ? "until" : "free ~"} {fmtClock(s.expected_free_at)}</span>}
      </div>
      {s.note && <p className="lc-note">Note: {s.note}</p>}
      {s.frozen && (
        <div className="lc-banner warn"><Snowflake size={15} />
          <span><b>{s.screen_name || s.name}</b> is switched to maintenance in <Link to="/admin/screens">Screens & spaces</Link>. It's frozen on the live floor until you switch it back on there.</span>
        </div>
      )}
      {!s.frozen && s.source === "booking" && s.booking && (
        <div className="lc-banner"><Ticket size={15} />
          <span>From booking <Link to={`/admin/bookings?focus=${s.booking.code}`}><b>{s.booking.code}</b></Link> · {s.booking.customer} · <Users size={12} /> {s.booking.players} ·{" "}
            {fmtClock(s.booking.start_at)}–{fmtClock(s.booking.end_at)}. Updates itself; any change here takes it over manually.</span>
        </div>
      )}
      <div className="lc-actions">
        {!s.frozen && allowedActions(s).map((a) => {
          const meta = ACTION_META[a];
          const I = meta.icon;
          return <button key={a} className={`btn sm ${meta.tone}`} onClick={() => onAction(s, a)}><I size={14} /> {svc ? SERVICE_ACTION_LABEL[a] : meta.label}</button>;
        })}
      </div>
      <div className="lc-foot">Updated {s.updated_at ? new Date(s.updated_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"}{s.updated_by ? ` by ${s.updated_by}` : ""}</div>
    </motion.div>
  );
}

/** Live café console: set what visitors see on /live. Every change is validated, timestamped and logged. */
export function AdminLive() {
  const [data, setData] = useState(null);
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState("");
  const [now, setNow] = useState(Date.now());
  const timer = useRef();
  useSeo({ title: "Live café", noindex: true });
  const load = useCallback(() => api.get("/admin/live", { params: filter ? { station: filter } : {} }).then((r) => setData(r.data)).catch(() => setData((d) => d || { stations: [], history: [] })), [filter]);
  // refresh our staff view whenever anyone (any admin, any device) changes something
  const live = useLive({ onEvent: () => { clearTimeout(timer.current); timer.current = setTimeout(load, 250); } });
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t); }, []);
  if (!data) return <Skeleton h={380} />;
  const summary = live.summary;
  const gaming = data.stations.filter((s) => !isService(s));
  const service = data.stations.filter(isService);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className={`lv-live ${live.conn === "live" ? "" : "poll"}`}><i /> {live.conn === "live" ? "LIVE SYNC" : "RECONNECTING"}</span>
          <span className={`pill ${data.cafe?.open ? "success" : "danger"}`}>{data.cafe?.label}</span>
        </div>
        <Link to="/live" target="_blank" className="btn sm"><Box size={14} /> Open public 3D view <ExternalLink size={13} /></Link>
      </div>
      {summary && (
        <div className="stat-row" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <Stat label="Overall" value={overallText(summary, live.cafe)} />
          <Stat label="Available" value={summary.available} i={1} />
          <Stat label="Occupied" value={summary.occupied} i={2} />
          <Stat label="Reserved" value={summary.reserved} i={3} />
          <Stat label="Maintenance" value={summary.maintenance} i={4} />
        </div>
      )}
      <div className="sec-head"><h3>Gaming spaces</h3></div>
      <div className="lc-grid">{gaming.map((s) => <StationControl key={s.code} s={s} now={now} onAction={(st, a) => setModal({ code: st.code, action: a })} />)}</div>
      <div className="sec-head"><h3>Counter & kitchen</h3></div>
      <div className="lc-grid">{service.map((s) => <StationControl key={s.code} s={s} now={now} onAction={(st, a) => setModal({ code: st.code, action: a })} />)}</div>

      <Panel title={<><History size={16} style={{ marginRight: 6 }} /> Change history</>} action={
        <Select className="select" style={{ width: 200 }} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by station">
          <option value="">All stations</option>
          {data.stations.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </Select>
      }>
        {data.history.length ? (
          <div className="table-wrap stack-sm"><table className="t">
            <thead><tr><th>When</th><th>Station</th><th>Change</th><th>Status</th><th>By</th><th>Details</th></tr></thead>
            <tbody>{data.history.map((h) => (
              <tr key={h.id}>
                <td data-l="When" className="muted">{fmtDateTime(h.created_at)}</td>
                <td className="t-main"><b>{h.station_name}</b><div className="hint">{h.station}</div></td>
                <td data-l="Change">{EVENT_LABEL[h.event] || h.event}</td>
                <td data-l="Status"><span style={{ color: STATUS[h.from_status]?.color }}>{h.from_status}</span> → <span style={{ color: STATUS[h.to_status]?.color }}>{h.to_status}</span></td>
                <td data-l="By">{h.actor}</td>
                <td data-l="Details" className="muted">{[h.duration_seconds != null ? `Played ${fmtDuration(h.duration_seconds)}` : "", h.data?.players ? plural(h.data.players, "player") : "", h.data?.activity || ""].filter(Boolean).join(" · ") || "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty icon="History" title="No changes yet">Start a session above and it shows up here.</Empty>}
      </Panel>
      {modal && (() => {
        const st = data.stations.find((s) => s.code === modal.code);
        return st ? <ActionModal station={st} action={modal.action} onClose={() => setModal(null)} onDone={load} /> : null;
      })()}
    </div>
  );
}
