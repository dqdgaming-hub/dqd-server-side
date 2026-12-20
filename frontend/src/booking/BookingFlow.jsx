import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Cake, CalendarDays, Check, ChevronDown, Clock, Gamepad2, Hourglass, Mail, MessageCircle, Minus, Package, PhoneCall, Plus, Search, Sparkles, Trophy, UserPlus, UserRound, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { CONTACT, LIMITS, BOOKING_MAX_PLAYERS } from "../lib/constants";
import { useSite, useToast, useAuth } from "../lib/context";
import { clean, fmtDate, fmtHours, fmtTime, inr, isoDate, KIND_LABEL } from "../lib/format";
import { mobileNumber, PHONE_HELP } from "../lib/phone";
import { Button, Field, Info, ItemArt, LucideIcon, Segmented } from "../components/ui";
import WhatsAppSend from "../components/WhatsAppSend";
import { contactErrors, sendWhatsAppRequest } from "../components/WhatsAppBook";
import { GoogleEmailButton, GoogleOneTapEmail } from "../components/GoogleEmail";
import StepWizard from "./StepWizard";


function Step({ n, title, info, children, done }) {
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} style={{ padding: "18px 0", borderBottom: "1px dashed var(--line-strong)" }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <span style={{ width: 26, height: 26, borderRadius: 9, display: "grid", placeItems: "center", fontSize: 13, fontWeight: 800, background: done ? "var(--mint)" : "var(--surface-3)", color: done ? "var(--on-secondary)" : "var(--text-2)", transition: "all .3s" }}>
          {done ? <Check size={15} /> : n}
        </span>
        <h4 style={{ fontSize: 16.5 }}>{title}</h4>
        {info && <Info>{info}</Info>}
      </div>
      {children}
    </motion.section>
  );
}

function Counter({ value, min = 1, max = 10, onChange }) {
  return (
    <div className="row" style={{ gap: 14 }}>
      <button type="button" className="btn icon" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Fewer"><Minus size={18} /></button>
      <motion.span key={value} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ fontFamily: "var(--display)", fontSize: 34, fontWeight: 800, minWidth: 44, textAlign: "center" }}>{value}</motion.span>
      <button type="button" className="btn icon" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="More"><Plus size={18} /></button>
      <div className="row" style={{ gap: 4, marginLeft: 6, flexWrap: "wrap" }}>
        {Array.from({ length: Math.min(max, 12) }, (_, i) => (
          <motion.span key={i} animate={{ scale: i < value ? 1 : 0.7, opacity: i < value ? 1 : 0.25 }} style={{ color: i < value ? "var(--mint)" : "var(--muted)" }}><Users size={15} /></motion.span>
        ))}
      </div>
    </div>
  );
}

/* ───────── item picker (dashboard / admin, when the flow opens without a specific item) ─────────
 * No framer layout / layoutId animations here: they resized the page on every change and made it flicker.
 * Hover / selected states are plain CSS transitions. */
function PickCard({ it, kind, onPick }) {
  return (
    <button type="button" onClick={() => onPick(it)} className="pick-card">
      <ItemArt item={it} ratio="16/11" radius={14} icon={kind === "event" ? "trophy" : kind === "combo" ? "package" : kind === "space" ? "clapperboard" : undefined} />
      <span className="pick-card-body">
        <b>{clean(it.title || it.name)}</b>
        <span className="pick-card-meta">
          {kind === "event" ? fmtDate(it.date) : kind === "combo" ? inr(it.price) : kind === "space" ? `${inr(it.hourly_rate)}/hr` : <>{inr(it.default_rate)}<small> / player / hr</small></>}
          <span className="pick-card-go" aria-hidden="true"><ArrowRight size={14} /></span>
        </span>
      </span>
    </button>
  );
}

