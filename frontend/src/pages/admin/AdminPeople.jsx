import { motion } from "framer-motion";
import { Cake, CalendarHeart, ChevronLeft, ChevronRight, Eye, Footprints, Gift, Globe2, Mail, MessageCircle, MousePointerClick, PartyPopper, Percent, Radio, Save, Search, UserCheck, UserX } from "lucide-react";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Stat } from "../../components/DashShell";
import { Avatar, Button, Empty, Field, Modal, Segmented, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { useAuth, useToast } from "../../lib/context";
import { fmtDate, fmtDateTime, timeAgo } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import Select from "../../components/Select";
import { WhatsAppOption, whatsAppTab } from "../../components/WhatsAppSend";
import { Panel, tooltipStyle } from "./AdminCore";
import { DeviceIcon, deviceText } from "./PersonDetail";
import { ViewCounts } from "./Insights";

const ROLE = { user: "Player", admin: "Staff", super_admin: "Super Admin" };
const waLink = (phone, text) => `https://wa.me/${String(phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
const wish = (p) => `Happy birthday, ${p.first_name || p.name}! 🎂 Wishing you an amazing year from everyone at DQD Gaming Hub.`;

function GiftModal({ person, onClose, onDone }) {
  const [points, setPoints] = useState("50");
  const [reason, setReason] = useState("Birthday gift");
  const [wa, setWa] = useState({ on: false, phone: "" });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const send = async () => {
    if (wa.on && !person.phone && wa.phone.replace(/\D/g, "").length < 10) { toast.error("Enter the player's WhatsApp number, or turn off WhatsApp."); return; }
    const tab = wa.on ? whatsAppTab() : null;
    setBusy(true);
    try {
      const r = await api.post("/admin/loyalty", { user_id: person.id, points: Number(points), reason, ...(wa.on ? { whatsapp: true, whatsapp_phone: person.phone ? "" : wa.phone } : {}) });
      tab?.go(r.data.whatsapp_url);
      toast.ok(`${points} points gifted to ${person.first_name || person.name}`);
      setWa({ on: false, phone: "" });
      onDone?.(); onClose();
    } catch (e) { tab?.cancel(); toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!person} onClose={onClose} title="Send a birthday gift" subtitle={person?.name} icon={<Gift size={18} />}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><Button className="primary" loading={busy} onClick={send}><Gift size={15} /> Gift points</Button></>}>
      <div className="stack">
        <Field label="Loyalty points" hint="Added to their balance right away."><input className="input" type="number" min="1" value={points} onChange={(e) => setPoints(e.target.value)} /></Field>
        <Field label="Note shown in their points history"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {person && <WhatsAppOption value={wa} onChange={setWa} phone={person.phone} name={person.first_name || person.name} />}
      </div>
    </Modal>
  );
}

function PersonRow({ p, canGift, onGift, today, recent }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`bday-row ${today ? "today" : ""}`}>
      <Avatar user={p} size={today ? 56 : 42} ring={today} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <b>{p.name}</b>
        <div className="hint">
          <span className={`pill ${p.role === "user" ? "ice" : ""}`} style={{ padding: "1px 8px", fontSize: 11 }}>{ROLE[p.role]}</span>{" "}
          {today ? <>Turns {p.turning} today</> : recent ? <>Turned {p.turning - 1}</> : <>{fmtDate(p.next, { weekday: "short", day: "numeric", month: "short" })} · turns {p.turning}</>}
          {p.role === "user" && p.treat_used && <> · treat used</>}
        </div>
      </div>
      {!today && <span className="bday-count">{recent ? <><b>{p.days_since}</b><small>day{p.days_since > 1 ? "s" : ""} ago</small></> : <><b>{p.days_to_go}</b><small>day{p.days_to_go > 1 ? "s" : ""}</small></>}</span>}
      <div className="row" style={{ gap: 6 }}>
        {p.phone && <a className="btn sm whatsapp" href={waLink(p.phone, wish(p))} target="_blank" rel="noopener noreferrer" title="Send a WhatsApp wish"><MessageCircle size={14} /><span className="hide-sm">Wish</span></a>}
        {canGift && p.role === "user" && <button className="btn sm" onClick={() => onGift(p)} title="Gift loyalty points"><Gift size={14} /><span className="hide-sm">Gift</span></button>}
      </div>
    </motion.div>
  );
}

/** Birthday tracker: who's celebrating, the player birthday treat, and quick wishes / gifts. */
export function AdminBirthdays() {
  const { can } = useAuth();
  const toast = useToast();
  const [audience, setAudience] = useState("all");
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [gift, setGift] = useState(null);
  useSeo({ title: "Birthdays", noindex: true });
  const load = useCallback(() => api.get("/admin/birthdays", { params: audience === "all" ? {} : { audience } })
    .then((r) => { setData(r.data); setForm((f) => f || { percent: r.data.settings.percent, window: r.data.settings.window }); }).catch(() => setData(null)), [audience]);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.patch("/admin/birthdays", { birthday_discount_percent: form.percent, birthday_discount_window: form.window });
      setData(r.data); toast.ok(Number(form.percent) ? `Birthday treat set to ${form.percent}% off` : "Birthday treat turned off");
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  if (!data) return <Skeleton h={320} />;
  const c = data.counts;
  const canGift = can("loyalty");
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Stat icon={Cake} label="Birthdays today" value={data.today.length} hint={data.today.length ? "Send them some love" : "No candles today"} />
        <Stat icon={CalendarHeart} label="Next 30 days" value={data.upcoming.filter((p) => p.days_to_go <= 30).length} hint={`${c.this_month} more this month`} i={1} />
        <Stat icon={Percent} label="Treats used" value={c.treats_used} hint={`${data.settings.percent}% off · ±${data.settings.window} days`} i={2} />
        <Stat icon={UserX} label="Players without a birthday" value={c.players_without_dob} hint={`${c.players_with_dob} players have added one`} tone="warn" i={3} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", alignItems: "start" }}>
        <Panel title={<><PartyPopper size={16} style={{ marginRight: 6 }} /> Celebrating today</>}>
          {data.today.length ? <div className="stack" style={{ gap: 8 }}>{data.today.map((p) => <PersonRow key={p.id} p={p} today canGift={canGift} onGift={setGift} />)}</div>
            : <Empty icon="Cake" title="No birthdays today">The next one is {data.upcoming[0] ? `${data.upcoming[0].name} in ${data.upcoming[0].days_to_go} days` : "not on the calendar yet"}.</Empty>}
        </Panel>
        <Panel title="Player birthday treat" info="Players who added their date of birth get this discount automatically on one booking dated around their birthday each year. Set 0% to turn it off.">
          {form && (
            <div className="stack">
              <div className="form-grid">
                <Field label="Discount (%)"><input className="input" type="number" min="0" max="90" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} /></Field>
                <Field label="Valid ± days" hint="Around the birthday"><input className="input" type="number" min="0" max="30" value={form.window} onChange={(e) => setForm({ ...form, window: e.target.value })} /></Field>
              </div>
              <p className="hint">Example: {form.percent || 0}% off a booking dated up to {form.window || 0} day{Number(form.window) === 1 ? "" : "s"} before or after the birthday — once per year. Players see it in their dashboard greeting.</p>
              <Button className="primary" loading={busy} onClick={save}><Save size={15} /> Save treat</Button>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Coming up" action={<Segmented value={audience} onChange={setAudience} layoutId="bday-aud" options={[{ value: "all", label: "Everyone" }, { value: "user", label: "Players" }, { value: "staff", label: "Team" }]} />}>
        {data.upcoming.length ? <div className="stack" style={{ gap: 6 }}>{data.upcoming.map((p) => <PersonRow key={p.id} p={p} canGift={canGift} onGift={setGift} />)}</div>
          : <Empty icon="CalendarHeart" title="No birthdays in the next 60 days" />}
      </Panel>

      {data.recent.length > 0 && (
        <Panel title="Belated wishes (last 7 days)">
          <div className="stack" style={{ gap: 6 }}>{data.recent.map((p) => <PersonRow key={p.id} p={p} recent canGift={canGift} onGift={setGift} />)}</div>
        </Panel>
      )}
      <GiftModal person={gift} onClose={() => setGift(null)} onDone={load} />
    </div>
  );
}


/* ═════════════════════════════ Website visitors ═════════════════════════════ */
const SOURCE_LABEL = { account: "Account", google: "Shared Google email", whatsapp: "WhatsApp request" };
const LIMIT = 25;

function VisitorDetail({ v }) {
  const rows = [
    ["Visitor id", v.visitor_id], ["IP address", v.ip || "—"], ["Device", deviceText(v)], ["Screen", v.screen || "—"],
    ["Language", v.language || "—"], ["Time zone", v.timezone || "—"], ["Landing page", v.first_path || "—"], ["Last page", v.last_path || "—"],
    ["Came from", v.referrer || "Direct / unknown"], ["First seen", fmtDateTime(v.created_at)], ["Last seen", fmtDateTime(v.updated_at)],
    ["Sessions · pages", `${v.visits} · ${v.page_views}`],
  ];
  return (
    <div className="stack" style={{ gap: 10 }}>
      <dl className="vis-grid">{rows.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
      {v.user_agent && <div className="hint" style={{ wordBreak: "break-all" }}><b>Browser string:</b> {v.user_agent}</div>}
      {v.leads?.length > 0 && (
        <div>
          <div className="stat-label" style={{ marginBottom: 4 }}>WhatsApp requests from this browser</div>
          {v.leads.map((l, i) => <div key={i} className="hint">{fmtDateTime(l.created_at)} · {l.item}{l.date ? ` for ${fmtDate(l.date)}` : ""}{l.phone ? ` · ${l.phone}` : ""}</div>)}
        </div>
      )}
    </div>
  );
}

/** Who visited the website: live counts, a 14-day chart and every browser with IP, device, pages and email (when known). */
/** Page views per path and opens per game / event (daily counters, counted only after cookie consent). */
function ViewCountsSection() {
  const [days, setDays] = useState(30);
  const [v, setV] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => api.get("/admin/view-counts", { silent: true, params: { days } }).then((r) => { setV(r.data); setFailed(false); }).catch(() => setFailed(true)), [days]);
  useEffect(() => { load(); }, [load]);
  return (
    <section className="stack" style={{ gap: 12 }} aria-label="Page and item views">
      <div className="row between wrap" style={{ gap: 8 }}>
        <h2 style={{ fontSize: 20 }}>Page, game & event views</h2>
        <Segmented value={days} onChange={setDays} layoutId="vc-days" options={[{ value: 7, label: "7 days" }, { value: 30, label: "30 days" }, { value: 90, label: "90 days" }]} />
      </div>
      {v ? <ViewCounts v={v} /> : failed ? <Empty icon="Inbox" title="Couldn't load view counts" action={<button className="btn" onClick={load}>Try again</button>} /> : <Skeleton h={260} />}
    </section>
  );
}

export function AdminVisitors() {
  useSeo({ title: "Website visitors", noindex: true });
  const [q, setQ] = useState("");
  const [show, setShow] = useState("");
  const [device, setDevice] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api.get("/admin/visitors", { params: { q: q || undefined, show: show || undefined, device: device || undefined, limit: LIMIT, offset } })
    .then((r) => setData(r.data)).catch(() => setData((d) => d || { results: [], count: 0 })), [q, show, device, offset]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load(); }, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => { setOffset(0); }, [q, show, device]);
  if (!data) return <Skeleton h={420} />;
  const sm = data.summary || {};
  const pub = data.public;
  const pages = Math.max(1, Math.ceil((data.count || 0) / LIMIT));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="stat-row" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <Stat icon={Radio} label="Online now" value={sm.online ?? 0} hint="active in the last 5 min" tone="mint" />
        <Stat icon={Eye} label="Visitors today" value={sm.today ?? 0} hint={`${sm.new_today ?? 0} new`} i={1} />
        <Stat icon={MousePointerClick} label="Page views today" value={sm.views_today ?? 0} i={2} />
        <Stat icon={Footprints} label="Last 7 days" value={sm.week ?? 0} hint="unique browsers" i={3} />
        <Stat icon={Globe2} label="All-time visitors" value={sm.total ?? 0} hint={`${sm.returning ?? 0} came back`} i={4} />
        <Stat icon={Mail} label="With email" value={sm.with_email ?? 0} hint={`${sm.signed_in ?? 0} signed in`} tone="lime" i={5} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <Panel title="Traffic — last 14 days" info="Page views and unique browsers per day.">
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <AreaChart data={data.daily || []} margin={{ left: -18, right: 6 }}>
                <defs>
                  <linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ice)" stopOpacity={0.45} /><stop offset="1" stopColor="var(--ice)" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--mint)" stopOpacity={0.35} /><stop offset="1" stopColor="var(--mint)" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => v.slice(8)} stroke="var(--muted)" fontSize={11} tickLine={false} />
                <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip {...tooltipStyle} labelFormatter={(v) => fmtDate(v)} />
                <Area type="monotone" dataKey="views" name="Page views" stroke="var(--ice)" fill="url(#gv)" strokeWidth={2.5} />
                <Area type="monotone" dataKey="visitors" name="Visitors" stroke="var(--mint)" fill="url(#gu)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Shown on the home page" info="Real totals, plus any starting numbers you set in Settings for the time before the website.">
          {pub ? (
            <div className="stack" style={{ gap: 12 }}>
              <div className="vis-public">
                <span><b>{(pub.visitors || 0).toLocaleString("en-IN")}</b> <span className="hint">visitors</span></span>
                <span><b>{(pub.bookings || 0).toLocaleString("en-IN")}</b> <span className="hint">bookings</span></span>
                <span><b>{(pub.happy_customers || 0).toLocaleString("en-IN")}</b> <span className="hint">happy customers</span></span>
              </div>
              <p className="hint">{pub.show ? "The counters are visible on the home page (refreshed every 2 minutes)." : "The counters are hidden on the home page."} Happy customers = different people with a completed booking.</p>
              <Link to="/admin/settings" className="btn sm" style={{ alignSelf: "flex-start" }}>Counter settings</Link>
              {(data.devices || []).length > 0 && (
                <div className="row wrap" style={{ gap: 8 }}>
                  {data.devices.map((d) => <span key={d.device_type} className="pill"><DeviceIcon type={d.device_type} size={13} /> {d.device_type || "other"} · {d.n}</span>)}
                </div>
              )}
            </div>
          ) : <Skeleton h={120} />}
        </Panel>
      </div>

      <ViewCountsSection />

      <Panel title="Visitors" info="Newest first. Email shows when the visitor is signed in, shared their Google email, or sent a WhatsApp request."
        action={<span className="hint">{(data.count || 0).toLocaleString("en-IN")} found</span>}>
        <div className="row wrap" style={{ gap: 10, marginBottom: 12 }}>
          <div className="input-wrap" style={{ flex: "1 1 240px", maxWidth: 380 }}><Search size={17} /><input className="input" placeholder="Search IP, email, name, phone…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Segmented value={show} onChange={setShow} layoutId="vis-show" options={[{ value: "", label: "All" }, { value: "online", label: "Online" }, { value: "signed_in", label: "Signed in" }, { value: "email", label: "With email" }]} />
          <Select style={{ width: 170 }} value={device} onChange={(e) => setDevice(e.target.value)} aria-label="Device type">
            <option value="">All devices</option><option value="mobile">Phones</option><option value="desktop">Computers</option><option value="tablet">Tablets</option>
          </Select>
        </div>
        {!data.results?.length ? <Empty icon="Footprints" title="No visitors match">Visits appear here as soon as someone opens the website.</Empty> : (
          <div className="table-wrap">
            <table className="t vis-table">
              <thead><tr><th>Last seen</th><th>Visitor</th><th>IP address</th><th>Device</th><th>Pages</th><th>Last page</th><th>First seen</th></tr></thead>
              <tbody>
                {data.results.map((v) => (
                  <Fragment key={v.id}>
                    <tr className="vis-row" onClick={() => setOpen(open === v.id ? null : v.id)} aria-expanded={open === v.id}>
                      <td className="muted" style={{ whiteSpace: "nowrap" }}><span className={`vis-dot ${v.online ? "on" : ""}`} />{v.online ? "Online" : timeAgo(v.updated_at)}</td>
                      <td>
                        <div className="vis-who">
                          <b>{v.user?.full_name || v.email || "Anonymous visitor"}</b>
                          {v.email ? <span className="hint">{v.user?.full_name && v.user.full_name !== v.email ? v.email : ""}{v.email_source && <span className="pill" style={{ marginLeft: v.user?.full_name && v.user.full_name !== v.email ? 6 : 0, padding: "0 7px", fontSize: 10.5 }}>{v.email_source === "account" ? <UserCheck size={10} /> : <Mail size={10} />} {SOURCE_LABEL[v.email_source]}</span>}</span> : <span className="hint">No email shared</span>}
                        </div>
                      </td>
                      <td className="mono">{v.ip || "—"}</td>
                      <td><span className="row" style={{ gap: 6 }}><DeviceIcon type={v.device_type} /> <span className="hint">{deviceText(v)}</span></span></td>
                      <td className="mono">{v.page_views}<span className="hint"> · {v.visits} visit{v.visits === 1 ? "" : "s"}</span></td>
                      <td className="muted" style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.last_path || "—"}</td>
                      <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(v.created_at)}</td>
                    </tr>
                    {open === v.id && <tr className="vis-detail"><td colSpan={7}><VisitorDetail v={v} /></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="row between" style={{ marginTop: 12 }}>
            <span className="hint">Page {Math.floor(offset / LIMIT) + 1} of {pages}</span>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - LIMIT))}><ChevronLeft size={14} /> Newer</button>
              <button className="btn sm" disabled={offset + LIMIT >= (data.count || 0)} onClick={() => setOffset(offset + LIMIT)}>Older <ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
