import { Check, CalendarDays, Clapperboard, Clock, Package, Share2, Sofa, Trophy, Users, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { bookPath } from "../lib/booking";
import { BOOKING_MAX_PLAYERS, THEATRE } from "../lib/constants";
import { useAuth } from "../lib/context";
import { clean, DAYS, fmtDate, fmtMinutes, fmtTime, inr, plural } from "../lib/format";
import { useSeen } from "../lib/view";
import ShareSheet from "./ShareSheet";
import { Info, ItemArt, Reveal } from "./ui";

/* ───────── booking link + share sheet used by every card ───────── */
export function useBooker() {
  const { user } = useAuth();
  const [share, setShare] = useState(null);
  return {
    to: (kind, item) => bookPath(user, kind, item?.id), // every "Book" button is a link into the one booking page
    share: (kind, item) => setShare({ kind, item }),
    el: <ShareSheet open={!!share} onClose={() => setShare(null)} kind={share?.kind} item={share?.item} />,
  };
}

/* ───────── a card that leans a little towards the mouse (nothing at all on touch screens) ───────── */
export function Tilt({ children, max = 7, style, className = "" }) {
  const lean = (e) => {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-2 * max * y).toFixed(2)}deg) rotateY(${(2 * max * x).toFixed(2)}deg)`;
  };
  return <div className={`tilt ${className}`} style={style} onPointerMove={lean} onPointerLeave={(e) => { e.currentTarget.style.transform = ""; }}>{children}</div>;
}

/** Book and share, on every card. */
export function CardActions({ kind, item, booker, primary = "Book now" }) {
  const name = clean(item.title || item.name);
  const full = kind === "event" && item.seats_left <= 0;
  return (
    <div className="card-actions">
      {full ? <button className="btn" disabled>Sold out</button> : <Link className="btn primary" to={booker.to(kind, item)} aria-label={`${primary}: ${name}`}>{primary}</Link>}
      <button className="btn icon" onClick={() => booker.share(kind, item)} aria-label={`Share ${name}`}><Share2 size={16} /></button>
    </div>
  );
}

export function GameCard({ g, booker, i = 0 }) {
  return (
    <Reveal as="article" i={i % 4}>
      <Tilt className="card" style={{ padding: 10, display: "flex", flexDirection: "column", height: "100%" }}>
        <Link to={`/games/${g.id}`} aria-label={clean(g.title)}>
          <ItemArt item={g}>
            <span className="pill glass" style={{ position: "absolute", top: 10, left: 10, color: "var(--text)" }}>{g.category_name}</span>
            {g.featured && <span className="pill lime" style={{ position: "absolute", top: 10, right: 10, background: "var(--lime)", color: "var(--on-lime)" }}><Zap size={12} /> Hot</span>}
          </ItemArt>
        </Link>
        <div style={{ padding: "12px 6px 4px", display: "flex", flexDirection: "column", flex: 1 }}>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <Link to={`/games/${g.id}`}><h3 style={{ fontSize: 19 }}>{clean(g.title)}</h3></Link>
            <div style={{ textAlign: "right", flex: "0 0 auto" }}>
              <div style={{ fontWeight: 800, fontSize: 17 }}>{inr(g.default_rate)}</div>
              <div className="hint" style={{ fontSize: 11 }}>per player / hr</div>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 6, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{clean(g.description)}</p>
          <div className="row" style={{ gap: 6, marginTop: 10 }}>
            <span className="pill"><Users size={12} /> 1–{BOOKING_MAX_PLAYERS}</span>
            {g.duration_prices?.length > 0
              ? <span className="pill mint">{fmtMinutes(g.duration_prices[0].minutes)} · {inr(g.duration_prices[0].price)}</span>
              : g.hour_rates?.length > 0 && <span className="pill mint">Off-peak rates</span>}
          </div>
          <CardActions kind="game" item={g} booker={booker} />
        </div>
      </Tilt>
    </Reveal>
  );
}

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const diff = Math.max(0, new Date(target).getTime() - now);
  return { d: Math.floor(diff / 864e5), h: Math.floor((diff / 36e5) % 24), m: Math.floor((diff / 6e4) % 60), s: Math.floor((diff / 1e3) % 60) };
}

/** Its own component, so a passing second redraws four numbers and not the whole card. */
function Countdown({ to }) {
  const cd = useCountdown(to);
  return (
    <div className="row" style={{ gap: 8 }} aria-label="Starts in">
      {[["d", "days"], ["h", "hrs"], ["m", "min"], ["s", "sec"]].map(([k, l]) => (
        <div key={k} className="cd-box"><b key={cd[k]}>{String(cd[k]).padStart(2, "0")}</b><span>{l}</span></div>
      ))}
    </div>
  );
}

/** Events get the special treatment: ticket shape, animated border, live countdown, seat meter. */
export function EventCard({ e, booker, big }) {
  const pct = e.capacity ? Math.round(((e.capacity - e.seats_left) / e.capacity) * 100) : 0;
  return (
    <Reveal as="article" className="event-card" style={{ gridColumn: big ? "1 / -1" : undefined }}>
      <div className="event-inner" style={{ display: "grid", gridTemplateColumns: big ? "minmax(0,1.15fr) minmax(0,1fr)" : "1fr", gap: 0 }}>
        <Link to={`/events/${e.id}`} style={{ position: "relative" }}>
          <ItemArt item={e} icon="trophy" ratio={big ? "16/11" : "16/9"} radius={0}>
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 40%, rgb(var(--scrim) / .85))" }} />
            <div style={{ position: "absolute", left: 16, bottom: 14, right: 16, color: "#fff" }} className="row between">
              <span className="pill" style={{ background: "rgba(255,255,255,.14)", color: "#fff", border: 0 }}><Trophy size={12} /> {e.prize || "Live event"}</span>
              <span className="pill" style={{ background: "var(--lime)", color: "var(--on-lime)", border: 0 }}>{e.seats_left > 0 ? `${plural(e.seats_left, "seat")} left` : "Sold out"}</span>
            </div>
          </ItemArt>
        </Link>
        <div style={{ padding: big ? 28 : 18, display: "flex", flexDirection: "column", position: "relative" }}>
          <div className="row" style={{ gap: 14, alignItems: "flex-start" }}>
            <div className="date-block">
              <span>{fmtDate(e.date, { month: "short" })}</span>
              <b>{new Date(e.date + "T00:00").getDate()}</b>
              <span>{fmtDate(e.date, { weekday: "short" })}</span>
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="eyebrow">Live event</div>
              <Link to={`/events/${e.id}`}><h3 style={{ fontSize: big ? 32 : 22, marginTop: 4 }}>{clean(e.title)}</h3></Link>
              {e.tagline && <p className="text-2" style={{ marginTop: 6 }}>{clean(e.tagline)}</p>}
            </div>
          </div>
          <div className="row wrap muted" style={{ gap: 14, margin: "16px 0 12px", fontSize: 13.5 }}>
            <span><Clock size={14} style={{ verticalAlign: -2 }} /> {fmtTime(e.start_time)} – {fmtTime(e.end_time)}</span>
            <span><CalendarDays size={14} style={{ verticalAlign: -2 }} /> {fmtDate(e.date, { weekday: "long", day: "numeric", month: "long" })}</span>
          </div>
          <Countdown to={`${e.date}T${e.start_time}`} />
          <div style={{ margin: "16px 0 4px" }}>
            <div className="row between hint" style={{ marginBottom: 6 }}><span>{pct}% booked</span><span>{inr(e.price)} / player</span></div>
            <div className="seat-meter"><i style={{ width: `${pct}%` }} /></div>
          </div>
          <CardActions kind="event" item={e} booker={booker} primary="Grab a seat" />
        </div>
      </div>
      <style>{`
        .event-card{position:relative;border-radius:var(--r-xl);padding:1.5px;background:linear-gradient(135deg,var(--ice),var(--mint) 45%,transparent 75%,var(--ice));box-shadow:var(--shadow)}
        .event-inner{border-radius:calc(var(--r-xl) - 1.5px);overflow:hidden;background:var(--surface);height:100%}
        .date-block{flex:0 0 auto;width:62px;border-radius:18px;background:var(--ice);color:var(--on-accent);text-align:center;padding:8px 0;display:flex;flex-direction:column;line-height:1.05;box-shadow:var(--glow)}
        .date-block b{font-family:var(--display);font-size:28px}.date-block span{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}
        .cd-box{flex:1;max-width:70px;text-align:center;padding:8px 4px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
        .cd-box b{display:block;font-family:var(--display);font-size:22px}.cd-box span{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
        @media (max-width:760px){.event-inner{grid-template-columns:1fr !important}}
      `}</style>
    </Reveal>
  );
}

export function ComboCard({ c, booker, i = 0 }) {
  const save = c.original_price ? Math.round((1 - c.price / c.original_price) * 100) : 0;
  return (
    <Reveal as="article" i={i % 4}>
      <Tilt className="card" style={{ padding: 20, height: "100%", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>
        <div aria-hidden="true" style={{ position: "absolute", right: -40, top: -40, width: 160, height: 160, borderRadius: "50%", background: "radial-gradient(circle, var(--mint-soft), transparent 70%)" }} />
        <div className="row between">
          <span className="avatar" style={{ borderRadius: 16, width: 46, height: 46 }}><Package size={22} /></span>
          {save > 0 && <span className="pill lime" style={{ fontSize: 13 }}>Save {save}%</span>}
        </div>
        <Link to={`/combos/${c.id}`}><h3 style={{ fontSize: 22, marginTop: 14 }}>{clean(c.title)}</h3></Link>
        <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>{clean(c.description)}</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0", display: "grid", gap: 6, fontSize: 14 }}>
          {[`${c.duration_hours} hours of play`, `Up to ${Math.min(c.max_players, BOOKING_MAX_PLAYERS)} players`, ...(c.perks || [])].map((p) => (
            <li key={p} className="row" style={{ gap: 8 }}><span style={{ width: 18, height: 18, borderRadius: 6, background: "var(--mint-soft)", color: "var(--mint)", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800 }}><Check size={12} strokeWidth={3} /></span>{p}</li>
          ))}
        </ul>
        <div className="row" style={{ gap: 10, marginTop: 16, alignItems: "baseline" }}>
          <span style={{ fontFamily: "var(--display)", fontSize: 32, fontWeight: 800 }}>{inr(c.price)}</span>
          {c.original_price && <s className="muted">{inr(c.original_price)}</s>}
        </div>
        <CardActions kind="combo" item={c} booker={booker} primary="Book this pack" />
      </Tilt>
    </Reveal>
  );
}

export function SpaceCard({ s, booker, i = 0 }) {
  return (
    <Reveal as="article" i={i % 4}>
      <div className="card" style={{ padding: 10, display: "grid", gridTemplateColumns: "minmax(0,1fr)", height: "100%" }}>
        <Link to={`/spaces/${s.id}`}>
          <ItemArt item={s} icon="clapperboard" ratio="16/9">
            <div style={{ position: "absolute", inset: 0, background: "radial-gradient(80% 60% at 50% 120%, color-mix(in srgb, var(--primary) 40%, transparent), transparent)" }} />
            <span className="pill glass" style={{ position: "absolute", top: 10, left: 10, color: "var(--text)" }}><Clapperboard size={12} /> Private space · your content</span>
          </ItemArt>
        </Link>
        <div style={{ padding: "12px 6px 4px", display: "flex", flexDirection: "column" }}>
          <div className="row between">
            <h3 className="row" style={{ fontSize: 20, gap: 8 }}>{clean(s.name)} <TheatreDisclaimer info /></h3>
            <div style={{ textAlign: "right" }}><b style={{ fontSize: 17 }}>{inr(s.hourly_rate)}</b><div className="hint" style={{ fontSize: 11 }}>per hour · whole room</div></div>
          </div>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 6 }}>{clean(s.description)}</p>
          <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
            <span className="pill"><Sofa size={12} /> {s.capacity} seats</span>
            {(s.amenities || []).slice(0, 4).map((a) => <span key={a} className="pill ice">{a}</span>)}
          </div>
          <CardActions kind="space" item={s} booker={booker} primary="Book the room" />
        </div>
      </div>
    </Reveal>
  );
}

/** The "we only rent the room" note. `info` tucks it behind an i button (cards, the home teaser); without it the full
 *  note shows inline (the theatre page itself, where people read the terms before booking). */
export function TheatreDisclaimer({ compact, info }) {
  if (info) return <Info className="warn" size={12} wide label="Please note: what the theatre booking includes"><b>Please note:</b> {THEATRE.disclaimer}</Info>;
  return (
    <p className="hint" role="note" style={{ marginTop: compact ? 10 : 14, padding: compact ? "8px 10px" : "12px 14px", borderRadius: 12, background: "var(--warn-soft)", color: "var(--text-2)", fontSize: compact ? 11.5 : 13 }}>
      <b style={{ color: "var(--warn)" }}>Please note:</b> {THEATRE.disclaimer}
    </p>
  );
}

/** A 24h-style bar showing when each happy hour runs, with a moving "now" marker. */
export function HappyHourTimeline({ items, open = 10, close = 23 }) {
  const span = (close <= open ? close + 24 : close) - open;
  const toPct = (t) => {
    const [h0, m] = t.split(":").map(Number);
    const h = h0 < open && close <= open ? h0 + 24 : h0; // after-midnight hours belong to the same night
    return Math.min(100, Math.max(0, ((h + m / 60 - open) / span) * 100));
  };
  const now = new Date();
  const nowPct = toPct(`${now.getHours()}:${now.getMinutes()}`);
  const box = useSeen("0px 0px -40px 0px");
  return (
    <div className="hh-line" ref={box}>
      <div style={{ position: "relative", height: 56, borderRadius: 18, background: "var(--surface-2)", border: "1px solid var(--line)", overflow: "hidden" }}>
        {items.map((h, i) => (
          <div key={h.id} className="hh-bar" title={`${h.title}: ${h.discount_percent}% off`}
            style={{ "--i": i, position: "absolute", top: 8 + (i % 2) * 20, height: 18, left: `${toPct(h.start_time)}%`, width: `${toPct(h.end_time) - toPct(h.start_time)}%`, borderRadius: 99, background: h.live_now ? "var(--mint)" : "var(--ice)", opacity: 0.9, display: "flex", alignItems: "center", paddingLeft: 8, fontSize: 11, fontWeight: 800, color: h.live_now ? "var(--on-secondary)" : "var(--on-accent)", whiteSpace: "nowrap", overflow: "hidden" }}>
            <b>-{h.discount_percent}%</b><span>{h.title}</span>
          </div>
        ))}
        {nowPct > 0 && nowPct < 100 && (
          <div style={{ position: "absolute", top: 0, bottom: 0, left: `${nowPct}%`, width: 2, background: "var(--danger)" }}>
            <span style={{ position: "absolute", top: -2, left: 4, fontSize: 10, fontWeight: 800, color: "var(--danger)" }}>NOW</span>
          </div>
        )}
      </div>
      <div className="row between hint" style={{ marginTop: 6, fontSize: 11.5 }}>
        {Array.from({ length: 5 }, (_, i) => open + Math.round((span / 4) * i)).map((h) => <span key={h}>{((h + 11) % 12) + 1}{h % 24 < 12 ? "am" : "pm"}</span>)}
      </div>
    </div>
  );
}

export function HappyHourCard({ h }) {
  return (
    <div className="card" style={{ padding: 18, position: "relative", overflow: "hidden", borderColor: h.live_now ? "var(--lime)" : undefined }}>
      <div className="row between">
        <div style={{ fontFamily: "var(--display)", fontSize: 40, fontWeight: 800 }} className="gradient-text">-{h.discount_percent}%</div>
        {h.live_now ? <span className="pill lime"><span className="dot live" /> Live now</span> : <span className="pill"><Clock size={12} /> {fmtTime(h.start_time)}–{fmtTime(h.end_time)}</span>}
      </div>
      <h4 style={{ fontSize: 18, marginTop: 6 }}>{h.title}</h4>
      <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{clean(h.description)}</p>
      <div className="row wrap" style={{ gap: 4, marginTop: 10 }}>
        {DAYS.map((d, i) => <span key={d} className={`pill ${!h.days.length || h.days.includes(i) ? "mint" : ""}`} style={{ padding: "3px 8px", fontSize: 11, opacity: !h.days.length || h.days.includes(i) ? 1 : 0.4 }}>{d}</span>)}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>{h.game_titles?.length ? `On ${h.game_titles.join(", ")}` : "On all games"} · applied automatically</p>
    </div>
  );
}