/** Mobile-only category picker: a trigger card that unfolds into a list of categories (icon, count, price). */
function CategoryDropdown({ options, value, onChange, fromRate }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const current = options.find((o) => o.c.slug === value) || options[0];
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={box} className={`pick-dd ${open ? "open" : ""}`}>
      <button type="button" className="pick-dd-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="pick-dd-ic"><LucideIcon name={current.c.icon} size={22} /></span>
        <span className="pick-dd-label">
          <small>Category</small>
          <b>{current.c.name}</b>
        </span>
        <span className="pill ice">{current.games.length}</span>
        <ChevronDown size={20} className="pick-dd-caret" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul role="listbox" aria-label="Game categories" className="pick-dd-list"
            initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            {options.map(({ c, games: list }) => {
              const on = c.slug === current.c.slug;
              return (
                <li key={c.id} role="option" aria-selected={on}>
                  <button type="button" className={`pick-dd-opt ${on ? "on" : ""}`} onClick={() => { onChange(c.slug); setOpen(false); }}>
                    <span className="pick-dd-opt-ic"><LucideIcon name={c.icon} size={18} /></span>
                    <span className="pick-dd-label">
                      <b>{c.name}</b>
                      <small>{list.length} game{list.length === 1 ? "" : "s"} · from {inr(fromRate(list))}/hr</small>
                    </span>
                    {on ? <Check size={18} className="pick-dd-check" /> : <ArrowRight size={16} className="pick-dd-go" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Games: category tiles (a dropdown on mobile) to filter, a search box, and games grouped under their category. */
function GamePicker({ games, cats, onPick }) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const known = cats.map((c) => ({ c, games: games.filter((g) => g.category === c.id) })).filter((x) => x.games.length);
    const rest = games.filter((g) => !cats.some((c) => c.id === g.category));
    return rest.length ? [...known, { c: { id: "other", slug: "other", name: "More games", icon: "gamepad-2" }, games: rest }] : known;
  }, [games, cats]);
  const needle = q.trim().toLowerCase();
  const shown = groups
    .filter((x) => cat === "all" || x.c.slug === cat)
    .map((x) => ({ ...x, games: needle ? x.games.filter((g) => clean(g.title).toLowerCase().includes(needle)) : x.games }))
    .filter((x) => x.games.length);
  const fromRate = (list) => Math.min(...list.map((g) => Number(g.default_rate) || 0));
  const options = [{ c: { id: "all", slug: "all", name: "All games", icon: "layout-grid" }, games }, ...groups];
  return (
    <div className="stack" style={{ gap: 16 }}>
      <CategoryDropdown options={options} value={cat} onChange={setCat} fromRate={fromRate} />
      <div className="pick-cats" role="tablist" aria-label="Game categories">
        {options.map(({ c, games: list }) => {
          const on = cat === c.slug;
          return (
            <button key={c.id} type="button" role="tab" aria-selected={on} className={`pick-cat ${on ? "on" : ""}`} onClick={() => setCat(c.slug)}>
              <span className="pick-cat-ic"><LucideIcon name={c.icon} size={20} /></span>
              <span className="pick-cat-name">{c.name}</span>
              <span className="pick-cat-sub">{list.length} game{list.length === 1 ? "" : "s"} · from {inr(fromRate(list))}</span>
            </button>
          );
        })}
      </div>
      <div className="input-wrap">
        <Search size={17} />
        <input className="input" placeholder="Search a game, e.g. FIFA" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search games" />
      </div>
      {!shown.length ? (
        <p className="muted">No games match “{q}”. <button type="button" className="btn sm ghost" onClick={() => { setQ(""); setCat("all"); }}>Show all games</button></p>
      ) : (
        <motion.div key={cat} className="stack" style={{ gap: 18 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
          {shown.map(({ c, games: list }) => (
            <section key={c.id} className="pick-group">
              <div className="pick-group-head">
                <span className="pick-group-ic"><LucideIcon name={c.icon} size={16} /></span>
                <h5>{c.name}</h5>
                <span className="pill">{list.length}</span>
              </div>
              <div className="pick-grid">{list.map((it) => <PickCard key={it.id} it={it} kind="game" onPick={onPick} />)}</div>
            </section>
          ))}
        </motion.div>
      )}
    </div>
  );
}

function ItemPicker({ kind, setKind, onPick, catalog }) {
  const list = catalog[kind] || [];
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div style={{ overflowX: "auto" }}>
        <Segmented value={kind} onChange={setKind} layoutId="kindpick" options={[
          { value: "game", label: <><Gamepad2 size={14} /> Games</> }, { value: "event", label: <><Trophy size={14} /> Events</> }, { value: "combo", label: <><Package size={14} /> Combos</> },
        ]} />
      </div>
      {!catalog.game ? (
        <div className="pick-grid">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 170, borderRadius: 18 }} />)}</div>
      ) : !list.length ? <p className="muted">Nothing available here right now.</p>
        : kind === "game" ? <GamePicker games={list} cats={catalog.categories || []} onPick={onPick} />
        : (
          <motion.div key={kind} className="pick-grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
            {list.map((it) => <PickCard key={it.id} it={it} kind={kind} onPick={onPick} />)}
          </motion.div>
        )}
    </div>
  );
}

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

/**
 * mode: "guest" → WhatsApp enquiry (logged as a lead)
 *       "member" → real booking for the signed-in user
 *       "admin" → booking on behalf of a customer or walk-in guest
 */
