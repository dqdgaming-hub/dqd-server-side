import { MailWarning, MailCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/context";
import { Modal } from "./ui";

const STAFF = ["admin", "super_admin"];
const fmt = (n) => Number(n || 0).toLocaleString("en-IN");
const resetText = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" }) : "tomorrow");

/** Email usage against the plan (today / this month). Staff only. */
export function useEmailUsage(enabled = true) {
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get("/admin/email-usage", { silent: true }).then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    const again = () => load();
    window.addEventListener("dqd-email-quota", again);
    return () => { clearInterval(t); window.removeEventListener("dqd-email-quota", again); };
  }, [enabled, load]);
  return { data, reload: load };
}

function Meter({ label, used, limit }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? "full" : pct >= 80 ? "warn" : "";
  return (
    <div className="eq-meter">
      <div className="row between"><span className="eq-label">{label}</span><span className="eq-num"><b>{fmt(used)}</b> / {fmt(limit)}</span></div>
      <div className={`eq-bar ${tone}`} role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} aria-label={`${label}: ${used} of ${limit}`}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** Compact card: emails sent today and this month, with the reset time. */
export function EmailUsageCard({ usage, compact = false }) {
  if (!usage) return null;
  const left = usage.remaining_today;
  return (
    <div className={`eq-card ${usage.exhausted ? "exhausted" : ""} ${compact ? "compact" : ""}`}>
      <div className="row between" style={{ gap: 8 }}>
        <span className="eq-title">{usage.exhausted ? <MailWarning size={16} /> : <MailCheck size={16} />} Emails sent</span>
        <span className="hint">{usage.exhausted ? `Limit reached · resets ${resetText(usage.resets_at)}` : `${fmt(left)} left today`}</span>
      </div>
      <Meter label="Today" used={usage.today} limit={usage.daily_limit} />
      <Meter label="This month" used={usage.month} limit={usage.monthly_limit} />
      {!compact && (
        <p className="hint" style={{ margin: "8px 0 0" }}>
          {fmt(usage.critical_reserve)} a day are kept for sign-in codes, passwords and booking tickets. Offers and festival mails pause at
          the limit and continue automatically the next day.{usage.blocked_today ? ` ${fmt(usage.blocked_today)} not sent today because of the limit.` : ""}
        </p>
      )}
    </div>
  );
}

/** Global popup: shown when the API says an email couldn't go out because today's email limit is used up. */
export default function EmailQuotaAlert() {
  const { user } = useAuth() || {};
  const staff = STAFF.includes(user?.role);
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    let last = 0;
    const show = () => {
      if (Date.now() - last < 60000) return; // at most once a minute
      last = Date.now();
      setOpen(true);
      if (staff) api.get("/admin/email-usage", { silent: true }).then((r) => setUsage(r.data)).catch(() => {});
    };
    window.addEventListener("dqd-email-quota", show);
    return () => window.removeEventListener("dqd-email-quota", show);
  }, [staff]);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Emails can't be sent right now" icon={<MailWarning size={18} />}
      footer={<button className="btn primary" onClick={() => setOpen(false)} autoFocus>OK, got it</button>}>
      <div className="stack" style={{ gap: 12 }}>
        <p style={{ margin: 0 }}>Today's email limit has been reached, so we couldn't send the email for this action. <b>Please come back tomorrow</b> and try again.</p>
        {staff ? (
          <>
            <EmailUsageCard usage={usage} compact />
            <p className="hint" style={{ margin: 0 }}>Messages you sent to players are saved and their emails go out automatically after the limit resets{usage?.resets_at ? ` (${resetText(usage.resets_at)})` : ""}. In-app notifications already reached them.</p>
          </>
        ) : (
          <p className="hint" style={{ margin: 0 }}>Your booking or request is saved. For anything urgent, message us on WhatsApp.</p>
        )}
      </div>
    </Modal>
  );
}
