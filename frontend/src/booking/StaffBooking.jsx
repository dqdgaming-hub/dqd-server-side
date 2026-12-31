import { motion } from "framer-motion";
import { Cake, CalendarDays, Check, Clock, PhoneCall, Search, Sparkles, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Field, Info, Segmented } from "../components/ui";
import WhatsAppSend from "../components/WhatsAppSend";
import { api } from "../lib/api";
import { BOOKING_MAX_PLAYERS, CONTACT, LIMITS } from "../lib/constants";
import { useSite, useToast } from "../lib/context";
import { fmtDate, fmtHours, fmtTime, inr, KIND_LABEL, plural } from "../lib/format";
import { businessToday, isNextDay, nextDays } from "../lib/times";
import { DayStrip, Lengths, Stepper, TimeGrid, useSlots } from "./parts";
import { fieldErrors as serverErrors } from "./request";
import { lengthOptions, loadCatalog, maxPlayers, needsLength, titleOf } from "./shared";
import StepWizard from "./StepWizard";

/**
 * Staff "New booking": for a registered customer or a walk-in guest, one question at a time (StepWizard).
 * Staff can start at any minute, sell any half hour up to 12 hours, and, with the box ticked, book outside opening hours.
 * Customers use QuickBook.
 */

const STAFF_MAX_HOURS = 12;

function CustomerPicker({ value, onChange, errors = {} }) {
  const [mode, setMode] = useState(value?.user ? "account" : "guest");
  const [q, setQ] = useState("");
  const [res, setRes] = useState([]);
  useEffect(() => {
    if (mode !== "account") return;
    const t = setTimeout(() => api.get("/admin/user-search", { params: { q } }).then((r) => setRes(r.data)).catch(() => {}), 220);
    return () => clearTimeout(t);
  }, [q, mode]);
  return (
    <div className="stack">
      <Segmented value={mode} onChange={(m) => { setMode(m); onChange({}); }} layoutId="custmode" options={[{ value: "account", label: "Has an account" }, { value: "guest", label: "Guest / walk-in" }]} />
      {mode === "account" ? (
        value?.user ? (
          <>
            <div className="card pad row between" style={{ padding: 14 }}>
              <div><b>{value.user.full_name}</b><div className="muted" style={{ fontSize: 13 }}>{value.user.email || value.user.phone} · {value.user.loyalty_points} pts</div></div>
              <button type="button" className="btn sm" onClick={() => onChange({})}>Change</button>
            </div>
            {!value.user.phone && (
              <Field label="WhatsApp number" info="This customer has no mobile number on file. Add it to send the booking confirmation and ticket on WhatsApp — it's saved to their account." error={errors.whatsapp_phone}>
                <input className="input" inputMode="tel" placeholder="98765 43210" value={value.whatsapp_phone || ""} onChange={(e) => onChange({ ...value, whatsapp_phone: e.target.value })} />
              </Field>
            )}
          </>
        ) : (
          <>
            <div className="input-wrap"><Search size={17} /><input className="input" placeholder="Search name, email or mobile" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="stack" style={{ gap: 6, maxHeight: 220, overflow: "auto" }}>
              {res.map((u) => (
                <button type="button" key={u.id} className="btn" style={{ justifyContent: "space-between", height: "auto", padding: "10px 14px", borderRadius: 14 }} onClick={() => onChange({ user: u })}>
                  <span style={{ textAlign: "left" }}><b>{u.full_name}</b><br /><span className="muted" style={{ fontSize: 12.5 }}>{u.email || u.phone}</span></span>
                  <UserPlus size={16} />
                </button>
              ))}
              {!res.length && <span className="hint">No matching customers.</span>}
            </div>
          </>
        )
      ) : (
        <div className="form-grid">
          <Field label="Guest name" required error={errors.guest_name}><input className="input" value={value.guest_name || ""} onChange={(e) => onChange({ ...value, guest_name: e.target.value })} /></Field>
          <Field label="Mobile" required error={errors.guest_phone}><input className="input" inputMode="tel" value={value.guest_phone || ""} onChange={(e) => onChange({ ...value, guest_phone: e.target.value })} /></Field>
          <Field label="Email (optional)" className="full" info="If given, the guest gets the e-ticket by email." error={errors.guest_email}><input className="input" type="email" value={value.guest_email || ""} onChange={(e) => onChange({ ...value, guest_email: e.target.value })} /></Field>
        </div>
      )}
    </div>
  );
}

