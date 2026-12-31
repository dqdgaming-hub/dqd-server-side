import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Cake, CalendarPlus, Check, CircleDot, Clapperboard, Clock, Gamepad2, LogIn, Mail, MessageCircle, Package, PhoneCall, Search,
  Sparkles, Trophy, UserRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { GoogleEmailButton, GoogleOneTapEmail } from "../components/GoogleEmail";
import { Button, Field, ItemArt, LucideIcon } from "../components/ui";
import { api } from "../lib/api";
import { CONTACT, LIMITS, THEATRE, whatsappLink } from "../lib/constants";
import { useAuth, useSite, useToast } from "../lib/context";
import { fmtDate, fmtHours, fmtTime, inr, plural } from "../lib/format";
import { mobileNumber, PHONE_HELP } from "../lib/phone";
import { businessToday, endTime, isNextDay, nextDays, startsAt, timeProblem } from "../lib/times";
import { trackItemView } from "../lib/visitor";
import { DayStrip, Lengths, Stepper, TimeGrid, useSlots } from "./parts";
import { contactErrors, fieldErrors as serverErrors, sendWhatsAppRequest } from "./request";
import { cachedCatalog, lengthOptions, loadCatalog, maxPlayers, needsLength, priceLine, titleOf } from "./shared";

/**
 * The booking page for customers: pick → time → confirm. Built for a phone held in one hand: everything on one short
 * screen per step, the price and the next button always at the thumb, and only a name and a number to type.
 *
 * The step and the chosen item live in the address (?kind=&id=&step=), so the phone's Back button goes one step back and a
 * link can open on any game. The rest is kept for this tab, so a refresh or a trip to the sign-in page loses nothing.
 *
 * member: signed-in player → a real booking. Everyone else (and the private theatre) → a request sent on WhatsApp.
 */

const DRAFT = "dqd-booking";
const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || {}; } catch { return {}; } };
const saveDraft = (d) => { try { d ? sessionStorage.setItem(DRAFT, JSON.stringify(d)) : sessionStorage.removeItem(DRAFT); } catch { /* private mode */ } };

const KINDS = [
  { value: "game", label: "Games", icon: Gamepad2 },
  { value: "combo", label: "Combos", icon: Package },
  { value: "event", label: "Events", icon: Trophy },
  { value: "space", label: "Theatre", icon: Clapperboard },
];
const ART = { event: "trophy", combo: "package", space: "clapperboard" };
const STEPS = [["pick", "Pick"], ["time", "Time"], ["confirm", "Confirm"]];

/* ───────── step 1: what ───────── */