export default function BookingFlow({ mode = "member", kind: initialKind = "game", item: initialItem = null, onDone }) {
  const toast = useToast();
  const { site, googleId } = useSite() || {};
  const GOOGLE_ON = !!googleId;
  const [kind, setKind] = useState(initialKind);
  const [item, setItem] = useState(initialItem);
  const [catalog, setCatalog] = useState({});
  const [players, setPlayers] = useState(1);
  const [date, setDate] = useState(null);
  const [hours, setHours] = useState(1);
  const [time, setTime] = useState(null);
  const [custom, setCustom] = useState(false);
  const [slots, setSlots] = useState(null);
  const [names, setNames] = useState([{ name: "", phone: "" }]);
  const { user: signedIn } = useAuth() || {};
  const [contact, setContact] = useState(() => ({ name: signedIn?.full_name || "", phone: signedIn?.phone ? `+${signedIn.phone}` : "", email: "", browser_email: "" }));
  const [fieldErrors, setFieldErrors] = useState({}); // server/client messages shown next to the field
  const fromGoogle = (p) => { setContact((c) => ({ ...c, email: c.email || p.email, name: c.name || p.name, browser_email: p.email })); setFieldErrors((x) => ({ ...x, email: undefined })); };
  const nav = useNavigate();
  const [customer, setCustomer] = useState({});
  const [autoApprove, setAutoApprove] = useState(true);
  const [finalTotal, setFinalTotal] = useState(""); // staff only: final price after a discount ("" = calculated total)
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  // Staff "New booking" and the player's "Book a session" (no item given): one step at a time instead of one long scrolling form.
  const wizard = mode !== "guest" && !initialItem;
  const [wStep, setWStep] = useState("type");
  const top = useRef(null);
  // after picking from a long list, bring the next steps into view instead of leaving the page scrolled far down
  const pick = (it) => {
    setItem(it);
    requestAnimationFrame(() => { if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ behavior: "smooth", block: "start" }); });
  };

  useEffect(() => {
    if (initialItem) return;
    api.get("/home").then((r) => setCatalog({ game: r.data.games, event: r.data.events, combo: r.data.combos, categories: r.data.categories }))
      .catch(() => setCatalog({ game: [], event: [], combo: [], categories: [] }));
  }, [initialItem]);

  // Groups of up to 10 (combo packs: their own size, max 10; events: seats left, max 10)
  const maxPlayers = !item ? 1 : kind === "combo" ? Math.min(item.max_players || 1, BOOKING_MAX_PLAYERS) : kind === "event" ? Math.min(item.seats_left || 1, BOOKING_MAX_PLAYERS) : BOOKING_MAX_PLAYERS;
  const maxHours = site?.max_hours || LIMITS.maxBookingHours;
  const needsHours = kind === "game" || kind === "space";
  const fixedDate = kind === "event";
  const effHours = kind === "combo" ? item?.duration_hours || 1 : needsHours ? hours : 1;

  // reset when item changes
  useEffect(() => {
    setPlayers(1); setTime(null); setSlots(null); setQuote(null); setCustom(false);
    setDate(item && kind === "event" ? item.date : null);
  }, [item, kind]);
  useEffect(() => { if (players > maxPlayers) setPlayers(maxPlayers || 1); }, [maxPlayers]); // eslint-disable-line
  useEffect(() => {
    setNames((n) => Array.from({ length: players }, (_, i) => n[i] || { name: "", phone: "" }));
  }, [players]);
  // Staff booking: player 1 is the customer chosen above (registered customer or walk-in guest). It follows the
  // customer details until staff type something else into player 1.
  const autoP1 = useRef({ name: "", phone: "" });
  const custName = mode === "admin" ? (customer.user?.full_name || customer.guest_name || "").trim() : "";
  const custPhone = mode === "admin" ? (customer.user?.phone || customer.whatsapp_phone || customer.guest_phone || "").trim() : "";
  useEffect(() => {
    if (mode !== "admin") return;
    setNames((n) => {
      const [first = { name: "", phone: "" }, ...rest] = n;
      const next = {
        name: !first.name || first.name === autoP1.current.name ? custName : first.name,
        phone: !first.phone || first.phone === autoP1.current.phone ? custPhone : first.phone,
      };
      autoP1.current = { name: custName, phone: custPhone };
      return next.name === first.name && next.phone === first.phone ? n : [next, ...rest];
    });
  }, [mode, custName, custPhone]);

  const days = useMemo(() => {
    const out = [];
    const now = new Date();
    const n = mode === "admin" ? 30 : site?.max_days_ahead || LIMITS.maxDaysAhead;
    for (let i = 0; i < Math.min(n, LIMITS.maxDaysAhead); i++) { const d = new Date(now); d.setDate(now.getDate() + i); out.push(d); }
    return out;
  }, [site, mode]);

  // slots for the date
  useEffect(() => {
    if (!item || !date) return;
    setSlots(null);
    api.get("/slots", { params: { kind, id: item.id, date, players, hours: effHours } })
      .then((r) => {
        setSlots(r.data.slots);
        if (kind === "event") setTime(r.data.slots[0]?.time);
        else if (time && !custom && !r.data.slots.find((s) => s.time === time && s.available)) setTime(null);
      })
      .catch((e) => toast.error(e.message));
  }, [item, kind, date, players, effHours]); // eslint-disable-line

  // live quote
  useEffect(() => {
    setQuote(null); setQuoteErr("");
    if (!item || !date || !time) return;
    const t = setTimeout(() => {
      api.post("/quote", { kind, item_id: item.id, date, time, hours: effHours, players })
        .then((r) => { setQuote(r.data); if (!r.data.available) setQuoteErr("That time is fully booked — try another."); })
        .catch((e) => setQuoteErr(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [item, kind, date, time, effHours, players]);

  useEffect(() => { setFinalTotal(""); setFieldErrors((x) => (x.final_total ? { ...x, final_total: undefined } : x)); }, [quote?.total]);
  const finalNum = finalTotal === "" ? null : Number(finalTotal);
  const finalBad = mode === "admin" && quote && finalNum !== null && (Number.isNaN(finalNum) || finalNum < 0 || finalNum > Number(quote.total));
  const ready = item && date && time && quote?.available && !finalBad;

  const { user: me, setUser: setMe } = useAuth() || {};
  const [usePoints, setUsePoints] = useState(false);
  const claimMin = site?.loyalty_claim_min || 100;
  const pointValue = Number(site?.loyalty_point_value || 1);
  const canClaim = mode === "member" && (kind === "game" || kind === "combo") && (me?.loyalty_points || 0) >= claimMin;
  const claimPts = canClaim && quote ? Math.max(0, Math.min(Math.floor(me.loyalty_points / claimMin) * claimMin, Math.floor(Number(quote.total) / pointValue / claimMin) * claimMin)) : 0;

  async function submit() {
    if (!ready) return;
    setFieldErrors({});
    setBusy(true);
    try {
      if (mode === "guest") {
        const errs = contactErrors(contact);
        if (Object.keys(errs).length) { setFieldErrors(errs); return; }
        // Same request as the "Book on WhatsApp" dialog: saved as a lead, then the confirmation page and WhatsApp open.
        await sendWhatsAppRequest({ kind, item_id: item.id, date, time, players, name: contact.name, phone: contact.phone,
          email: signedIn ? "" : contact.email.trim(), browser_email: signedIn ? "" : contact.browser_email }, item.title || item.name, nav);
      } else {
        const payload = { kind, item_id: item.id, date, time, hours: effHours, players, player_list: names.filter((n) => n.name.trim()) };
        let r;
        if (mode === "admin") {
          if (!customer.user && !(customer.guest_name && customer.guest_phone)) {
            setFieldErrors({ guest_name: customer.guest_name ? undefined : "Enter the guest's name, or pick an existing customer.", guest_phone: customer.guest_phone ? undefined : "Enter the guest's mobile number." });
            return;
          }
          r = await api.post("/admin/bookings", { ...payload, final_total: finalNum !== null && finalNum !== Number(quote.total) ? finalNum : undefined, user_id: customer.user?.id, whatsapp_phone: customer.user && !customer.user.phone ? customer.whatsapp_phone : undefined, guest_name: customer.guest_name, guest_phone: customer.guest_phone, guest_email: customer.guest_email, auto_approve: autoApprove });
        } else {
          r = await api.post("/me/bookings", { ...payload, use_points: usePoints && claimPts > 0 });
          if (r.data.points_redeemed) api.get("/auth/me").then((x) => setMe?.(x.data)).catch(() => {});
        }
        onDone?.(r.data);
        // Players land on their own confirmation URL; staff stay here to send the WhatsApp confirmation.
        if (mode === "member") nav(`/booking/confirmed/${r.data.code}`, { state: { booking: r.data } });
        else setDone({ booking: r.data });
      }
    } catch (e) {
      const fe = Object.fromEntries(Object.entries(e.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setFieldErrors(fe);
      // Messages for fields shown on this form sit next to them; anything else (date, time, players…) is a toast.
      const shown = ["name", "phone", "email", "guest_name", "guest_phone", "guest_email", "whatsapp_phone", "final_total"];
      if (!Object.keys(fe).some((k) => shown.includes(k))) toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: "center", padding: "26px 8px" }}>
        <motion.div initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }}
          style={{ width: 84, height: 84, borderRadius: 28, margin: "0 auto 18px", display: "grid", placeItems: "center", background: "var(--ice)", color: "var(--on-accent)", boxShadow: "var(--glow)" }}>
          {done.guest ? <MessageCircle size={40} /> : <Check size={42} />}
        </motion.div>
        {done.guest ? (
          <>
            <h3 style={{ fontSize: 24 }}>WhatsApp is opening…</h3>
            <p className="muted" style={{ margin: "8px auto 18px", maxWidth: 380 }}>Just hit send — our team will confirm your slot. Didn't open? Use the button below.</p>
            <a className="btn whatsapp lg" href={done.url} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> Open WhatsApp</a>
          </>
        ) : (
          <>
            <h3 style={{ fontSize: 24 }}>{done.booking.status === "approved" ? "Booking confirmed!" : "Booking placed!"}</h3>
            <p className="muted" style={{ margin: "8px 0 4px" }}>Booking ID <b className="gradient-text" style={{ fontSize: 18 }}>{done.booking.code}</b></p>
            <p className="muted" style={{ maxWidth: 420, margin: "0 auto 16px" }}>
              {mode === "admin"
                ? done.booking.status === "approved"
                  ? `The e-ticket has been emailed${done.booking.customer_email ? ` to ${done.booking.customer_email}` : ""}. Send the confirmation and ticket on WhatsApp too.`
                  : "Approve it to email the ticket. You can already send the booking details on WhatsApp."
                : done.booking.status === "approved" ? "The e-ticket has been emailed." : "We'll approve it shortly and email your PDF ticket with a QR code."}
            </p>
            {mode === "admin" && (
              <div style={{ maxWidth: 340, margin: "0 auto 16px", textAlign: "left" }}>
                <WhatsAppSend code={done.booking.code} phone={done.booking.whatsapp_phone || done.booking.customer_phone} url={done.booking.whatsapp_url}
                  className="whatsapp lg block" onPhoneSaved={(p) => setDone((d) => ({ ...d, booking: { ...d.booking, whatsapp_phone: p, whatsapp_url: null } }))} />
                {(done.booking.whatsapp_phone || done.booking.customer_phone) && <p className="hint" style={{ textAlign: "center", marginTop: 6 }}>Opens a chat with +{done.booking.whatsapp_phone || done.booking.customer_phone}</p>}
              </div>
            )}
            <div className="card" style={{ padding: 14, maxWidth: 440, margin: "0 auto", background: "var(--lime-soft)", border: "1px solid transparent", color: "var(--text)" }}>
              <PhoneCall size={16} style={{ verticalAlign: -3, color: "var(--lime)" }} /> <b>Once the order is placed, please call</b> <a href={`tel:${site?.phone || CONTACT.phone}`} style={{ color: "var(--lime)", fontWeight: 700 }}>{site?.phone || CONTACT.phone}</a> <b>to confirm your booking slot.</b> Payment is collected at the venue.
            </div>
          </>
        )}
      </motion.div>
    );
  }

  const playersBlock = <Counter value={players} max={Math.max(1, maxPlayers)} onChange={setPlayers} />;
  const playersInfo = kind === "combo" ? `This pack covers up to ${maxPlayers} players.` : kind === "event" ? `${item?.seats_left} seats left · up to ${BOOKING_MAX_PLAYERS} per booking.` : kind === "space" ? `Groups of up to ${BOOKING_MAX_PLAYERS} — the whole room is yours.` : `Groups of up to ${BOOKING_MAX_PLAYERS}. Price is per player; bigger groups take turns on the controllers.`;
  const dateBlock = !item ? null : fixedDate ? (
    <div className="chip on" style={{ display: "inline-block" }}>
      <div className="small">{fmtDate(item.date, { weekday: "short" })}</div>
      <div className="big">{new Date(item.date + "T00:00").getDate()}</div>
      <div className="small">{fmtDate(item.date, { month: "short" })}</div>
    </div>
  ) : (
    <div className="chips">
      {days.map((d, i) => {
        const v = isoDate(d);
        return (
          <motion.button whileTap={{ scale: 0.94 }} type="button" key={v} className={`chip ${date === v ? "on" : ""}`} onClick={() => { setDate(v); setTime(null); setCustom(false); }}>
            <div className="small">{i === 0 ? "Today" : i === 1 ? "Tmrw" : d.toLocaleDateString("en-IN", { weekday: "short" })}</div>
            <div className="big">{d.getDate()}</div>
            <div className="small">{d.toLocaleDateString("en-IN", { month: "short" })}</div>
          </motion.button>
        );
      })}
    </div>
  );
  // Lengths: the game's prices by length (e.g. 30 min, 1 hr, 2 hrs) plus every whole hour up to the limit.
  const tierPrices = kind === "game" ? (item?.duration_prices || []) : [];
  const lengthOptions = [...new Set([...tierPrices.map((p) => p.minutes / 60), ...Array.from({ length: maxHours }, (_, i) => i + 1)])]
    .filter((h) => h <= maxHours).sort((a, b) => a - b);
  const hoursBlock = (
    <div className="chips">
      {lengthOptions.map((h) => {
        const tier = tierPrices.find((p) => p.minutes === h * 60);
        return (
          <button type="button" key={h} className={`chip time-chip ${hours === h ? "on" : ""}`} onClick={() => setHours(h)}>
            <Hourglass size={13} style={{ verticalAlign: -2 }} /> {fmtHours(h)}{tier && <small className="chip-price"> · {inr(tier.price)}</small>}
          </button>
        );
      })}
    </div>
  );
  const timeBlock = (
    <>
      {!slots ? <div className="row wrap">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ width: 92, height: 46 }} />)}</div> : (
        <div className="chips" style={{ flexWrap: "wrap", overflow: "visible" }}>
          {slots.map((s) => (
            <motion.button whileTap={{ scale: 0.94 }} type="button" key={s.time} disabled={!s.available} title={s.past ? "Already passed" : !s.available ? "Fully booked" : ""}
              className={`chip time-chip ${!s.available ? "off" : ""} ${time === s.time && !custom ? "on" : ""}`} onClick={() => { setCustom(false); setTime(s.time); if (wizard) setWStep("confirm"); }}>
              {s.happy_hour && s.available && <span className="tag">-{s.happy_hour}%</span>}
              {fmtTime(s.time)}
            </motion.button>
          ))}
          {!fixedDate && (
            <button type="button" className={`chip time-chip ${custom ? "on" : ""}`} onClick={() => { setCustom(true); setTime(null); }}><Clock size={13} style={{ verticalAlign: -2 }} /> Custom</button>
          )}
        </div>
      )}
      {slots && !slots.length && <p className="muted">No times on this day. Go back and pick another date.</p>}
      {custom && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="row" style={{ marginTop: 10, maxWidth: 300 }}>
          <input type="time" className="input" step={300} value={time || ""} onChange={(e) => setTime(e.target.value)} aria-label="Custom start time" />
        </motion.div>
      )}
    </>
  );
  const namesBlock = (
    <div className="stack" style={{ gap: 8 }}>
      {names.map((p, i) => (
        <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="row">
          <span className="pill" style={{ minWidth: 34, justifyContent: "center" }}>{i + 1}</span>
          <input className="input" placeholder={i === 0 ? (mode === "admin" ? "Customer name" : "Your name") : `Player ${i + 1} name`} value={p.name} onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <input className="input hide-sm" style={{ maxWidth: 190 }} placeholder="Mobile (optional)" inputMode="tel" value={p.phone} onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} />
        </motion.div>
      ))}
    </div>
  );
  const approveBlock = mode === "admin" && (
    <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} /> Approve now and email the ticket <Info>Leave on for walk-ins and phone bookings you've already confirmed.</Info></label>
  );
  const summaryCard = item && time && (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card" style={{ marginTop: 18, padding: 18, background: "var(--surface-2)" }}>
      <div className="row between wrap" style={{ gap: 8 }}>
        <div>
          <div className="eyebrow">{KIND_LABEL[kind]}</div>
          <div style={{ fontWeight: 750, fontSize: 17 }}>{clean(item.title || item.name)}</div>
          <div className="muted row wrap" style={{ fontSize: 13.5, gap: 12, marginTop: 4 }}>
            <span><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {fmtDate(date)}</span>
            <span><Clock size={13} style={{ verticalAlign: -2 }} /> {fmtTime(time)} · {fmtHours(effHours)}</span>
            <span><Users size={13} style={{ verticalAlign: -2 }} /> {players}</span>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          {quote ? (
            <>
              {Number(quote.discount) > 0 && <div className="pill lime" style={{ marginBottom: 4 }}><Sparkles size={12} /> You save {inr(quote.discount)}</div>}
              <div style={{ fontFamily: "var(--display)", fontSize: 30, fontWeight: 800 }}>{inr(finalNum !== null && !finalBad ? finalNum : quote.total)}</div>
              {(kind === "game" || kind === "event") && players > 0 && <div className="hint">{inr(Number(quote.subtotal) / players)} per player × {players}</div>}
              <div className="hint">Pay at the venue</div>
            </>
          ) : quoteErr ? <span className="err">{quoteErr}</span> : <div className="skeleton" style={{ width: 110, height: 36 }} />}
        </div>
      </div>
      {mode === "admin" && quote && (
        <div className="final-price">
          <Field label="Final price (₹)" info="Calculated from the price, players and any happy-hour or birthday discount. Lower it here to give a discount; leave it empty to charge the calculated total."
            error={finalBad ? `Enter an amount from ₹0 to ${inr(quote.total)}.` : fieldErrors.final_total}>
            <div className="input-wrap"><span className="final-price-cur">₹</span>
              <input className="input" type="number" min="0" max={Number(quote.total)} step="1" inputMode="decimal" placeholder={String(Number(quote.total))} value={finalTotal}
                aria-invalid={finalBad || !!fieldErrors.final_total} onChange={(e) => setFinalTotal(e.target.value)} />
            </div>
          </Field>
          {finalNum !== null && !finalBad && finalNum < Number(quote.total) && <span className="pill lime"><Sparkles size={12} /> Staff discount {inr(Number(quote.total) - finalNum)}</span>}
        </div>
      )}
      {canClaim && (
        <label className="check" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 14, background: "var(--mint-soft)", width: "100%" }}>
          <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} disabled={!claimPts} />
          <span><b>Claim my points</b> — {claimPts ? `use ${claimPts} of your ${me.loyalty_points} points for ${inr(claimPts * pointValue)} off` : `this booking is too small to use ${claimMin} points`}</span>
        </label>
      )}
      {quote?.lines?.some((l) => l.birthday) && (
        <div className="bday-applied"><Cake size={16} /> <span><b>Birthday treat applied</b> — {inr(quote.lines.find((l) => l.birthday).discount)} off. Happy birthday!</span></div>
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
      {mode !== "guest" && (
        <p className="hint" style={{ marginTop: 12 }}><PhoneCall size={12} style={{ verticalAlign: -1 }} /> Once the order is placed, make a call to <b>{site?.phone || CONTACT.phone}</b> and confirm your booking slot.</p>
      )}
      <Button className={`${mode === "guest" ? "whatsapp" : "primary"} lg block`} style={{ marginTop: 14 }} loading={busy} disabled={!ready} onClick={submit}>
        {mode === "guest" ? <><MessageCircle size={18} /> Book on WhatsApp</> : mode === "admin" ? <><Check size={18} /> Create booking</> : <><Check size={18} /> Confirm booking</>}
      </Button>
    </motion.div>
  );

  if (wizard) {
    const custOk = !!(customer.user || (customer.guest_name?.trim() && customer.guest_phone?.trim()));
    const steps = [
      ...(mode === "admin" ? [{ key: "customer", label: "Customer", title: "Who is this booking for?", ready: custOk,
        render: () => <CustomerPicker value={customer} onChange={(v) => { setCustomer(v); setFieldErrors({}); }} errors={fieldErrors} /> }] : []),
      { key: "when", label: "Date", title: fixedDate ? "Players" : "Players, date and length", ready: !!date,
        render: () => (
          <div className="stack" style={{ gap: 16 }}>
            <div><div className="wiz-label">{kind === "space" ? "People" : "Players"} <Info>{playersInfo}</Info></div>{playersBlock}</div>
            <div><div className="wiz-label">{fixedDate ? "Event date" : "Date"}</div>{dateBlock}</div>
            {needsHours && <div><div className="wiz-label">How long? <Info>Longer sessions are priced hour by hour — happy-hour discounts apply automatically.</Info></div>{hoursBlock}</div>}
          </div>
        ) },
      { key: "time", label: "Time", title: fixedDate ? "Event time" : "Pick a start time", ready: !!time, auto: !custom && !fixedDate,
        render: () => <>{!fixedDate && <p className="hint" style={{ marginBottom: 10 }}>Faded times are taken. Tap a time to continue, or “Custom” for any minute.</p>}{timeBlock}</> },
      { key: "confirm", label: "Confirm", title: mode === "admin" ? "Check and create" : "Check and confirm",
        render: () => (
          <div>
            <details className="wiz-names">
              <summary>Player names <span className="hint">(optional)</span></summary>
              <div style={{ marginTop: 10 }}>{namesBlock}</div>
            </details>
            {approveBlock}
            {summaryCard}
          </div>
        ) },
    ];
    const picked = [
      item && clean(item.title || item.name),
      customer.user?.full_name || customer.guest_name,
      date && `${players} player${players > 1 ? "s" : ""}`,
      date && fmtDate(date, { weekday: "short", day: "numeric", month: "short" }),
      time && `${fmtTime(time)} · ${fmtHours(effHours)}`,
    ];
    return <StepWizard kind={kind} setKind={setKind} item={item} onPick={setItem} catalog={catalog} steps={steps} step={wStep} setStep={setWStep} picked={picked} inPage={mode !== "admin"} />;
  }

  return (
    <div ref={top} style={{ scrollMarginTop: 80 }}>
      {!initialItem && (
        <Step n={1} title={item ? `Selected: ${clean(item.title || item.name)}` : "What would you like to book?"} done={!!item}>
          {item ? <button type="button" className="btn sm" onClick={() => setItem(null)}>Change</button> : <ItemPicker kind={kind} setKind={setKind} onPick={pick} catalog={catalog} />}
        </Step>
      )}
      <AnimatePresence>
        {item && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {mode === "admin" && (
              <Step n={<Users size={13} />} title="Who is this booking for?" done={!!(customer.user || (customer.guest_name && customer.guest_phone))} info="Pick a registered customer to give them loyalty points, or add a walk-in guest.">
                <CustomerPicker value={customer} onChange={(v) => { setCustomer(v); setFieldErrors({}); }} errors={fieldErrors} />
              </Step>
            )}
            <Step n={initialItem ? 1 : 2} title={kind === "space" ? "How many people?" : "How many players?"} done info={playersInfo}>
              {playersBlock}
            </Step>

            <Step n={initialItem ? 2 : 3} title={fixedDate ? "Event date" : "Pick a date"} done={!!date}>
              {dateBlock}
            </Step>

            {needsHours && (
              <Step n={initialItem ? 3 : 4} title="How long?" done info="Longer sessions are priced hour by hour — happy-hour discounts apply automatically.">
                {hoursBlock}
              </Step>
            )}

            {date && (
              <Step n={initialItem ? (needsHours ? 4 : 3) : needsHours ? 5 : 4} title={fixedDate ? "Event time" : "Pick a start time"} done={!!time}
                info={fixedDate ? null : "Faded times are taken. Tap “Custom” to start at any minute, e.g. 4:30 PM."}>
                {timeBlock}
              </Step>
            )}

            {time && mode !== "guest" && (
              <Step n={<Users size={13} />} title="Player names" done={names.some((n) => n.name.trim())} info="Optional, but helps us set up your screen and greet everyone by name. Mobile numbers are optional.">
                {namesBlock}
              </Step>
            )}

            {time && mode === "guest" && (
              <Step n={<PhoneCall size={13} />} title="Your contact" done={!!mobileNumber(contact.phone)} info="We only use this to confirm your slot on WhatsApp.">
                <div className="form-grid">
                  <Field label="Your name" error={fieldErrors.name}>
                    <div className="input-wrap"><UserRound size={16} /><input className="input" name="name" autoComplete="name" maxLength={120} placeholder="Your name" value={contact.name} onChange={(e) => { setContact({ ...contact, name: e.target.value }); setFieldErrors((x) => ({ ...x, name: undefined })); }} /></div>
                  </Field>
                  <Field label="Mobile number" required error={fieldErrors.phone} hint="Indian mobile, or +country code if you're visiting.">
                    <div className="input-wrap"><PhoneCall size={16} /><input className="input" type="tel" name="tel" autoComplete="tel" inputMode="tel" placeholder="98765 43210" value={contact.phone} aria-invalid={!!fieldErrors.phone}
                      onChange={(e) => { setContact({ ...contact, phone: e.target.value }); setFieldErrors((x) => ({ ...x, phone: undefined })); }}
                      onBlur={() => contact.phone.trim() && !mobileNumber(contact.phone) && setFieldErrors((x) => ({ ...x, phone: PHONE_HELP }))} /></div>
                  </Field>
                  {!signedIn && (
                    <Field label="Email (optional)" className="full" error={fieldErrors.email} info="For your booking confirmation. Your browser can fill it in, or use your Google account.">
                      <div className="input-wrap"><Mail size={16} /><input className="input" type="email" name="email" autoComplete="email" inputMode="email" placeholder="you@email.com" value={contact.email} aria-invalid={!!fieldErrors.email}
                        onChange={(e) => { setContact({ ...contact, email: e.target.value }); setFieldErrors((x) => ({ ...x, email: undefined })); }} /></div>
                      {contact.browser_email && contact.email.trim().toLowerCase() === contact.browser_email && <span className="hint"><Check size={13} style={{ verticalAlign: -2 }} aria-hidden="true" /> Filled from your Google account</span>}
                    </Field>
                  )}
                  {GOOGLE_ON && !signedIn && !contact.browser_email && <div className="full"><GoogleEmailButton onProfile={fromGoogle} /></div>}
                  {GOOGLE_ON && !signedIn && <GoogleOneTapEmail onProfile={fromGoogle} disabled={!!contact.browser_email} />}
                </div>
              </Step>
            )}

            {time && approveBlock}

            {/* summary */}
            <AnimatePresence>{summaryCard}</AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
