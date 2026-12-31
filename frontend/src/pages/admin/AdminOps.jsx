import { motion } from "framer-motion";
import {
  Activity, AlertTriangle, Bug, Cake, CalendarHeart, CalendarPlus, CheckCircle2, Clock3, Coins, Cpu, Database, Download, Eye, Gauge, HardDrive, Layers, Mail, MemoryStick, MessageCircle, Monitor, PartyPopper, Pencil, Plus, RefreshCcw, Save, Search, Send, Server, Star, StickyNote, Trash2, Upload, UserRound, Users, Wifi, XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Stat } from "../../components/DashShell";
import WhatsAppSend, { WhatsAppOption, whatsAppTab } from "../../components/WhatsAppSend";
import { Button, Empty, Expandable, Field, Info, Modal, Segmented, Skeleton, SkeletonTable, StatusPill } from "../../components/ui";
import { api, API_URL, download } from "../../lib/api";
import { LIMITS } from "../../lib/constants";
import { useAuth, useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { bytes, fmtDate, fmtDateTime, fmtHour, fmtHours, fmtTime, inr, isoDate, timeAgo } from "../../lib/format";
import { prettyPhone } from "../../lib/phone";
import { countdownLabel } from "../../lib/season";
import { useSeo } from "../../lib/seo";
import { Panel, tooltipStyle } from "./AdminCore";
import BookingTimes from "./BookingTimes";
import { InfoText, Meter, TopList, ViewCountsSection } from "./Insights";
import PersonDetail from "./PersonDetail";

import Select, { Combobox } from "../../components/Select";
/* ───────────────────────── closed today switch ───────────────────────── */
function ClosedToday({ s, busy, save }) {
  const [note, setNote] = useState(s.closed_note || "");
  const closed = !!s.closed_today;
  return (
    <div className={`card closed-panel ${closed ? "is-closed" : ""}`}>
      <div className="row between wrap" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 14 }}>
          <span className={`live-dot ${closed ? "off" : ""}`} aria-hidden="true" />
          <div>
            <h3 style={{ fontSize: 20, textTransform: "uppercase" }}>{closed ? "Closed today" : "Open today"}</h3>
            <p className="hint">{closed ? "The website shows “Closed today” and online bookings for today are paused. Switches back on automatically tomorrow." : "Flip the switch if the venue can't open today — the home page updates instantly."}</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={closed} className={`switch ${closed ? "on" : ""}`} disabled={busy}
          onClick={() => save({ closed_today: !closed, closed_note: note })}>
          <span className="switch-knob" /><span className="switch-label">{closed ? "Closed" : "Open"}</span>
        </button>
      </div>
      <Field label="Reason shown to visitors (optional)" className="full" hint="e.g. Staff holiday, maintenance, private event">
        <input className="input" maxLength={160} value={note} placeholder="Closed for a private event" onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (s.closed_note || "") && save({ closed_note: note })} />
      </Field>
    </div>
  );
}