function PickStep({ catalog, kind, setKind, onPick, site }) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  if (!catalog) {
    return <div className="qb-items" aria-busy="true">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 96, borderRadius: 20 }} />)}</div>;
  }
  const kinds = KINDS.filter((k) => k.value === "game" || catalog[k.value]?.length); // games always: without a list people can ask for one
  const now = kinds.some((k) => k.value === kind) ? kind : kinds[0].value;
  const asking = now === "game" && !catalog.game?.length;
  const list = catalog[now];
  const cats = now === "game" ? catalog.categories.filter((c) => list.some((g) => g.category === c.id)) : [];
  const needle = q.trim().toLowerCase();
  const shown = list
    .filter((it) => (cat === "all" || !cats.length || it.category === cat) && (!needle || titleOf(it).toLowerCase().includes(needle)))
    .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  return (
    <>
      {kinds.length > 1 && (
        <div className="qb-kinds" role="tablist" aria-label="What to book">
          {kinds.map(({ value, label, icon: I }) => (
            <button key={value} type="button" role="tab" aria-selected={value === now} className={value === now ? "on" : ""} onClick={() => { setKind(value); setCat("all"); setQ(""); }}>
              <I size={17} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      )}
      {cats.length > 1 && (
        <div className="qb-cats" role="group" aria-label="Filter games">
          <button type="button" className={cat === "all" ? "on" : ""} aria-pressed={cat === "all"} onClick={() => setCat("all")}>All</button>
          {cats.map((c) => (
            <button key={c.id} type="button" className={cat === c.id ? "on" : ""} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}><LucideIcon name={c.icon} size={14} aria-hidden="true" /> {c.name}</button>
          ))}
        </div>
      )}
      {list.length > 10 && (
        <div className="input-wrap"><Search size={17} /><input className="input" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search by name" /></div>
      )}
      {asking ? <AskForGames site={site} room={!catalog.space?.length} /> : !shown.length ? <p className="muted">Nothing matches that. <button type="button" className="btn sm ghost" onClick={() => { setQ(""); setCat("all"); }}>Show all</button></p> : (
        <div className="qb-items">
          {shown.map((it) => (
            <button key={it.id} type="button" className="qb-item" onClick={() => onPick(now, it)}>
              <span className="qb-item-art"><ItemArt item={it} ratio="1/1" radius={14} icon={ART[now]} /></span>
              <span className="qb-item-text">
                <b>{titleOf(it)}</b>
                <small>{priceLine(now, it)}</small>
                {it.featured && <span className="qb-tag"><Sparkles size={11} aria-hidden="true" /> Players' favourite</span>}
                {now === "event" && it.seats_left <= 10 && <span className="qb-tag warn">Only {plural(it.seats_left, "seat")} left</span>}
                {now === "combo" && it.original_price > it.price && <span className="qb-tag">Save {inr(it.original_price - it.price)}</span>}
              </span>
              <ArrowRight size={18} className="qb-item-go" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** No games to book online yet: people can still ask for what they want. `room`: the theatre isn't in the lists either. */
function AskForGames({ site, room }) {
  const wa = site?.whatsapp || CONTACT.whatsapp;
  const phone = site?.phone || CONTACT.phone;
  const asks = [["PlayStation 5", Gamepad2], ["Racing simulator", CircleDot], ["Pool table", Trophy], ...(room ? [["Private theatre", Clapperboard]] : [])];
  return (
    <div className="qb-ask">
      <p className="text-2">Tell us what you want to play and we'll hold it for you. Tap one to open WhatsApp.</p>
      <div className="qb-items">
        {asks.map(([name, I]) => (
          <a key={name} className="qb-item" href={whatsappLink(`Hi DQD Gaming Hub! I'd like to book: ${name}\nDay: \nTime: \nPlayers: `, wa)} target="_blank" rel="noopener noreferrer">
            <span className="qb-item-ic"><I size={22} aria-hidden="true" /></span>
            <span className="qb-item-text"><b>{name}</b><small>Ask for a slot on WhatsApp</small></span>
            <MessageCircle size={18} className="qb-item-go" aria-hidden="true" />
          </a>
        ))}
      </div>
      <a className="btn lg" href={`tel:${phone.replace(/\s/g, "")}`}><PhoneCall size={17} /> Call {phone}</a>
    </div>
  );
}

/* ───────── the ticket: what they have chosen so far ───────── */

function TicketRow({ label, value, sub, onEdit }) {
  return (
    <div className="qb-row">
      <span>{label}</span>
      <div><b className={value ? "" : "blank"}>{value || "Not chosen yet"}</b>{sub && <small>{sub}</small>}</div>
      {onEdit && value && <button type="button" onClick={onEdit} aria-label={`Change ${label.toLowerCase()}`}>Change</button>}
    </div>
  );
}

function BookingTicket({ kind, item, date, time, hours, players, quote, quoting, site, go, children }) {
  const late = time && kind !== "event" && isNextDay(time, site);
  return (
    <div className="qb-ticket">
      <div className="qb-ticket-a">
      <div className="qb-ticket-head">
        {item ? <span className="qb-ticket-art"><ItemArt item={item} ratio="1/1" radius={12} icon={ART[kind]} /></span> : <span className="qb-ticket-art blank"><CalendarPlus size={22} aria-hidden="true" /></span>}
        <div><small>Your booking</small><b>{item ? titleOf(item) : "Pick something to play"}</b></div>
      </div>
      <TicketRow label="Day" value={date && fmtDate(date, { weekday: "short", day: "numeric", month: "long" })} onEdit={go && kind !== "event" ? () => go("time") : null} />
      <TicketRow label="Time" value={time && (kind === "event" ? fmtTime(time) : `${fmtTime(time)} to ${fmtTime(endTime(time, hours))}`)}
        sub={late ? `Early on ${fmtDate(startsAt(date, time, site), { weekday: "short", day: "numeric", month: "short" })}` : time && kind !== "event" ? fmtHours(hours) : null} onEdit={go && kind !== "event" ? () => go("time") : null} />
      <TicketRow label={kind === "space" ? "People" : "Players"} value={item ? String(players) : ""} onEdit={go ? () => go("time") : null} />
      </div>
      <div className="qb-ticket-b">
      <div className="qb-total">
        <span>Total<small>Pay at the venue</small></span>
        {quote ? (
          <div>
            {Number(quote.discount) > 0 && <s>{inr(quote.subtotal)}</s>}
            <b>{inr(quote.total)}</b>
          </div>
        ) : quoting ? <div className="skeleton" style={{ width: 84, height: 30, borderRadius: 10 }} /> : <b className="blank">—</b>}
      </div>
      {quote && Number(quote.discount) > 0 && (
        <p className="qb-save">{quote.lines.some((l) => l.birthday) ? <><Cake size={14} aria-hidden="true" /> Birthday treat included. </> : <Sparkles size={14} aria-hidden="true" />} You save {inr(quote.discount)}</p>
      )}
      {quote?.lines?.length > 1 && (
        <details className="qb-lines">
          <summary>How the price adds up</summary>
          {quote.lines.map((l, i) => <div key={i}><span>{l.label}</span><span>{l.birthday ? `−${inr(l.discount)}` : inr(l.amount - l.discount)}</span></div>)}
        </details>
      )}
      {children}
      </div>
    </div>
  );
}

/* ───────── the flow ───────── */

export default function QuickBook({ member = false, home }) {
  const { site, googleId } = useSite() || {};
  const { user, setUser } = useAuth() || {};
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState(cachedCatalog);
  const draft = useRef(null);
  draft.current ??= readDraft();

  const id = params.get("id");
  const kind = KINDS.some((k) => k.value === params.get("kind")) ? params.get("kind") : "game";
  const [linked, setLinked] = useState(null); // an item opened by link that isn't in the lists (e.g. a later event)
  const item = useMemo(() => (id ? catalog?.[kind]?.find((x) => x.id === id) || (linked?.id === id ? linked : null) : null), [catalog, kind, id, linked]);

  const keep = draft.current.id === id ? draft.current : {}; // choices made for this item before a refresh
  const [players, setPlayers] = useState(keep.players || 2);
  const [hours, setHours] = useState(keep.hours || 1);
  const [date, setDate] = useState(keep.date || null);
  const [time, setTime] = useState(keep.time || null);
  const [typed, setTyped] = useState(!!keep.typed);
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState({});
  const [note, setNote] = useState("");
  const [contact, setContact] = useState(() => ({ name: user?.full_name || "", phone: user?.phone ? `+${user.phone}` : "", email: "", browser_email: "", ...draft.current.contact }));
  const [names, setNames] = useState([]);
  const [usePoints, setUsePoints] = useState(false);
  const top = useRef(null);

  useEffect(() => { loadCatalog().then(setCatalog).catch((e) => { if (!catalog) { toast.error(e.message); setCatalog({ game: [], event: [], combo: [], space: [], categories: [] }); } }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // a link to something outside the lists
    if (!id || !catalog || catalog[kind]?.some((x) => x.id === id) || linked?.id === id) return;
    api.get(`/catalog/${kind}/${id}`).then((r) => setLinked(r.data)).catch(() => { toast.error("That one isn't available right now. Here's what is."); setParams({ kind }, { replace: true }); });
  }, [id, kind, catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (item) trackItemView(kind, item.id); }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const viaWhatsApp = !member || kind === "space";
  const cap = maxPlayers(kind, item);
  const people = Math.min(players, cap);
  const length = kind === "combo" ? item?.duration_hours || 1 : needsLength(kind) ? hours : 1;
  const today = businessToday(site);
  const days = useMemo(() => nextDays(Math.min(site?.max_days_ahead || LIMITS.maxDaysAhead, 60) + 1, new Date(`${today}T12:00:00`)), [site?.max_days_ahead, today]);
  const day = kind === "event" ? item?.date : date && date >= today ? date : null;
  const at = kind === "event" ? item?.start_time?.slice(0, 5) : time;
  const wanted = params.get("step");
  const step = !id ? "pick" : wanted === "confirm" && day && at ? "confirm" : "time";
  const { slots, anyTime, loading, error, key, reload } = useSlots(kind, item, day, length);

  // Keep the choices for this tab (refresh, or signing in half-way).
  useEffect(() => { if (id) saveDraft({ id, players, hours, date, time, typed, contact }); }, [id, players, hours, date, time, typed, contact]);

  // First visit to an item: start on today, or on the next day that still has a free time.
  const auto = useRef(!keep.date);
  useEffect(() => { if (item && kind !== "event" && !date) { auto.current = true; setDate(today); } }, [item, kind, date, today]);
  useEffect(() => {
    if (!slots || loading || key !== `${day}|${length}`) return;
    if (time && !typed && !slots.some((s) => s.time === time && s.available)) setTime(null); // a longer session may no longer fit
    if (auto.current && !slots.some((s) => s.available)) {
      const i = days.indexOf(day);
      if (i >= 0 && i < 3) { setNote(i === 0 ? (site?.closed_today ? "We're closed today, so here is tomorrow." : "Today is fully booked, so here is the next day.") : note); setDate(days[i + 1]); return; }
    }
    auto.current = false;
  }, [slots, loading, key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live price from the server.
  const typedProblem = typed && time && day ? timeProblem(site, day, time, length) : "";
  useEffect(() => {
    setQuote(null); setQuoteErr("");
    if (!item || !day || !at || typedProblem) return undefined;
    const stop = new AbortController();
    const t = setTimeout(() => {
      api.post("/quote", { kind, item_id: item.id, date: day, time: at, hours: length, players: people }, { signal: stop.signal })
        .then((r) => (r.data.available ? setQuote(r.data) : setQuoteErr(kind === "event" ? "There aren't enough seats left." : "That time was just taken. Pick another one.")))
        .catch((e) => { if (!stop.signal.aborted) setQuoteErr(e.message); });
    }, 160);
    return () => { clearTimeout(t); stop.abort(); };
  }, [item, kind, day, at, length, people, typedProblem]);

  // The phone's bottom menu makes room for the price bar once something is picked.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("booking-on", step !== "pick");
    window.dispatchEvent(new Event("resize")); // festive effects re-measure what they rest on
    return () => root.classList.remove("booking-on");
  }, [step]);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    const y = top.current?.getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > y || step === "confirm") window.scrollTo({ top: Math.max(0, y), behavior: "instant" });
    top.current?.querySelector("h1, h2")?.focus({ preventScroll: true });
  }, [step]);

  const pick = (k, it) => {
    if (it.id !== id) { setTime(null); setTyped(false); setQuote(null); setNote(""); auto.current = true; if (!days.includes(date)) setDate(null); if (it.id !== draft.current.id) setHours(1); }
    draft.current = { ...draft.current, id: it.id };
    setParams({ kind: k, id: it.id });
  };
  const go = (s) => {
    if (s === "pick") setParams({ kind });
    else setParams({ kind, id, ...(s === "confirm" ? { step: "confirm" } : {}) });
  };
  const back = () => (step === "confirm" ? go("time") : step === "time" ? go("pick") : nav(home || "/"));

  const claimMin = site?.loyalty_claim_min || 100;
  const pointValue = Number(site?.loyalty_point_value || 1);
  const canClaim = member && (kind === "game" || kind === "combo") && (user?.loyalty_points || 0) >= claimMin;
  const claim = canClaim && quote ? Math.max(0, Math.min(Math.floor(user.loyalty_points / claimMin) * claimMin, Math.floor(Number(quote.total) / pointValue / claimMin) * claimMin)) : 0;
  const pay = quote ? Number(quote.total) - (usePoints ? claim * pointValue : 0) : null;
  const ready = !!(item && day && at && quote);

  const setField = (k, v) => { setContact((c) => ({ ...c, [k]: v })); setErrs((x) => ({ ...x, [k]: undefined })); };
  const fromGoogle = useCallback((p) => { setContact((c) => ({ ...c, email: c.email || p.email, name: c.name || p.name, browser_email: p.email })); setErrs((x) => ({ ...x, email: undefined })); }, []);

  async function submit(e) {
    e?.preventDefault();
    if (!ready || busy) return;
    setErrs({});
    if (viaWhatsApp) {
      const bad = contactErrors(contact);
      if (Object.keys(bad).length) { setErrs(bad); document.querySelector(`.qb [name="${bad.phone ? "tel" : "email"}"]`)?.focus(); return; }
    }
    setBusy(true);
    try {
      if (viaWhatsApp) {
        await sendWhatsAppRequest({ kind, item_id: item.id, date: day, time: at, hours: needsLength(kind) ? length : undefined, players: people, name: contact.name, phone: contact.phone,
          email: user ? "" : contact.email.trim(), browser_email: user ? "" : contact.browser_email }, titleOf(item), nav);
        saveDraft(null);
      } else {
        const list = names.slice(0, people).filter((n) => n?.trim()).map((name) => ({ name }));
        const r = await api.post("/me/bookings", { kind, item_id: item.id, date: day, time: at, hours: length, players: people, player_list: list, use_points: usePoints && claim > 0 });
        saveDraft(null);
        if (r.data.points_redeemed) api.get("/auth/me").then((x) => setUser?.(x.data)).catch(() => {});
        nav(`/booking/confirmed/${r.data.code}`, { state: { booking: r.data } });
      }
    } catch (ex) {
      const f = serverErrors(ex);
      setErrs(f);
      if (f.time || f.date || f.hours || f.players) { setTime(null); setNote(f.time || f.date || f.hours || f.players); reload(); go("time"); }
      else if (!f.name && !f.phone && !f.email) toast.error(ex.message);
    } finally { setBusy(false); }
  }

  const problem = typedProblem || quoteErr || error;
  const title = step === "pick" ? "What do you want to play?" : step === "time" ? (kind === "event" ? "How many seats?" : "When are you coming?") : viaWhatsApp ? "Where do we confirm?" : "All good?";
  const next = step === "time"
    ? <button type="button" className="btn primary lg" disabled={!ready} onClick={() => go("confirm")}>Continue <ArrowRight size={18} className="arrow" /></button>
    : <Button type="submit" form="qb-form" className={`lg ${viaWhatsApp ? "whatsapp" : "primary"}`} loading={busy} disabled={!ready}>{viaWhatsApp ? <><MessageCircle size={19} /> Send on WhatsApp</> : <><Check size={19} /> Confirm booking</>}</Button>;
  const ticket = { kind, item, date: day, time: at, hours: length, players: people, quote, quoting: ready || (!!at && !problem), site };
  const at0 = STEPS.findIndex(([k]) => k === step);

  return (
    <div className={`qb step-${step}`} ref={top}>
      <div className="qb-main">
        <div className="qb-top">
          {step !== "pick" && <button type="button" className="btn icon ghost" onClick={back} aria-label="Back"><ArrowLeft size={20} /></button>}
          <ol className="qb-steps" aria-label={`Step ${at0 + 1} of 3`}>
            {STEPS.map(([k, label], i) => (
              <li key={k} className={i === at0 ? "on" : i < at0 ? "done" : ""} aria-current={i === at0 ? "step" : undefined}>
                {i < at0 ? <button type="button" onClick={() => go(k)}>{label}</button> : <span>{label}</span>}
              </li>
            ))}
          </ol>
        </div>
        {home ? <h2 className="qb-title" tabIndex={-1}>{title}</h2> : <h1 className="qb-title" tabIndex={-1}>{title}</h1>}

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} className="qb-body" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
            {step === "pick" && <PickStep catalog={catalog} kind={kind} setKind={(k) => setParams({ kind: k }, { replace: true })} onPick={pick} site={site} />}

            {step === "time" && (!item ? <div className="skeleton" style={{ height: 320, borderRadius: 20 }} /> : (
              <>
                <div className="qb-chosen">
                  <span className="qb-item-art"><ItemArt item={item} ratio="1/1" radius={12} icon={ART[kind]} /></span>
                  <span className="qb-item-text"><b>{titleOf(item)}</b><small>{priceLine(kind, item)}</small></span>
                  <button type="button" className="btn sm" onClick={() => go("pick")}>Change</button>
                </div>
                {kind === "event" && (
                  <p className="qb-when"><CalendarPlus size={18} aria-hidden="true" /> <span><b>{fmtDate(item.date, { weekday: "long", day: "numeric", month: "long" })}</b> {fmtTime(item.start_time)} to {fmtTime(item.end_time)}</span></p>
                )}
                <div className="qb-line">
                  <div><b>{kind === "space" ? "People" : kind === "event" ? "Seats" : "Players"}</b><small>{kind === "combo" ? `This pack is for up to ${cap}` : kind === "event" ? `${item.seats_left} left` : `Up to ${cap} in one booking`}</small></div>
                  <Stepper value={people} max={cap} onChange={setPlayers} label={kind === "space" ? "People" : "Players"} />
                </div>
                {needsLength(kind) && (
                  <fieldset className="qb-set">
                    <legend>How long?</legend>
                    <Lengths options={lengthOptions(kind, item, site)} value={hours} onChange={setHours} />
                  </fieldset>
                )}
                {kind !== "event" && (
                  <>
                    <fieldset className="qb-set">
                      <legend>Which day?</legend>
                      <DayStrip days={days} value={day} today={today} onChange={(d) => { auto.current = false; setNote(""); setDate(d); }} />
                    </fieldset>
                    <fieldset className="qb-set">
                      <legend>Start time</legend>
                      {note && <p className="qb-note" role="status">{note}</p>}
                      {!slots ? <div className="qb-grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton" style={{ height: 52, borderRadius: 14 }} />)}</div>
                        : slots.some((s) => s.available) ? <TimeGrid slots={slots} time={typed ? null : time} site={site} date={day} dim={loading} onPick={(t) => { setTyped(false); setNote(""); setTime(t); }} />
                          : !loading && <p className="qb-note">{error || (site?.closed_today && day === today ? "We're closed today. Pick another day." : "No free times left on this day. Try the next one.")}</p>}
                      {anyTime && slots && (
                        <div className={`qb-own ${typed ? "on" : ""}`}>
                          {typed ? (
                            <Field label="Your own start time" error={time ? typedProblem : ""} hint="Any minute while we're open.">
                              <div className="input-wrap"><Clock size={16} /><input className="input" type="time" value={time || ""} autoFocus onChange={(e) => setTime(e.target.value || null)} /></div>
                            </Field>
                          ) : <button type="button" className="btn sm ghost" onClick={() => { setTyped(true); setTime(null); }}><Clock size={15} /> Choose another time</button>}
                        </div>
                      )}
                    </fieldset>
                  </>
                )}
                {quoteErr && <p className="qb-note bad" role="alert">{quoteErr}</p>}
              </>
            ))}

            {step === "confirm" && (
              <form id="qb-form" className="qb-confirm" noValidate onSubmit={submit}>
                <div className="qb-only-phone"><BookingTicket {...ticket} go={go} /></div>
                {viaWhatsApp ? (
                  <>
                    <p className="text-2">No account needed. WhatsApp opens with all of this filled in: press send, and we confirm your slot in the chat.</p>
                    <Field label="Mobile number" required error={errs.phone} hint="Indian mobile, or +country code if you're visiting.">
                      <div className="input-wrap"><PhoneCall size={16} /><input className="input" type="tel" name="tel" autoComplete="tel" inputMode="tel" enterKeyHint="next" placeholder="98765 43210" value={contact.phone} aria-invalid={!!errs.phone}
                        onChange={(e) => setField("phone", e.target.value)} onBlur={() => contact.phone.trim() && !mobileNumber(contact.phone) && setErrs((x) => ({ ...x, phone: PHONE_HELP }))} /></div>
                    </Field>
                    <Field label="Your name" error={errs.name}>
                      <div className="input-wrap"><UserRound size={16} /><input className="input" name="name" autoComplete="name" maxLength={120} enterKeyHint="send" placeholder="So we know who to greet" value={contact.name} onChange={(e) => setField("name", e.target.value)} /></div>
                    </Field>
                    {!user && (
                      <details className="qb-more" open={!!contact.email || !!errs.email || undefined}>
                        <summary><Mail size={16} aria-hidden="true" /> Also email me the confirmation</summary>
                        <Field label="Email" error={errs.email}>
                          <div className="input-wrap"><Mail size={16} /><input className="input" type="email" name="email" autoComplete="email" inputMode="email" placeholder="you@email.com" value={contact.email} aria-invalid={!!errs.email} onChange={(e) => setField("email", e.target.value)} /></div>
                        </Field>
                        {googleId && !contact.browser_email && <GoogleEmailButton onProfile={fromGoogle} />}
                      </details>
                    )}
                    {googleId && !user && <GoogleOneTapEmail onProfile={fromGoogle} disabled={!!contact.browser_email} />}
                    {kind === "space" && <p className="hint">{THEATRE.disclaimer}</p>}
                    {!user && kind !== "space" && (
                      <p className="qb-join"><LogIn size={16} aria-hidden="true" /> <span><Link to="/login" state={{ from: `/dashboard/book?kind=${kind}&id=${id}&step=confirm` }}>Sign in</Link> or <Link to="/signup" state={{ from: `/dashboard/book?kind=${kind}&id=${id}&step=confirm` }}>join free</Link> to get an e-ticket and earn points. Your choices are kept.</span></p>
                    )}
                  </>
                ) : (
                  <>
                    {canClaim && (
                      <label className="qb-points">
                        <input type="checkbox" checked={usePoints && claim > 0} disabled={!claim} onChange={(e) => setUsePoints(e.target.checked)} />
                        <span><b>Use my points</b><small>{claim ? `${claim} of your ${user.loyalty_points} points take ${inr(claim * pointValue)} off` : `This booking is too small to use ${claimMin} points`}</small></span>
                      </label>
                    )}
                    {kind !== "event" && people > 1 && (
                      <details className="qb-more">
                        <summary><UserRound size={16} aria-hidden="true" /> Add player names (optional)</summary>
                        <div className="stack" style={{ gap: 8 }}>
                          {Array.from({ length: people }, (_, i) => (
                            <input key={i} className="input" aria-label={`Player ${i + 1} name`} placeholder={i === 0 ? user?.full_name || "Your name" : `Player ${i + 1}`} maxLength={120} value={names[i] || ""}
                              onChange={(e) => setNames((n) => { const c = [...n]; c[i] = e.target.value; return c; })} />
                          ))}
                        </div>
                      </details>
                    )}
                    <ul className="qb-after">
                      <li><Check size={16} aria-hidden="true" /> We approve it shortly and email your ticket with a QR code.</li>
                      <li><PhoneCall size={16} aria-hidden="true" /> <span>In a hurry? Call <a href={`tel:${(site?.phone || CONTACT.phone).replace(/\s/g, "")}`}>{site?.phone || CONTACT.phone}</a> and we'll confirm your slot right away.</span></li>
                    </ul>
                  </>
                )}
                {(quoteErr || typedProblem) && <p className="qb-note bad" role="alert">{quoteErr || typedProblem} <button type="button" className="btn sm" onClick={() => go("time")}>Pick a time</button></p>}
              </form>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <aside className="qb-side" aria-label="Your booking">
        <BookingTicket {...ticket} go={step === "confirm" ? go : null}>
          {step !== "pick" && <div className="qb-side-cta">{next}</div>}
          {usePoints && claim > 0 && quote && <p className="qb-save"><Sparkles size={14} aria-hidden="true" /> {inr(pay)} after your points</p>}
        </BookingTicket>
      </aside>

      {step !== "pick" && createPortal(
        <div className="qb-bar">
          <div className="qb-bar-sum" aria-live="polite">
            {quote ? <><b>{inr(step === "confirm" ? pay : quote.total)}</b><small>{step === "confirm" ? "Pay at the venue" : `${fmtDate(day, { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(at)}`}</small></>
              : <><b className="wait">{at && !problem ? "Checking…" : "Pick a time"}</b><small>{people} {kind === "space" ? (people === 1 ? "person" : "people") : people === 1 ? "player" : "players"}{needsLength(kind) ? `, ${fmtHours(length)}` : ""}</small></>}
          </div>
          {next}
        </div>, document.body
      )}
    </div>
  );
}
