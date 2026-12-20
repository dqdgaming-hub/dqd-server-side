import { AnimatePresence, motion } from "framer-motion";
import { Cake, CalendarCheck, CalendarClock, CalendarDays, Camera, Check, Clock, Coins, Download, Eye, EyeOff, Gamepad2, Gift, KeyRound, Lock, Mail, Moon, Phone, PhoneCall, Plus, QrCode, Smile, Sparkles, Sun, Sunrise, Sunset, Ticket, Trophy, UserRound, Users, UtensilsCrossed, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import BookingFlow from "../../booking/BookingFlow";
import { MenuBoard } from "../../components/Showcase";
import { playerLevel, Stat } from "../../components/DashShell";
import { AVATARS, presetUrl } from "../../lib/avatars";
import { Avatar, Button, Empty, Field, ItemArt, Modal, Segmented, Skeleton, SkeletonCards, StatusPill } from "../../components/ui";
import { api, download } from "../../lib/api";
import { CONTACT } from "../../lib/constants";
import { useAuth, useSite, useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { clean, fmtDate, fmtDateTime, fmtTime, inr, KIND_LABEL } from "../../lib/format";
import { useSeo } from "../../lib/seo";

function useMyBookings(scope) {
  const [list, setList] = useState(null);
  const load = () => api.get("/me/bookings", { params: { scope } }).then((r) => setList(r.data)).catch(() => setList([]));
  useEffect(() => { load(); }, [scope]); // eslint-disable-line
  return [list, load];
}

function QrImage({ code }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let url;
    api.get(`/tickets/${code}/qr`, { responseType: "blob" }).then((r) => { url = URL.createObjectURL(r.data); setSrc(url); }).catch(() => {});
    return () => url && URL.revokeObjectURL(url);
  }, [code]);
  return src ? <img src={src} alt={`QR ticket ${code}`} style={{ width: 200, height: 200, borderRadius: 16, background: "#fff", padding: 8, margin: "0 auto" }} /> : <Skeleton h={200} w={200} />;
}

