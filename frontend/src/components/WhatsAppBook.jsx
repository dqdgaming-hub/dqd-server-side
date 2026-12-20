import { useGoogleOneTapLogin } from "@react-oauth/google";
import { CalendarDays, Clock, Mail, MessageCircle, Minus, Phone, Plus, Users } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { HOURS, LIMITS, WHATSAPP_MAX_PEOPLE } from "../lib/constants";
import { useAuth, useSite, useToast } from "../lib/context";
import { clean, fmtDate, fmtHour, fmtTime, isoDate, KIND_LABEL } from "../lib/format";
import { emailFromGoogleCredential, visitorContext } from "../lib/visitor";
import { Button, Field, Modal } from "./ui";

import Select from "./Select";
/** Half-hour start times inside opening hours (handles venues open past midnight, e.g. 3 PM – 3 AM). */
function startTimes(open, close) {
  const end = close > open ? close : close + 24;
  const out = [];
  for (let h = open; h < end; h += 0.5) {
    const hh = Math.floor(h) % 24;
    out.push(`${String(hh).padStart(2, "0")}:${h % 1 ? "30" : "00"}`);
  }
  return out;
}

/**
 * Every "Book on WhatsApp" button opens this first: date, time and people (max 10),
 * then the request is logged as a guest lead and WhatsApp opens with the details filled in.
 */
export function useWhatsAppBooking() {
  const [target, setTarget] = useState(null);
  const open = useCallback((kind, item) => setTarget({ kind, item }), []);
  const el = <WhatsAppBookModal target={target} onClose={() => setTarget(null)} />;
  return { open, el };
}

/**
 * Google One Tap: shows the Google account already signed in to this browser and, only if the visitor taps it,
 * hands us that email so the request can be matched to them later. Nothing is read without their tap.
 */
function BrowserEmail({ onEmail }) {
  useGoogleOneTapLogin({
    onSuccess: (r) => { const em = emailFromGoogleCredential(r.credential); if (em) onEmail(em); },
    onError: () => {},
    cancel_on_tap_outside: true,
    use_fedcm_for_prompt: true,
  });
  return null;
}

