import { Activity, CalendarCheck, Coins, Laptop, MessageSquare, Monitor, ShieldCheck, Smartphone, Tablet, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar, Empty, Expandable, Modal, Segmented, Skeleton, StatusPill } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, inr, KIND_LABEL, timeAgo } from "../../lib/format";

const DEVICE_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Laptop };
export const deviceText = (x) => [x.browser, x.os, x.device].filter((v) => v && v.trim()).join(" · ") || "Unknown device";
export function DeviceIcon({ type, size = 15 }) {
  const I = DEVICE_ICON[type] || Monitor;
  return <I size={size} />;
}

const ACTION_TEXT = (a) => a.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function Info({ label, value }) {
  return <div className="pd-info"><dt>{label}</dt><dd>{value || "—"}</dd></div>;
}

function LogTable({ rows, empty }) {
  if (!rows?.length) return <Empty icon="Activity" title={empty} />;
  return (
    <div className="table-wrap stack-sm"><table className="t">
      <thead><tr><th>When</th><th>Action</th><th>Details</th><th className="hide-sm">By</th><th className="hide-sm">IP</th></tr></thead>
      <tbody>{rows.map((a) => (
        <tr key={a.id}>
          <td data-l="When" className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(a.created_at)}</td>
          <td className="t-main"><span className={`dot ${a.level === "warning" ? "warn" : a.level === "error" ? "err" : ""}`} style={{ marginRight: 6, color: a.level === "warning" ? "var(--warn)" : a.level === "error" ? "var(--danger)" : "var(--success)" }} />{ACTION_TEXT(a.action)}<div className="hint">{a.category}</div></td>
          <td data-l="Details" className="muted" style={{ maxWidth: 280 }}>{[a.target, ...Object.entries(a.meta || {}).slice(0, 3).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)].filter(Boolean).join(" · ")}</td>
          <td className="hide-sm">{a.actor}</td>
          <td className="hide-sm mono muted">{a.ip || "—"}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

/** Everything about one person: details, stats, bookings, points, activity, staff actions, sign-ins, devices. */
export default function PersonDetail({ id, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("overview");
  useEffect(() => {
    if (!id) return;
    setD(null); setErr(""); setTab("overview");
    api.get(`/admin/people/${id}/profile`).then((r) => setD(r.data)).catch((e) => setErr(e.message));
  }, [id]);
  const u = d?.user;
  return (
    <Modal open={!!id} onClose={onClose} wide title={u ? u.full_name : "Profile"} subtitle={u ? `${u.role === "user" ? "Customer" : u.role === "super_admin" ? "Super Admin" : "Staff"} · joined ${fmtDate(u.created_at, { day: "numeric", month: "short", year: "numeric" })}` : ""} icon={<User size={18} />}>
      {err ? <Empty icon="ShieldAlert" title="Can't open this profile">{err}</Empty> : !d ? <Skeleton h={320} /> : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="pd-hero">
            <Avatar user={u} size={72} ring />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="row wrap" style={{ gap: 6 }}>
                <StatusPill status={u.status} />
                {d.online ? <span className="pill success"><span className="dot live" /> Online now</span> : <span className="pill">Last seen {d.stats.last_seen ? timeAgo(d.stats.last_seen) : "never"}</span>}
                {u.is_verified && <span className="pill ice"><ShieldCheck size={12} /> Verified</span>}
                {u.hard_locked && <span className="pill danger">Locked</span>}
              </div>
              <div className="pd-contact">{u.email || "No email"} · {u.phone || "No mobile"}</div>
            </div>
          </div>
          <div className="pd-stats">
            <div><b>{d.stats.bookings}</b><small>Bookings</small></div>
            <div><b>{inr(d.stats.spent)}</b><small>Spent</small></div>
            <div><b>{d.stats.points}</b><small>Points</small></div>
            <div><b>{d.stats.last_visit ? fmtDate(d.stats.last_visit, { day: "numeric", month: "short" }) : "—"}</b><small>Last visit</small></div>
          </div>
          <Segmented value={tab} onChange={setTab} layoutId="pd-tab" options={[
            { value: "overview", label: "Details", icon: <User size={14} /> },
            { value: "bookings", label: `Bookings (${d.bookings.length})`, icon: <CalendarCheck size={14} /> },
            { value: "activity", label: "Activity", icon: <Activity size={14} /> },
            { value: "sessions", label: "Sign-ins", icon: <Laptop size={14} /> },
            { value: "points", label: "Points", icon: <Coins size={14} /> },
          ]} />

          {tab === "overview" && (
            <div className="stack" style={{ gap: 14 }}>
              <dl className="pd-grid">
                <Info label="First name" value={u.first_name} /><Info label="Last name" value={u.last_name} />
                <Info label="Email" value={u.email} /><Info label="Mobile" value={u.phone} />
                <Info label="Gender" value={u.gender && u.gender.replace("_", " ")} /><Info label="Date of birth" value={u.dob && fmtDate(u.dob, { day: "numeric", month: "long", year: "numeric" })} />
                <Info label="Signs in with" value={u.login_provider} /><Info label="Last login" value={u.last_login && fmtDateTime(u.last_login)} />
                <Info label="Account created" value={fmtDateTime(u.created_at)} /><Info label="Last updated" value={fmtDateTime(u.updated_at)} />
                <Info label="Wrong passwords (since last success)" value={String(u.total_failed_logins ?? 0)} /><Info label="First booking" value={d.stats.first_booking && fmtDate(d.stats.first_booking)} />
              </dl>
              {d.leads.length > 0 && (
                <div><div className="eyebrow" style={{ marginBottom: 8 }}>WhatsApp requests</div>
                  <div className="stack" style={{ gap: 6 }}>{d.leads.map((l) => <div key={l.id} className="pd-line"><b>{l.item}</b><span className="muted">{KIND_LABEL[l.kind] || l.kind} · {l.date ? fmtDate(l.date) : ""} {l.time}</span><StatusPill status={l.status === "confirmed" ? "approved" : l.status === "rejected" ? "rejected" : "pending"} label={l.status} /></div>)}</div>
                </div>
              )}
              {d.feedback.length > 0 && (
                <div><div className="eyebrow" style={{ marginBottom: 8 }}><MessageSquare size={12} style={{ verticalAlign: -2 }} /> Feedback</div>
                  <div className="stack" style={{ gap: 6 }}>{d.feedback.map((f) => <div key={f.id} className="pd-line"><b>{f.rating ? "★".repeat(f.rating) : "—"}</b><span className="muted" style={{ flex: 1, minWidth: 0 }}>{f.message ? <Expandable height={44} title="Feedback">{f.message}</Expandable> : "No message"}</span><span className="hint">{fmtDate(f.created_at)}</span></div>)}</div>
                </div>
              )}
            </div>
          )}

          {tab === "bookings" && (d.bookings.length ? (
            <div className="table-wrap stack-sm"><table className="t">
              <thead><tr><th>Code</th><th>Item</th><th>When</th><th className="hide-sm">Players</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>{d.bookings.map((b) => (
                <tr key={b.code} className="click" onClick={() => window.open(`/admin/bookings?focus=${b.code}`, "_self")}>
                  <td data-l="Code" className="mono">{b.code}</td><td className="t-main">{b.item}<div className="hint">{KIND_LABEL[b.kind]}{b.source === "admin" ? " · by staff" : ""}</div></td>
                  <td data-l="When">{fmtDateTime(b.start_at)}</td><td className="hide-sm">{b.players}</td><td data-l="Total" className="mono">{inr(b.total)}</td><td className="t-end"><StatusPill status={b.status} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty icon="CalendarX" title="No bookings yet" />)}

          {tab === "activity" && (
            <div className="stack" style={{ gap: 14 }}>
              <div><div className="eyebrow" style={{ marginBottom: 8 }}>What they did</div><LogTable rows={d.activity} empty="No activity recorded" /></div>
              <div><div className="eyebrow" style={{ marginBottom: 8 }}>Staff actions on this account</div><LogTable rows={d.staff_actions} empty="No staff changes" /></div>
            </div>
          )}

          {tab === "sessions" && (
            <div className="stack" style={{ gap: 14 }}>
              {d.sessions.length ? (
                <div className="table-wrap stack-sm"><table className="t">
                  <thead><tr><th>Device</th><th>Signed in</th><th>Last active</th><th>IP</th><th>Status</th></tr></thead>
                  <tbody>{d.sessions.map((x) => (
                    <tr key={x.id}>
                      <td className="t-main"><span className="row" style={{ gap: 8 }}><DeviceIcon type={x.device_type} />{deviceText(x)}</span><div className="hint">{x.method}</div></td>
                      <td data-l="Signed in">{fmtDateTime(x.signed_in_at)}</td><td data-l="Last active">{timeAgo(x.last_seen_at)}</td><td data-l="IP" className="mono">{x.ip || "—"}</td>
                      <td className="t-end">{x.online ? <span className="pill success">Online</span> : x.ended_at ? <span className="pill">Signed out</span> : <span className="pill">Idle</span>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              ) : <Empty icon="Laptop" title="No sign-ins recorded yet" />}
              {d.devices.length > 0 && (
                <div><div className="eyebrow" style={{ marginBottom: 8 }}>Devices seen on the website</div>
                  <div className="stack" style={{ gap: 6 }}>{d.devices.map((v, i) => <div key={i} className="pd-line"><DeviceIcon type={v.device_type} /><b>{deviceText(v)}</b><span className="muted">{v.visits} visits · {v.ip || "—"}</span><span className="hint">{timeAgo(v.last_seen)}</span></div>)}</div>
                </div>
              )}
            </div>
          )}

          {tab === "points" && (d.loyalty.length ? (
            <div className="table-wrap"><table className="t"><tbody>{d.loyalty.map((t) => (
              <tr key={t.id}><td>{t.reason}<div className="hint">{t.created_by_name ? `by ${t.created_by_name}` : ""}</div></td><td className="muted">{fmtDateTime(t.created_at)}</td><td style={{ textAlign: "right", fontWeight: 800, color: t.points > 0 ? "var(--success)" : "var(--danger)" }}>{t.points > 0 ? "+" : ""}{t.points}</td></tr>
            ))}</tbody></table></div>
          ) : <Empty icon="Coins" title="No points activity" />)}
        </div>
      )}
    </Modal>
  );
}