export function BookingCard({ b, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const ticketReady = ["approved", "checked_in", "completed"].includes(b.status);
  const canCancel = ["pending", "approved"].includes(b.status) && new Date(b.start_at) > new Date();
  const cancel = async () => {
    if (!(await confirm({ title: `Cancel booking ${b.code}?`, message: "Your slot is released for other players.", confirmLabel: "Cancel booking", cancelLabel: "Keep booking", danger: true }))) return;
    setBusy(true);
    try { await api.post(`/me/bookings/${b.code}/cancel`); toast.ok("Booking cancelled"); onChange?.(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card" style={{ padding: 12, display: "grid", gridTemplateColumns: "96px minmax(0,1fr)", gap: 14 }}>
      <ItemArt item={{ title: b.item_title, image_url: b.item_image }} ratio="1/1" radius={14} icon={b.kind === "event" ? "trophy" : b.kind === "combo" ? "package" : b.kind === "space" ? "clapperboard" : undefined} />
      <div style={{ minWidth: 0 }}>
        <div className="row between wrap" style={{ gap: 6 }}>
          <span className="hint">{KIND_LABEL[b.kind]} · <b className="mono">{b.code}</b></span>
          <StatusPill status={b.status} label={b.status_label} />
        </div>
        <h3 style={{ fontSize: 17, marginTop: 4 }}>{clean(b.item_title)}</h3>
        <div className="row wrap muted" style={{ gap: 12, fontSize: 13, marginTop: 6 }}>
          <span><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {fmtDate(b.start_at)}</span>
          <span><Clock size={13} style={{ verticalAlign: -2 }} /> {fmtTime(b.start_at)} – {fmtTime(b.end_at)}</span>
          <span><Users size={13} style={{ verticalAlign: -2 }} /> {b.players}</span>
          <b style={{ color: "var(--text)" }}>{inr(b.total)}</b>
        </div>
        <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
          {ticketReady && <button className="btn sm primary" onClick={() => setQr(true)}><QrCode size={14} /> Show QR</button>}
          {ticketReady && <button className="btn sm" onClick={() => download(`/tickets/${b.code}.pdf`, `DQD-ticket-${b.code}.pdf`).catch((e) => toast.error(e.message))}><Download size={14} /> PDF ticket</button>}
          {b.status === "pending" && <span className="hint"><PhoneCall size={12} style={{ verticalAlign: -1 }} /> Call {CONTACT.phone} to confirm your slot</span>}
          {canCancel && <Button className="sm ghost" loading={busy} onClick={cancel}><X size={14} /> Cancel</Button>}
        </div>
      </div>
      <Modal open={qr} onClose={() => setQr(false)} title="Your e-ticket" subtitle="Show this at the counter — it's scanned in a second.">
        <div style={{ textAlign: "center" }}>
          <QrImage code={b.code} />
          <div className="gradient-text" style={{ fontFamily: "var(--display)", fontSize: 26, fontWeight: 800, marginTop: 12 }}>{b.code}</div>
          <p className="muted">{clean(b.item_title)} · {fmtDateTime(b.start_at)}</p>
        </div>
      </Modal>
    </motion.div>
  );
}

/* ───────── greeting card (overview) ───────── */
const LINES = {
  morning: ["Morning warm-up? The controllers are fully charged.", "Coffee first, then a quick race?", "Early bird gets the best screen."],
  afternoon: ["Afternoon break = perfect time for one quick match.", "Your squad called. They want a rematch.", "Lunch is done. Boss fight next?"],
  evening: ["Prime time. The lounge is buzzing tonight.", "Evening plans sorted: games, snacks, friends.", "The leaderboard won't climb itself."],
  night: ["Night owl mode unlocked. One more game?", "Late-night lobby is open till 3 AM.", "Quiet screens, loud victories."],
};
const partOfDay = (h) => (h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night");
const GREET = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Up late" };
const TIME_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon };

function Balloons() {
  const colors = ["#29AAE4", "#FF8FAB", "#FFD369", "#8BE37A", "#B58CF2"];
  return (
    <div className="greet-balloons" aria-hidden="true">
      {colors.map((c, i) => (
        <svg key={c} viewBox="0 0 40 70" style={{ left: `${8 + i * 19}%`, animationDelay: `${i * 0.9}s`, animationDuration: `${7 + (i % 3)}s` }}>
          <path d="M20 46 q-4 10 2 22" stroke="rgba(255,255,255,.6)" strokeWidth="1.2" fill="none" />
          <ellipse cx="20" cy="22" rx="16" ry="20" fill={c} />
          <ellipse cx="14" cy="14" rx="4" ry="6" fill="#fff" opacity=".35" />
          <path d="M17 42 h6 l-3 4z" fill={c} />
        </svg>
      ))}
    </div>
  );
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 34 }, (_, i) => ({
    left: Math.random() * 100, delay: -Math.random() * 6, dur: 4 + Math.random() * 4, w: 5 + Math.random() * 6,
    color: ["#29AAE4", "#FF8FAB", "#FFD369", "#8BE37A", "#fff"][i % 5],
  })), []);
  return <div className="greet-confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, width: b.w, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }} />)}</div>;
}

