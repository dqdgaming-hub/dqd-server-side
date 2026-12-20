import { motion } from "framer-motion";
import { Html5Qrcode } from "html5-qrcode";
import {
  Activity, AlertTriangle, BadgeCheck, CalendarClock, Camera, CameraOff, Check, CheckCircle2, Coins, Download, Eye,
  IndianRupee, MonitorPlay, Plus, RefreshCcw, Search, Trash2, Users, X, XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import BookingFlow from "../../booking/BookingFlow";
import { Stat } from "../../components/DashShell";
import { Avatar, Button, Empty, Field, Info, Modal, Segmented, Skeleton, SkeletonTable, StatusPill } from "../../components/ui";
import { api, download } from "../../lib/api";
import { useAuth, useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { clean, fmtDate, fmtDateTime, fmtTime, inr, KIND_LABEL, timeAgo } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import { EmailUsageCard, useEmailUsage } from "../../components/EmailQuota";
import PersonDetail, { DeviceIcon, deviceText } from "./PersonDetail";
import WhatsAppSend from "../../components/WhatsAppSend";

import Select from "../../components/Select";
export const CHART = ["var(--ice)", "var(--mint)", "var(--lime)", "#F59E0B", "#34D399", "#94A3B8"];
export const tooltipStyle = { contentStyle: { background: "var(--surface)", border: "1px solid var(--line-strong)", borderRadius: 14, color: "var(--text)" }, labelStyle: { color: "var(--muted)" } };

export function Panel({ title, info, action, children, style }) {
  return (
    <div className="card" style={{ padding: 18, ...style }}>
      {(title || action) && (
        <div className="row between" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: 16 }} className="row">{title}{info && <Info>{info}</Info>}</h3>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

/* ───────────────────────── dashboard ───────────────────────── */
/* ───────────────────────── who's signed in ───────────────────────── */
function OnlineNow() {
  const [d, setD] = useState(null);
  const [view, setView] = useState(null);
  const [showRecent, setShowRecent] = useState(false);
  const load = useCallback(() => api.get("/admin/online", { silent: true }).then((r) => setD(r.data)).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  const ROLE = { user: "Customer", admin: "Staff", super_admin: "Super Admin" };
  return (
    <Panel title={<><span className="dot live" style={{ color: "var(--success)", marginRight: 8 }} /> Signed in now</>}
      info={d ? `People active in the last ${d.window_minutes} minutes. Click someone to see their full profile and activity.` : ""}
      action={d && <div className="row" style={{ gap: 6 }}><span className="pill">{d.counts.staff} staff</span><span className="pill ice">{d.counts.players} customers</span></div>}>
      {!d ? <Skeleton h={120} /> : !d.online.length ? <p className="muted">Nobody is signed in right now.</p> : (
        <div className="table-wrap"><table className="t online-t">
          <thead><tr><th>Person</th><th className="hide-sm">Email / mobile</th><th>Signed in</th><th className="hide-sm">Last active</th><th className="hide-sm">IP</th><th className="hide-sm">Device</th></tr></thead>
          <tbody>{d.online.map((r) => (
            <tr key={r.id} className="click" onClick={() => setView(r.user.id)}>
              <td><div className="row"><Avatar user={r.user} size={32} /><div style={{ minWidth: 0 }}><b>{r.user.name}</b><div className="hint">{ROLE[r.user.role]}{r.devices > 1 ? ` · ${r.devices} devices` : ""}</div></div></div></td>
              <td className="hide-sm">{r.user.email || r.user.phone || "—"}</td>
              <td style={{ whiteSpace: "nowrap" }}>{fmtTime(r.signed_in_at)}<div className="hint">{fmtDate(r.signed_in_at, { day: "numeric", month: "short" })} · {r.method}</div></td>
              <td className="hide-sm">{timeAgo(r.last_seen_at)}</td>
              <td className="hide-sm mono">{r.ip || "—"}</td>
              <td className="hide-sm"><span className="row" style={{ gap: 6 }}><DeviceIcon type={r.device_type} />{deviceText(r)}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {d?.recent_signins?.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button className="btn sm ghost" onClick={() => setShowRecent((v) => !v)}>{showRecent ? "Hide" : "Show"} sign-ins in the last 24 hours ({d.recent_signins.length})</button>
          {showRecent && (
            <div className="stack" style={{ gap: 4, marginTop: 8 }}>
              {d.recent_signins.map((r) => (
                <button key={r.id} className="pd-line click" onClick={() => setView(r.user.id)}>
                  <Avatar user={r.user} size={26} /><b>{r.user.name}</b><span className="muted">{fmtDateTime(r.signed_in_at)} · {r.ip || "—"} · {deviceText(r)}</span>
                  <span className={`pill ${r.online ? "success" : ""}`} style={{ marginLeft: "auto" }}>{r.online ? "Online" : r.ended_at ? "Signed out" : "Idle"}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <PersonDetail id={view} onClose={() => setView(null)} />
    </Panel>
  );
}

export function AdminDashboard() {
  const [d, setD] = useState(null);
  const { can } = useAuth();
  useSeo({ title: "Admin dashboard", noindex: true });
  const load = useCallback(() => api.get("/admin/dashboard", { silent: true }).then((r) => setD(r.data)).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  if (!d) return <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} h={110} />)}</div>;
  const k = d.kpis;
  const hours = Array.from({ length: 24 }, (_, h) => ({ h: `${((h + 11) % 12) + 1}${h < 12 ? "a" : "p"}`, n: d.peak_hours.find((x) => x.h === h)?.n || 0 })).filter((x, i) => i >= 9);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
        <Stat icon={CalendarClock} label="Today's bookings" value={k.today_bookings} hint={`${k.checked_in_today} checked in`} />
        <Stat icon={AlertTriangle} label="Waiting approval" value={k.pending} hint="Pending bookings" tone="warn" i={1} />
        <Stat icon={IndianRupee} label="Revenue this month" value={inr(k.month_revenue)} hint={`${k.month_bookings} bookings`} tone="mint" i={2} />
        <Stat icon={MonitorPlay} label="Occupancy today" value={`${k.occupancy_today}%`} hint={`${k.active_screens} active screens`} tone="lime" i={3} />
        <Stat icon={Users} label="Customers" value={k.customers} hint={`+${k.new_customers_7d} this week`} i={4} />
        <Stat icon={Eye} label="Visitors (7d)" value={k.visitors_7d} hint={`${k.leads_7d} WhatsApp leads`} tone="mint" i={5} />
      </div>
      {(can("users") || can("visitors")) && <OnlineNow />}
      <DashEmailUsage />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <Panel title="Bookings & revenue — last 30 days" info="Counts every active booking by its play date. Revenue includes unpaid bookings.">
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={d.trend} margin={{ left: -18, right: 6 }}>
                <defs>
                  <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ice)" stopOpacity={0.45} /><stop offset="1" stopColor="var(--ice)" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--mint)" stopOpacity={0.35} /><stop offset="1" stopColor="var(--mint)" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => v.slice(8)} stroke="var(--muted)" fontSize={11} tickLine={false} />
                <YAxis yAxisId="a" stroke="var(--muted)" fontSize={11} tickLine={false} allowDecimals={false} />
                <YAxis yAxisId="b" orientation="right" hide />
                <Tooltip {...tooltipStyle} formatter={(v, n) => (n === "revenue" ? inr(v) : v)} />
                <Area yAxisId="b" type="monotone" dataKey="revenue" stroke="var(--mint)" fill="url(#gb)" strokeWidth={2} />
                <Area yAxisId="a" type="monotone" dataKey="bookings" stroke="var(--ice)" fill="url(#ga)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Peak hours" info="Which start times are busiest over the last 30 days — useful for planning happy hours.">
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={hours} margin={{ left: -22 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="h" stroke="var(--muted)" fontSize={11} tickLine={false} />
                <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip {...tooltipStyle} cursor={{ fill: "var(--surface-2)" }} />
                <Bar dataKey="n" name="Bookings" radius={[8, 8, 0, 0]}>{hours.map((x, i) => <Cell key={i} fill={CHART[i % 3]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))" }}>
        <Panel title="What people book">
          {d.by_kind.length ? (
            <div style={{ height: 200 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={d.by_kind.map((x) => ({ name: KIND_LABEL[x.kind], value: x.n }))} dataKey="value" innerRadius={50} outerRadius={80} paddingAngle={4}>
                    {d.by_kind.map((_, i) => <Cell key={i} fill={CHART[i]} stroke="none" />)}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="muted">No bookings yet.</p>}
          <div className="row wrap" style={{ gap: 8 }}>{d.by_kind.map((x, i) => <span key={x.kind} className="pill"><span className="dot" style={{ color: CHART[i] }} /> {KIND_LABEL[x.kind]} · {x.n}</span>)}</div>
        </Panel>
        <Panel title="Top games">
          <div className="stack" style={{ gap: 10 }}>
            {d.top_games.length ? d.top_games.map((g, i) => {
              const max = d.top_games[0].n;
              return (
                <div key={g.game__title}>
                  <div className="row between" style={{ fontSize: 13.5 }}><span>{clean(g.game__title)}</span><b>{g.n}</b></div>
                  <div style={{ height: 6, borderRadius: 9, background: "var(--surface-3)", marginTop: 4 }}><motion.div initial={{ width: 0 }} animate={{ width: `${(g.n / max) * 100}%` }} style={{ height: "100%", borderRadius: 9, background: CHART[i % 3] }} /></div>
                </div>
              );
            }) : <p className="muted">No game bookings yet.</p>}
          </div>
        </Panel>
        <Panel title="Visitor devices" info="Devices of people browsing the website (tracked anonymously).">
          <div className="stack" style={{ gap: 8 }}>
            {d.devices.length ? d.devices.map((x, i) => <div key={x.device_type} className="row between"><span className="pill"><span className="dot" style={{ color: CHART[i] }} /> {x.device_type || "unknown"}</span><b>{x.n}</b></div>) : <p className="muted">No visitors yet.</p>}
          </div>
        </Panel>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        {can("bookings") && (
          <Panel title="Coming up next">
            {d.upcoming.length ? (
              <div className="stack" style={{ gap: 8 }}>
                {d.upcoming.map((b) => (
                  <a key={b.id} href={`/admin/bookings?focus=${b.code}`} className="row between" style={{ padding: "8px 10px", borderRadius: 12, background: "var(--surface-2)" }}>
                    <div><b style={{ fontSize: 14 }}>{clean(b.item_title)}</b><div className="hint">{b.customer_name} · {fmtDateTime(b.start_at)} · {b.players}p</div></div>
                    <StatusPill status={b.status} />
                  </a>
                ))}
              </div>
            ) : <p className="muted">Nothing scheduled.</p>}
          </Panel>
        )}
        <Panel title="Recent activity" action={can("logs") && <a href="/admin/logs" className="btn sm ghost">View all</a>}>
          <div className="stack" style={{ gap: 6 }}>
            {d.recent_activity.map((a) => (
              <div key={a.id} className="row" style={{ fontSize: 13.5, alignItems: "flex-start" }}>
                <span className="dot" style={{ color: a.level === "warning" ? "var(--warn)" : a.level === "error" ? "var(--danger)" : "var(--mint)", marginTop: 7 }} />
                <div style={{ flex: 1, minWidth: 0 }}><b>{a.action.replace(/_/g, " ")}</b> <span className="muted">{a.target}</span><div className="hint">{a.actor_label} · {timeAgo(a.created_at)}</div></div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ───────────────────────── bookings ───────────────────────── */
// Checked-in bookings (from the ticket scanner) are listed under Approved; rejected ones under Cancelled.
const STATUS_FILTERS = [
  { value: "pending", label: "Pending" }, { value: "approved,checked_in", label: "Approved" },
  { value: "cancelled,rejected", label: "Cancelled" }, { value: "completed", label: "Completed" },
];
const hhmm = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export function BookingDetail({ code, onClose, onChanged }) {
  const [b, setB] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState("cash");
  const [payAmount, setPayAmount] = useState("");
  const [endTime, setEndTime] = useState("");
  const [paid, setPaid] = useState("");
  const [errors, setErrors] = useState({});
  const toast = useToast();
  const { user } = useAuth();
  const confirm = useConfirm();
  const sync = (d) => { setB(d); setEndTime(hhmm(d.end_at)); setPaid(d.amount_paid ?? ""); };
  useEffect(() => { if (code) { setB(null); setErrors({}); api.get(`/admin/bookings/${code}`).then((r) => { sync(r.data); setNote(r.data.admin_note || ""); }).catch((e) => toast.error(e.message)); } }, [code]); // eslint-disable-line
  const act = async (op, extra = {}) => {
    setBusy(op);
    setErrors({});
    try { const r = await api.post(`/admin/bookings/${code}/${op}`, { note, ...extra }); sync({ ...b, ...r.data }); toast.ok(`Done: ${op.replace("-", " ")}`); onChanged?.(); return true; }
    catch (e) { setErrors(e.fields || {}); toast.error(e.message); return false; } finally { setBusy(""); }
  };
  const patch = async (data, key = "") => {
    setBusy(key); setErrors({});
    try { const r = await api.patch(`/admin/bookings/${code}`, data); sync({ ...b, ...r.data }); toast.ok("Saved"); onChanged?.(); }
    catch (e) { setErrors(e.fields || {}); toast.error(e.message); } finally { setBusy(""); }
  };
  const del = async () => {
    if (!(await confirm({ title: `Delete booking ${code}?`, message: "It is removed permanently. This can't be undone.", confirmLabel: "Delete booking", danger: true }))) return;
    try { await api.delete(`/admin/bookings/${code}`); toast.ok("Deleted"); onChanged?.(); onClose(); } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal open={!!code} onClose={() => { if (!payOpen) onClose(); }} wide title={b ? `${clean(b.item_title)}` : "Booking"} subtitle={b ? `${b.code} · ${KIND_LABEL[b.kind]} · booked ${fmtDateTime(b.created_at)} via ${b.source}` : ""}>
      {!b ? <Skeleton h={260} /> : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <StatusPill status={b.status} label={b.status_label} /><StatusPill status={b.payment_status} />
            {b.points_awarded > 0 && <span className="pill lime"><Coins size={12} /> +{b.points_awarded} pts</span>}
          </div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
            {[["Customer", b.customer_name], ["Phone", b.customer_phone || "—"], ["Email", b.customer_email || "—"], ["Date", fmtDate(b.start_at, { weekday: "short", day: "numeric", month: "short", year: "numeric" })],
              ["Time", `${fmtTime(b.start_at)} – ${fmtTime(b.end_at)}`], ["Players", b.players], ["Total", inr(b.total)], ["Discount", inr(b.discount)],
              ...(b.payment_status === "paid" ? [["Paid", `${inr(b.amount_paid ?? b.total)}${b.payment_method ? ` · ${b.payment_method.toUpperCase()}` : ""}`]] : [])].map(([l, v]) => (
              <div key={l} className="card" style={{ padding: 12, background: "var(--surface-2)" }}><div className="hint">{l}</div><b style={{ wordBreak: "break-word" }}>{v}</b></div>
            ))}
          </div>
          {b.player_list?.length > 0 && <div><div className="label">Players</div><div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{b.player_list.map((p, i) => <span key={i} className="pill">{p.name}{p.phone ? ` · ${p.phone}` : ""}</span>)}</div></div>}
          {b.notes && <div className="card" style={{ padding: 12, background: "var(--surface-2)" }}><div className="hint">Customer note</div>{b.notes}</div>}
          {b.kind !== "event" && (
            <Field label="Screen / space" info="Only screens free at this time and big enough for the group are listed.">
              <Select className="select" value={b.screen || ""} onChange={(e) => patch({ screen: e.target.value || null })}>
                {b.screen && <option value={b.screen}>{b.screen_name} (current)</option>}
                {(b.free_screens || []).filter((s) => s.id !== b.screen).map((s) => <option key={s.id} value={s.id}>{s.name}{s.as_simulator ? " (as simulator)" : ""} · {s.capacity} seats</option>)}
                <option value="">— Unassigned —</option>
              </Select>
            </Field>
          )}
          <div className="form-grid">
            {b.kind !== "event" && (
              <Field label="End time" error={errors.end_time} info="Change it when the customer stays longer or leaves early. The total price isn't changed; enter what they paid below.">
                <div className="row" style={{ gap: 8 }}>
                  <input className="input" type="time" step={300} value={endTime} onChange={(e) => setEndTime(e.target.value)} aria-label="End time" />
                  <Button loading={busy === "end"} disabled={!endTime || endTime === hhmm(b.end_at)} onClick={() => patch({ end_time: endTime }, "end")}>Save</Button>
                </div>
              </Field>
            )}
            {b.payment_status === "paid" && (
              <Field label="Final amount paid (₹)" error={errors.amount_paid} info="What the customer actually paid. Finance reports use this amount.">
                <div className="row" style={{ gap: 8 }}>
                  <input className="input" type="number" inputMode="decimal" min={0} step="1" value={paid} onChange={(e) => setPaid(e.target.value)} aria-label="Final amount paid" />
                  <Button loading={busy === "amount"} disabled={paid === "" || Number(paid) === Number(b.amount_paid ?? b.total)} onClick={() => patch({ amount_paid: paid }, "amount")}>Save</Button>
                </div>
              </Field>
            )}
          </div>
          <Field label="Note to customer / staff" info="Shown in the rejection or cancellation email if you reject or cancel.">
            <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (b.admin_note || "") && patch({ admin_note: note })} />
          </Field>
          <div className="row wrap" style={{ gap: 8 }}>
            {b.status === "pending" && <Button className="primary" loading={busy === "approve"} onClick={() => act("approve")}><BadgeCheck size={16} /> Approve & send ticket</Button>}
            {["approved", "checked_in"].includes(b.status) && <Button loading={busy === "complete"} onClick={() => act("complete")}><CheckCircle2 size={16} /> Complete</Button>}
            {b.payment_status !== "paid" ? (
              <Button loading={busy === "paid"} onClick={() => { setPayMethod("cash"); setPayAmount(String(Number(b.total))); setErrors({}); setPayOpen(true); }}><IndianRupee size={16} /> Mark paid</Button>
            ) : <Button className="ghost" loading={busy === "unpaid"} onClick={() => act("unpaid")}>Mark unpaid</Button>}
            {["approved", "checked_in", "completed"].includes(b.status) && <Button className="ghost" onClick={() => download(`/tickets/${b.code}.pdf`, `DQD-ticket-${b.code}.pdf`)}><Download size={16} /> Ticket</Button>}
            {["approved", "checked_in"].includes(b.status) && <Button className="ghost" loading={busy === "resend"} onClick={() => act("resend")}>Resend ticket</Button>}
            {b.customer_phone && !["cancelled", "rejected"].includes(b.status) && <WhatsAppSend code={b.code} phone={b.customer_phone} />}
            <div className="spacer" />
            {["pending", "approved"].includes(b.status) && <Button className="danger" loading={busy === "reject"} onClick={() => act("reject")}><XCircle size={16} /> Reject</Button>}
            {!["cancelled", "rejected", "completed"].includes(b.status) && <Button className="danger" loading={busy === "cancel"} onClick={() => act("cancel")}><X size={16} /> Cancel</Button>}
            {user?.role === "super_admin" && <button className="btn icon danger" onClick={del} aria-label="Delete booking"><Trash2 size={16} /></button>}
          </div>
          {!b.customer_phone && !["cancelled", "rejected"].includes(b.status) && (
            <div className="card" style={{ padding: 12, background: "var(--surface-2)", maxWidth: 360 }}>
              <WhatsAppSend code={b.code} phone="" onPhoneSaved={(p) => setB((x) => ({ ...x, customer_phone: p }))} />
            </div>
          )}
        </div>
      )}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} icon={<IndianRupee size={18} />} title="Mark as paid" subtitle={b ? `${b.code} · ${b.customer_name} · ${inr(b.total)}` : ""}
        footer={<><button className="btn ghost" onClick={() => setPayOpen(false)}>Cancel</button><Button className="primary" loading={busy === "paid"} disabled={payAmount === ""} onClick={async () => { if (await act("paid", { method: payMethod, amount: payAmount })) setPayOpen(false); }}><Check size={16} /> Confirm payment</Button></>}>
        <div className="stack" style={{ gap: 14 }}>
          <Field label="Final amount paid (₹)" error={errors.amount} info="Starts at the booking total. Change it if they paid a different amount (extra time, a discount, rounding).">
            <input className="input" type="number" inputMode="decimal" min={0} step="1" autoFocus value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          </Field>
          <Field label="Payment method">
            <Segmented value={payMethod} onChange={setPayMethod} layoutId="paymethod" options={[{ value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "card", label: "Card" }]} />
          </Field>
        </div>
      </Modal>
    </Modal>
  );
}

export function AdminBookings() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState("pending");
  const [kind, setKind] = useState("");
  const [date, setDate] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const focus = params.get("focus");
  useSeo({ title: "Bookings", noindex: true });
  const load = useCallback(() => {
    api.get("/admin/bookings", { params: { status, kind, date, q, offset, limit: 30 } }).then((r) => setData(r.data)).catch(() => setData({ count: 0, results: [] }));
  }, [status, kind, date, q, offset]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row wrap between" style={{ gap: 10 }}>
        <div style={{ overflowX: "auto", maxWidth: "100%" }}><Segmented value={status} onChange={(v) => { setStatus(v); setOffset(0); }} options={STATUS_FILTERS} layoutId="bkstatus" /></div>
        <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> New booking</button>
      </div>
      <div className="row wrap" style={{ gap: 10 }}>
        <div className="input-wrap" style={{ flex: "1 1 240px" }}><Search size={17} /><input className="input" placeholder="Search code, name, phone, game…" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} /></div>
        <Select className="select" style={{ width: 160 }} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All types</option>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <input type="date" className="input" style={{ width: 170 }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Play date" />
        {(date || kind || q) && <button className="btn ghost" onClick={() => { setDate(""); setKind(""); setQ(""); }}><RefreshCcw size={15} /> Reset</button>}
      </div>
      {!data ? <SkeletonTable rows={6} cols={4} /> : !data.results.length ? <Empty icon="CalendarSearch" title="No bookings match">Try another filter, or create a booking for a walk-in.</Empty> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Booking</th><th>Customer</th><th className="hide-sm">When</th><th className="hide-sm">Players</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {data.results.map((b) => (
                <tr key={b.id} className="click" onClick={() => setParams({ focus: b.code })}>
                  <td><b>{clean(b.item_title)}</b><div className="hint mono">{b.code} · {KIND_LABEL[b.kind]}</div></td>
                  <td>{b.customer_name}<div className="hint">{b.customer_phone}</div></td>
                  <td className="hide-sm">{fmtDate(b.start_at)}<div className="hint">{fmtTime(b.start_at)} – {fmtTime(b.end_at)}</div></td>
                  <td className="hide-sm">{b.players}</td>
                  <td className="mono">{inr(b.payment_status === "paid" ? (b.amount_paid ?? b.total) : b.total)}<div className="hint">{b.payment_status}</div></td>
                  <td><StatusPill status={b.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.count > 30 && (
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</button>
          <span className="hint">{offset + 1}–{Math.min(offset + 30, data.count)} of {data.count}</span>
          <button className="btn sm" disabled={offset + 30 >= data.count} onClick={() => setOffset(offset + 30)}>Next</button>
        </div>
      )}
      <BookingDetail code={focus} onClose={() => setParams({})} onChanged={load} />
      <Modal open={creating} onClose={() => setCreating(false)} wide title="New booking" subtitle="For a customer or a walk-in guest." icon={<Plus size={18} />}>
        {creating && <BookingFlow mode="admin" onDone={() => { load(); }} />}
      </Modal>
    </div>
  );
}

/* ───────────────────────── scanner (one camera for every ticket type) ───────────────────────── */
export function AdminScanner() {
  const [on, setOn] = useState(false);
  const [result, setResult] = useState(null);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const scanner = useRef(null);
  const lock = useRef(false);
  const toast = useToast();
  useSeo({ title: "Ticket scanner", noindex: true });

  const verify = useCallback(async (token) => {
    if (lock.current) return;
    lock.current = true;
    try {
      const r = await api.post("/admin/scan", { token });
      setResult(r.data);
      navigator.vibrate?.(r.data.valid ? 80 : [60, 60, 60]);
    } catch (e) { toast.error(e.message); }
    finally { setTimeout(() => { lock.current = false; }, 1500); }
  }, [toast]);

  const start = async () => {
    try {
      const s = new Html5Qrcode("qr-reader");
      scanner.current = s;
      await s.start({ facingMode: "environment" }, { fps: 12, qrbox: { width: 240, height: 240 } }, (text) => verify(text), () => {});
      setOn(true);
    } catch { toast.error("Couldn't open the camera. Allow camera access, or type the booking code below."); }
  };
  const stop = async () => { try { await scanner.current?.stop(); scanner.current?.clear(); } catch { /* already stopped */ } setOn(false); };
  useEffect(() => () => { scanner.current?.stop().catch(() => {}); }, []);

  const checkIn = async () => {
    setBusy(true);
    try { const r = await api.post(`/admin/bookings/${result.booking.code}/check-in`); setResult({ valid: false, reason: "Checked in", booking: r.data, done: true }); toast.ok(`${r.data.customer_name} checked in`); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const b = result?.booking;
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))", alignItems: "start" }}>
      <Panel title="Scan a ticket" info="Works for game, event, combo and theatre tickets — all use the same signed QR code.">
        <div style={{ position: "relative", borderRadius: 20, overflow: "hidden", background: "#000", aspectRatio: "1/1", maxWidth: 420, margin: "0 auto" }}>
          <div id="qr-reader" style={{ width: "100%", height: "100%" }} />
          {!on && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#B8B8C9", textAlign: "center", padding: 20 }}><div><Camera size={40} /><p style={{ marginTop: 8 }}>Camera is off</p></div></div>}
          {on && <motion.div animate={{ top: ["12%", "84%", "12%"] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} style={{ position: "absolute", left: "12%", right: "12%", height: 3, background: "var(--mint)", boxShadow: "0 0 18px var(--mint)" }} />}
        </div>
        <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
          {on ? <button className="btn" onClick={stop}><CameraOff size={16} /> Stop camera</button> : <button className="btn primary" onClick={start}><Camera size={16} /> Start camera</button>}
        </div>
        <form className="row" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { lock.current = false; verify(manual.trim().toUpperCase()); } }}>
          <input className="input" placeholder="Or type booking code, e.g. DQD-AB12CD" value={manual} onChange={(e) => setManual(e.target.value)} />
          <button className="btn" type="submit">Check</button>
        </form>
      </Panel>
      <Panel title="Result">
        {!result ? <Empty icon="ScanLine" title="Waiting for a ticket">Point the camera at the QR on the customer's phone or PDF.</Empty> : (
          <motion.div key={b?.code + String(result.valid) + result.reason} initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 12, padding: 14, borderRadius: 18, background: result.valid || result.done ? "var(--mint-soft)" : "var(--danger-soft)" }}>
              {result.valid || result.done ? <CheckCircle2 size={34} style={{ color: "var(--mint)" }} /> : <XCircle size={34} style={{ color: "var(--danger)" }} />}
              <div><b style={{ fontSize: 18 }}>{result.done ? "Checked in" : result.valid ? "Valid ticket" : b ? "Check before entry" : "Invalid ticket"}</b><div className="text-2">{result.reason || "Ready to check in."}</div></div>
            </div>
            {b && (
              <>
                <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {[["Booking", b.code], ["Type", KIND_LABEL[b.kind]], ["Item", clean(b.item_title)], ["Customer", b.customer_name], ["When", `${fmtDate(b.start_at)} ${fmtTime(b.start_at)}`], ["Players", b.players], ["Screen", b.screen_name || "—"], ["Payment", `${inr(b.total)} · ${b.payment_status}`]].map(([l, v]) => (
                    <div key={l} className="card" style={{ padding: 10, background: "var(--surface-2)" }}><div className="hint">{l}</div><b style={{ fontSize: 14 }}>{v}</b></div>
                  ))}
                </div>
                {!result.done && ["approved", "pending"].includes(b.status) && <Button className="lime lg block" loading={busy} onClick={checkIn}><Check size={18} /> Check in now</Button>}
              </>
            )}
            <button className="btn ghost" onClick={() => setResult(null)}><Activity size={15} /> Scan next</button>
          </motion.div>
        )}
      </Panel>
      <style>{`#qr-reader video{object-fit:cover;width:100%!important;height:100%!important}#qr-reader img,#qr-reader__dashboard{display:none!important}`}</style>
    </div>
  );
}

/** Dashboard: emails sent today / this month against the plan limits. */
function DashEmailUsage() {
  const { data } = useEmailUsage();
  if (!data) return null;
  return (
    <Panel title="Email usage" info="Resend plan limits: emails a day and a month. Sign-in codes, passwords and tickets always get a share of each day.">
      <EmailUsageCard usage={data} />
      {data.recent?.length > 0 && (
        <details className="eq-recent">
          <summary>Last {data.recent.length} emails</summary>
          <ul>{data.recent.map((e, i) => <li key={i}><span className={`eq-dot ${e.status}`} />{e.subject || e.template}<small>{e.to} · {e.status} · {new Date(e.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</small></li>)}</ul>
        </details>
      )}
    </Panel>
  );
}
