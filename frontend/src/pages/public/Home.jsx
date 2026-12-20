import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Cake, CalendarDays, Clapperboard, Clock, Film, Gamepad2, MessageCircle, Package, Popcorn, Radio, Sparkles, Star, Trophy, Tv, Users, UtensilsCrossed, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ComboCard, EventCard, GameCard, HappyHourCard, HappyHourTimeline, SpaceCard, TheatreDisclaimer, useBooker } from "../../components/Cards";
import { OpenPill } from "../../components/OpenStatus";
import SiteStats from "../../components/SiteStats";
import { HeroCarousel, MenuBoard } from "../../components/Showcase";
import { iconFor } from "../../components/icons";
import { Burger, MobileMenu } from "../../components/Layout";
import { NewYearStrip } from "../../components/NewYear";
import { ItemArt, Logo, LucideIcon, Reveal, SectionHead, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { BOOKING_MAX_PLAYERS, CONTACT, HOURS, MEMBER_PERKS, THEATRE, whatsappLink } from "../../lib/constants";
import { useAuth, useSite } from "../../lib/context";
import { clean, fmtDate, fmtTime, inr, openHours, openStatus } from "../../lib/format";
import { businessLd, pageMeta, useSeo, websiteLd } from "../../lib/seo";
import { VisitInfo } from "../../components/VisitInfo";

const WORDS = ["PS5 nights", "VR adventures", "racing sims", "board game battles", "match nights", "eSports clashes"];
const COMBO_TEXT = "Hi DQD Gaming Hub! I'd like to know more about your combo packs.";

function useIsMobile(query = "(max-width: 720px)") {
  const [m, setM] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const f = (e) => setM(e.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [query]);
  return m;
}

function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % WORDS.length), 2400); return () => clearInterval(t); }, []);
  // Old and new word share one grid cell and cross over, so the line never empties or jumps.
  return (
    <span className="rot-stack" aria-live="off">
      <AnimatePresence initial={false}>
        <motion.span key={WORDS[i]} className="gradient-text rot-word"
          initial={{ y: "55%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-55%", opacity: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
          {WORDS[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

const useHomeData = () => {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get("/home").then((r) => setData(r.data)).catch(() => setData({ games: [], events: [], combos: [], happy_hours: [], spaces: [], categories: [], site: {} }));
  }, []);
  return data;
};

/* ═════════════════════════════ shared home blocks ═════════════════════════════ */

/** Category "stories": round, tappable bubbles that jump straight into a filtered game list. */
function StoryBubbles({ cats }) {
  if (!cats?.length) return null;
  return (
    <div className="stories" role="list" aria-label="Game categories">
      {cats.map((c, i) => (
        <motion.div key={c.id} role="listitem" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.35 + i * 0.04, type: "spring", bounce: 0.4 }}>
          <Link to={`/games?category=${c.slug}`} className="story">
            <span className="story-ring"><span className="story-ico"><LucideIcon name={c.icon} size={22} /></span></span>
            <span className="story-name">{c.name.replace(/ \(.*\)/, "")}</span>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

const until = (date, time) => {
  const t = new Date(`${date}T${time || "00:00"}`);
  const d = Math.round((t - new Date()) / 86400000);
  return d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days`;
};

/** "Tonight at DQD" status board: live open status, happy hour and the next event at a glance. */
function TonightBoard({ site, liveHH, nextEvent, nextHH }) {
  const st = openStatus(site);
  return (
    <div className="tonight">
      <div className="tonight-head"><span className="eyebrow">Tonight at DQD</span><Clock size={14} /></div>
      <div className="tonight-grid">
        <div className={`tn-cell ${st.state}`}><span className="tn-label">Status</span><b>{st.short}</b><small>{st.detail}</small></div>
        <Link to="/happy-hours" className={`tn-cell ${liveHH ? "hot" : ""}`}><span className="tn-label">Happy hour</span>
          <b>{liveHH ? `−${liveHH.discount_percent}% live` : nextHH ? `−${nextHH.discount_percent}%` : "—"}</b>
          <small>{liveHH ? liveHH.title : nextHH ? `from ${fmtTime(nextHH.start_time)}` : "Check offers"}</small></Link>
        <Link to={nextEvent ? `/events/${nextEvent.id}` : "/events"} className="tn-cell"><span className="tn-label">Next event</span>
          <b>{nextEvent ? until(nextEvent.date, nextEvent.start_time) : "Soon"}</b>
          <small>{nextEvent ? clean(nextEvent.title) : "Tournaments & nights"}</small></Link>
      </div>
    </div>
  );
}

/** Bento grid of quick actions (one hero tile + four small ones). */
function Bento({ onBook, member, liveHH, eventsCount }) {
  const small = [
    { to: "/events", icon: Trophy, label: "Events", sub: `${eventsCount || 0} coming up` },
    { to: "/#theatre", icon: Clapperboard, label: "Theatre", sub: "Rent the room" },
    { to: "/happy-hours", icon: Sparkles, label: "Offers", sub: liveHH ? `−${liveHH.discount_percent}% live` : "Happy hours" },
    { to: "/menu", icon: UtensilsCrossed, label: "Food", sub: "Snacks & shakes" },
  ];
  return (
    <div className="bento">
      <motion.button type="button" className="bento-hero" onClick={onBook} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} whileTap={{ scale: 0.98 }}>
        <span className="bento-kicker">{member ? "Your next session" : "No sign-in needed"}</span>
        <b>Book a<br />session</b>
        <span className="bento-go">Pick game &amp; time <ArrowRight size={16} /></span>
        <Gamepad2 className="bento-art" size={120} strokeWidth={1.2} aria-hidden="true" />
      </motion.button>
      {small.map(({ to, icon: I, label, sub }, i) => (
        <motion.div key={to} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.36 + i * 0.05 }} whileTap={{ scale: 0.96 }}>
          <Link to={to} className="bento-tile"><span className="m-tile-ico"><I size={19} /></span><b>{label}</b><small>{sub}</small></Link>
        </motion.div>
      ))}
    </div>
  );
}

function MobileFood({ m }) {
  return (
    <div className="m-food card" role="listitem">
      <ItemArt item={m} kind="food" ratio="1/1" radius={14}>{m.popular && <span className="pill" style={{ position: "absolute", top: 6, left: 6, background: "var(--lime)", color: "var(--on-lime)", border: 0, padding: "2px 8px", fontSize: 11 }}>Popular</span>}</ItemArt>
      <div style={{ padding: "8px 2px 2px" }}>
        <b className="m-food-name">{clean(m.name)}</b>
        <span className="menu-price"><b>{inr(m.price)}</b>{m.original_price && Number(m.original_price) > Number(m.price) && <s>{inr(m.original_price)}</s>}</span>
      </div>
    </div>
  );
}

/** Compact "what players say" strip: Google rating (when connected) or on-site reviews. */
function ReviewsTeaser({ compact }) {
  const [r, setR] = useState(null);
  useEffect(() => { api.get("/reviews", { silent: true }).then((x) => setR(x.data)).catch(() => {}); }, []);
  const g = r?.google;
  const rating = g?.rating ?? r?.site?.average;
  const count = g?.total ?? r?.site?.count;
  const quote = g?.reviews?.find((x) => x.rating >= 4 && x.text) || r?.site?.reviews?.find((x) => (x.rating || 5) >= 4);
  return (
    <Link to="/reviews" className={`card reviews-teaser ${compact ? "compact" : ""}`}>
      <div className="rt-score">
        <b>{rating ? Number(rating).toFixed(1) : "★"}</b>
        <span className="rt-stars" aria-hidden="true">{[1, 2, 3, 4, 5].map((k) => <Star key={k} size={14} fill={rating && k <= Math.round(rating) ? "currentColor" : "none"} />)}</span>
        <small>{count ? `${count} review${count > 1 ? "s" : ""}${g ? " on Google" : ""}` : "Reviews"}</small>
      </div>
      <div className="rt-body">
        <span className="eyebrow">What players say</span>
        <p>{quote ? `“${(quote.text).slice(0, compact ? 110 : 180)}${quote.text.length > (compact ? 110 : 180) ? "…" : ""}”` : "Played with us? Tell everyone how it went — it really helps a small local lounge."}</p>
        <span className="rt-go">{quote ? `— ${quote.author || quote.name}` : "Write a review"} <ArrowRight size={14} /></span>
      </div>
    </Link>
  );
}

/* ═════════════════════════════ private theatre (rent-only) ═════════════════════════════ */
const THEATRE_USES = [
  [Film, "Movie nights"], [Tv, "Live cricket & football"], [Popcorn, "Series marathons"], [Cake, "Birthday screenings"], [Gamepad2, "Big-screen gaming"],
];

const MARQUEE = ["Movie night", "Match night", "Series marathon", "Birthday screening", "Big-screen gaming"];

// The curtains start drawn and part as the card scrolls into view; then the seats "fill up" row by row.
const curtainOpen = { hidden: { scaleX: 3.4 }, show: { scaleX: 1, transition: { delay: 0.3, duration: 1.3, ease: [0.65, 0, 0.35, 1] } } };
const seatsIn = { hidden: {}, show: { transition: { delayChildren: 0.9, staggerChildren: 0.06 } } };
const seatPop = { hidden: { opacity: 0, y: 10, scale: 0.85 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } } };

/** Seat rows for the room (front row first), split by a centre aisle. */
function seatRows(capacity) {
  const cap = Math.max(2, Math.min(capacity || 6, 16));
  const rows = cap <= 5 ? 1 : cap <= 10 ? 2 : 3;
  const per = Math.ceil(cap / rows);
  const out = [];
  for (let left = cap; left > 0; left -= per) out.push(Math.min(per, left));
  return out;
}

/** "NOW SHOWING" sign with chasing bulbs — the feature line cycles through what people book the room for. */
function Marquee() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % MARQUEE.length), 2600);
    return () => clearInterval(t);
  }, [reduce]);
  const bulbs = (k) => <span className="th-bulbs" key={k}>{Array.from({ length: 14 }, (_, j) => <i key={j} />)}</span>;
  return (
    <div className="th-marquee" aria-hidden="true">
      {bulbs("t")}
      <small>Now showing</small>
      <div className="th-feature">
        <AnimatePresence mode="wait" initial={false}>
          <motion.b key={MARQUEE[i]} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.3 }}>{MARQUEE[i]}</motion.b>
        </AnimatePresence>
      </div>
      <small className="th-sub">your pick · your crew</small>
      {bulbs("b")}
    </div>
  );
}

/** The auditorium: marquee, the screen between velvet curtains, and the room's recliners lit by the screen. */
function TheatreStage({ s }) {
  const rows = seatRows(s.capacity);
  return (
    <div className="theatre-stage">
      <Marquee />
      <div className="th-screen">
        <span className="th-valance" aria-hidden="true" />
        <div className="th-frame">
          <ItemArt item={s} icon="clapperboard" ratio="16/9" radius={10}>
            <div className="theatre-glow" aria-hidden="true" />
            <span className="pill glass theatre-tag"><Clapperboard size={12} /> Rent the whole room</span>
          </ItemArt>
        </div>
        <motion.i className="th-curtain l" variants={curtainOpen} aria-hidden="true" />
        <motion.i className="th-curtain r" variants={curtainOpen} aria-hidden="true" />
      </div>
      <motion.div className="th-rows" variants={seatsIn} aria-hidden="true">
        {rows.map((k, r) => {
          const half = Math.ceil(k / 2);
          const seat = (j) => {
            const off = j - (k - 1) / 2; // distance from the middle: edge seats curve up towards the screen
            return (
              <span key={j} className="th-slot" style={{ transform: `translateY(${-off * off * 1.6}px) rotate(${-off * 4}deg)` }}>
                <motion.span className="th-seat" variants={seatPop} />
              </span>
            );
          };
          return (
            <div key={r} className="th-row" style={{ "--row": 0.84 + (rows.length > 1 ? (r / (rows.length - 1)) * 0.16 : 0.16) }}>
              {Array.from({ length: half }, (_, j) => seat(j))}
              <span className="th-aisle"><i /></span>
              {Array.from({ length: k - half }, (_, j) => seat(half + j))}
            </div>
          );
        })}
      </motion.div>
    </div>
  );
}

/** The private mini theatre is rented whole to one group — we don't run shows; guests watch whatever they like. */
function TheatreSection({ spaces, booker, compact }) {
  const [pick, setPick] = useState(0);
  if (!spaces?.length) return null;
  const s = spaces[Math.min(pick, spaces.length - 1)];
  const extras = (s.amenities || []).length ? s.amenities.slice(0, 5) : ["Big screen", "Surround sound", "Comfy recliners"];
  return (
    <section id="theatre" className={`theatre ${compact ? "compact" : "container home-sec"}`} aria-labelledby="theatre-title">
      <Reveal className="theatre-card">
        <TheatreStage s={s} />
        <div className="theatre-copy">
          <div className="eyebrow">Private mini theatre</div>
          <h2 id="theatre-title" className="theatre-title">Your screen.<br /><span className="gradient-text">Your show.</span></h2>
          <p className="text-2">The whole room is yours — big screen, surround sound and comfy seats for your group. We don't host screenings; you bring the plan (and your own streaming login) and press play.</p>
          {spaces.length > 1 && (
            <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
              {spaces.map((x, i) => <button key={x.id} className={`pill ${i === pick ? "ice" : ""}`} style={{ cursor: "pointer" }} onClick={() => setPick(i)}>{clean(x.name)}</button>)}
            </div>
          )}
          <div className="theatre-uses">{THEATRE_USES.map(([I, t]) => <span key={t}><I size={14} /> {t}</span>)}</div>
          {/* the price as a cinema ticket: room + rate on the left, a tear-off stub with the seat count */}
          <div className="th-ticket">
            <div className="tk-main">
              <div className="tk-top"><span>Private screening</span><span>{clean(s.name)}</span></div>
              <div className="tk-price"><b>{inr(s.hourly_rate)}</b><span>per hour<br />whole room</span></div>
              <div className="tk-fine">{extras.join(" · ")}</div>
            </div>
            <div className="tk-stub">
              <small>Admit</small>
              <b>{s.capacity}</b>
              <small>guests</small>
              <span className="tk-code" aria-hidden="true" />
            </div>
          </div>
          <div className="theatre-cta">
            <button className="btn whatsapp lg" onClick={() => booker.whatsapp("space", s)}><MessageCircle size={18} /> Book the theatre on WhatsApp</button>
            <span className="hint th-hint">Tell us the date, time and group size — we confirm in the chat. <TheatreDisclaimer info /></span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ═════════════════════════════ DESKTOP / TABLET ═════════════════════════════ */

const heroLine = { hidden: { y: "105%" }, show: (i) => ({ y: 0, transition: { duration: 0.8, delay: 0.08 + i * 0.09, ease: [0.22, 1, 0.36, 1] } }) };
const heroFade = { hidden: { opacity: 0, y: 14 }, show: (i) => ({ opacity: 1, y: 0, transition: { duration: 0.6, delay: 0.35 + i * 0.08, ease: [0.22, 1, 0.36, 1] } }) };

function Hero({ data, onGuestBook }) {
  const { user } = useAuth();
  const site = useSite()?.site || data?.site;
  const liveHH = data?.happy_hours?.find((h) => h.live_now);
  const meta = [
    data?.games?.length ? [data.games.length, "Gaming setups"] : null,
    data?.events?.length ? [data.events.length, data.events.length === 1 ? "Upcoming event" : "Upcoming events"] : null,
    [openHours(data?.site, HOURS), "Open daily"],
  ].filter(Boolean);
  return (
    <section className="home-hero topo topo-hero" aria-labelledby="hero-title">
      <motion.div className="container home-hero-inner" initial="hidden" animate="show">
        <NewYearStrip className="ny-strip-hero" />
        <motion.div className="hero-kicker" variants={heroFade} custom={-2}>
          <OpenPill site={site} />
          {liveHH && <span className="pill ice"><Sparkles size={12} /> {liveHH.discount_percent}% off right now</span>}
        </motion.div>
        <h1 id="hero-title" className="hero-title">
          <span className="eyebrow hero-place">Gaming lounge · Kadavanthra, Kochi</span>
          <span className="line"><motion.span variants={heroLine} custom={0}>Your crew.</motion.span></span>
          <span className="line"><motion.span variants={heroLine} custom={1}>Your screen.</motion.span></span>
          <span className="line accent"><motion.span variants={heroLine} custom={2}><RotatingWord /></motion.span></span>
        </h1>
        <motion.p className="lede hero-sub" variants={heroFade} custom={0}>Kochi's friendliest gaming lounge — pick a game, choose your time, bring your people. Food &amp; drinks served to your seat.</motion.p>
        <motion.div className="hero-cta" variants={heroFade} custom={1}>
          {user?.role === "user" ? (
            <Link to="/dashboard/book" className="btn primary lg">Book a session <ArrowRight size={18} className="arrow" /></Link>
          ) : (
            <button className="btn primary lg" onClick={onGuestBook}>Book without sign in <ArrowRight size={18} className="arrow" /></button>
          )}
          <Link to="/live" className="btn lg live-btn"><span className="live-dot" aria-hidden="true" /> View live café</Link>
          {!user && <Link to="/signup" className="btn lg outline hide-md">Join free · earn points</Link>}
        </motion.div>
        <motion.div className="hero-meta" variants={heroFade} custom={2}>
          {meta.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
        </motion.div>
        <div className="hero-scroll" aria-hidden="true"><i /> Scroll</div>
      </motion.div>
    </section>
  );
}

function Featured({ data, onWhatsApp, onBook }) {
  return (
    <section className="container featured" aria-label="Featured">
      <SectionHead eyebrow="Featured" title="Now showing" />
      {data ? <HeroCarousel events={data.events || []} games={data.games || []} onWhatsApp={onWhatsApp} onBook={onBook} /> : <Skeleton h={460} r={26} />}
    </section>
  );
}

function CategoryMarquee({ categories }) {
  if (!categories?.length) return null;
  const row = [...categories, ...categories];
  return (
    <div className="marquee" aria-label="Game categories">
      <motion.div className="row" style={{ gap: 12, width: "max-content" }} animate={{ x: ["0%", "-50%"] }} transition={{ duration: 45, repeat: Infinity, ease: "linear" }}>
        {row.map((c, i) => (
          <Link key={i} to={`/games?category=${c.slug}`} className="pill" style={{ padding: "10px 16px", fontSize: 14, background: "var(--surface)" }} tabIndex={i >= categories.length ? -1 : 0}>
            <LucideIcon name={c.icon} size={16} style={{ color: "var(--primary)" }} /> {c.name}
          </Link>
        ))}
      </motion.div>
    </div>
  );
}

export function MemberCTA({ compact }) {
  const { user } = useAuth();
  if (user) return null;
  return (
    <Reveal>
      <div className="card member-cta" style={{ padding: compact ? 20 : "clamp(24px, 5vw, 56px)" }}>
        <div aria-hidden="true" className="member-orb" />
        <div className="member-grid">
          <div>
            <div className="eyebrow">Members play better</div>
            <h2 style={{ fontSize: compact ? 26 : "clamp(28px, 4.5vw, 46px)", marginTop: 10 }}>Sign in before you book.<br /><span className="gradient-text">Unlock rewards.</span></h2>
            <p className="text-2" style={{ marginTop: 12, maxWidth: 460 }}>It takes 30 seconds. Earn loyalty points on every session, get e-tickets by email and the best offers first.</p>
            <div className="row wrap" style={{ gap: 10, marginTop: 20 }}>
              <Link to="/signup" className="btn primary lg">Create free account <ArrowRight size={18} /></Link>
              <Link to="/login" className="btn lg">I have an account</Link>
            </div>
          </div>
          <div className="perk-grid">
            {MEMBER_PERKS.map((p, i) => {
              const I = iconFor(p.icon, Sparkles);
              return (
                <Reveal key={p.title} i={i} className="card" style={{ padding: 16, background: "var(--surface-2)" }}>
                  <span className="avatar" style={{ borderRadius: 14 }}><I size={18} /></span>
                  <h4 style={{ fontSize: 16, marginTop: 10 }}>{p.title}</h4>
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{p.text}</p>
                </Reveal>
              );
            })}
          </div>
        </div>
      </div>
    </Reveal>
  );
}

function DesktopHome({ data, booker }) {
  const [cat, setCat] = useState("all");
  const games = (data?.games || []).filter((g) => cat === "all" || g.category === cat);
  const usedCats = (data?.categories || []).filter((c) => c.games_count > 0);
  const firstGame = data?.games?.[0];
  const hasEvents = data?.events?.length > 0;
  return (
    <>
      <Hero data={data} onGuestBook={() => (firstGame ? booker.open("game", firstGame, { guest: true }) : document.getElementById("games")?.scrollIntoView({ behavior: "smooth" }))} />
      <Featured data={data} onWhatsApp={booker.whatsapp} onBook={(k, it) => booker.open(k, it, { guest: true })} />
      <div className="container" style={{ marginTop: 28 }}><SiteStats /></div>

      {/* 1 — Events take priority when there are any */}
      {hasEvents && (
        <section className="container home-sec" id="events">
          <SectionHead eyebrow="Happening soon" title={<>Events & <span className="gradient-text">tournaments</span></>} sub="Limited seats. Big screens. Bragging rights."
            action={<Link to="/events" className="btn sm">All events <ArrowRight size={14} /></Link>} />
          <div className="event-grid">{data.events.slice(0, 3).map((e, i) => <EventCard key={e.id} e={e} booker={booker} big={i === 0} />)}</div>
        </section>
      )}

      {/* 2 — Games with details */}
      <section className="container home-sec" id="games">
        <SectionHead eyebrow="Play" title="Pick your game" sub="Every setup is cleaned, charged and ready. Prices are per player, per hour."
          action={<Link to="/games" className="btn sm">See all <ArrowRight size={14} /></Link>} />
        {usedCats.length > 1 && (
          <div className="chips" style={{ marginBottom: 14 }}>
            <button className={`pill ${cat === "all" ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat("all")}>All</button>
            {usedCats.map((c) => <button key={c.id} className={`pill ${cat === c.id ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat(c.id)}><LucideIcon name={c.icon} size={14} /> {c.name}</button>)}
          </div>
        )}
        {!data ? <div className="card-grid">{[1, 2, 3, 4].map((i) => <Skeleton key={i} h={340} r={26} />)}</div>
          : games.length ? <motion.div layout className="card-grid">{games.slice(0, 8).map((g, i) => <GameCard key={g.id} g={g} booker={booker} i={i} />)}</motion.div>
          : <p className="muted">Games are being set up — check back very soon!</p>}
      </section>

      <CategoryMarquee categories={data?.categories} />

      {/* 3 — Happy hours */}
      {data?.happy_hours?.length > 0 && (
        <section className="container home-sec" id="happy-hours">
          <SectionHead eyebrow="Save more" title={<>Happy <span className="gradient-text">hours</span></>} sub="Discounts apply automatically when you book inside these windows." />
          <Reveal className="card" style={{ padding: 20, marginBottom: 18 }}>
            <HappyHourTimeline items={data.happy_hours} open={data.site.open_hour} close={data.site.close_hour} />
          </Reveal>
          <div className="card-grid">{data.happy_hours.map((h, i) => <Reveal key={h.id} i={i}><HappyHourCard h={h} /></Reveal>)}</div>
        </section>
      )}

      {/* 4 — Combo packs + WhatsApp */}
      {data?.combos?.length > 0 && (
        <section className="container home-sec" id="combos">
          <SectionHead eyebrow="Bundles" title={<>Combo <span className="gradient-text">packs</span></>} sub="More play, more snacks, less spend — for squads, dates and birthdays."
            action={<a className="btn whatsapp sm" target="_blank" rel="noopener noreferrer" href={whatsappLink(COMBO_TEXT, data.site.whatsapp)}><MessageCircle size={14} /> Ask on WhatsApp</a>} />
          <div className="card-grid">{data.combos.map((c, i) => <ComboCard key={c.id} c={c} booker={booker} i={i} />)}</div>
        </section>
      )}

      {/* 5 — Food & drinks (menu only — order at the counter or on WhatsApp) */}
      {data?.menu?.length > 0 && (
        <section className="container home-sec" id="food">
          <SectionHead eyebrow="Food & drinks" title={<>Fuel up while <span className="gradient-text">you play</span></>} sub="Burgers, loaded fries, mojitos and shakes — served to your seat. Order at the counter or on WhatsApp."
            action={<Link to="/menu" className="btn sm">Full menu <ArrowRight size={14} /></Link>} />
          <MenuBoard items={data.menu} whatsapp={data.site?.whatsapp} limit={8} />
        </section>
      )}

      {/* 6 — Private mini theatre (rent the whole room) */}
      <TheatreSection spaces={data?.spaces} booker={booker} />

      <section className="container home-sec"><ReviewsTeaser /></section>

      <section className="container home-sec"><VisitInfo /></section>

      {/* 7 — Motivate sign-up */}
      <section className="container home-sec"><MemberCTA /></section>

      <section className="container home-sec">
        <Reveal>
          <Link to="/arcade" className="card row wrap between" style={{ padding: 24, borderRadius: 30, gap: 16 }}>
            <div className="row" style={{ gap: 16 }}>
              <span className="avatar" style={{ width: 56, height: 56, borderRadius: 18 }}><Gamepad2 size={26} /></span>
              <div><h3 style={{ fontSize: 22 }}>Bored on the way here?</h3><p className="muted">Play our free browser arcade — no sign-in, no downloads.</p></div>
            </div>
            <span className="btn primary">Open arcade <ArrowRight size={16} className="arrow" /></span>
          </Link>
        </Reveal>
      </section>
    </>
  );
}

/* ═════════════════════════════ MOBILE (app-style) ═════════════════════════════ */

function Rail({ children, label }) {
  return <div className="rail" role="list" aria-label={label}>{children}</div>;
}

function MobileSection({ title, action, children }) {
  return (
    <section className="m-sec">
      <div className="row between" style={{ padding: "0 16px", marginBottom: 10 }}>
        <h2 style={{ fontSize: 20 }}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function MobileEvent({ e, booker }) {
  return (
    <motion.div whileTap={{ scale: 0.98 }} className="m-event" role="listitem">
      <Link to={`/events/${e.id}`}>
        <ItemArt item={e} icon="trophy" ratio="16/9" radius={20}>
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,transparent 35%,rgb(var(--scrim) / .85))" }} />
          <div className="m-date"><b>{new Date(e.date + "T00:00").getDate()}</b><span>{fmtDate(e.date, { month: "short" })}</span></div>
          <div style={{ position: "absolute", left: 14, right: 14, bottom: 12, color: "#fff" }}>
            <div style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 19, lineHeight: 1.15 }}>{clean(e.title)}</div>
            <div style={{ fontSize: 12.5, opacity: 0.85, marginTop: 4 }}><Clock size={12} style={{ verticalAlign: -2 }} /> {fmtTime(e.start_time)} · {inr(e.price)}/player · {e.seats_left} seats left</div>
          </div>
        </ItemArt>
      </Link>
      <button className="btn primary sm block" style={{ marginTop: 10 }} onClick={() => booker.open("event", e, { guest: true })}><Trophy size={14} /> Grab a seat</button>
    </motion.div>
  );
}

function MobileGame({ g, booker, member }) {
  return (
    <motion.div whileTap={{ scale: 0.98 }} className="m-game card" role="listitem">
      <Link to={`/games/${g.id}`}><ItemArt item={g} ratio="4/3" radius={16}>{g.featured && <span className="pill" style={{ position: "absolute", top: 8, right: 8, background: "var(--lime)", color: "var(--on-lime)", border: 0 }}><Zap size={11} /> Hot</span>}</ItemArt></Link>
      <div style={{ padding: "10px 4px 2px" }}>
        <b style={{ fontSize: 15, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{clean(g.title)}</b>
        <div className="row between" style={{ marginTop: 2 }}>
          <span className="hint"><Users size={11} style={{ verticalAlign: -1 }} /> 1–{BOOKING_MAX_PLAYERS}</span>
          <b style={{ fontSize: 14 }}>{inr(g.default_rate)}<span className="hint">/hr</span></b>
        </div>
      </div>
      <button className="btn primary sm block" style={{ marginTop: 8 }} onClick={() => booker.open("game", g, { guest: !member })}>{member ? "Book" : "Book now"}</button>
    </motion.div>
  );
}

function MobileHome({ data, booker }) {
  const { user } = useAuth();
  const member = user?.role === "user";
  const [cat, setCat] = useState("all");
  const games = (data?.games || []).filter((g) => cat === "all" || g.category === cat);
  const usedCats = (data?.categories || []).filter((c) => c.games_count > 0);
  const liveHH = data?.happy_hours?.find((h) => h.live_now);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const wa = data?.site?.whatsapp || CONTACT.whatsapp;
  const [menu, setMenu] = useState(false);
  const site = useSite()?.site || data?.site;
  const nextEvent = data?.events?.[0];
  const nextHH = data?.happy_hours?.find((h) => !h.live_now);
  const quickBook = () => data?.games?.[0] && booker.open("game", data.games[0], { guest: !member });
  return (
    <div className="m-home">
      <header className="m-top">
        <Logo size={30} />
        {/* theme and profile live inside the menu */}
        <Burger open={menu} onClick={() => setMenu((o) => !o)} />
      </header>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />

      <section className="m-hero topo topo-hero" aria-labelledby="m-hero-title">
        <motion.div initial="hidden" animate="show">
          <NewYearStrip className="ny-strip-m" />
          <motion.div className="hint" variants={heroFade} custom={-4}>{greet}{user ? `, ${user.first_name || "player"}` : ""}</motion.div>
          <h1 id="m-hero-title">
            <span className="eyebrow hero-place">Gaming lounge · Kadavanthra, Kochi</span>
            <span className="hero-title-line" style={{ display: "block", overflow: "hidden" }}><motion.span style={{ display: "inline-block" }} variants={heroLine} custom={0}>Ready to</motion.span></span>
            <span className="rotating" style={{ overflow: "hidden" }}><motion.span style={{ display: "inline-block" }} variants={heroLine} custom={1}><RotatingWord />?</motion.span></span>
          </h1>
          <motion.p variants={heroFade} custom={-3}>Kochi's friendliest gaming lounge — pick a game, choose your time, bring your people.</motion.p>
          <motion.div className="row wrap" style={{ gap: 6, marginTop: 14 }} variants={heroFade} custom={-2}>
            <OpenPill site={site} />
            {liveHH && <span className="pill ice"><Sparkles size={12} /> {liveHH.title} −{liveHH.discount_percent}%</span>}
          </motion.div>
          <motion.div className="m-hero-cta" variants={heroFade} custom={-1}>
            <button type="button" className="btn primary" onClick={quickBook}>{member ? "Book a session" : "Book now"} <ArrowRight size={17} className="arrow" /></button>
            {user ? <Link to="/games" className="btn outline">All games</Link> : <Link to="/login" className="btn outline">Sign in</Link>}
          </motion.div>
          <motion.div variants={heroFade} custom={0}>
            <Link to="/live" className="m-live-strip">
              <span className="live-dot" aria-hidden="true" />
              <span><b>Track live status</b><small>See which PS5s, the pool table and theatre are free right now</small></span>
              <ArrowRight size={18} />
            </Link>
          </motion.div>
        </motion.div>
      </section>

      <StoryBubbles cats={usedCats} />
      <div style={{ padding: "14px 16px 0" }}><TonightBoard site={site} liveHH={liveHH} nextEvent={nextEvent} nextHH={nextHH} /></div>
      <div style={{ padding: "12px 16px 0" }}><SiteStats compact /></div>
      <Bento onBook={quickBook} member={member} liveHH={liveHH} eventsCount={data?.events?.length} />
      {data ? <div style={{ padding: "16px 16px 0" }}><HeroCarousel compact events={data.events || []} games={data.games || []} onWhatsApp={booker.whatsapp} onBook={(k, it) => booker.open(k, it, { guest: !member })} /></div> : null}

      {data?.events?.length > 0 && (
        <MobileSection title="Happening soon" action={<Link to="/events" className="see-all">See all</Link>}>
          <Rail label="Events">{data.events.map((e) => <MobileEvent key={e.id} e={e} booker={booker} />)}</Rail>
        </MobileSection>
      )}

      <MobileSection title="Pick your game" action={<Link to="/games" className="see-all">See all</Link>}>
        {usedCats.length > 1 && (
          <div className="chips" style={{ padding: "0 16px 8px" }}>
            <button className={`pill ${cat === "all" ? "ice" : ""}`} onClick={() => setCat("all")}>All</button>
            {usedCats.map((c) => <button key={c.id} className={`pill ${cat === c.id ? "ice" : ""}`} onClick={() => setCat(c.id)}><LucideIcon name={c.icon} size={13} /> {c.name}</button>)}
          </div>
        )}
        {!data ? <div style={{ padding: "0 16px" }}><Skeleton h={220} /></div> : <Rail label="Games">{games.map((g) => <MobileGame key={g.id} g={g} booker={booker} member={member} />)}</Rail>}
      </MobileSection>

      {data?.menu?.length > 0 && (
        <MobileSection title="Food & drinks" action={<Link to="/menu" className="see-all">Menu</Link>}>
          <Rail label="Food and drinks">{[...data.menu].sort((x, y) => y.popular - x.popular).slice(0, 10).map((m) => <MobileFood key={m.id} m={m} />)}</Rail>
          <div style={{ padding: "4px 16px 0" }}><a className="btn whatsapp block" href={whatsappLink("Hi DQD! I'd like to order food to my screen.", wa)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Order food on WhatsApp</a></div>
        </MobileSection>
      )}

      {data?.happy_hours?.length > 0 && (
        <MobileSection title="Happy hours">
          <Rail label="Happy hours">{data.happy_hours.map((h) => <div key={h.id} className="m-hh" role="listitem"><HappyHourCard h={h} /></div>)}</Rail>
        </MobileSection>
      )}

      {data?.combos?.length > 0 && (
        <MobileSection title="Combo packs" action={<a className="btn whatsapp sm" href={whatsappLink(COMBO_TEXT, wa)} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} /> Ask</a>}>
          <Rail label="Combo packs">
            {data.combos.map((c) => (
              <div key={c.id} className="m-combo card" role="listitem">
                <div className="row between"><span className="avatar" style={{ borderRadius: 14, width: 40, height: 40 }}><Package size={18} /></span>{c.original_price && <span className="pill lime">Save {Math.round((1 - c.price / c.original_price) * 100)}%</span>}</div>
                <b style={{ fontSize: 17, display: "block", marginTop: 10 }}>{clean(c.title)}</b>
                <div className="hint">{c.duration_hours}h · up to {c.max_players} players</div>
                <div className="row" style={{ alignItems: "baseline", gap: 8, marginTop: 8 }}><span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 24 }}>{inr(c.price)}</span>{c.original_price && <s className="hint">{inr(c.original_price)}</s>}</div>
                <button className="btn primary sm block" style={{ marginTop: 10 }} onClick={() => booker.open("combo", c, { guest: !member })}>Book this pack</button>
              </div>
            ))}
          </Rail>
        </MobileSection>
      )}

      <section className="m-sec" style={{ padding: "0 16px" }}><TheatreSection spaces={data?.spaces} booker={booker} compact /></section>

      <section className="m-sec" style={{ padding: "0 16px" }}><ReviewsTeaser compact /></section>
      <section className="m-sec" style={{ padding: "0 16px" }}><VisitInfo compact /></section>
      <section className="m-sec" style={{ padding: "0 16px" }}><MemberCTA compact /></section>

      <section className="m-sec" style={{ padding: "0 16px" }}>
        <Link to="/arcade" className="card row between" style={{ padding: 16 }}>
          <div className="row"><span className="avatar" style={{ borderRadius: 14 }}><Gamepad2 size={20} /></span><div><b>Free arcade</b><div className="hint">13 mini games, no sign-in</div></div></div>
          <ArrowRight size={18} />
        </Link>
      </section>
      <p className="hint" style={{ textAlign: "center", padding: "6px 16px 0" }}><CalendarDays size={12} style={{ verticalAlign: -1 }} /> Book up to {data?.site?.max_days_ahead || 30} days ahead</p>
    </div>
  );
}

/* ═════════════════════════════ PAGE ═════════════════════════════ */
export default function Home() {
  const data = useHomeData();
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash || !data) return;
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
    return () => clearTimeout(t);
  }, [hash, data]);
  const booker = useBooker();
  const mobile = useIsMobile();
  useSeo({ ...pageMeta("/", data?.site), jsonLd: [businessLd(data?.site), websiteLd()] });
  useEffect(() => {
    document.documentElement.classList.toggle("m-home-on", mobile);
    // The hero draws its own line composition, so the fixed page-wide lines are hidden on the home page.
    document.documentElement.classList.add("home-on");
    return () => document.documentElement.classList.remove("m-home-on", "home-on");
  }, [mobile]);
  return (
    <>
      {mobile ? <MobileHome data={data} booker={booker} /> : <DesktopHome data={data} booker={booker} />}
      {booker.el}
    </>
  );
}