export function GreetingCard({ user, next }) {
  const now = new Date();
  const part = partOfDay(now.getHours());
  const TimeIcon = TIME_ICON[part];
  const bday = user.birthday;
  const isBday = !!bday?.today;
  const offer = bday?.offer;
  const lvl = playerLevel(user.loyalty_points);
  const line = LINES[part][(now.getDate() + now.getHours()) % LINES[part].length];
  // Full name, so a one-letter first name ("S") never shows on its own.
  const name = (user.full_name || "").trim() || user.first_name || "Player";
  const fmt = (d) => new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <motion.section className={`greet topo topo-band ${isBday ? "is-bday" : ""}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
      {isBday && <><Balloons /><Confetti /></>}
      <div className="greet-body">
        <motion.div className="greet-avatar" initial={{ scale: 0.6, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5, delay: 0.1 }}>
          <Link to="/dashboard/profile" aria-label="Change your avatar"><Avatar user={user} size={104} ring /></Link>
          {isBday ? <span className="greet-hat" aria-hidden="true"><PartyHat /></span> : <span className="greet-lvl">Lv {lvl.level}</span>}
        </motion.div>
        <div className="greet-text">
          <div className="eyebrow"><TimeIcon size={13} style={{ verticalAlign: -2 }} /> {isBday ? "Today is your day" : GREET[part]} · {now.toLocaleDateString("en-IN", { weekday: "long" })}</div>
          <h2 className="greet-title">{isBday ? <>Happy birthday, <span>{name}!</span></> : <span>{name}</span>}</h2>
          <p className="greet-line">{isBday ? `Level ${bday.turning} unlocked! The whole DQD squad is cheering for you today.` : line}</p>
          <div className="greet-chips">
            <span className="g-chip"><Trophy size={14} /> {lvl.name} · {user.loyalty_points} pts</span>
            {next ? (
              <Link to="/dashboard/bookings" className="g-chip"><CalendarClock size={14} /> Next: {clean(next.item_title)} · {fmtDate(next.start_at, { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(next.start_at)}</Link>
            ) : <span className="g-chip"><Gamepad2 size={14} /> No sessions booked yet</span>}
            {offer && !offer.used && (isBday || offer.active_now) && <span className="g-chip hot"><Cake size={14} /> {offer.percent}% birthday treat — auto-applied till {fmt(offer.valid_to)}</span>}
            {offer && offer.used && (isBday || offer.active_now) && <span className="g-chip"><Cake size={14} /> Birthday treat used — enjoy!</span>}
            {bday && !isBday && bday.days_to_go <= 14 && !offer?.active_now && <span className="g-chip hot"><Cake size={14} /> Birthday in {bday.days_to_go} day{bday.days_to_go > 1 ? "s" : ""}{offer ? ` · ${offer.percent}% treat from ${fmt(offer.valid_from)}` : ""}</span>}
            {!bday && <Link to="/dashboard/profile" className="g-chip ghost"><Cake size={14} /> Add your birthday for a treat</Link>}
          </div>
        </div>
      </div>
      <div className="greet-cta">
        <Link to="/dashboard/book" className="btn primary lg"><Plus size={18} /> {isBday ? "Book my birthday game" : "Book a session"}</Link>
        <Link to="/dashboard/bookings" className="btn lg outline"><Ticket size={17} /> My tickets</Link>
      </div>
    </motion.section>
  );
}

function PartyHat() {
  return (
    <svg viewBox="0 0 48 56" width="44" height="52">
      <path d="M24 4 L44 50 Q24 58 4 50 Z" fill="#FF8FAB" stroke="#1d2226" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M14 26 l20 8 M10 38 l28 8" stroke="#FFD369" strokeWidth="4" strokeLinecap="round" />
      <circle cx="24" cy="5" r="5" fill="#29AAE4" stroke="#1d2226" strokeWidth="2.5" />
    </svg>
  );
}

const QUICK = [
  { to: "/dashboard/book", icon: Plus, label: "Book", sub: "Game, combo or event" },
  { to: "/dashboard/bookings", icon: Ticket, label: "Tickets", sub: "QR & PDF passes" },
  { to: "/dashboard/loyalty", icon: Gift, label: "Points", sub: "Earn & claim" },
  { to: "/menu", icon: UtensilsCrossed, label: "Food menu", sub: "Snacks to your seat" },
];

function QuickTiles() {
  return (
    <div className="q-tiles">
      {QUICK.map(({ to, icon: I, label, sub }, i) => (
        <motion.div key={to} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05 }} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }}>
          <Link to={to} className="q-tile"><span className="q-ico"><I size={20} /></span><b>{label}</b><small>{sub}</small></Link>
        </motion.div>
      ))}
    </div>
  );
}

export function UserOverview() {
  const { user } = useAuth();
  const [up] = useMyBookings("upcoming");
  const [home, setHome] = useState(null);
  useSeo({ title: "My dashboard", noindex: true });
  useEffect(() => { api.get("/home").then((r) => setHome(r.data)).catch(() => {}); }, []);
  const live = home?.happy_hours?.find((h) => h.live_now);
  const { site } = useSite() || {};
  const claimMin = site?.loyalty_claim_min || 100;
  const [menu, setMenu] = useState(null);
  useEffect(() => { api.get("/menu").then((r) => setMenu(r.data.items)).catch(() => setMenu([])); }, []);
  return (
    <div className="stack" style={{ gap: 18 }}>
      <GreetingCard user={user} next={up?.[0]} />
      <QuickTiles />
      <div className="stat-row">
        <Stat icon={Coins} label="Loyalty points" value={user.loyalty_points} hint={user.loyalty_points >= claimMin ? "Ready to claim on your next booking" : `${claimMin - user.loyalty_points} more to unlock a claim`} tone="lime" />
        <Stat icon={CalendarCheck} label="Upcoming" value={up?.length ?? "—"} hint="Bookings ahead" i={1} />
        <Stat icon={Sparkles} label="Happy hour" value={live ? `-${live.discount_percent}%` : "—"} hint={live ? `${live.title} is live` : "None live right now"} tone="mint" i={2} />
      </div>
      <div className="sec-head"><h3>Upcoming bookings</h3><Link to="/dashboard/bookings" className="btn sm ghost">See all</Link></div>
      {!up ? <Skeleton h={120} /> : up.length ? up.slice(0, 3).map((b) => <BookingCard key={b.id} b={b} />) : (
        <Empty icon="CalendarPlus" title="Nothing booked yet" action={<Link to="/dashboard/book" className="btn primary">Book your first session</Link>}>Pick a game, a date and a time — we'll handle the rest.</Empty>
      )}
      <PointsProgress points={user.loyalty_points} min={claimMin} />
      {home?.events?.length > 0 && (
        <>
          <div className="sec-head"><h3>Don't miss</h3><Link to="/events" className="btn sm ghost">All events</Link></div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            {home.events.slice(0, 3).map((e) => (
              <Link key={e.id} to={`/dashboard/book?kind=event&id=${e.id}`} className="card" style={{ padding: 10 }}>
                <ItemArt item={e} icon="trophy" ratio="16/9" radius={14} />
                <div style={{ padding: "10px 4px 2px" }}><b>{clean(e.title)}</b><div className="hint">{fmtDate(e.date)} · {fmtTime(e.start_time)} · {e.seats_left} seats left</div></div>
              </Link>
            ))}
          </div>
        </>
      )}
      {menu?.length > 0 && (
        <section>
          <div className="sec-head"><h3><UtensilsCrossed size={17} style={{ verticalAlign: -2 }} /> Food &amp; drinks</h3><Link to="/menu" className="btn sm ghost">Full menu</Link></div>
          <p className="hint" style={{ margin: "-6px 0 10px" }}>Order at the counter or on WhatsApp — served to your seat.</p>
          <MenuBoard items={menu} whatsapp={site?.whatsapp} limit={8} />
        </section>
      )}
    </div>
  );
}

export function UserBook() {
  const [params] = useSearchParams();
  const [item, setItem] = useState(undefined);
  const kind = params.get("kind") || "game";
  const id = params.get("id");
  useSeo({ title: "Book a session", noindex: true });
  useEffect(() => {
    if (!id) { setItem(null); return; }
    api.get(`/catalog/${kind}/${id}`).then((r) => setItem(r.data)).catch(() => setItem(null));
  }, [kind, id]);
  if (item === undefined) return <Skeleton h={300} />;
  return (
    <div className="card" style={{ padding: "6px clamp(14px, 3vw, 28px) 24px" }}>
      <BookingFlow key={`${kind}-${id}`} mode="member" kind={kind} item={item} />
    </div>
  );
}

export function UserBookings() {
  const [scope, setScope] = useState("upcoming");
  const [list, reload] = useMyBookings(scope);
  useSeo({ title: "My bookings", noindex: true });
  return (
    <div className="stack" style={{ gap: 14 }}>
      <Segmented value={scope} onChange={setScope} options={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past & cancelled" }]} layoutId="mybk" />
      {!list ? <SkeletonCards count={3} min={320} art={false} /> : list.length ? list.map((b) => <BookingCard key={b.id} b={b} onChange={reload} />) : <Empty icon="Ticket" title={scope === "upcoming" ? "No upcoming bookings" : "No past bookings"} action={<Link to="/dashboard/book" className="btn primary">Book now</Link>} />}
    </div>
  );
}

/** Progress towards the next claim (points are claimed in blocks of `min`). */
export function PointsProgress({ points = 0, min = 100 }) {
  const ready = points >= min;
  const pct = ready ? 100 : Math.round((points / min) * 100);
  return (
    <div className="card" style={{ padding: 18 }}>
      <div className="row between wrap">
        <b><Gift size={16} style={{ verticalAlign: -2, color: "var(--mint)" }} /> {ready ? "You can claim points on your next game or combo" : `${min - points} points to your first claim`}</b>
        <span className="hint">{points} / {ready ? Math.floor(points / min) * min : min} pts</span>
      </div>
      <div style={{ height: 10, borderRadius: 99, background: "var(--surface-3)", overflow: "hidden", marginTop: 10 }}>
        <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1.1, ease: "easeOut" }} style={{ height: "100%", borderRadius: 99, background: "var(--accent-grad)" }} />
      </div>
      {ready && <Link to="/dashboard/book" className="btn sm primary" style={{ marginTop: 12 }}>Book &amp; claim</Link>}
    </div>
  );
}

export function UserLoyalty() {
  const [data, setData] = useState(null);
  const { site } = useSite() || {};
  useSeo({ title: "Loyalty points", noindex: true });
  useEffect(() => { api.get("/me/loyalty").then((r) => setData(r.data)).catch(() => setData({ balance: 0, history: [] })); }, []);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 820 }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card" style={{ padding: 26, background: "var(--lime-soft)" }}>
        <div className="row between wrap">
          <div>
            <div className="eyebrow">Your balance</div>
            <div style={{ fontFamily: "var(--display)", fontSize: 54, fontWeight: 800 }} className="gradient-text">{data?.balance ?? "…"}</div>
            <p className="text-2">Earn points on every game and combo you book. Once you have {data?.claim_min || 100}, tick “Claim my points” when booking — {data?.claim_min || 100} points = {inr((data?.claim_min || 100) * Number(data?.point_value || 1))} off.</p>
          </div>
          <motion.span animate={{ rotate: [0, 12, -12, 0] }} transition={{ duration: 3, repeat: Infinity }}><Gift size={64} style={{ color: "var(--lime)" }} /></motion.span>
        </div>
      </motion.div>
      {data && <PointsProgress points={data.balance} min={data.claim_min || 100} />}
      <h3 style={{ fontSize: 18 }}>History</h3>
      {!data ? <Skeleton h={120} /> : data.history.length ? (
        <div className="table-wrap"><table className="t"><tbody>
          {data.history.map((t) => (
            <tr key={t.id}><td>{t.reason}</td><td className="muted">{fmtDateTime(t.created_at)}</td><td style={{ textAlign: "right", fontWeight: 800, color: t.points > 0 ? "var(--mint)" : "var(--danger)" }}>{t.points > 0 ? "+" : ""}{t.points}</td></tr>
          ))}
        </tbody></table></div>
      ) : <Empty icon="Coins" title="No points yet">Play your first session to start earning.</Empty>}
    </div>
  );
}

/* ───────────────────────── profile ───────────────────────── */
function useAvatarActions() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const upload = async (f) => {
    if (!f) return;
    const fd = new FormData(); fd.append("image", f);
    setBusy("up");
    try { setUser((await api.post("/auth/me/avatar", fd)).data); toast.ok("Looking good! Photo updated"); } catch (ex) { toast.error(ex.message); } finally { setBusy(""); }
  };
  const removePhoto = async () => {
    setBusy("rm");
    try { setUser((await api.delete("/auth/me/avatar")).data); toast.ok("Photo removed — your cartoon is back"); } catch (ex) { toast.error(ex.message); } finally { setBusy(""); }
  };
  const pick = async (key) => {
    setBusy(key);
    try {
      if (user.avatar_url) await api.delete("/auth/me/avatar");
      setUser((await api.patch("/auth/me", { avatar_preset: key })).data);
      toast.ok(`Say hi to ${AVATARS.find((a) => a.key === key)?.name}!`);
    } catch (ex) { toast.error(ex.message); } finally { setBusy(""); }
  };
  return { busy, upload, removePhoto, pick };
}

/** Cartoon picker + photo upload. */
function AvatarPicker({ actions }) {
  const { user } = useAuth();
  const { busy, upload, removePhoto, pick } = actions;
  const current = AVATARS.find((a) => a.key === user.avatar_preset);
  return (
    <section className="card pf-card">
      <div className="pf-card-head">
        <div><h3>Choose your look</h3><p className="hint">{user.avatar_url ? "You're using your own photo." : `You're ${current?.name || "a cartoon"} right now — tap any character to switch.`}</p></div>
        <div className="row wrap" style={{ gap: 8 }}>
          <label className="btn sm primary"><Camera size={14} /> {busy === "up" ? "Uploading…" : "Upload photo"}<input type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} /></label>
          {user.avatar_url && <Button className="sm" loading={busy === "rm"} onClick={removePhoto}><X size={14} /> Remove photo</Button>}
        </div>
      </div>
      <div className="avatar-grid" role="radiogroup" aria-label="Cartoon avatars">
        {AVATARS.map((a) => {
          const on = !user.avatar_url && user.avatar_preset === a.key;
          return (
            <motion.button key={a.key} type="button" role="radio" aria-checked={on} aria-label={a.name} title={a.name}
              className={`avatar-opt ${on ? "on" : ""}`} onClick={() => pick(a.key)} disabled={!!busy} whileHover={{ y: -3, rotate: -4 }} whileTap={{ scale: 0.92 }}>
              <img src={presetUrl(a.key)} alt="" width="64" height="64" loading="lazy" />
              <span>{a.name}</span>
              {on && <i className="avatar-tick"><Check size={12} /></i>}
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}

/** Profile → Security: change the account email. A code goes to the new address; the old one gets a heads-up. */
function EmailChange({ user, setUser }) {
  const toast = useToast();
  const [form, setForm] = useState({ email: "", current_password: "" });
  const [step, setStep] = useState(null); // { otp_id, sent_to, dev_code? } once the code is sent
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const google = user.login_provider === "google";
  const start = async (e) => {
    e.preventDefault(); setBusy(true); setErrors({});
    try { const r = await api.post("/auth/me/email", form); setStep(r.data); setCode(r.data.dev_code || ""); }
    catch (ex) { setErrors(ex.fields || {}); if (!Object.keys(ex.fields || {}).length) toast.error(ex.message); }
    finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); setBusy(true); setErrors({});
    try {
      setUser((await api.post("/auth/me/email/verify", { otp_id: step.otp_id, code })).data);
      toast.ok("Email changed. We've let your old address know.");
      setStep(null); setCode(""); setForm({ email: "", current_password: "" });
    } catch (ex) { setErrors(ex.fields || {}); if (!Object.keys(ex.fields || {}).length) toast.error(ex.message); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={step ? verify : start} className="card pf-card">
      <div className="pf-card-head"><div><h3>Email address</h3><p className="hint">Currently <b>{user.email || "not set"}</b>. Sign-in codes, tickets and messages go here.</p></div></div>
      {!step ? (
        <div className="stack">
          <Field label="New email" error={errors.email}>
            <div className="input-wrap"><Mail size={16} /><input className="input" type="email" inputMode="email" autoComplete="email" placeholder="name@gmail.com"
              value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          </Field>
          <Field label="Current password" error={errors.current_password} hint={google ? "Leave empty if you only sign in with Google." : "To confirm it's you."}>
            <div className="input-wrap"><Lock size={16} /><input className="input" type="password" autoComplete="current-password"
              value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} /></div>
          </Field>
          <Button className="primary" loading={busy} type="submit" disabled={!form.email.trim()}>Send code to new email</Button>
        </div>
      ) : (
        <div className="stack">
          <p className="hint">We sent a 6-digit code to <b>{step.sent_to}</b>. Enter it to switch your account to the new email.{step.dev_code ? ` (Dev code: ${step.dev_code})` : ""}</p>
          <Field label="Code" error={errors.code || errors.email}>
            <div className="input-wrap"><KeyRound size={16} /><input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
          </Field>
          <div className="row wrap" style={{ gap: 10 }}>
            <Button className="primary" loading={busy} type="submit" disabled={code.length !== 6}><Check size={16} /> Confirm new email</Button>
            <Button className="ghost" type="button" disabled={busy} onClick={() => { setStep(null); setCode(""); setErrors({}); }}>Use a different email</Button>
          </div>
        </div>
      )}
    </form>
  );
}

const PROFILE_CHECKS = [
  ["first_name", "Your name"], ["phone", "Mobile number"], ["dob", "Birthday"], ["gender", "Gender"], ["photo", "Profile picture"],
];

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const actions = useAvatarActions();
  const [tab, setTab] = useState("details");
  const [form, setForm] = useState({ first_name: user.first_name, last_name: user.last_name, phone: user.phone || "", gender: user.gender || "", dob: user.dob || "" });
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [busy, setBusy] = useState("");
  const [showPw, setShowPw] = useState(false);
  useSeo({ title: "Profile", noindex: true });
  const player = user.role === "user";
  const lvl = playerLevel(user.loyalty_points);
  const dirty = ["first_name", "last_name", "phone", "gender", "dob"].some((k) => (form[k] || "") !== (user[k] || ""));
  const done = PROFILE_CHECKS.filter(([k]) => (k === "photo" ? !!user.avatar_url || !!user.avatar_preset : !!user[k]));
  const pct = Math.round((done.length / PROFILE_CHECKS.length) * 100);
  const missing = PROFILE_CHECKS.filter(([k]) => !done.find(([d]) => d === k));
  const bday = user.birthday;
  const save = async (e) => {
    e?.preventDefault(); setBusy("p");
    try { setUser((await api.patch("/auth/me", { ...form, dob: form.dob || null })).data); toast.ok("Profile saved"); }
    catch (ex) { toast.error(ex.message); } finally { setBusy(""); }
  };
  const changePw = async (e) => {
    e.preventDefault(); setBusy("w");
    try { await api.post("/auth/me/password", pw); setPw({ current_password: "", new_password: "" }); toast.ok("Password changed"); }
    catch (ex) { toast.error(ex.message); } finally { setBusy(""); }
  };
  const strength = pw.new_password.length >= 12 && /\d/.test(pw.new_password) && /[^A-Za-z0-9]/.test(pw.new_password) ? 2 : pw.new_password.length >= 8 ? 1 : pw.new_password ? 0 : -1;
  const since = user.created_at ? new Date(user.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "";
  return (
    <div className="pf">
      {/* hero */}
      <motion.section className="pf-hero topo topo-band" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="pf-cover" aria-hidden="true" />
        <div className="pf-id">
          <div className="pf-avatar">
            <motion.div key={user.avatar_url || user.avatar_preset} initial={{ scale: 0.8, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }}>
              <Avatar user={user} size={112} ring />
            </motion.div>
            <label className="pf-cam" title="Upload a photo" aria-label="Upload a photo"><Camera size={16} /><input type="file" accept="image/*" hidden onChange={(e) => actions.upload(e.target.files?.[0])} /></label>
          </div>
          <div className="pf-name">
            <h2>{user.full_name}</h2>
            <p className="hint">{user.email}{user.phone ? ` · ${user.phone}` : ""}</p>
            <div className="pf-badges">
              {player ? <span className="pill ice"><Trophy size={12} /> Lv {lvl.level} · {lvl.name}</span> : <span className="pill ice"><Sparkles size={12} /> {user.role === "super_admin" ? "Super Admin" : "Staff"}</span>}
              {player && <span className="pill"><Coins size={12} /> {user.loyalty_points} pts</span>}
              {since && <span className="pill"><CalendarDays size={12} /> Since {since}</span>}
            </div>
          </div>
        </div>
        <div className="pf-meter">
          <div className="pf-ring" style={{ "--p": pct }}><b>{pct}%</b></div>
          <div style={{ minWidth: 0 }}>
            <b>{pct === 100 ? "Profile complete!" : "Complete your profile"}</b>
            <small>{pct === 100 ? "Nice — everything's set." : `Add ${missing.map((m) => m[1].toLowerCase()).join(", ")}${player && !user.dob ? " to unlock your birthday treat" : ""}.`}</small>
          </div>
        </div>
      </motion.section>

      {/* birthday card */}
      {bday && (
        <div className={`pf-bday ${bday.today ? "today" : ""}`}>
          <Cake size={22} />
          <div>
            <b>{bday.today ? "Happy birthday! 🎂" : `${bday.days_to_go} day${bday.days_to_go > 1 ? "s" : ""} to your birthday`}</b>
            <small>{bday.offer ? (bday.offer.used ? "You've used this year's birthday treat." : `${bday.offer.percent}% off one booking from ${fmtDate(bday.offer.valid_from, { day: "numeric", month: "short" })} to ${fmtDate(bday.offer.valid_to, { day: "numeric", month: "short" })}.`) : player ? "We'll celebrate with you." : "The team gets a heads-up on your day."}</small>
          </div>
        </div>
      )}

      <Segmented value={tab} onChange={setTab} layoutId="pf-tab" options={[
        { value: "details", label: "Details", icon: <UserRound size={15} /> },
        { value: "look", label: "Avatar", icon: <Smile size={15} /> },
        { value: "security", label: "Security", icon: <Lock size={15} /> },
      ]} />

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
          {tab === "look" && <AvatarPicker actions={actions} />}
          {tab === "details" && (
            <form onSubmit={save} className="card pf-card">
              <div className="pf-card-head"><div><h3>Personal details</h3><p className="hint">Used for bookings, tickets and your birthday greeting.</p></div></div>
              <div className="form-grid">
                <Field label="First name"><div className="input-wrap"><UserRound size={16} /><input className="input" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} autoComplete="given-name" /></div></Field>
                <Field label="Last name"><div className="input-wrap"><UserRound size={16} /><input className="input" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} autoComplete="family-name" /></div></Field>
                <Field label="Mobile" info="Used for sign in and booking confirmations."><div className="input-wrap"><Phone size={16} /><input className="input" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" /></div></Field>
                <Field label="Date of birth" hint={player ? "Unlocks your yearly birthday treat." : "The team gets a heads-up."}><div className="input-wrap"><Cake size={16} /><input className="input" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dob || ""} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></div></Field>
                <Field label="Gender" className="full">
                  <div className="pf-chips" role="radiogroup" aria-label="Gender">
                    {[["male", "Male"], ["female", "Female"], ["other", "Other"], ["prefer_not", "Prefer not to say"]].map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={form.gender === v} className={form.gender === v ? "on" : ""} onClick={() => setForm({ ...form, gender: form.gender === v ? "" : v })}>{l}</button>
                    ))}
                  </div>
                </Field>
              </div>
              <div className={`pf-save ${dirty ? "show" : ""}`}>
                <span className="hint">{dirty ? "You have unsaved changes" : "All changes saved"}</span>
                <Button className="primary" loading={busy === "p"} type="submit" disabled={!dirty}><Check size={16} /> Save changes</Button>
              </div>
            </form>
          )}
          {tab === "security" && <div className="stack">
            <EmailChange user={user} setUser={setUser} />
            <form onSubmit={changePw} className="card pf-card">
              <div className="pf-card-head"><div><h3>Password</h3><p className="hint">{user.login_provider === "google" ? "You signed up with Google. Set a password here to also sign in with email or mobile." : "Use at least 8 characters — longer is stronger."}</p></div></div>
              <div className="stack">
                <Field label="Current password"><div className="input-wrap"><Lock size={16} /><input className="input" type={showPw ? "text" : "password"} autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></div></Field>
                <Field label="New password">
                  <div className="input-wrap"><KeyRound size={16} /><input className="input" type={showPw ? "text" : "password"} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
                    <span className="trail"><button type="button" className="btn icon sm ghost" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Hide passwords" : "Show passwords"}>{showPw ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></div>
                </Field>
                {strength >= 0 && <div className="strength" aria-label="Password strength"><span className="s0" />{strength >= 1 && <span className="s1" />}{strength >= 2 && <span className="s2" />}</div>}
                <Button className="primary" loading={busy === "w"} type="submit" disabled={!pw.new_password}>Change password</Button>
              </div>
            </form>
          </div>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