export default function StaffBooking({ onDone }) {
  const toast = useToast();
  const { site } = useSite() || {};
  const [catalog, setCatalog] = useState({});
  const [step, setStep] = useState("type");
  const [kind, setKind] = useState("game");
  const [item, setItem] = useState(null);
  const [customer, setCustomer] = useState({});
  const [players, setPlayers] = useState(1);
  const [date, setDate] = useState(null);
  const [hours, setHours] = useState(1);
  const [time, setTime] = useState(null);
  const [typed, setTyped] = useState(false);
  const [outside, setOutside] = useState(false); // book outside opening hours
  const [names, setNames] = useState([{ name: "", phone: "" }]);
  const [autoApprove, setAutoApprove] = useState(true);
  const [finalTotal, setFinalTotal] = useState(""); // final price after a discount ("" = calculated total)
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [errs, setErrs] = useState({}); // messages shown next to a field
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => { loadCatalog().then(setCatalog).catch(() => setCatalog({ game: [], event: [], combo: [], space: [], categories: [] })); }, []);

  const cap = maxPlayers(kind, item);
  const people = Math.min(players, cap);
  const isEvent = kind === "event";
  const day = isEvent ? item?.date : date;
  const at = isEvent ? item?.start_time?.slice(0, 5) : time;
  const length = kind === "combo" ? item?.duration_hours || 1 : needsLength(kind) ? hours : 1;
  const today = businessToday(site);
  const days = useMemo(() => nextDays(LIMITS.maxDaysAhead + 1, new Date(`${today}T12:00:00`)), [today]);
  const { slots, loading, error } = useSlots(kind, item, day, length);

  // a different item starts over
  const choose = (it) => {
    if (it?.id === item?.id) return;
    setItem(it); setPlayers(1); setTime(null); setTyped(false); setQuote(null); setHours(1);
    if (it && kind !== "event" && !date) setDate(today);
  };
  useEffect(() => {
    if (time && !typed && slots && !loading && !slots.some((s) => s.time === time && s.available)) setTime(null); // a longer session may no longer fit
  }, [slots, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Player 1 is the customer chosen above. It follows their details until staff type something else into player 1.
  useEffect(() => { setNames((n) => Array.from({ length: people }, (_, i) => n[i] || { name: "", phone: "" })); }, [people]);
  const autoP1 = useRef({ name: "", phone: "" });
  const custName = (customer.user?.full_name || customer.guest_name || "").trim();
  const custPhone = (customer.user?.phone || customer.whatsapp_phone || customer.guest_phone || "").trim();
  useEffect(() => {
    setNames((n) => {
      const [first = { name: "", phone: "" }, ...rest] = n;
      const next = {
        name: !first.name || first.name === autoP1.current.name ? custName : first.name,
        phone: !first.phone || first.phone === autoP1.current.phone ? custPhone : first.phone,
      };
      autoP1.current = { name: custName, phone: custPhone };
      return next.name === first.name && next.phone === first.phone ? n : [next, ...rest];
    });
  }, [custName, custPhone]);

  // live price
  useEffect(() => {
    setQuote(null); setQuoteErr("");
    if (!item || !day || !at) return undefined;
    const stop = new AbortController();
    const t = setTimeout(() => {
      api.post("/quote", { kind, item_id: item.id, date: day, time: at, hours: length, players: people, outside_hours: typed && outside }, { signal: stop.signal })
        .then((r) => { setQuote(r.data); if (!r.data.available) setQuoteErr("That time is fully booked. Try another."); })
        .catch((e) => { if (!stop.signal.aborted) setQuoteErr(Object.values(serverErrors(e))[0] || e.message); });
    }, 220);
    return () => { clearTimeout(t); stop.abort(); };
  }, [item, kind, day, at, length, people, typed, outside]);

  useEffect(() => { setFinalTotal(""); setErrs((x) => (x.final_total ? { ...x, final_total: undefined } : x)); }, [quote?.total]);
  const finalNum = finalTotal === "" ? null : Number(finalTotal);
  const finalBad = quote && finalNum !== null && (Number.isNaN(finalNum) || finalNum < 0 || finalNum > Number(quote.total));
  const ready = item && day && at && quote?.available && !finalBad;

  async function submit() {
    if (!ready) return;
    setErrs({});
    if (!customer.user && !(customer.guest_name && customer.guest_phone)) {
      setErrs({ guest_name: customer.guest_name ? undefined : "Enter the guest's name, or pick an existing customer.", guest_phone: customer.guest_phone ? undefined : "Enter the guest's mobile number." });
      setStep("customer");
      return;
    }
    setBusy(true);
    try {
      const r = await api.post("/admin/bookings", {
        kind, item_id: item.id, date: day, time: at, hours: length, players: people, player_list: names.filter((n) => n.name.trim()), outside_hours: typed && outside,
        final_total: finalNum !== null && finalNum !== Number(quote.total) ? finalNum : undefined, user_id: customer.user?.id,
        whatsapp_phone: customer.user && !customer.user.phone ? customer.whatsapp_phone : undefined,
        guest_name: customer.guest_name, guest_phone: customer.guest_phone, guest_email: customer.guest_email, auto_approve: autoApprove,
      });
      onDone?.(r.data);
      setDone(r.data); // stay here so staff can send the WhatsApp confirmation
    } catch (e) {
      const fe = serverErrors(e);
      setErrs(fe);
      if (["guest_name", "guest_phone", "guest_email", "whatsapp_phone"].some((k) => fe[k])) setStep("customer");
      else if (!fe.final_total) toast.error(e.message);
    } finally { setBusy(false); }
  }

  if (done) {
    const phone = done.whatsapp_phone || done.customer_phone;
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: "center", padding: "26px 8px" }}>
        <motion.div initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }}
          style={{ width: 84, height: 84, borderRadius: 28, margin: "0 auto 18px", display: "grid", placeItems: "center", background: "var(--primary)", color: "var(--on-primary)" }}>
          <Check size={42} />
        </motion.div>
        <h3 style={{ fontSize: 24 }}>{done.status === "approved" ? "Booking confirmed!" : "Booking placed!"}</h3>
        <p className="muted" style={{ margin: "8px 0 4px" }}>Booking ID <b style={{ fontSize: 18, color: "var(--text)" }}>{done.code}</b></p>
        <p className="muted" style={{ maxWidth: 420, margin: "0 auto 16px" }}>
          {done.status === "approved" ? `The e-ticket has been emailed${done.customer_email ? ` to ${done.customer_email}` : ""}. Send the confirmation and ticket on WhatsApp too.`
            : "Approve it to email the ticket. You can already send the booking details on WhatsApp."}
        </p>
        <div style={{ maxWidth: 340, margin: "0 auto 16px", textAlign: "left" }}>
          <WhatsAppSend code={done.code} phone={phone} url={done.whatsapp_url} className="whatsapp lg block"
            onPhoneSaved={(p) => setDone((d) => ({ ...d, whatsapp_phone: p, whatsapp_url: null }))} />
          {phone && <p className="hint" style={{ textAlign: "center", marginTop: 6 }}>Opens a chat with +{phone}</p>}
        </div>
      </motion.div>
    );
  }

  const playersInfo = kind === "combo" ? `This pack covers up to ${cap} players.` : isEvent ? `${plural(item?.seats_left, "seat")} left, up to ${BOOKING_MAX_PLAYERS} per booking.`
    : kind === "space" ? `Groups of up to ${BOOKING_MAX_PLAYERS}. The price is for the whole room.` : `Groups of up to ${BOOKING_MAX_PLAYERS}. The price is per player; bigger groups take turns on the controllers.`;

  const whenStep = () => (
    <div className="stack" style={{ gap: 18 }}>
      <div className="qb-line">
        <b className="row" style={{ gap: 6 }}>{kind === "space" ? "People" : "Players"} <Info>{playersInfo}</Info></b>
        <Stepper value={people} max={cap} onChange={setPlayers} label="Players" />
      </div>
      {isEvent ? <p className="qb-when"><CalendarDays size={18} aria-hidden="true" /> <span><b>{fmtDate(item.date, { weekday: "long", day: "numeric", month: "long" })}</b> {fmtTime(item.start_time)} to {fmtTime(item.end_time)}</span></p>
        : <div><div className="wiz-label">Date</div><DayStrip days={days} value={date} today={today} onChange={(d) => { setDate(d); setTime(null); }} /></div>}
      {needsLength(kind) && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="qb-line">
            <b className="row" style={{ gap: 6 }}>Length <Info>Any half hour up to {STAFF_MAX_HOURS} hours. A last half hour costs half the hourly price, and happy hours apply by themselves.</Info></b>
            <Stepper value={hours} min={0.5} step={0.5} max={STAFF_MAX_HOURS} show={fmtHours} onChange={setHours} label="Length" />
          </div>
          <Lengths options={lengthOptions(kind, item, site)} value={hours} onChange={setHours} />
        </div>
      )}
    </div>
  );

  const timeStep = () => (
    <div className="stack" style={{ gap: 16 }}>
      {!slots ? <div className="qb-grid">{Array.from({ length: 10 }, (_, i) => <div key={i} className="skeleton" style={{ height: 52, borderRadius: 14 }} />)}</div>
        : slots.some((s) => s.available) ? <TimeGrid slots={slots} time={typed ? null : time} site={site} date={day} dim={loading} onPick={(t) => { setTyped(false); setTime(t); setStep("confirm"); }} />
          : !loading && <p className="qb-note">{error || "No free start times left on this day. Type one below, or pick another date."}</p>}
      <div className="qb-custom">
        <Field label="Or start at any time" info="For walk-ins and phone bookings: any minute works, for example 4:20 PM." error={typed ? quoteErr : ""}>
          <input type="time" className="input" value={typed ? time || "" : ""} onChange={(e) => { setTyped(true); setTime(e.target.value || null); }} />
        </Field>
        <label className="check"><input type="checkbox" checked={outside} onChange={(e) => { setOutside(e.target.checked); if (time) setTyped(true); }} /> Allow times outside opening hours</label>
        {typed && time && isNextDay(time, site) && !outside && <p className="hint">That is after midnight, early on {fmtDate(nextDays(2, new Date(`${day}T12:00:00`))[1])}.</p>}
      </div>
    </div>
  );

  const confirmStep = () => (
    <div>
      <details className="wiz-names">
        <summary>Player names <span className="hint">(optional)</span></summary>
        <div className="stack" style={{ gap: 8, marginTop: 10 }}>
          {names.map((p, i) => (
            <div key={i} className="row">
              <span className="pill" style={{ minWidth: 34, justifyContent: "center" }}>{i + 1}</span>
              <input className="input" aria-label={`Player ${i + 1} name`} placeholder={i === 0 ? "Customer name" : `Player ${i + 1} name`} value={p.name} onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="input hide-sm" style={{ maxWidth: 190 }} aria-label={`Player ${i + 1} mobile`} placeholder="Mobile (optional)" inputMode="tel" value={p.phone} onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} />
            </div>
          ))}
        </div>
      </details>
      <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} /> Approve now and email the ticket <Info>Leave on for walk-ins and phone bookings you've already confirmed.</Info></label>
      {item && at && (
        <div className="card" style={{ marginTop: 18, padding: 18, background: "var(--surface-2)" }}>
          <div className="row between wrap" style={{ gap: 8 }}>
            <div>
              <div className="eyebrow">{KIND_LABEL[kind]}</div>
              <div style={{ fontWeight: 750, fontSize: 17 }}>{titleOf(item)}</div>
              <div className="muted row wrap" style={{ fontSize: 13.5, gap: 12, marginTop: 4 }}>
                <span><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {fmtDate(day)}</span>
                <span><Clock size={13} style={{ verticalAlign: -2 }} /> {fmtTime(at)}{isEvent ? "" : `, ${fmtHours(length)}`}</span>
                <span><Users size={13} style={{ verticalAlign: -2 }} /> {people}</span>
              </div>
            </div>
            <div className="wiz-price">
              {quote ? (
                <>
                  {Number(quote.discount) > 0 && <span className="pill lime"><Sparkles size={12} /> Saves {inr(quote.discount)}</span>}
                  <b>{inr(finalNum !== null && !finalBad ? finalNum : quote.total)}</b>
                  {(kind === "game" || isEvent) && <div className="hint">{inr(Number(quote.subtotal) / people)} per player × {people}</div>}
                  <div className="hint">Paid at the venue</div>
                </>
              ) : !quoteErr && <div className="skeleton" style={{ width: 110, height: 36 }} />}
            </div>
          </div>
          {quoteErr && <p className="qb-note bad" role="alert" style={{ marginTop: 12 }}>{quoteErr} <button type="button" className="btn sm" onClick={() => setStep("time")}>Change the time</button></p>}
          {quote && (
            <div className="final-price">
              <Field label="Final price (₹)" info="Calculated from the price, players and any happy-hour or birthday discount. Lower it here to give a discount; leave it empty to charge the calculated total."
                error={finalBad ? `Enter an amount from ₹0 to ${inr(quote.total)}.` : errs.final_total}>
                <div className="input-wrap"><span className="final-price-cur">₹</span>
                  <input className="input" type="number" min="0" max={Number(quote.total)} step="1" inputMode="decimal" placeholder={String(Number(quote.total))} value={finalTotal}
                    aria-invalid={finalBad || !!errs.final_total} onChange={(e) => setFinalTotal(e.target.value)} />
                </div>
              </Field>
              {finalNum !== null && !finalBad && finalNum < Number(quote.total) && <span className="pill lime"><Sparkles size={12} /> Staff discount {inr(Number(quote.total) - finalNum)}</span>}
            </div>
          )}
          {quote?.lines?.some((l) => l.birthday) && (
            <div className="bday-applied"><Cake size={16} /> <span><b>Birthday treat applied</b>: {inr(quote.lines.find((l) => l.birthday).discount)} off.</span></div>
          )}
          {quote?.lines?.length > 1 && (
            <details style={{ marginTop: 10 }}>
              <summary className="hint" style={{ cursor: "pointer" }}>Price breakdown</summary>
              <div className="stack" style={{ gap: 4, marginTop: 8, fontSize: 13.5 }}>
                {quote.lines.map((l, i) => l.birthday ? (
                  <div key={i} className="row between" style={{ color: "var(--primary-ink)" }}><span><Cake size={13} style={{ verticalAlign: -2 }} /> {l.label}</span><span>−{inr(l.discount)}</span></div>
                ) : (
                  <div key={i} className="row between"><span className="muted">{l.label} · {inr(l.rate)}{kind === "game" ? ` × ${l.players}` : ""}{l.happy_hour ? ` · ${l.happy_hour}` : ""}</span><span>{Number(l.discount) > 0 && <s className="muted">{inr(l.amount)}</s>} {inr(l.amount - l.discount)}</span></div>
                ))}
              </div>
            </details>
          )}
          <p className="hint" style={{ marginTop: 12 }}><PhoneCall size={12} style={{ verticalAlign: -1 }} /> The customer can call <b>{site?.phone || CONTACT.phone}</b> to change it.</p>
          <Button className="primary lg block" style={{ marginTop: 14 }} loading={busy} disabled={!ready} onClick={submit}><Check size={18} /> Create booking</Button>
        </div>
      )}
    </div>
  );

  const custOk = !!(customer.user || (customer.guest_name?.trim() && customer.guest_phone?.trim()));
  const steps = [
    { key: "customer", label: "Customer", title: "Who is this booking for?", ready: custOk, render: () => <CustomerPicker value={customer} onChange={(v) => { setCustomer(v); setErrs({}); }} errors={errs} /> },
    { key: "when", label: "Date", title: isEvent ? "How many seats?" : needsLength(kind) ? "Players, date and length" : "Players and date", ready: !!day, render: whenStep },
    ...(isEvent ? [] : [{ key: "time", label: "Time", title: "When do they start?", ready: !!at && !(typed && quoteErr), auto: !typed, render: timeStep }]),
    { key: "confirm", label: "Confirm", title: "Check and create", render: confirmStep },
  ];
  const picked = [
    item && titleOf(item),
    customer.user?.full_name || customer.guest_name,
    day && `${people} ${people === 1 ? "player" : "players"}`,
    day && fmtDate(day, { weekday: "short", day: "numeric", month: "short" }),
    at && `${fmtTime(at)}${isEvent ? "" : `, ${fmtHours(length)}`}`,
  ];
  return <StepWizard kind={kind} setKind={setKind} item={item} onPick={choose} catalog={catalog} steps={steps} step={step} setStep={setStep} picked={picked} />;
}
