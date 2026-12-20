import { CalendarDays, CheckCircle2, Clock, Mail, MessageCircle, Minus, Phone, Plus, UserRound, Users } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { HOURS, LIMITS, WHATSAPP_MAX_PEOPLE } from "../lib/constants";
import { useAuth, useSite } from "../lib/context";
import { clean, fmtDate, fmtHour, fmtTime, isoDate, KIND_LABEL } from "../lib/format";
import { looksLikeEmail, mobileNumber, openWhatsApp, PHONE_HELP, prepareWhatsAppTab, rememberWhatsAppRequest } from "../lib/phone";
import { visitorContext } from "../lib/visitor";
import { GoogleEmailButton, GoogleOneTapEmail } from "./GoogleEmail";
import Select from "./Select";
import { Button, Field, Modal } from "./ui";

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

/** Server field errors → { field: "first message" }. */
export function fieldErrors(e) {
  return Object.fromEntries(Object.entries(e?.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}

/** Check the contact fields before sending (the server checks again). */
export function contactErrors({ phone, email }) {
  const fe = {};
  if (!String(phone || "").trim()) fe.phone = "Add your mobile number so we can confirm your slot on WhatsApp.";
  else if (!mobileNumber(phone)) fe.phone = PHONE_HELP;
  if (String(email || "").trim() && !looksLikeEmail(email)) fe.email = "That email doesn't look right. Check it, or leave it empty.";
  return fe;
}

/**
 * Save the request as a lead, go to the confirmation page and open WhatsApp with the message filled in.
 * Call it straight from the click: on a computer it opens the WhatsApp tab before the request so popup blockers allow it.
 */
export async function sendWhatsAppRequest(body, itemTitle, nav) {
  const tab = prepareWhatsAppTab();
  try {
    const r = await api.post("/track/guest-booking", { ...visitorContext(), ...body });
    const req = { ...r.data, item: itemTitle };
    rememberWhatsAppRequest(req);
    nav("/booking/requested", { state: req });
    openWhatsApp(r.data, tab);
    return r.data;
  } catch (e) {
    tab?.cancel();
    throw e;
  }
}

/**
 * Every "Book on WhatsApp" button opens this first: date, time and people (max 10) plus a contact,
 * then the request is saved as a lead and WhatsApp opens with the details filled in.
 */
export function useWhatsAppBooking() {
  const [target, setTarget] = useState(null);
  const open = useCallback((kind, item) => setTarget({ kind, item }), []);
  const el = <WhatsAppBookModal target={target} onClose={() => setTarget(null)} />;
  return { open, el };
}

function WhatsAppBookModal({ target, onClose }) {
  const { user } = useAuth() || {};
  const { site, googleId } = useSite() || {};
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
  const [name, setName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone ? `+${user.phone}` : "");
  const [email, setEmail] = useState("");
  const [google, setGoogle] = useState(null); // { email, name } after Google sign-in
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fe, setFe] = useState({}); // messages shown next to the field they belong to
  const nav = useNavigate();

  const n = Math.min(people, cap);
  const clear = (k) => setFe((x) => ({ ...x, [k]: undefined }));
  const fromGoogle = (p) => { setGoogle(p); setEmail((cur) => cur || p.email); setName((cur) => cur || p.name); clear("email"); };

  const send = async () => {
    setErr("");
    const errs = contactErrors({ phone, email });
    if (!isEvent && !date) errs.date = "Pick the day you want to come.";
    if (!isEvent && !time) errs.time = "Pick a start time from the list.";
    setFe(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await sendWhatsAppRequest({
        kind, item_id: item.id, date: isEvent ? undefined : date, time, players: n, name, phone,
        email: user ? "" : email.trim(), browser_email: user ? "" : google?.email || "",
      }, item.title || item.name, nav);
      onClose();
    } catch (e) {
      const fields = fieldErrors(e);
      setFe(fields);
      if (!Object.keys(fields).some((k) => ["date", "time", "players", "phone", "email", "name"].includes(k))) setErr(e.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={!!target} onClose={onClose} title={item ? `Book ${clean(item.title || item.name)}` : ""}
      subtitle={`${KIND_LABEL[kind] || ""} · we'll confirm on WhatsApp`} icon={<MessageCircle size={18} />}
      footer={<>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <Button type="submit" form="wa-book" className="whatsapp" loading={busy}><MessageCircle size={16} /> Continue to WhatsApp</Button>
      </>}>
      {item && (
        <form id="wa-book" className="stack" style={{ gap: 16 }} noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
          {isEvent ? (
            <div className="card row" style={{ padding: 12, gap: 12, background: "var(--surface-2)" }}>
              <CalendarDays size={18} style={{ color: "var(--ice)" }} />
              <div><b>{fmtDate(item.date, { weekday: "long", day: "numeric", month: "long" })}</b><div className="hint">{fmtTime(item.start_time)} – {fmtTime(item.end_time)}</div></div>
            </div>
          ) : (
            <div className="form-grid">
              <Field label="Date" required error={fe.date}>
                <div className="input-wrap"><CalendarDays size={16} /><input className="input" type="date" name="date" value={date} min={today} max={lastDay} aria-invalid={!!fe.date} onChange={(e) => { setDate(e.target.value); clear("date"); }} /></div>
              </Field>
              <Field label="Start time" required error={fe.time} info={`We're open ${fmtHour(openH)} – ${fmtHour(closeH)}.`}>
                <div className="input-wrap"><Clock size={16} />
                  <Select className="select" style={{ paddingLeft: 42 }} value={time} aria-invalid={!!fe.time} onChange={(e) => { setTime(e.target.value); clear("time"); }}>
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
              <div className="row wrap" style={{ gap: 3 }} aria-hidden="true">
                {Array.from({ length: cap }, (_, i) => <Users key={i} size={14} style={{ color: i < n ? "var(--ice)" : "var(--line-strong)" }} />)}
              </div>
            </div>
          </Field>

          <div className="form-grid">
            <Field label="Your name" error={fe.name} hint="So we know who to greet.">
              <div className="input-wrap"><UserRound size={16} /><input className="input" name="name" autoComplete="name" maxLength={120} placeholder="Your name" value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} /></div>
            </Field>
            <Field label="Mobile number" required error={fe.phone} hint="Indian mobile, or +country code if you're visiting.">
              <div className="input-wrap"><Phone size={16} /><input className="input" type="tel" name="tel" autoComplete="tel" inputMode="tel" placeholder="98765 43210" value={phone} aria-invalid={!!fe.phone}
                onChange={(e) => { setPhone(e.target.value); clear("phone"); }} onBlur={() => phone.trim() && !mobileNumber(phone) && setFe((x) => ({ ...x, phone: PHONE_HELP }))} /></div>
            </Field>
          </div>

          {user ? (
            <p className="hint" style={{ margin: 0 }}>Booking as <b>{user.full_name}</b>{user.email ? <> · confirmation to {user.email}</> : null}.</p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <Field label="Email (optional)" error={fe.email} info="For your booking confirmation. Your browser can fill it in, or use your Google account.">
                <div className="input-wrap"><Mail size={16} /><input className="input" type="email" name="email" autoComplete="email" inputMode="email" placeholder="you@email.com" value={email} aria-invalid={!!fe.email}
                  onChange={(e) => { setEmail(e.target.value); clear("email"); }} /></div>
                {google && email.trim().toLowerCase() === google.email && <span className="hint"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} aria-hidden="true" /> Filled from your Google account</span>}
              </Field>
              {googleId && !google && <GoogleEmailButton onProfile={fromGoogle} />}
              {googleId && <GoogleOneTapEmail onProfile={fromGoogle} disabled={!!google || !target} />}
            </div>
          )}

          {err && <div className="pill danger" style={{ borderRadius: 12, padding: "10px 14px", whiteSpace: "normal" }} role="alert">{err}</div>}
        </form>
      )}
    </Modal>
  );
}