/* ───────────────────────── loyalty ───────────────────────── */
export function AdminLoyalty() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [who, setWho] = useState(null);
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [wa, setWa] = useState({ on: false, phone: "" });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useSeo({ title: "Loyalty points", noindex: true });
  const load = useCallback(() => api.get("/admin/loyalty", { params: { limit: 50 } }).then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!q) { setFound([]); return; } const t = setTimeout(() => api.get("/admin/user-search", { params: { q } }).then((r) => setFound(r.data)), 200); return () => clearTimeout(t); }, [q]);
  const submit = async (e) => {
    e.preventDefault();
    if (wa.on && !who.phone && wa.phone.replace(/\D/g, "").length < 10) { toast.error("Enter the player's WhatsApp number, or turn off WhatsApp."); return; }
    const tab = wa.on ? whatsAppTab() : null;
    setBusy(true);
    try {
      const r = await api.post("/admin/loyalty", { user_id: who.id, points, reason, ...(wa.on ? { whatsapp: true, whatsapp_phone: who.phone ? "" : wa.phone } : {}) });
      tab?.go(r.data.whatsapp_url);
      toast.ok(wa.on ? "Points updated. WhatsApp is open to send the message." : "Points updated");
      setWho(null); setPoints(""); setReason(""); setQ(""); setWa({ on: false, phone: "" }); load();
    } catch (ex) { tab?.cancel(); toast.error(ex.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", alignItems: "start" }}>
      <div className="stack" style={{ gap: 14 }}>
        <Stat label="Points held by customers" value={data?.outstanding ?? "…"} hint="Total unredeemed balance" tone="lime" />
        <Panel title="Add or redeem points" info="Use a positive number to give points (bonus, apology) and a negative number when a customer redeems them.">
          <form onSubmit={submit} className="stack">
            {who ? (
              <div className="row between card" style={{ padding: 12, background: "var(--surface-2)" }}>
                <div><b>{who.full_name}</b><div className="hint">{who.email || who.phone} · {who.loyalty_points} pts</div></div>
                <button type="button" className="btn sm" onClick={() => setWho(null)}>Change</button>
              </div>
            ) : (
              <div>
                <div className="input-wrap"><Search size={17} /><input className="input" placeholder="Find customer" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                <div className="stack" style={{ gap: 4, marginTop: 6 }}>{found.map((u) => <button type="button" key={u.id} className="btn sm" style={{ justifyContent: "space-between" }} onClick={() => setWho(u)}>{u.full_name}<span className="hint">{u.loyalty_points} pts</span></button>)}</div>
              </div>
            )}
            <div className="form-grid">
              <Field label="Points" hint="e.g. 200 or -500"><input className="input" type="number" value={points} onChange={(e) => setPoints(e.target.value)} /></Field>
              <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Redeemed for 1 free hour" /></Field>
            </div>
            {who && <WhatsAppOption value={wa} onChange={setWa} phone={who.phone} name={who.full_name} />}
            <Button className="primary" loading={busy} disabled={!who || !points} type="submit">Save</Button>
          </form>
        </Panel>
        <Panel title="Top members">
          {data?.leaders?.map((u, i) => <div key={u.id} className="row between" style={{ padding: "6px 0" }}><span><b className="mono">#{i + 1}</b> {u.full_name}</span><span className="pill lime">{u.loyalty_points}</span></div>)}
        </Panel>
      </div>
      <Panel title="History">
        {!data ? <SkeletonTable rows={5} cols={4} /> : !data.results.length ? <Empty icon="Coins" title="No point activity yet" /> : (
          <div className="table-wrap" style={{ border: 0 }}><table className="t"><tbody>
            {data.results.map((t) => (
              <tr key={t.id}>
                <td><b>{t.user.full_name}</b><div className="hint">{t.reason}</div></td>
                <td className="hint hide-sm">{t.created_by_name || "System"}<br />{fmtDateTime(t.created_at)}</td>
                <td style={{ textAlign: "right", fontWeight: 800, color: t.points > 0 ? "var(--mint)" : "var(--danger)" }}>{t.points > 0 ? "+" : ""}{t.points}</td>
                <td style={{ width: 1 }}>{t.user.phone && <WhatsAppSend endpoint={`/admin/loyalty/${t.id}/whatsapp`} phone={t.user.phone} label={<span className="hide-sm">Send</span>} title="Send this points update on WhatsApp" size="sm" />}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </Panel>
    </div>
  );
}

/* ───────────────────────── WhatsApp bookings (guest leads) ───────────────────────── */
const LEAD_STAGES = [
  { value: "new", label: "New", tone: "ice" },
  { value: "contacted", label: "Contacted", tone: "warn" },
  { value: "converted", label: "Converted", tone: "success" },
  { value: "lost", label: "Lost", tone: "danger" },
];
const STAGE = Object.fromEntries(LEAD_STAGES.map((s) => [s.value, s]));
const EMAIL_SOURCE = { typed: "Typed", google: "Google", account: "Account" };

function LeadStage({ stage }) {
  const s = STAGE[stage] || STAGE.new;
  return <span className={`pill ${s.tone}`}>{s.label}</span>;
}

function LeadContact({ l, onAccount }) {
  const email = l.contact_email;
  return (
    <div className="lead-contact">
      {l.phone ? <a className="auth-link mono" href={`tel:+${l.phone}`}>{prettyPhone(l.phone)}</a> : <span className="hint">No mobile</span>}
      {email
        ? <span className="lead-email"><span className="lead-email-text">{email}</span> {l.email_source && <span className="pill" title="Where this email came from">{EMAIL_SOURCE[l.email_source]}</span>}</span>
        : <span className="hint">No email</span>}
      {l.account && (onAccount
        ? <button type="button" className="auth-link lead-account" onClick={() => onAccount(l.account.id)}><UserRound size={14} aria-hidden="true" /> {l.account.full_name}</button>
        : <span className="hint"><UserRound size={14} style={{ verticalAlign: -2 }} aria-hidden="true" /> Account: {l.account.full_name}</span>)}
    </div>
  );
}

/** One tap: a real wa.me link (opens the app reliably on phones); the tap also logs it and marks the lead contacted. */
function ReplyLink({ l, reply, onSent, className = "btn whatsapp sm", children }) {
  const r = reply || l.replies?.[0];
  if (!r) return null;
  const sent = () => api.post(`/admin/leads/${l.id}/whatsapp`, { template: r.key }, { silent: true }).then((x) => onSent?.(x.data.lead)).catch(() => {});
  return (
    <a className={className} href={r.url} target="_blank" rel="noopener noreferrer" onClick={sent} aria-label={`WhatsApp ${l.name || "the guest"}: ${r.label}`}>
      {children || <><MessageCircle size={15} /> Reply</>}
    </a>
  );
}

function LeadCard({ l, onOpen, onConvert, onSent, onAccount }) {
  return (
    <motion.article layout className="card lead-card">
      <div className="row between" style={{ gap: 8, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="lead-name">{l.name || l.account?.full_name || <span style={{ color: "var(--muted)" }}>No name given</span>}</h3>
          <div className="hint">{l.ref} · {timeAgo(l.created_at)}</div>
        </div>
        <LeadStage stage={l.stage} />
      </div>
      <div className="lead-want">
        <b>{l.item_title}</b>
        <div className="hint">{l.date ? fmtDate(l.date, { weekday: "short", day: "numeric", month: "short" }) : "—"} · {l.time ? fmtTime(l.time) : "—"}{l.hours ? ` for ${fmtHours(l.hours)}` : ""} · {l.players} {l.players === 1 ? "person" : "people"}</div>
      </div>
      <LeadContact l={l} onAccount={onAccount} />
      {l.notes && <Expandable height={66} title="Notes" className="lead-notes-box"><p className="lead-notes">{l.notes}</p></Expandable>}
      {l.booking && <span className="pill success" style={{ alignSelf: "flex-start" }}><CheckCircle2 size={13} /> Booking {l.booking}</span>}
      <div className="lead-actions">
        <ReplyLink l={l} onSent={onSent} />
        {l.stage !== "converted" && <button type="button" className="btn primary sm" onClick={() => onConvert(l)}><CalendarPlus size={15} /> Convert</button>}
        <button type="button" className="btn sm" onClick={() => onOpen(l)}><StickyNote size={15} /> Notes &amp; status</button>
      </div>
    </motion.article>
  );
}

function LeadDetail({ lead, onClose, onChanged, onConvert, onAccount }) {
  const toast = useToast();
  const [notes, setNotes] = useState(lead?.notes || "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState({});
  useEffect(() => { setNotes(lead?.notes || ""); setErr({}); }, [lead?.id]); // eslint-disable-line
  if (!lead) return null;
  const patch = async (body, what) => {
    setBusy(what); setErr({});
    try {
      const r = await api.patch(`/admin/leads/${lead.id}`, body);
      onChanged(r.data);
      toast.ok(what === "notes" ? "Note saved" : `Marked as ${STAGE[r.data.stage].label.toLowerCase()}`);
    } catch (e) {
      const f = Object.fromEntries(Object.entries(e.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setErr(f);
      if (!f.notes && !f.stage) toast.error(e.message);
    } finally { setBusy(""); }
  };
  const converted = lead.stage === "converted";
  return (
    <Modal open onClose={onClose} title={lead.name || lead.account?.full_name || "WhatsApp request"} subtitle={`${lead.ref} · ${lead.item_title}`} icon={<MessageCircle size={18} />}
      footer={<>
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        {!converted && <Button className="primary" onClick={() => { onClose(); onConvert(lead); }}><CalendarPlus size={16} /> Convert to booking</Button>}
      </>}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="card" style={{ padding: 12, background: "var(--surface-2)" }}>
          <b>{lead.item_title}</b>
          <div className="hint">{lead.date ? fmtDate(lead.date, { weekday: "long", day: "numeric", month: "long" }) : "—"} · {lead.time ? fmtTime(lead.time) : "—"}{lead.hours ? ` for ${fmtHours(lead.hours)}` : ""} · {lead.players} {lead.players === 1 ? "person" : "people"}</div>
          <div style={{ marginTop: 8 }}><LeadContact l={lead} onAccount={onAccount} /></div>
          <div className="hint" style={{ marginTop: 8 }}>Sent {fmtDateTime(lead.created_at)} from {[lead.device_type, lead.os, lead.browser].filter(Boolean).join(" · ") || "an unknown device"}{lead.handled_by ? ` · last handled by ${lead.handled_by}` : ""}</div>
        </div>

        <Field label="Status" error={err.stage} info={converted ? "Converted requests already have a booking. Cancel the booking from Bookings if plans change." : "New → Contacted happens automatically when you reply on WhatsApp."}>
          {converted ? <div><LeadStage stage="converted" /> {lead.booking && <span className="hint">Booking {lead.booking}</span>}</div> : (
            <div style={{ overflowX: "auto", maxWidth: "100%" }}>
              <Segmented value={lead.stage} onChange={(v) => v !== lead.stage && patch({ stage: v }, "stage")} layoutId="leadstage"
                options={LEAD_STAGES.filter((s) => s.value !== "converted").map((s) => ({ value: s.value, label: s.label }))} />
            </div>
          )}
        </Field>

        {lead.replies?.length > 0 && (
          <Field label="Reply on WhatsApp" info="Opens WhatsApp with the message filled in. You can edit it before sending.">
            <div className="lead-templates">
              {lead.replies.map((r) => (
                <ReplyLink key={r.key} l={lead} reply={r} onSent={onChanged} className="btn sm"><MessageCircle size={14} /> {r.label}</ReplyLink>
              ))}
            </div>
          </Field>
        )}

        <Field label="Notes" error={err.notes} hint="Only staff see these.">
          <textarea className="textarea" rows={3} maxLength={2000} value={notes} placeholder="e.g. Wants the corner screen, will confirm by 6 PM" onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Button className="sm" loading={busy === "notes"} disabled={notes === (lead.notes || "")} onClick={() => patch({ notes }, "notes")}><Save size={14} /> Save note</Button>
        </div>
      </div>
    </Modal>
  );
}

export function AdminLeads() {
  const toast = useToast();
  const { can } = useAuth();
  const [tab, setTab] = useState("new");
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [confirmErr, setConfirmErr] = useState({});
  const [detail, setDetail] = useState(null);
  const [person, setPerson] = useState(null);
  const [busy, setBusy] = useState(false);
  useSeo({ title: "WhatsApp bookings", noindex: true });
  const load = useCallback(() => {
    setData(null);
    const url = tab === "visitors" ? "/admin/visitors" : "/admin/leads";
    api.get(url, { params: { q: q.trim() || undefined, limit: 100, stage: tab === "visitors" || tab === "all" ? undefined : tab } })
      .then((r) => setData((d) => ({ ...r.data, counts: r.data.counts || d?.counts })))
      .catch((e) => setData({ results: [], count: 0, error: e.message }));
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  // Update one lead in place (after a reply, a status change or a note) and keep the counters right.
  const changed = (lead) => {
    setData((d) => {
      if (!d?.results) return d;
      const old = d.results.find((x) => x.id === lead.id);
      const counts = d.counts && old && old.stage !== lead.stage ? { ...d.counts, [old.stage]: d.counts[old.stage] - 1, [lead.stage]: d.counts[lead.stage] + 1 } : d.counts;
      return { ...d, counts, results: d.results.map((x) => (x.id === lead.id ? lead : x)) };
    });
    setDetail((x) => (x && x.id === lead.id ? lead : x));
  };
  const onAccount = can("users") ? setPerson : null;
  const open = (l) => {
    setConfirmErr({});
    setConfirm({ lead: l, date: l.date || "", time: l.time || "", hours: Number(l.hours) || 1, players: l.players, name: l.name || l.account?.full_name || "", phone: l.phone ? prettyPhone(l.phone) : l.account?.phone ? prettyPhone(l.account.phone) : "", email: l.contact_email || l.account?.email || "" });
  };
  const doConfirm = async (e) => {
    e?.preventDefault();
    setBusy(true); setConfirmErr({});
    try {
      const { lead, ...body } = confirm;
      const r = await api.post(`/admin/leads/${lead.id}/confirm`, body);
      toast.ok(`Booked ${r.data.booking.code}${r.data.booking.user ? ` for ${r.data.booking.user.full_name}` : ""}. Ticket emailed if an email was given.`);
      setConfirm(null);
      load();
    } catch (ex) {
      const f = Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setConfirmErr(f);
      if (!Object.keys(f).some((k) => ["date", "time", "hours", "players", "name", "phone", "email"].includes(k))) toast.error(ex.message);
    } finally { setBusy(false); }
  };
  const c = data?.counts;
  const label = (s) => (c && c[s.value] != null ? `${s.label} (${c[s.value]})` : s.label);
  const cf = (k) => ({ value: confirm?.[k] ?? "", onChange: (e) => { setConfirm({ ...confirm, [k]: e.target.value }); setConfirmErr((x) => ({ ...x, [k]: undefined })); } });
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="toolbar">
        <div style={{ overflowX: "auto", maxWidth: "100%" }}>
          <Segmented value={tab} onChange={setTab} layoutId="leadtab" options={[
            ...LEAD_STAGES.map((s) => ({ value: s.value, label: label(s) })), { value: "all", label: "All" }, { value: "visitors", label: "Visitors" },
          ]} />
        </div>
        {tab !== "visitors" && (
          <div className="input-wrap toolbar-search"><Search size={17} />
            <input className="input" type="search" aria-label="Search WhatsApp requests" placeholder="Name, mobile, email, game or ref (L12)" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
      </div>
      <p className="hint">
        <Info>Booking requests people sent on WhatsApp from the booking page. The email shows where it came from: typed in the form, the Google account the visitor chose, or their DQD account. Nothing is booked until you convert it.</Info>{" "}
        {tab === "visitors" ? "Devices that visited the site, newest first." : "Reply on WhatsApp in one tap, then convert the request into a booking once it's agreed."}
      </p>
      {!data ? <Skeleton h={240} /> : data.error ? <Empty icon="Ghost" title="Couldn't load the requests" action={<button className="btn" onClick={load}><RefreshCcw size={15} /> Try again</button>}>{data.error}</Empty>
        : !data.results.length ? <Empty icon="Inbox" title={q ? "No requests match your search" : tab === "new" ? "No new requests" : "Nothing here yet"}>{q ? "Try a mobile number, name or ref like L12." : null}</Empty>
          : tab !== "visitors" ? (
            <div className="lead-grid">
              {data.results.map((l) => <LeadCard key={l.id} l={l} onOpen={setDetail} onConvert={open} onSent={changed} onAccount={onAccount} />)}
            </div>
          ) : (
            <div className="table-wrap stack-sm"><table className="t">
              <thead><tr><th>Device</th><th>Network</th><th>Account / email</th><th>Visits</th><th>Last seen</th></tr></thead>
              <tbody>{data.results.map((v) => (
                <tr key={v.id}>
                  <td className="t-main"><b>{v.device_type}</b> {v.device}<div className="hint">{v.os} · {v.browser} · {v.screen}</div></td>
                  <td data-l="Network" className="mono">{v.ip}<div className="hint">{v.timezone} · {v.language}</div></td>
                  <td data-l="Account">{v.user ? v.user.full_name : "Guest"}<div className="hint">{v.browser_email || v.user?.email || ""}</div></td>
                  <td data-l="Visits" className="mono">{v.visits}</td>
                  <td data-l="Last seen" className="hint">{timeAgo(v.updated_at)}<div>{v.last_path}</div></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
      {detail && <LeadDetail lead={detail} onClose={() => setDetail(null)} onChanged={changed} onConvert={open} onAccount={onAccount} />}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Convert to booking" subtitle={confirm ? `${confirm.lead.ref} · ${confirm.lead.item_title}` : ""}
        footer={<><button type="button" className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button><Button type="submit" form="lead-convert" className="primary" loading={busy}><CheckCircle2 size={16} /> Add to bookings</Button></>}>
        {confirm && (
          <form id="lead-convert" className="form-grid" onSubmit={doConfirm} noValidate>
            {confirm.lead.kind !== "event" && <>
              <Field label="Date" error={confirmErr.date}><input className="input" type="date" {...cf("date")} /></Field>
              <Field label="Start time" error={confirmErr.time}><input className="input" type="time" {...cf("time")} /></Field>
              <Field label="Hours" error={confirmErr.hours} info="How long they'll play, in half hours: 1.5 is an hour and a half. Combo packs keep their own length."><input className="input" type="number" inputMode="decimal" min={0.5} max={12} step={0.5} {...cf("hours")} /></Field>
            </>}
            <Field label="People" error={confirmErr.players}><input className="input" type="number" inputMode="numeric" min={1} max={50} {...cf("players")} /></Field>
            <Field label="Customer name" error={confirmErr.name}><input className="input" autoComplete="off" placeholder="As given on WhatsApp" {...cf("name")} /></Field>
            <Field label="Mobile" error={confirmErr.phone} info="If it matches a registered player, the booking and loyalty points go to their account."><input className="input" type="tel" inputMode="tel" autoComplete="off" {...cf("phone")} /></Field>
            <Field label="Email (for the e-ticket)" className="full" error={confirmErr.email}><input className="input" type="email" autoComplete="off" {...cf("email")} /></Field>
            <p className="hint full">{confirm.lead.account ? <>Goes to <b>{confirm.lead.account.full_name}</b>'s account (they sent it signed in). </> : null}The booking is created as <b>approved</b> (you've agreed it in the chat) and the PDF ticket is emailed if an email is set.</p>
          </form>
        )}
      </Modal>
      <PersonDetail id={person} onClose={() => setPerson(null)} />
    </div>
  );
}

/* ───────────────────────── feedback inbox ───────────────────────── */
export function AdminFeedback() {
  const toast = useToast();
  const [tab, setTab] = useState("new");
  const [data, setData] = useState(null);
  useSeo({ title: "Feedback & reviews", noindex: true });
  const load = useCallback(() => {
    setData(null);
    api.get("/admin/feedback", { params: { status: tab === "all" ? undefined : tab, limit: 200 } }).then((r) => setData(r.data)).catch(() => setData({ results: [], count: 0 }));
  }, [tab]);
  useEffect(load, [load]);
  const publish = async (f) => {
    try { await api.patch(`/admin/feedback/${f.id}`, { published: !f.published }); toast.ok(f.published ? "Removed from the Reviews page" : "Now showing on the Reviews page"); load(); } catch (e) { toast.error(e.message); }
  };
  const set = async (f, status) => {
    try { await api.patch(`/admin/feedback/${f.id}`, { status }); load(); } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Stat icon={Star} label="Average rating" value={data?.average ?? "—"} hint="From all star ratings" tone="warn" />
        <Stat icon={Mail} label="Unread" value={data?.unread ?? "—"} hint="New messages" i={1} />
      </div>
      <Segmented value={tab} onChange={setTab} layoutId="fbtab" options={[{ value: "new", label: "New" }, { value: "read", label: "Read" }, { value: "resolved", label: "Resolved" }, { value: "all", label: "All" }]} />
      {!data ? <Skeleton h={200} /> : !data.results.length ? <Empty icon="Inbox" title="No feedback here" /> : (
        <div className="stack" style={{ gap: 10 }}>
          {data.results.map((f) => (
            <motion.div key={f.id} layout className="card" style={{ padding: 16 }}>
              <div className="row between wrap">
                <div className="row" style={{ gap: 4, color: "var(--star)" }}>
                  {f.rating ? Array.from({ length: 5 }, (_, k) => <Star key={k} size={16} fill={k < f.rating ? "currentColor" : "none"} />) : <span className="hint">No rating</span>}
                  {f.sent_to_google && <span className="pill ice" style={{ marginLeft: 8 }}>Also sent to Google</span>}
                </div>
                <span className="hint">{fmtDateTime(f.created_at)}</span>
              </div>
              {f.message && <Expandable height={110} title="Feedback" className="fb-msg"><p style={{ marginTop: 10, whiteSpace: "pre-line" }}>{f.message}</p></Expandable>}
              <div className="row between wrap" style={{ marginTop: 10 }}>
                <span className="hint">{f.user_name || f.name || "Anonymous"}{f.contact ? ` · ${f.contact}` : ""}</span>
                <div className="row" style={{ gap: 6 }}>
                  {f.message && <button className={`btn sm ${f.published ? "outline" : ""}`} onClick={() => publish(f)} title="Show this review on the public Reviews page">{f.published ? "On website ✓" : "Show on website"}</button>}
                  {f.status !== "read" && <button className="btn sm" onClick={() => set(f, "read")}>Mark read</button>}
                  {f.status !== "resolved" && <button className="btn sm primary" onClick={() => set(f, "resolved")}>Resolved</button>}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── finance ───────────────────────── */
// Suggested categories. Staff can also type any new one; categories already used are suggested first.
const CATS = {
  income: ["Walk-in sessions (cash)", "Food & drinks", "Snacks & beverages", "Birthday parties", "Private screenings", "Tournament entry fees",
    "Event fees", "Corporate bookings", "Merchandise", "Gift cards", "Sponsorship", "Advertising", "Deposits", "Refund received", "Other income"],
  expense: ["Rent", "Salaries", "Staff incentives", "Electricity", "Water", "Internet", "Phone & mobile", "Games & subscriptions",
    "PlayStation Plus / online", "Consoles & controllers", "Equipment", "Repairs & maintenance", "Furniture & interior", "Cleaning & housekeeping",
    "Snacks stock", "Kitchen supplies", "Gas / LPG", "Marketing", "Social media ads", "Printing & stationery", "Software & website",
    "Bank & payment charges", "Taxes & GST", "Licences & permits", "Insurance", "Security", "Transport & delivery", "Events & prizes",
    "Refunds to customers", "Loan / EMI", "Other expense"],
};

function FinanceModal({ entry, onClose, onSaved }) {
  const toast = useToast();
  const isNew = entry === "new";
  const [f, setF] = useState(() => isNew
    ? { date: isoDate(new Date()), kind: "expense", category: "", title: "", amount: "", note: "" }
    : { date: entry.date, kind: entry.kind, category: entry.category || "", title: entry.title, amount: entry.amount, note: entry.note || "" });
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState({ income: [], expense: [] });
  useEffect(() => { api.get("/admin/finance/categories", { silent: true }).then((r) => setUsed(r.data)).catch(() => {}); }, []);
  const catOptions = useMemo(() => {
    const before = used[f.kind] || [];
    return [...(before.length ? [{ group: "Used before" }, ...before] : []), { group: "Suggestions" }, ...CATS[f.kind]];
  }, [used, f.kind]);
  const save = async (e) => {
    e?.preventDefault();
    if (!f.title.trim() || !f.amount) { toast.error("Add a description and an amount."); return; }
    if (!f.category.trim()) { toast.error("Pick a category or type a new one."); return; }
    setBusy(true);
    try {
      if (isNew) await api.post("/admin/finance", f); else await api.patch(`/admin/finance/${entry.id}`, f);
      toast.ok(isNew ? "Entry added" : "Entry updated");
      onSaved(); onClose();
    } catch (ex) { toast.error(ex.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? "Add income or expense" : "Update entry"} subtitle={isNew ? "It appears in the ledger and the profit figures straight away." : `Added by ${entry.created_by_name || "—"} on ${fmtDateTime(entry.created_at)}`}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><Button className="primary" loading={busy} onClick={save}>{isNew ? "Add entry" : "Save changes"}</Button></>}>
      <form className="form-grid" onSubmit={save}>
        <Field label="Type" className="full">
          <Segmented value={f.kind} onChange={(k) => setF({ ...f, kind: k, category: "" })} layoutId="fin-kind" options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} />
        </Field>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Category" required info="Type to search, or type a new category and pick “Add”. New ones are suggested next time.">
          <Combobox value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v }))} options={catOptions}
            placeholder={f.kind === "expense" ? "e.g. Electricity" : "e.g. Birthday parties"} aria-label="Category" addLabel="Add category" />
        </Field>
        <Field label="Description" required className="full"><input className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={f.kind === "expense" ? "e.g. KSEB bill — November" : "e.g. Birthday party snacks"} /></Field>
        <Field label="Amount (₹)" required><input className="input" type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Note (optional)"><input className="input" value={f.note} maxLength={255} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Bill no., vendor…" /></Field>
      </form>
    </Modal>
  );
}

export function AdminFinance() {
  const confirm = useConfirm();
  const today = new Date();
  const [range, setRange] = useState({ from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: isoDate(today) });
  const [sum, setSum] = useState(null);
  const [rows, setRows] = useState(null);
  const [kind, setKind] = useState("");
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  useSeo({ title: "Revenue & expenses", noindex: true });
  const load = useCallback(() => {
    api.get("/admin/finance-summary", { params: range }).then((r) => setSum(r.data)).catch(() => {});
    api.get("/admin/finance", { params: { ...range, ...(kind ? { kind } : {}) } }).then((r) => setRows(r.data)).catch(() => setRows([]));
  }, [range, kind]);
  useEffect(() => { load(); }, [load]);
  const remove = async (r) => { if (!(await confirm({ title: `Delete “${r.title}”?`, message: "This can't be undone.", confirmLabel: "Delete entry", danger: true }))) return; try { await api.delete(`/admin/finance/${r.id}`); toast.ok("Entry deleted"); load(); } catch (e) { toast.error(e.message); } };
  const totals = useMemo(() => ({
    inc: (rows || []).filter((r) => r.kind === "income").reduce((a, r) => a + Number(r.amount), 0),
    exp: (rows || []).filter((r) => r.kind === "expense").reduce((a, r) => a + Number(r.amount), 0),
  }), [rows]);
  const presets = [["This month", new Date(today.getFullYear(), today.getMonth(), 1)], ["Last 30 days", new Date(Date.now() - 29 * 864e5)], ["This year", new Date(today.getFullYear(), 0, 1)]];
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="toolbar">
        <div className="row wrap" style={{ gap: 8 }}>
          {presets.map(([l, d]) => <button key={l} className={`btn sm ${range.from === isoDate(d) ? "primary" : ""}`} onClick={() => setRange({ from: isoDate(d), to: isoDate(today) })}>{l}</button>)}
          <input type="date" className="input date-sm" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />
          <span className="hint">to</span>
          <input type="date" className="input date-sm" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
        </div>
        <button className="btn primary toolbar-end" onClick={() => setEdit("new")}><Plus size={16} /> Add entry</button>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <Stat label="Booking revenue" value={inr(sum?.booking_revenue)} hint="Paid bookings (automatic)" tone="ice" />
        <Stat label="Other income" value={inr(sum?.other_income)} hint="From the ledger" tone="mint" i={1} />
        <Stat label="Expenses" value={inr(sum?.expenses)} hint="From the ledger" tone="danger" i={2} />
        <Stat label={Number(sum?.profit) >= 0 ? "Profit" : "Loss"} value={inr(Math.abs(sum?.profit || 0))} hint={`Margin ${sum?.margin ?? 0}%`} tone={Number(sum?.profit) >= 0 ? "lime" : "danger"} i={3} />
        <Stat label="Unpaid (due)" value={inr(sum?.unpaid_due)} hint="Approved but not yet paid" tone="warn" i={4} />
      </div>
      <Panel title="Monthly overview — last 12 months" info="Booking revenue comes from bookings marked paid. Other income and expenses come from the ledger.">
        <div style={{ height: 260 }}>
          <ResponsiveContainer>
            <BarChart data={sum?.monthly || []} margin={{ left: -6 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="month" stroke="var(--muted)" fontSize={11} tickLine={false} />
              <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} />
              <Tooltip {...tooltipStyle} formatter={(v) => inr(v)} cursor={{ fill: "var(--surface-2)" }} />
              <Legend />
              <Bar dataKey="bookings" name="Bookings" stackId="in" fill="var(--ice)" />
              <Bar dataKey="income" name="Other income" stackId="in" fill="var(--mint)" radius={[6, 6, 0, 0]} />
              <Bar dataKey="expense" name="Expenses" fill="var(--danger)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Ledger" info="Every entry shows who added it and who last changed it." action={
        <Segmented value={kind} onChange={setKind} layoutId="fin-filter" options={[{ value: "", label: "All" }, { value: "income", label: "Income" }, { value: "expense", label: "Expenses" }]} />
      }>
        {!rows ? <SkeletonTable rows={4} cols={4} /> : !rows.length ? <Empty icon="Receipt" title="No entries in this period" action={<button className="btn primary" onClick={() => setEdit("new")}><Plus size={15} /> Add entry</button>} /> : (
          <>
            <div className="table-wrap stack-sm">
              <table className="t">
                <thead><tr><th>Date</th><th>Entry</th><th className="hide-sm">Added</th><th className="hide-sm">Last updated</th><th style={{ textAlign: "right" }}>Amount</th><th className="t-actions">Actions</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td data-l="Date" style={{ whiteSpace: "nowrap" }}>{fmtDate(r.date, { day: "numeric", month: "short", year: "numeric" })}</td>
                      <td className="t-main"><b>{r.title}</b><div className="hint"><span className={`pill ${r.kind === "income" ? "success" : "danger"}`} style={{ padding: "1px 7px", fontSize: 11 }}>{r.kind}</span> {r.category}{r.note ? ` · ${r.note}` : ""}</div></td>
                      <td className="hide-sm"><span className="audit">{r.created_by_name || "—"}<small>{fmtDateTime(r.created_at)}</small></span></td>
                      <td className="hide-sm"><span className="audit">{r.updated_by_name || r.created_by_name || "—"}<small>{fmtDateTime(r.updated_at || r.created_at)}</small></span></td>
                      <td className="t-end mono" style={{ textAlign: "right", whiteSpace: "nowrap", fontWeight: 800, color: r.kind === "income" ? "var(--success)" : "var(--danger)" }}>{r.kind === "income" ? "+" : "−"}{inr(r.amount)}</td>
                      <td className="t-actions"><div className="act-group">
                        <button className="btn sm" onClick={() => setEdit(r)}><Pencil size={14} /><span className="hide-sm">Update</span></button>
                        <button className="btn sm danger" onClick={() => remove(r)}><Trash2 size={14} /><span className="hide-sm">Delete</span></button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ledger-total"><span>Income <b className="mono" style={{ color: "var(--success)" }}>{inr(totals.inc)}</b></span><span>Expenses <b className="mono" style={{ color: "var(--danger)" }}>{inr(totals.exp)}</b></span><span>Net <b className="mono">{inr(totals.inc - totals.exp)}</b></span></div>
          </>
        )}
      </Panel>
      {edit && <FinanceModal entry={edit} onClose={() => setEdit(null)} onSaved={load} />}
    </div>
  );
}

/* ───────────────────────── logs ───────────────────────── */
export function AdminLogs() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [level, setLevel] = useState("");
  const [who, setWho] = useState("");
  const [visitor, setVisitor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  useSeo({ title: "Activity logs", noindex: true });
  useEffect(() => {
    const t = setTimeout(() => api.get("/admin/logs", { params: { q, category: cat, level, who, visitor: visitor || undefined, from: from || undefined, to: to || undefined, offset, limit: 50 } })
      .then((r) => setData(r.data)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q, cat, level, who, visitor, from, to, offset]);
  const reset = (fn) => (v) => { fn(v); setOffset(0); };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        <div className="input-wrap" style={{ flex: "1 1 240px", maxWidth: 380 }}><Search size={17} /><input className="input" placeholder="Search action, person, IP" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} /></div>
        <Select className="select" style={{ width: 170 }} value={cat} onChange={(e) => { setCat(e.target.value); setOffset(0); }}><option value="">All areas</option>{(data?.categories || []).map((c) => <option key={c}>{c}</option>)}</Select>
        <Segmented value={level} onChange={(v) => { setLevel(v); setOffset(0); }} options={[{ value: "", label: "All" }, { value: "warning", label: "Warnings" }, { value: "error", label: "Errors" }]} layoutId="lvl" />
      </div>
      <div className="row wrap" style={{ gap: 10 }}>
        <Segmented value={who} onChange={reset(setWho)} layoutId="log-who" options={[
          { value: "", label: "Everyone" }, { value: "staff", label: "Staff" }, { value: "players", label: "Players" },
          { value: "visitors", label: "Visitors" }, { value: "system", label: "System" },
        ]} />
        <div className="row wrap" style={{ gap: 8 }}>
          <label className="row" style={{ gap: 6, flexWrap: "nowrap" }}><span className="hint">From</span><input className="input" type="date" aria-label="From date" style={{ width: 150 }} value={from} onChange={(e) => reset(setFrom)(e.target.value)} /></label>
          <label className="row" style={{ gap: 6, flexWrap: "nowrap" }}><span className="hint">To</span><input className="input" type="date" aria-label="To date" style={{ width: 150 }} value={to} onChange={(e) => reset(setTo)(e.target.value)} /></label>
        </div>
        {visitor && <button className="btn sm" onClick={() => reset(setVisitor)("")}>Visitor {visitor.slice(0, 8)}… <XCircle size={14} /></button>}
      </div>
      {!data ? <SkeletonTable rows={8} cols={3} /> : (
        <div className="table-wrap stack-sm"><table className="t">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>{data.results.map((l) => (
            <tr key={l.id}>
              <td data-l="When" className="hint" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(l.created_at)}</td>
              <td data-l="Who">{l.actor_label}{l.meta?.visitor_id && !l.actor && <div><button className="btn sm ghost" style={{ padding: "0 6px", minHeight: 0 }} onClick={() => reset(setVisitor)(l.meta.visitor_id)} title="Show everything this visitor did">{l.meta.visitor_id.slice(0, 8)}…</button></div>}</td>
              <td className="t-main"><span className={`pill ${l.level === "warning" ? "warn" : l.level === "error" ? "danger" : ""}`}>{l.category}</span> <b>{l.action.replace(/_/g, " ")}</b><div className="hint">{l.target}</div></td>
              <td data-l="Details" className="hint" style={{ maxWidth: 280, wordBreak: "break-word" }}><Expandable height={60} title="Log details">{Object.entries(l.meta || {}).filter(([k, v]) => v !== null && v !== "" && k !== "visitor_id").map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ")}</Expandable></td>
              <td data-l="IP" className="mono hint">{l.ip}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {data && data.count > 50 && (
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn sm" disabled={!offset} onClick={() => setOffset(offset - 50)}>Newer</button>
          <span className="hint">{offset + 1}–{Math.min(offset + 50, data.count)} of {data.count}</span>
          <button className="btn sm" disabled={offset + 50 >= data.count} onClick={() => setOffset(offset + 50)}>Older</button>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── vitals (backend + frontend) ───────────────────────── */
const ICON = { ok: <CheckCircle2 size={18} style={{ color: "var(--mint)" }} />, warn: <AlertTriangle size={18} style={{ color: "var(--warn)" }} />, down: <XCircle size={18} style={{ color: "var(--danger)" }} /> };

function useFrontendVitals() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0, raf, last = performance.now();
    const loop = (t) => { frames++; if (t - last >= 1000) { setFps(frames); frames = 0; last = t; } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const nav = performance.getEntriesByType("navigation")[0];
  const mem = performance.memory;
  const conn = navigator.connection;
  return {
    fps,
    load: nav ? Math.round(nav.loadEventEnd - nav.startTime) : null,
    ttfb: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
    memory: mem ? `${bytes(mem.usedJSHeapSize)} / ${bytes(mem.jsHeapSizeLimit)}` : "n/a (browser)",
    network: conn ? `${conn.effectiveType || "?"} · ${conn.downlink ?? "?"} Mbps · ${conn.rtt ?? "?"} ms RTT` : navigator.onLine ? "online" : "offline",
    online: navigator.onLine,
    resources: performance.getEntriesByType("resource").length,
  };
}

/* ───────── vitals: server detail (CPU, memory, storage, database, Redis, Celery, uptime, version) ───────── */
const dur = (s) => {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const pctText = (p) => (p == null ? "—" : `${Math.round(p)}%`);
const SYS_SOURCE = "Read live from the API server on every refresh (psutil, with /proc and the standard library as fallback).";

function KV({ rows }) {
  return <div className="kv-grid">{rows.map(([l, v]) => <div key={l} className="kv"><span className="hint">{l}</span><b className="mono">{v ?? "—"}</b></div>)}</div>;
}

function UsageLine({ label, used, total, percent, note }) {
  return (
    <div className="vol">
      <div className="row between" style={{ gap: 8, fontSize: 13.5 }}><b>{label}</b><span className="mono">{total ? `${bytes(used)} / ${bytes(total)} · ${pctText(percent)}` : "—"}</span></div>
      {total ? <Meter percent={percent} label={`${label} ${pctText(percent)} used`} /> : null}
      {note && <span className="vol-path">{note}</span>}
    </div>
  );
}

function ServerDetail({ s }) {
  const { cpu = {}, memory = {}, volumes = { named: [], mounts: [] }, database: db = {}, redis = {}, celery = {}, uptime = {}, version = {} } = s;
  return (
    <>
      {!s.psutil && <div className="card" style={{ padding: 12, background: "var(--warn-soft)" }}><AlertTriangle size={16} style={{ color: "var(--warn)", verticalAlign: -3 }} /> psutil isn't installed on the server, so some numbers are estimates or missing. Install it from requirements.txt.</div>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" }}>
        <Panel title={<><Cpu size={16} /> CPU</>} info={<InfoText what="Processor cores, how busy they are right now and the load average (jobs waiting for a core; above the core count means the server is overloaded)." when="Usage: since the last refresh. Load: last 1, 5 and 15 minutes" source={SYS_SOURCE} />}>
          <div className="row between" style={{ fontSize: 13.5, marginBottom: 6 }}><span>Usage{cpu.estimated ? " (estimated from load)" : ""}</span><b className="mono">{pctText(cpu.percent)}</b></div>
          <Meter percent={cpu.percent} label="CPU usage" />
          <div style={{ marginTop: 12 }}><KV rows={[["Cores", cpu.physical ? `${cpu.count} (${cpu.physical} physical)` : cpu.count], ["Load average", cpu.load_avg ? cpu.load_avg.join(" · ") : "n/a"]]} /></div>
        </Panel>
        <Panel title={<><MemoryStick size={16} /> Memory</>} info={<InfoText what="RAM in use and still available, swap (disk used as overflow memory — heavy use slows everything down) and how much this API process uses." when="Right now" source={SYS_SOURCE} />}>
          <div className="stack" style={{ gap: 8 }}>
            <UsageLine label="RAM" used={memory.ram?.used} total={memory.ram?.total} percent={memory.ram?.percent} note={memory.ram ? `${bytes(memory.ram.available)} available` : "Not available"} />
            <UsageLine label="Swap" used={memory.swap?.used} total={memory.swap?.total} percent={memory.swap?.percent} note={memory.swap && !memory.swap.total ? "No swap configured" : ""} />
            <KV rows={[["This API process", memory.process_rss != null ? bytes(memory.process_rss) : "—"], ["Process id", memory.process_pid]]} />
          </div>
        </Panel>
      </div>
      <Panel title={<><HardDrive size={16} /> Storage</>} info={<InfoText what="Space on each disk the app uses: the app's own disk, the database data, uploads and backups, then every mounted volume the server can see. Bars turn amber at 75% and red at 90%." when="Right now" source={`${SYS_SOURCE} Uploads are stored encrypted inside the database, so they count towards the database size.`} />}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 8 }}>
          {volumes.named.map((v) => <UsageLine key={v.key} label={v.label} used={v.used} total={v.total} percent={v.percent} note={v.note || v.path} />)}
        </div>
        {volumes.mounts.length > 0 && (
          <>
            <h4 className="hint" style={{ margin: "14px 0 8px", fontWeight: 700 }}>All mounted volumes</h4>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 8 }}>
              {volumes.mounts.map((v) => <UsageLine key={v.mount + v.device} label={v.mount} used={v.used} total={v.total} percent={v.percent} note={[v.device, v.fstype].filter(Boolean).join(" · ")} />)}
            </div>
          </>
        )}
      </Panel>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" }}>
        <Panel title={<><Database size={16} /> Database</>} info={<InfoText what="Database engine, total size on disk (PostgreSQL pg_database_size, or the SQLite file), open connections and the largest tables. Encrypted uploads live inside it." when="Right now" source="Queried from the database on every refresh" />}>
          <KV rows={[["Engine", `${db.vendor || "—"}${db.version ? ` ${db.version}` : ""}`], ["Size", db.size != null ? bytes(db.size) : "—"], ["Connections", db.connections], ["Encrypted files", db.files != null ? `${db.files} · ${bytes(db.files_bytes || 0)}` : "—"]]} />
          {db.tables?.length > 0 && <div style={{ marginTop: 12 }}><TopList rows={db.tables.map((t) => ({ key: t.name, label: t.name, value: Math.round(t.size / 1024) }))} unit=" KB" /></div>}
        </Panel>
        <Panel title={<><Layers size={16} /> Redis & Celery</>} info={<InfoText what="Redis holds the cache, rate limits, live-café updates and the background-job queue. Celery workers run background jobs (emails, backups, reminders); 0 workers means those jobs wait." when="Right now" source="Redis INFO and a Celery worker ping" />}>
          {!redis.configured ? <p className="muted" style={{ marginBottom: 10 }}>Redis isn't configured: the cache is in memory and jobs run inline.</p>
            : redis.ok === false ? <p style={{ color: "var(--danger)", marginBottom: 10 }}>Redis is unreachable ({redis.error}).</p>
              : (
                <div className="stack" style={{ gap: 8, marginBottom: 10 }}>
                  <UsageLine label="Redis memory" used={redis.used_memory} total={redis.max_memory} percent={redis.max_memory ? (redis.used_memory / redis.max_memory) * 100 : null}
                    note={`${bytes(redis.used_memory || 0)} used · peak ${bytes(redis.peak_memory || 0)}${redis.max_memory ? "" : " · no memory limit set"}`} />
                  <KV rows={[["Version", redis.version], ["Clients", redis.clients], ["Keys", redis.keys], ["Up for", dur(redis.uptime_seconds)]]} />
                </div>
              )}
          <KV rows={[["Celery workers", celery.eager ? "inline (no workers)" : celery.workers ?? "—"], ["Job mode", celery.eager ? "Inline" : "Queue"]]} />
        </Panel>
        <Panel title={<><Clock3 size={16} /> Uptime & version</>} info={<InfoText what="How long the API process, its container and the host machine have been running, and which version of the app is deployed." when="Right now" source="The API server (APP_VERSION / GIT_COMMIT settings for the version)" />}>
          <KV rows={[["API process", dur(uptime.app_seconds)], ["Container", dur(uptime.container_seconds)], ["Host", dur(uptime.host_seconds)],
            ["App version", `${version.app || "—"}${version.commit ? ` (${version.commit})` : ""}`], ["Python", version.python], ["Django", version.django],
            ["OS", version.os], ["Host name", version.host], ["In Docker", version.in_docker ? "Yes" : "No"], ["psutil", version.psutil || "not installed"]]} />
        </Panel>
      </div>
    </>
  );
}

/* ───────── vitals: crash reports (server 500s + browser crashes) ───────── */
const CRASH_LIMIT = 20;

function CrashDetail({ id, onClose, onChanged }) {
  const toast = useToast();
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setR(null); if (id) api.get(`/admin/errors/${id}`).then((x) => setR(x.data)).catch(() => onClose()); }, [id, onClose]);
  const toggle = async () => {
    setBusy(true);
    try {
      const x = await api.post(`/admin/errors/${id}`, { resolved: !r.resolved });
      setR(x.data);
      toast.ok(x.data.resolved ? "Marked as resolved" : "Opened again");
      onChanged();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!id} onClose={onClose} wide icon={<Bug size={18} />} title={r ? r.exc_type || "Crash" : "Crash report"}
      subtitle={r ? `${r.source === "server" ? "Server" : "Browser"} · ${r.occurrences}× · last ${fmtDateTime(r.last_seen_at)}` : ""}
      footer={r && <Button className={r.resolved ? "" : "primary"} loading={busy} onClick={toggle}>{r.resolved ? "Open again" : <><CheckCircle2 size={16} /> Mark resolved</>}</Button>}>
      {!r ? <Skeleton h={240} /> : (
        <div className="stack" style={{ gap: 12 }}>
          <p className="crash-msg"><b>{r.message}</b></p>
          <p className="hint mono" style={{ overflowWrap: "anywhere" }}>{r.method ? `${r.method} ` : ""}{r.path || "—"}</p>
          <KV rows={[["First seen", fmtDateTime(r.created_at)], ["Occurrences", r.occurrences],
            ["Signed-in user", r.user ? `${r.user.name} (${r.user.role})` : "Visitor / none"], ["App version", r.release || "—"],
            ["Status", r.resolved ? `Resolved by ${r.resolved_by || "—"} ${r.resolved_at ? timeAgo(r.resolved_at) : ""}` : "Open"]]} />
          {r.user_agent && <p className="hint" style={{ overflowWrap: "anywhere" }}>{r.user_agent}</p>}
          <div>
            <div className="row between" style={{ marginBottom: 6 }}><b style={{ fontSize: 14 }}>{r.source === "server" ? "Traceback" : "Stack trace"}</b><span className="hint">Trimmed and scrubbed of emails, numbers and secrets</span></div>
            <Expandable height={260} title={r.source === "server" ? "Traceback" : "Stack trace"} sheet={false}><pre className="traceback">{r.traceback || "No stack trace was sent."}</pre></Expandable>
          </div>
        </div>
      )}
    </Modal>
  );
}

function CrashReports({ refreshKey }) {
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  const load = useCallback(() => api.get("/admin/errors", { silent: true, params: { source: source || undefined, status, q: q || undefined, offset, limit: CRASH_LIMIT } })
    .then((r) => { setData(r.data); setFailed(false); }).catch(() => setFailed(true)), [source, status, q, offset]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q, refreshKey]);
  useEffect(() => { setOffset(0); }, [source, status, q]);
  useEffect(() => { if (data && window.location.hash === "#crashes") ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [!!data]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = data?.counts;
  const closeDetail = useCallback(() => setOpen(null), []);
  return (
    <div id="crashes" ref={ref} style={{ scrollMarginTop: 80 }}>
      <Panel title={<><Bug size={16} /> Crash reports</>}
        action={c && <div className="row" style={{ gap: 6 }}><span className={`pill ${c.open ? "danger" : "success"}`}>{c.open} open</span><span className="pill">{c.last_24h} in 24h</span></div>}
        info={<InfoText what="Unhandled server errors (HTTP 500) and crashes in visitors' browsers. Identical crashes are grouped with a count. Open one to see the trimmed traceback, then mark it resolved once fixed; if it happens again it opens a new report. Never stores passwords, tokens, form values or request bodies." when={`Newest reports first; the newest 500 are kept, resolved ones for 90 days`} source="The API server's error handler, and the website's error boundary, window.onerror and unhandled promise rejections (rate-limited)" />}>
        <div className="row wrap" style={{ gap: 10, marginBottom: 12 }}>
          <Segmented value={status} onChange={setStatus} layoutId="crash-status" options={[{ value: "open", label: "Open" }, { value: "resolved", label: "Resolved" }, { value: "all", label: "All" }]} />
          <Segmented value={source} onChange={setSource} layoutId="crash-source" options={[{ value: "", label: "Everywhere" }, { value: "server", label: `Server${c ? ` · ${c.server_open}` : ""}` }, { value: "browser", label: `Browser${c ? ` · ${c.browser_open}` : ""}` }]} />
          <div className="input-wrap" style={{ flex: "1 1 200px", maxWidth: 320 }}><Search size={17} /><input className="input" aria-label="Search crash reports" placeholder="Search message, type or path" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {!data ? (failed ? <Empty icon="Inbox" title="Couldn't load crash reports" action={<button className="btn" onClick={load}><RefreshCcw size={15} /> Try again</button>} /> : <Skeleton h={180} />)
          : !data.results.length ? <Empty icon="Sparkles" title={status === "open" ? "No open crashes" : "Nothing here"}>{status === "open" ? "Nothing has crashed since the last fix. Nice." : "Try another filter."}</Empty> : (
            <div className="stack" style={{ gap: 6 }}>
              {data.results.map((r) => (
                <button key={r.id} type="button" className={`crash-row ${r.resolved ? "resolved" : ""}`} onClick={() => setOpen(r.id)}>
                  <span className={`pill ${r.source === "server" ? "danger" : "warn"}`}>{r.source}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="crash-msg"><b>{r.exc_type}</b> <span className="muted">{r.message}</span></div>
                    <div className="hint">{r.method ? `${r.method} ` : ""}{r.path || "—"} · {timeAgo(r.last_seen_at)}{r.user ? ` · ${r.user.name}` : ""}</div>
                  </div>
                  <span className="pill mono" title="Occurrences">{r.occurrences}×</span>
                  {r.resolved && <CheckCircle2 size={16} style={{ color: "var(--success)", flex: "none" }} aria-label="Resolved" />}
                </button>
              ))}
            </div>
          )}
        {data && data.count > CRASH_LIMIT && (
          <div className="row" style={{ justifyContent: "center", marginTop: 10 }}>
            <button className="btn sm" disabled={!offset} onClick={() => setOffset(offset - CRASH_LIMIT)}>Newer</button>
            <span className="hint">{offset + 1}–{Math.min(offset + CRASH_LIMIT, data.count)} of {data.count}</span>
            <button className="btn sm" disabled={offset + CRASH_LIMIT >= data.count} onClick={() => setOffset(offset + CRASH_LIMIT)}>Older</button>
          </div>
        )}
      </Panel>
      <CrashDetail id={open} onClose={closeDetail} onChanged={load} />
    </div>
  );
}

export function AdminVitals() {
  const { can } = useAuth();
  const [v, setV] = useState(null);
  const [pings, setPings] = useState([]);
  const [auto, setAuto] = useState(true);
  const fe = useFrontendVitals();
  useSeo({ title: "System vitals", noindex: true });
  const load = useCallback(async () => {
    const t0 = performance.now();
    let ok = true;
    try { await fetch(`${API_URL}/health`, { cache: "no-store" }); } catch { ok = false; }
    const ms = Math.round(performance.now() - t0);
    setPings((p) => [...p.slice(-39), { t: new Date().toLocaleTimeString("en-IN", { minute: "2-digit", second: "2-digit" }), ms: ok ? ms : null }]);
    api.get("/admin/vitals", { silent: true }).then((r) => setV(r.data)).catch(() => {});
  }, []);
  useEffect(() => { load(); if (!auto) return; const t = setInterval(load, LIMITS.vitalsRefreshMs); return () => clearInterval(t); }, [load, auto]);
  const overall = !v ? null : v.checks.some((c) => c.status === "down") ? "down" : v.checks.some((c) => c.status === "warn") ? "warn" : "ok";
  const up = v?.server.uptime_seconds || 0;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row wrap between">
        <div className="row" style={{ gap: 12 }}>
          <span className="avatar loop-beat" style={{ width: 48, height: 48, borderRadius: 16, background: overall === "ok" ? "var(--mint)" : overall === "down" ? "var(--danger)" : "var(--warn)", color: overall === "ok" ? "var(--on-secondary)" : undefined }}><Activity size={22} /></span>
          <div><h2 style={{ fontSize: 22 }}>{overall === "ok" ? "All systems normal" : overall === "down" ? "Something is down" : overall ? "Needs attention" : "Checking…"}</h2><div className="hint">Updates every {LIMITS.vitalsRefreshMs / 1000}s · server uptime {Math.floor(up / 3600)}h {Math.floor((up % 3600) / 60)}m</div></div>
        </div>
        <div className="row"><label className="check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto refresh</label><button className="btn sm" onClick={load}><RefreshCcw size={14} /> Refresh</button></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))" }}>
        <Panel title={<><Server size={16} /> Backend services</>} info="Readiness of the database, cache, task queue and configuration. Secrets are never shown — only whether they're set.">
          {!v ? <Skeleton h={220} /> : (
            <div className="stack" style={{ gap: 8 }}>
              {v.checks.map((c) => (
                <div key={c.name} className="row" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--surface-2)" }}>
                  {ICON[c.status]}<b style={{ flex: 1 }}>{c.name}</b><span className="hint" style={{ textAlign: "right" }}>{c.detail}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title={<><Monitor size={16} /> This browser (frontend)</>} info="Measured live in your browser right now.">
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[["Frame rate", `${fe.fps} fps`, fe.fps >= 50 ? "ok" : "warn"], ["Page load", fe.load != null ? `${fe.load} ms` : "—", fe.load < 3000 ? "ok" : "warn"], ["First byte", fe.ttfb != null ? `${fe.ttfb} ms` : "—", "ok"],
              ["JS memory", fe.memory, "ok"], ["Network", fe.network, fe.online ? "ok" : "down"], ["API ping", pings.at(-1)?.ms != null ? `${pings.at(-1).ms} ms` : "no reply", pings.at(-1)?.ms != null ? (pings.at(-1).ms < 500 ? "ok" : "warn") : "down"]].map(([l, val, s]) => (
              <div key={l} className="card" style={{ padding: 12, background: "var(--surface-2)" }}><div className="row between"><span className="hint">{l}</span>{ICON[s]}</div><b style={{ fontSize: 14 }}>{val}</b></div>
            ))}
          </div>
        </Panel>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))" }}>
        <Panel title={<><Wifi size={16} /> API response time (from your browser)</>}>
          <div style={{ height: 180 }}>
            <ResponsiveContainer>
              <LineChart data={pings} margin={{ left: -20 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="t" stroke="var(--muted)" fontSize={10} tickLine={false} />
                <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} />
                <Tooltip {...tooltipStyle} formatter={(x) => `${x} ms`} />
                <Line type="monotone" dataKey="ms" stroke="var(--ice)" strokeWidth={2.5} dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title={<><Gauge size={16} /> Server requests (last 5 min)</>}>
          {!v ? <Skeleton h={160} /> : (
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
              {[["Requests", v.requests.last_5_min], ["p50", `${v.requests.p50_ms} ms`], ["p95", `${v.requests.p95_ms} ms`], ["5xx errors", v.requests.errors_5xx], ["4xx", v.requests.client_errors], ["Warnings 24h", v.warnings_24h]].map(([l, val]) => (
                <div key={l} className="card" style={{ padding: 12, background: "var(--surface-2)" }}><div className="hint">{l}</div><b className="mono" style={{ fontSize: 18 }}>{val}</b></div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      {v?.system ? <ServerDetail s={v.system} /> : !v && <Skeleton h={260} />}
      {can("visitors") && <ViewCountsSection />}
      <CrashReports refreshKey={v?.crashes?.open} />
    </div>
  );
}

/* ───────────────────────── backups ───────────────────────── */
export function AdminBackups() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [scope, setScope] = useState("full");
  const [range, setRange] = useState({ from: isoDate(new Date(Date.now() - 30 * 864e5)), to: isoDate(new Date()) });
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState(null);
  const [confirmText, setConfirmText] = useState("");
  const fileRef = useRef();
  useSeo({ title: "Backups", noindex: true });
  const load = useCallback(() => api.get("/admin/backups").then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const make = async () => {
    setBusy("make");
    try { const name = await download("/admin/backups", "dqd-backup.dqdbak", { method: "post", data: scope === "full" ? { scope } : { scope, ...range } }); toast.ok(`Downloaded ${name}`); load(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const restore = async () => {
    const fd = new FormData(); fd.append("file", file); fd.append("confirm", confirmText);
    setBusy("restore");
    try { const r = await api.post("/admin/backups/restore", fd, { timeout: 300000 }); toast.ok(`Restored ${r.data.restored} records. A safety copy was saved first.`); setFile(null); setConfirmText(""); load(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const monthly = async () => { setBusy("monthly"); try { await api.post("/admin/backups/run-monthly"); toast.ok("Last month's backup is being emailed"); load(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  return (
    <div className="stack" style={{ gap: 16 }}>
      {data && !data.passphrase_set && <div className="pill warn" style={{ borderRadius: 14, padding: 12 }}><AlertTriangle size={15} /> BACKUP_PASSPHRASE isn't set in the server .env — backups use a fallback key. Set it and keep it safe.</div>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", alignItems: "start" }}>
        <Panel title={<><Download size={16} /> Download a backup</>} info="Backups are encrypted (.dqdbak). They include everything — accounts, bookings, uploaded images, settings and logs.">
          <div className="stack">
            <Segmented value={scope} onChange={setScope} options={[{ value: "full", label: "Complete" }, { value: "range", label: "Date range" }]} layoutId="bkscope" />
            {scope === "range" && (
              <div className="form-grid">
                <Field label="From"><input type="date" className="input" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
              </div>
            )}
            <p className="hint">{scope === "full" ? "A full snapshot. Restoring it replaces all current data." : "Accounts and catalogue, plus bookings, finance and logs created in these dates. Restoring merges it in."}</p>
            <Button className="primary" loading={busy === "make"} onClick={make}><Download size={16} /> Create & download</Button>
          </div>
        </Panel>
        {user?.role === "super_admin" ? (
          <Panel title={<><Upload size={16} /> Restore</>} info="Only the super admin can restore. A safety backup of the current data is taken automatically first.">
            <div className="stack">
              <div onClick={() => fileRef.current?.click()} role="button" tabIndex={0} className="card" style={{ padding: 18, borderStyle: "dashed", textAlign: "center", cursor: "pointer", background: "var(--surface-2)" }}>
                <Upload size={22} className="muted" /><div style={{ fontWeight: 650, marginTop: 6 }}>{file ? file.name : "Choose a .dqdbak file"}</div>{file && <div className="hint">{bytes(file.size)}</div>}
              </div>
              <input ref={fileRef} type="file" accept=".dqdbak" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <Field label={<>Type <span className="kbd">RESTORE</span> to confirm</>}><input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></Field>
              <Button className="danger" loading={busy === "restore"} disabled={!file || confirmText !== "RESTORE"} onClick={restore}>Restore this backup</Button>
              <div className="divider" />
              <Button className="ghost" loading={busy === "monthly"} onClick={monthly}><Mail size={15} /> Email last month's backup now</Button>
              <p className="hint">Runs automatically on the 1st of every month and emails the super admin.</p>
            </div>
          </Panel>
        ) : <Panel title="Restore"><p className="muted">Only the super admin can restore backups.</p></Panel>}
      </div>
      <Panel title="Backup history">
        {!data ? <Skeleton h={120} /> : !data.records.length ? <Empty icon="Archive" title="No backups yet" /> : (
          <div className="table-wrap stack-sm" style={{ border: 0 }}><table className="t">
            <thead><tr><th>When</th><th>Type</th><th>File</th><th>Size</th><th>Status</th><th className="t-actions">File</th></tr></thead>
            <tbody>{data.records.map((r) => (
              <tr key={r.id}><td data-l="When" className="hint">{fmtDateTime(r.created_at)}<div>{r.created_by_name || "Automatic"}</div></td><td className="t-main"><span className="pill">{r.kind}</span> {r.period}</td><td data-l="File" className="mono" style={{ fontSize: 12.5, wordBreak: "break-all" }}>{r.file_name}</td><td data-l="Size">{bytes(r.size)}</td><td className="t-end"><StatusPill status={r.status === "ok" ? "active" : "pending"} label={r.status} /></td><td className="t-actions">{r.has_file ? <button className="btn sm" onClick={() => download(`/admin/backups/${r.id}/download`, r.file_name).catch((e) => toast.error(e.message))}><Download size={14} /><span className="hide-sm">Download</span></button> : <span className="hint">{r.kind === "restore" ? "Upload not kept" : "—"}</span>}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
    </div>
  );
}

/* ───────────────────────── settings: season mode & birthdays (super admin) ───────────────────────── */
export function AdminSettings() {
  const { user } = useAuth();
  const toast = useToast();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useSeo({ title: "Settings", noindex: true });
  const isSuper = user?.role === "super_admin";
  const [greetCounts, loadGreetCounts] = useGreetingCounts(isSuper);
  useEffect(() => { api.get("/admin/site-settings").then((r) => setS(r.data)).catch(() => {}); }, []);
  if (!s) return <Skeleton h={300} />;
  const save = async (patch) => {
    setBusy(true);
    try { const r = await api.patch("/admin/site-settings", patch); setS(r.data); toast.ok("Settings saved — visitors see it on their next page load."); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const toggleSeason = (k) => save({ disabled_seasons: s.disabled_seasons.includes(k) ? s.disabled_seasons.filter((x) => x !== k) : [...s.disabled_seasons, k] });
  return (
    <div className="stack" style={{ gap: 16 }}>
      <ClosedToday s={s} busy={busy} save={save} />
      <Panel title={<><Clock3 size={16} /> Opening hours</>} info="Booking slots, the website and the WhatsApp messages all follow these hours. A closing hour earlier than the opening hour means the venue stays open past midnight.">
        <div className="row wrap" style={{ gap: 14, alignItems: "flex-end" }}>
          <Field label="Opens at">
            <Select className="select" style={{ width: 160 }} value={s.open_hour} disabled={busy} onChange={(e) => save({ open_hour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </Select>
          </Field>
          <Field label="Closes at">
            <Select className="select" style={{ width: 190 }} value={s.close_hour} disabled={busy} onChange={(e) => save({ close_hour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{fmtHour(h)}{h <= s.open_hour ? " (next day)" : ""}</option>)}
            </Select>
          </Field>
          <span className="pill mint" style={{ marginBottom: 10 }}>Open {fmtHour(s.open_hour)} – {fmtHour(s.close_hour)}{s.close_hour <= s.open_hour ? " · past midnight" : ""}</span>
        </div>
      </Panel>
      <BookingTimes s={s} onSaved={setS} />
      <Panel title={<><Coins size={16} /> Loyalty & reviews</>} info="Points per game and per combo are set on each game / combo. Players can claim points on a booking once they reach the threshold.">
        <div className="row wrap" style={{ gap: 14, alignItems: "flex-end" }}>
          <Field label="Claim from (points)" info="Players need at least this many points to use them, and they're spent in blocks of this size.">
            <input className="input" type="number" min={1} style={{ width: 160 }} defaultValue={s.loyalty_claim_min} onBlur={(e) => Number(e.target.value) !== s.loyalty_claim_min && save({ loyalty_claim_min: Number(e.target.value) })} />
          </Field>
          <Field label="Value of 1 point (₹)" info="E.g. 1 means 100 points = ₹100 off.">
            <input className="input" type="number" min={0} step="0.1" style={{ width: 160 }} defaultValue={s.loyalty_point_value} onBlur={(e) => e.target.value !== String(s.loyalty_point_value) && save({ loyalty_point_value: e.target.value })} />
          </Field>
          <span className="pill mint" style={{ marginBottom: 10 }}>{s.loyalty_claim_min} points = ₹{(s.loyalty_claim_min * Number(s.loyalty_point_value)).toFixed(0)} off</span>
        </div>
        <Field label="Google review link" className="full"
          info="Where happy customers are sent to leave a Google review (Feedback page and the Reviews page)."
          hint={<>Easiest: Google Business Profile → <b>Ask for reviews</b> (or “Get more reviews”) → copy the link. It looks like <code>https://g.page/r/XXXXXXXX/review</code>. You can also use <code>https://search.google.com/local/writereview?placeid=YOUR_PLACE_ID</code>. Saved when you click outside the box.</>}>
          <div className="row" style={{ gap: 8 }}>
            <input className="input" type="url" inputMode="url" placeholder="https://g.page/r/XXXXXXXX/review" defaultValue={s.google_review_url}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== s.google_review_url) save({ google_review_url: v }); }} />
            {s.google_review_url && <a className="btn" href={s.google_review_url} target="_blank" rel="noopener noreferrer" title="Open the saved link to check it">Test</a>}
          </div>
        </Field>
      </Panel>
      <Panel title={<><Users size={16} /> Home page counters</>} info="The home page shows real totals: website visitors, bookings made (not rejected or cancelled) and happy customers (different people with a completed booking). Counters at zero stay hidden.">
        <div className="stack" style={{ gap: 14 }}>
          <label className="row" style={{ gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!s.show_stats} disabled={busy} onChange={(e) => save({ show_stats: e.target.checked })} />
            <span>Show the counters on the home page</span>
          </label>
          <div className="row wrap" style={{ gap: 14, alignItems: "flex-end" }}>
            {[["stats_base_visitors", "Visitors before the website"], ["stats_base_bookings", "Bookings before the website"], ["stats_base_customers", "Happy customers before the website"]].map(([k, l]) => (
              <Field key={k} label={l} info="Optional. Added to the live count — use it for customers you served before this website existed.">
                <input className="input" type="number" min={0} style={{ width: 200 }} defaultValue={s[k]} onBlur={(e) => Number(e.target.value || 0) !== s[k] && save({ [k]: Number(e.target.value || 0) })} />
              </Field>
            ))}
          </div>
          <Link to="/admin/visitors" className="btn sm" style={{ alignSelf: "flex-start" }}>See website visitors</Link>
        </div>
      </Panel>
      {!isSuper && <p className="hint">Season mode and birthday wishes are managed by the super admin.</p>}
      {isSuper && <>
      <Panel title={<><PartyPopper size={16} /> Season mode</>} info={`Automatic mode starts each festival's moving effects and greeting ${s.lead_days} days before the date and stops them when the day is over. Christmas lights go up on 1 December, but the snow and the greeting wait for the last ${s.lead_days} days. Ramadan keeps its lanterns up for the month. If two overlap, the one whose day comes first is shown.`}>
        <div className="stack">
          <div className="row wrap" style={{ gap: 12 }}>
            <Segmented value={s.season_mode} onChange={(v) => save({ season_mode: v })} options={[{ value: "auto", label: "Automatic" }, { value: "manual", label: "Force a season" }, { value: "off", label: "Off" }]} layoutId="smode" />
            {s.current_season ? <span className="pill lime"><span className="dot live" /> Live now: {s.current_season.name}{s.current_season.phase === "decor" ? " · decorations only" : ""}{s.current_season.days_left != null ? ` · ${countdownLabel(s.current_season)}` : ""}</span> : <span className="pill">Normal look right now</span>}
          </div>
          {s.season_mode === "manual" && (
            <Field label="Season to show"><Select className="select" style={{ maxWidth: 320 }} value={s.manual_season} onChange={(e) => save({ manual_season: e.target.value })}><option value="">Choose…</option>{s.seasons.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</Select></Field>
          )}
          <FestivalApiCheck s={s} onDone={(fc) => setS((x) => ({ ...x, festival_check: fc }))} />
          <div className="table-wrap stack-sm">
            <table className="t">
              <thead><tr><th>Season</th><th>Effect</th><th>Date</th><th>Override date <Info>Festivals like Onam, Eid and Diwali move every year. Correct the date here if needed. Christmas, New Year, Republic Day, Valentine's Day, Independence Day and Kerala Piravi are always on the same date.</Info></th><th>Enabled</th><th>Greetings <Info>Festival mails go out automatically at 12:05 AM on the festival day: a personal wish for each staff member, then one festive message for players who completed a booking in the last 2 months. The count shows who would get them right now; anyone already greeted this year is skipped.</Info></th></tr></thead>
              <tbody>{s.seasons.map((x) => {
                const cal = s.calendar.find((c) => c.key === x.key), on = !s.disabled_seasons.includes(x.key);
                return (
                  <tr key={x.key}>
                    <td className="t-main"><b>{x.name}</b><div className="hint" style={{ maxWidth: 280 }}>{x.greeting}</div></td>
                    <td data-l="Effect"><span className="pill ice">{x.effect}</span><a className="season-look" href={`/?season=${x.key}`} target="_blank" rel="noopener" title={`See ${x.name} on the website. Only that tab changes.`}><Eye size={14} aria-hidden="true" /> Preview</a></td>
                    <td data-l="Date" className="hint">
                      {cal ? `${fmtDate(cal.date)} (from ${fmtDate(cal.starts)})` : x.key === "annual_function" ? "Set below" : "—"}
                      {cal?.decor_starts && <div>Decorations from {fmtDate(cal.decor_starts)}</div>}
                      {cal?.decor_ends && <div>Decorations until {fmtDate(cal.decor_ends)}</div>}
                      <DateCheck check={cal && s.festival_check?.results?.[cal.date.slice(0, 4)]?.[x.key]} busy={busy}
                        onUse={(d) => save({ season_dates: { ...s.season_dates, [x.key]: d } })} />
                    </td>
                    <td data-l="Change date" className={x.fixed || x.key === "annual_function" ? "hide-sm" : undefined}>{x.fixed
                      ? <span className="pill">Fixed date</span>
                      : x.key === "annual_function" ? <span className="hint">Set below</span>
                      : <DateOverride cal={cal} value={cal?.source === "override" ? s.season_dates[x.key] : ""} name={x.name} busy={busy}
                          onSave={(v) => save({ season_dates: { ...s.season_dates, [x.key]: v } })} />}</td>
                    <td className="t-end"><label className="check season-on"><input type="checkbox" checked={on} onChange={() => toggleSeason(x.key)} aria-label={`Enable ${x.name}`} /><span className="show-sm" aria-hidden="true">{on ? "On" : "Off"}</span></label></td>
                    <td data-l="Greetings"><GreetingSend season={x} count={greetCounts?.[x.key]} loading={!greetCounts} onSent={loadGreetCounts} /></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <Field label="Annual function date" info="Your own celebration day — gets confetti and a thank-you message.">
            <div className="row"><input type="date" className="input" style={{ maxWidth: 220 }} defaultValue={s.annual_function_date || ""} onBlur={(e) => save({ annual_function_date: e.target.value || null })} /></div>
          </Field>
        </div>
      </Panel>
      <Panel title={<><CalendarHeart size={16} /> Staff birthday wishes</>} info="Every morning, admins and staff whose date of birth is today get a warm, personal email. Each person gets a different message.">
        <label className="check"><input type="checkbox" checked={s.birthday_wishes} disabled={busy} onChange={(e) => save({ birthday_wishes: e.target.checked })} /> Send automatic birthday emails</label>
        <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
          {s.staff_birthdays.length ? s.staff_birthdays.map((b) => <span key={b.name} className="pill"><Cake size={12} /> {b.name} · {fmtDate(b.dob, { day: "numeric", month: "short" })}</span>) : <span className="hint">No staff have a date of birth saved yet — add it on the Staff page.</span>}
        </div>
      </Panel>
      </>}
      <p className="hint"><Save size={12} style={{ verticalAlign: -1 }} /> Changes save automatically.</p>
    </div>
  );
}

/** Override date for a moving festival. Always shows the date in use (the override, else the automatic date);
 *  changing it saves an override (±20 days of the automatic date), setting it back to the automatic date clears it. */
function DateOverride({ cal, value, name, busy, onSave }) {
  if (!cal) return <span className="hint">—</span>;
  const shown = value || cal.date;
  return (
    <div className="row" style={{ gap: 6 }}>
      <input key={shown} type="date" className="input date-sm" defaultValue={shown}
        min={cal.min || undefined} max={cal.max || undefined} aria-label={`Override date for ${name}`}
        title={cal.auto_date ? `Automatic date: ${fmtDate(cal.auto_date)}` : undefined}
        onBlur={(e) => { const v = e.target.value; if (v && v !== shown) onSave(v === cal.auto_date ? "" : v); }} />
      {value && <button type="button" className="btn sm ghost" disabled={busy} onClick={() => onSave("")}
        aria-label={`Use the automatic date for ${name}`} title={cal.auto_date ? `Back to ${fmtDate(cal.auto_date)}` : "Use the automatic date"}><XCircle size={14} /></button>}
    </div>
  );
}

/** Per-festival result of the last Calendarific check (only shown once a check has run). */
function DateCheck({ check, busy, onUse }) {
  if (!check?.api) return null;
  if (check.match) return <div><span className="pill success" style={{ marginTop: 4 }}><CheckCircle2 size={12} /> Matches Calendarific</span></div>;
  return (
    <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
      <span className="pill warn"><AlertTriangle size={12} /> Calendarific says {fmtDate(check.api)}</span>
      <button type="button" className="btn sm" disabled={busy} onClick={() => onUse(check.api)}>Use this date</button>
    </div>
  );
}

/** Twice a year (1 Jan, 1 Jun) the server checks the festival dates against Calendarific; run it by hand here. */
function FestivalApiCheck({ s, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const fc = s.festival_check || {};
  const diffs = Object.values(fc.results || {}).flatMap((r) => Object.values(r)).filter((r) => r.api && !r.match).length;
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post("/admin/season-dates/verify");
      onDone(r.data);
      if (r.data.error) toast.error(r.data.error);
      else toast.ok("Festival dates checked with Calendarific.");
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  if (!s.festival_api_configured) return null; // the check is optional: nothing to show until the key is set
  return (
    <div className="row wrap between" style={{ gap: 10 }}>
      <span className="hint">
        {fc.checked_at ? <>Checked with Calendarific {timeAgo(fc.checked_at)}{fc.error ? "" : diffs ? ` · ${diffs} date${diffs === 1 ? "" : "s"} differ` : " · all dates match"}. Next automatic check on 1 Jan / 1 Jun.</>
          : "Not checked with Calendarific yet. It runs automatically on 1 Jan and 1 Jun."}
        {fc.error && <span className="err" style={{ display: "block" }}>{fc.error}</span>}
      </span>
      <Button className="sm" loading={busy} onClick={run}><RefreshCcw size={14} /> Check now</Button>
    </div>
  );
}

/** Super admin: who would get each festival's greetings right now (one request for every season). */
function useGreetingCounts(on) {
  const [counts, setCounts] = useState(null);
  const load = useCallback(() => api.get("/admin/season-greetings/counts").then((r) => setCounts(r.data)).catch(() => setCounts({})), []);
  useEffect(() => { if (on) load(); }, [on, load]);
  return [counts, load];
}

/** Season mode row: greeting count (shown by default) + force send. They also go out automatically on the festival day. */
function GreetingSend({ season, count, loading, onSent }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post("/admin/season-greetings", { season: season.key, dry_run: false });
      toast.ok(`Sent: ${r.data.staff} staff, ${r.data.customers} players`);
      setAsking(false);
      onSent();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const nobody = count && !count.staff && !count.customers;
  return (
    <div className="row greet-send">
      <span className="hint" style={{ whiteSpace: "nowrap" }}>
        {loading ? "Counting…" : count ? <><b>{count.staff}</b> staff · <b>{count.customers}</b> players{count.skipped ? <><br />{count.skipped} already greeted</> : null}</> : "—"}
      </span>
      <Button className="sm" disabled={busy || loading || !count || nobody} onClick={() => setAsking(true)}
        title={nobody ? "Everyone has already been greeted for this festival" : `Send ${season.name} greetings now`}><Send size={14} /> Send now</Button>
      <Modal open={asking} onClose={() => !busy && setAsking(false)} icon={<Mail size={20} />}
        title={`Force send ${season.name} greetings?`} subtitle="These go out automatically at 12:05 AM on the festival day."
        footer={<>
          <Button className="ghost" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
          <Button className="primary" loading={busy} onClick={send}>Send now</Button>
        </>}>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.6 }}>
          {count && <>This sends to <b>{count.staff}</b> staff and <b>{count.customers}</b> players. </>}
          Only use this if the automatic send didn't go out, or you want it sent earlier. It sends real mail right now and can't be undone.
          Staff get a personal wish; players who completed a booking in the last 2 months get the festival offer mail. Anyone already greeted is skipped, so nobody is mailed twice.
        </p>
      </Modal>
    </div>
  );
}