function WhatsAppBookModal({ target, onClose }) {
  const { user } = useAuth() || {};
  const { googleId } = useSite() || {};
  const [email, setEmail] = useState("");
  const [browserEmail, setBrowserEmail] = useState("");
  const { site } = useSite() || {};
  const toast = useToast();
  const kind = target?.kind;
  const item = target?.item;
  const isEvent = kind === "event";
  // groups up to 10; combo packs keep their size, events their seats left
  const cap = Math.max(1, Math.min(WHATSAPP_MAX_PEOPLE, kind === "combo" ? item?.max_players || WHATSAPP_MAX_PEOPLE : isEvent ? item?.seats_left || WHATSAPP_MAX_PEOPLE : WHATSAPP_MAX_PEOPLE));
  const openH = site?.open_hour ?? HOURS.open;
  const closeH = site?.close_hour ?? HOURS.close;
  const times = useMemo(() => startTimes(openH, closeH), [openH, closeH]);
  const today = isoDate(new Date());
  const lastDay = isoDate(new Date(Date.now() + (site?.max_days_ahead || LIMITS.maxDaysAhead) * 864e5));
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [people, setPeople] = useState(2);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fe, setFe] = useState({}); // messages shown next to the field they belong to
  const nav = useNavigate();

  const n = Math.min(people, cap);
  const ready = isEvent || (date && time);

  const send = async () => {
    setErr(""); setFe({});
    if (!ready) { setFe({ date: date ? undefined : "Pick the day you want to come.", time: time ? undefined : "Pick a start time from the list." }); return; }
    setBusy(true);
    // open the tab immediately (keeps popup blockers happy), then point it at WhatsApp
    const tab = window.open("", "_blank");
    try {
      const r = await api.post("/track/guest-booking", { ...visitorContext(), kind, item_id: item.id, date: isEvent ? undefined : date, time, players: n, phone, email: email || user?.email || "", browser_email: browserEmail });
      if (tab) tab.location.href = r.data.whatsapp_url; else window.location.href = r.data.whatsapp_url;
      toast.ok("Opening WhatsApp — just press send.");
      onClose();
      nav("/booking/requested", { state: { url: r.data.whatsapp_url, item: item.title || item.name } });
    } catch (e) {
      tab?.close();
      const fields = Object.fromEntries(Object.entries(e.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setFe(fields);
      if (!Object.keys(fields).some((k) => ["date", "time", "players", "phone", "email"].includes(k))) setErr(e.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={!!target} onClose={onClose} title={item ? `Book ${clean(item.title || item.name)}` : ""}
      subtitle={`${KIND_LABEL[kind] || ""} · we'll confirm on WhatsApp`} icon={<MessageCircle size={18} />}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <Button className="whatsapp" loading={busy} onClick={send}><MessageCircle size={16} /> Continue to WhatsApp</Button>
      </>}>
      {item && (
        <div className="stack" style={{ gap: 16 }}>
          {isEvent ? (
            <div className="card row" style={{ padding: 12, gap: 12, background: "var(--surface-2)" }}>
              <CalendarDays size={18} style={{ color: "var(--ice)" }} />
              <div><b>{fmtDate(item.date, { weekday: "long", day: "numeric", month: "long" })}</b><div className="hint">{fmtTime(item.start_time)} – {fmtTime(item.end_time)}</div></div>
            </div>
          ) : (
            <div className="form-grid">
              <Field label="Date" required error={fe.date}>
                <div className="input-wrap"><CalendarDays size={16} /><input className="input" type="date" value={date} min={today} max={lastDay} onChange={(e) => { setDate(e.target.value); setFe((x) => ({ ...x, date: undefined })); }} /></div>
              </Field>
              <Field label="Start time" required error={fe.time} info={`We're open ${fmtHour(openH)} – ${fmtHour(closeH)}.`}>
                <div className="input-wrap"><Clock size={16} />
                  <Select className="select" style={{ paddingLeft: 42 }} value={time} onChange={(e) => { setTime(e.target.value); setFe((x) => ({ ...x, time: undefined })); }}>
                    <option value="">Choose a time</option>
                    {times.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}
                  </Select>
                </div>
              </Field>
            </div>
          )}

          <Field label="Number of people" error={fe.players} info={`Up to ${cap} for this booking.`}>
            <div className="row" style={{ gap: 12 }}>
              <button type="button" className="btn icon" disabled={n <= 1} onClick={() => setPeople(n - 1)} aria-label="Fewer people"><Minus size={17} /></button>
              <span style={{ fontFamily: "var(--display)", fontSize: 30, fontWeight: 800, minWidth: 36, textAlign: "center" }} aria-live="polite">{n}</span>
              <button type="button" className="btn icon" disabled={n >= cap} onClick={() => setPeople(n + 1)} aria-label="More people"><Plus size={17} /></button>
              <div className="row wrap" style={{ gap: 3 }}>
                {Array.from({ length: cap }, (_, i) => <Users key={i} size={14} style={{ color: i < n ? "var(--ice)" : "var(--line-strong)" }} />)}
              </div>
            </div>
          </Field>

          <Field label="Your mobile (optional)" error={fe.phone} hint="Helps us call you back if WhatsApp doesn't go through.">
            <div className="input-wrap"><Phone size={16} /><input className="input" inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => { setPhone(e.target.value); setFe((x) => ({ ...x, phone: undefined })); }} /></div>
          </Field>
          {!user && (
            <Field label="Email (optional)" error={fe.email} info="For your booking confirmation. If your browser is signed in to Google, you can fill it with one tap.">
              <div className="input-wrap"><Mail size={16} /><input className="input" type="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              {browserEmail && <span className="hint">Filled from your Google account</span>}
            </Field>
          )}
          {!user && googleId && target && <BrowserEmail onEmail={(em) => { setBrowserEmail(em); setEmail((cur) => cur || em); }} />}

          {err && <div className="pill danger" style={{ borderRadius: 12, padding: "10px 14px", whiteSpace: "normal" }} role="alert">{err}</div>}
        </div>
      )}
    </Modal>
  );
}
