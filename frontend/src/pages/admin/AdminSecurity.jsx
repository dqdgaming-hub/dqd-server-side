import { Ban, Plus, ShieldAlert, ShieldCheck, Trash2, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Stat } from "../../components/DashShell";
import { Button, Empty, Field, Modal, Segmented, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { fmtDateTime, timeAgo } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import { Panel } from "./AdminCore";

import Select from "../../components/Select";
const EVENT_TEXT = {
  firewall_ban: "Automatic / manual ban", firewall_blocked: "Blocked request", firewall_scanner: "Attack tool refused",
  firewall_probe: "File probe refused", firewall_payload: "Attack payload refused", firewall_bot: "Bot caught by form trap",
  firewall_flood: "Request flood slowed down", firewall_block_added: "Block rule added", firewall_allow_added: "Allow rule added",
  firewall_rule_removed: "Rule removed", firewall_rule_updated: "Rule updated",
};

function RuleModal({ onClose, onSaved, yourIp }) {
  const toast = useToast();
  const [f, setF] = useState({ ip: "", action: "block", reason: "", minutes: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.post("/admin/firewall", { ...f, minutes: Number(f.minutes) || 0 }); toast.ok(f.action === "block" ? `${f.ip} blocked` : `${f.ip} always allowed`); onSaved(); onClose(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Add firewall rule" icon={<ShieldAlert size={18} />}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><Button className="primary" loading={busy} onClick={save}>Add rule</Button></>}>
      <div className="form-grid">
        <Field label="Rule" className="full"><Segmented value={f.action} onChange={(v) => setF({ ...f, action: v })} layoutId="fw-act" options={[{ value: "block", label: "Block" }, { value: "allow", label: "Always allow" }]} /></Field>
        <Field label="IP address or range" required className="full" hint={`e.g. 203.0.113.7 or 203.0.113.0/24 · your current IP is ${yourIp || "unknown"}`}>
          <input className="input mono" autoFocus value={f.ip} onChange={(e) => setF({ ...f, ip: e.target.value })} placeholder="203.0.113.7" />
        </Field>
        <Field label="Reason"><input className="input" value={f.reason} maxLength={200} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={f.action === "block" ? "Spam bookings" : "Office network"} /></Field>
        <Field label="Duration" hint="Leave on Permanent to keep it until you remove it.">
          <Select className="select" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })}>
            <option value="">Permanent</option><option value="60">1 hour</option><option value="1440">1 day</option><option value="10080">1 week</option><option value="43200">30 days</option>
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

/** Built-in firewall: automatic bans, manual block / allow rules and what the firewall stopped recently. */
export function AdminFirewall() {
  const confirm = useConfirm();
  const [d, setD] = useState(null);
  const [add, setAdd] = useState(false);
  const toast = useToast();
  useSeo({ title: "Firewall", noindex: true });
  const load = useCallback(() => api.get("/admin/firewall").then((r) => setD(r.data)).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  const toggle = async (r) => { try { await api.patch(`/admin/firewall/${r.id}`, { active: !r.active }); load(); } catch (e) { toast.error(e.message); } };
  const remove = async (r) => { if (!(await confirm({ title: "Remove this rule?", message: `Remove the ${r.action} rule for ${r.ip}?`, confirmLabel: "Remove rule", danger: true }))) return; try { await api.delete(`/admin/firewall/${r.id}`); toast.ok("Rule removed"); load(); } catch (e) { toast.error(e.message); } };
  if (!d) return <Skeleton h={320} />;
  const st = d.settings;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="toolbar">
        <span className={`pill ${st.enabled ? "success" : "danger"}`}><ShieldCheck size={13} /> Firewall {st.enabled ? "on" : "off"}</span>
        <span className="hint">Up to {st.rate_per_min} requests/min per IP · {st.strikes} strikes in 15 min = {st.ban_minutes}-min ban · your IP <b className="mono">{st.your_ip}</b></span>
        <button className="btn primary toolbar-end" onClick={() => setAdd(true)}><Plus size={16} /> Add rule</button>
      </div>
      <div className="stat-row" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        <Stat icon={Ban} label="Active blocks" value={d.stats.active_blocks} tone="danger" />
        <Stat icon={ShieldAlert} label="Auto-bans (24h)" value={d.stats.auto_bans_24h} tone="warn" i={1} />
        <Stat icon={ShieldCheck} label="Threats stopped (24h)" value={d.stats.events_24h} i={2} />
        <Stat label="Failed sign-ins (24h)" value={d.stats.failed_logins_24h} i={3} />
      </div>
      <Panel title="Rules" info="Block or always-allow an IP or a whole range. Automatic bans expire on their own.">
        {d.rules.length ? (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>IP / range</th><th>Rule</th><th className="hide-sm">Reason</th><th className="hide-sm">Expires</th><th className="hide-sm">Added</th><th className="t-actions">Actions</th></tr></thead>
            <tbody>{d.rules.map((r) => (
              <tr key={r.id} style={{ opacity: !r.active || r.expired ? 0.55 : 1 }}>
                <td className="mono"><b>{r.ip}</b>{r.hits ? <div className="hint">{r.hits} blocked requests</div> : null}</td>
                <td><span className={`pill ${r.action === "block" ? "danger" : "success"}`}>{r.action === "block" ? "Block" : "Allow"}</span>{r.source === "auto" && <span className="pill warn" style={{ marginLeft: 4 }}>auto</span>}</td>
                <td className="hide-sm muted" style={{ maxWidth: 280 }}>{r.reason || "—"}</td>
                <td className="hide-sm">{r.expires_at ? (r.expired ? "Expired" : fmtDateTime(r.expires_at)) : "Never"}</td>
                <td className="hide-sm"><span className="audit">{r.created_by_name || "—"}<small>{fmtDateTime(r.created_at)}</small></span></td>
                <td className="t-actions"><div className="act-group">
                  <button className="btn sm" onClick={() => toggle(r)}>{r.active ? <Pause size={14} /> : <Play size={14} />}<span className="hide-sm">{r.active ? "Pause" : "Resume"}</span></button>
                  <button className="btn sm danger" onClick={() => remove(r)}><Trash2 size={14} /><span className="hide-sm">Remove</span></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty icon="ShieldCheck" title="No rules yet">The firewall still blocks scanners, probes, attack payloads, bots and floods automatically.</Empty>}
      </Panel>
      <Panel title="Recent firewall events">
        {d.events.length ? (
          <div className="stack" style={{ gap: 6 }}>{d.events.map((e) => (
            <div key={e.id} className="pd-line">
              <span className="dot" style={{ color: e.action === "firewall_ban" ? "var(--danger)" : "var(--warn)" }} />
              <b>{EVENT_TEXT[e.action] || e.action}</b>
              <span className="mono muted">{e.target}</span>
              <span className="muted">{e.meta?.reason || e.meta?.path || e.meta?.user_agent || e.meta?.query || ""}</span>
              <span className="hint" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>{timeAgo(e.created_at)}</span>
            </div>
          ))}</div>
        ) : <p className="muted">Quiet so far — nothing suspicious.</p>}
      </Panel>
      {add && <RuleModal onClose={() => setAdd(false)} onSaved={load} yourIp={st.your_ip} />}
    </div>
  );
}
