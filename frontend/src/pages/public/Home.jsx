import { ArrowRight, Cake, CalendarDays, Clapperboard, Clock, Film, Footprints, Gamepad2, MessageCircle, Package, Popcorn, Sparkles, Star, Trophy, Tv, Users, UtensilsCrossed, Zap } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ComboCard, EventCard, GameCard, HappyHourCard, HappyHourTimeline, TheatreDisclaimer, useBooker } from "../../components/Cards";
import { OpenPill } from "../../components/OpenStatus";
import SiteStats from "../../components/SiteStats";
import { HeroCarousel, MenuBoard } from "../../components/Showcase";
import { iconFor } from "../../components/icons";
import { Burger, MobileMenu } from "../../components/Layout";
import { NewYearStrip } from "../../components/NewYear";
import { ItemArt, Logo, LucideIcon, Reveal, SectionHead, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { bookPath } from "../../lib/booking";
import { BOOKING_MAX_PLAYERS, CONTACT, HOURS, MEMBER_PERKS, whatsappLink } from "../../lib/constants";
import { useAuth, useSite } from "../../lib/context";
import { clean, fmtDate, fmtTime, inr, openHours, openStatus, plural } from "../../lib/format";
import { useHome } from "../../lib/home";
import { businessLd, pageMeta, useSeo, websiteLd } from "../../lib/seo";
import { useLaidOut, useOnScreen, useStages } from "../../lib/view";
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

/** When an entrance starts, in milliseconds after the page opened (`.enter` and `.line-up` in app.css). */
const at = (ms) => ({ "--at": ms });

function RotatingWord() {
  const [i, setI] = useState(0);
  // Old and new word cross over in the same place, so the line never empties. The CSS animation of the current word keeps the time.
  return (
    <span className="rot-stack" aria-live="off">
      {i > 0 && <span key={i - 1} className="gradient-text rot-word out" aria-hidden="true">{WORDS[(i - 1) % WORDS.length]}</span>}
      <span key={i} className={`gradient-text rot-word ${i ? "in" : ""}`} onAnimationEnd={() => setI((x) => x + 1)}>{WORDS[i % WORDS.length]}</span>
    </span>
  );
}


/* ═════════════════════════════ shared home blocks ═════════════════════════════ */

/** A look through the door: the picture is taken inside the walkable café, and one tap puts you there. */
function WalkTeaser({ small }) {
  return (
    <Link to="/live?view=walk" className={`walk-card ${small ? "small" : ""}`} data-tour="walk">
      <img src={small ? "/images/live-walk-m.webp" : "/images/live-walk.webp"} width={small ? 760 : 1000} height={small ? 410 : 780} decoding="async"
        alt="Inside DQD Gaming Hub, drawn in 3D: someone waves from the counter, behind them the kitchen and the PS5 zone" />
      <span className="walk-foot">
        <span className="walk-text"><b>Walk inside before you visit</b><small>Sit down, play a round, see what is free.</small></span>
        <span className="walk-go" aria-hidden="true"><Footprints size={21} /></span>
      </span>
    </Link>
  );
}

/** Category "stories": round, tappable bubbles that jump straight into a filtered game list. */
function StoryBubbles({ cats }) {
  if (!cats?.length) return null;
  return (
    <div className="stories" role="list" aria-label="Game categories">
      {cats.map((c, i) => (
        <div key={c.id} role="listitem" className="enter" style={at(350 + i * 40)}>
          <Link to={`/games?category=${c.slug}`} className="story">
            <span className="story-ring"><span className="story-ico"><LucideIcon name={c.icon} size={22} /></span></span>
            <span className="story-name">{c.name.replace(/ \(.*\)/, "")}</span>
          </Link>
        </div>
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
function Bento({ bookTo, member, liveHH, eventsCount }) {
  const small = [
    { to: "/events", icon: Trophy, label: "Events", sub: `${eventsCount || 0} coming up` },
    { to: "/#theatre", icon: Clapperboard, label: "Theatre", sub: "Rent the room" },
    { to: "/happy-hours", icon: Sparkles, label: "Offers", sub: liveHH ? `−${liveHH.discount_percent}% live` : "Happy hours" },
    { to: "/menu", icon: UtensilsCrossed, label: "Food", sub: "Snacks & shakes" },
  ];
  return (
    <div className="bento">
      <div className="bento-hero-wrap enter tap" style={at(300)}>
        <Link className="bento-hero" to={bookTo}>
          <span className="bento-kicker">{member ? "Your next session" : "No sign-in needed"}</span>
          <b>Book a<br />session</b>
          <span className="bento-go">Pick game &amp; time <ArrowRight size={16} /></span>
          <Gamepad2 className="bento-art" size={120} strokeWidth={1.2} aria-hidden="true" />
        </Link>
      </div>
      {small.map(({ to, icon: I, label, sub }, i) => (
        <div key={to} className="enter tap" style={at(360 + i * 50)}>
          <Link to={to} className="bento-tile"><span className="m-tile-ico"><I size={19} /></span><b>{label}</b><small>{sub}</small></Link>
        </div>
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
  const [i, setI] = useState(0);
  return (
    <div className="th-marquee" aria-hidden="true">
      <span className="th-bulbs" />
      <small>Now showing</small>
      <div className="th-feature"><b key={i} onAnimationEnd={() => setI((x) => (x + 1) % MARQUEE.length)}>{MARQUEE[i]}</b></div>
      <small className="th-sub">your pick · your crew</small>
      <span className="th-bulbs" />
    </div>
  );
}

/** The auditorium: marquee, the screen between velvet curtains, and the room's recliners lit by the screen. The curtains start
 *  drawn and part once the stage is well on the screen; then the seats "fill up" row by row. */
function TheatreStage({ s }) {
  const rows = seatRows(s.capacity);
  const stage = useOnScreen("0px 0px -18% 0px");
  return (
    <div className="theatre-stage" ref={stage}>
      <Marquee />
      <div className="th-screen">
        <span className="th-valance" aria-hidden="true" />
        <div className="th-frame">
          <ItemArt item={s} icon="clapperboard" ratio="16/9" radius={10}>
            <div className="theatre-glow" aria-hidden="true" />
            <span className="pill glass theatre-tag"><Clapperboard size={12} /> Rent the whole room</span>
          </ItemArt>
        </div>
        <i className="th-curtain l" aria-hidden="true" />
        <i className="th-curtain r" aria-hidden="true" />
      </div>
      <div className="th-rows" aria-hidden="true">
        {rows.map((k, r) => {
          const half = Math.ceil(k / 2), before = rows.slice(0, r).reduce((a, b) => a + b, 0);
          const seat = (j) => {
            const off = j - (k - 1) / 2; // distance from the middle: edge seats curve up towards the screen
            return (
              <span key={j} className="th-slot" style={{ transform: `translateY(${-off * off * 1.6}px) rotate(${-off * 4}deg)` }}>
                <span className="th-seat" style={{ "--n": before + j }} />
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
      </div>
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
          <h2 id="theatre-title" className="theatre-title">Private mini theatre</h2>
          <p className="text-2">The whole room is yours: big screen, surround sound and comfy seats for your group. We don't host screenings. You bring the plan (and your own streaming login) and press play.</p>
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
            <Link className="btn primary lg" to={booker.to("space", s)}>Book the theatre <ArrowRight size={18} className="arrow" /></Link>
            <span className="hint th-hint">Pick the day and time here. We confirm it with you on WhatsApp. <TheatreDisclaimer info /></span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ═════════════════════════════ DESKTOP / TABLET ═════════════════════════════ */


function Hero({ data }) {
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
      <div className="container home-hero-inner">
        <div className="hero-main">
          <NewYearStrip className="ny-strip-hero" />
          <div className="hero-kicker enter" style={at(190)}>
            <OpenPill site={site} />
            {liveHH && <span className="pill ice"><Sparkles size={12} /> {liveHH.discount_percent}% off right now</span>}
          </div>
          <h1 id="hero-title" className="hero-title">
            <span className="eyebrow hero-place">Gaming lounge in Kadavanthra, Kochi</span>
            <span className="line"><span className="line-up" style={at(80)}>Your crew.</span></span>
            <span className="line"><span className="line-up" style={at(170)}>Your screen.</span></span>
            <span className="line accent"><span className="line-up" style={at(260)}><RotatingWord /></span></span>
          </h1>
          <p className="lede hero-sub enter" style={at(350)}>Kochi's friendliest gaming lounge — pick a game, choose your time, bring your people. Food &amp; drinks served to your seat.</p>
          <div className="hero-cta enter" style={at(430)}>
            <Link to={bookPath(user)} className="btn primary lg">Book a session <ArrowRight size={18} className="arrow" /></Link>
            {user ? <Link to="/games" className="btn lg outline">All games</Link> : <Link to="/signup" className="btn lg outline">Join free · earn points</Link>}
          </div>
          <div className="hero-meta enter" style={at(510)}>
            {meta.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
          </div>
        </div>
        <div className="hero-side enter" style={at(430)}><WalkTeaser /></div>
      </div>
    </section>
  );
}

function Featured({ data, bookTo }) {
  return (
    <section className="container featured" aria-label="Featured">
      <SectionHead title="Now showing" />
      {data ? <HeroCarousel events={data.events || []} games={data.games || []} bookTo={bookTo} /> : <Skeleton h={460} r={26} />}
    </section>
  );
}

function CategoryMarquee({ categories }) {
  const belt = useOnScreen();
  const row = [...(categories || []), ...(categories || [])]; // twice, so the belt can go round without a gap
  return (
    <div className="marquee" ref={belt} aria-label="Game categories" hidden={!row.length}>
      <div className="row marquee-row">
        {row.map((c, i) => (
          <Link key={i} to={`/games?category=${c.slug}`} className="pill" style={{ padding: "10px 16px", fontSize: 14, background: "var(--surface)" }} tabIndex={i >= categories.length ? -1 : 0} aria-hidden={i >= categories.length || undefined}>
            <LucideIcon name={c.icon} size={16} style={{ color: "var(--primary)" }} /> {c.name}
          </Link>
        ))}
      </div>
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
            <h2 style={{ fontSize: compact ? 26 : "clamp(28px, 4.5vw, 46px)" }}>Get points every time you play</h2>
            <p className="text-2" style={{ marginTop: 12, maxWidth: 460 }}>A free account takes 30 seconds. Your e-tickets arrive by email, and you hear about offers first.</p>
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

function DesktopHome({ data, booker, stage }) {
  useLaidOut(".home-sec", !!data && stage >= 3);
  const [cat, setCat] = useState("all");
  const games = (data?.games || []).filter((g) => cat === "all" || g.category === cat);
  const usedCats = (data?.categories || []).filter((c) => c.games_count > 0);
  const hasEvents = data?.events?.length > 0;
  return (
    <>
      <Hero data={data} />
      <Featured data={data} bookTo={booker.to} />
      <div className="container" style={{ marginTop: 28 }}><SiteStats /></div>

      {stage > 0 && <>
      {/* 1 — Events take priority when there are any */}
      {hasEvents && (
        <section className="container home-sec" id="events">
          <SectionHead title="Events & tournaments" sub="Seats are limited, so grab yours early."
            action={<Link to="/events" className="btn sm">All events <ArrowRight size={14} /></Link>} />
          <div className="event-grid">{data.events.slice(0, 3).map((e, i) => <EventCard key={e.id} e={e} booker={booker} big={i === 0 && data.events.length !== 2} />)}</div>
        </section>
      )}

      {/* 2 — Games with details */}
      <section className="container home-sec" id="games">
        <SectionHead title="Pick your game" sub="Every setup is cleaned, charged and ready. Prices are per player, per hour."
          action={<Link to="/games" className="btn sm">See all <ArrowRight size={14} /></Link>} />
        {usedCats.length > 1 && (
          <div className="chips" style={{ marginBottom: 14 }}>
            <button className={`pill ${cat === "all" ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat("all")}>All</button>
            {usedCats.map((c) => <button key={c.id} className={`pill ${cat === c.id ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat(c.id)}><LucideIcon name={c.icon} size={14} /> {c.name}</button>)}
          </div>
        )}
        {!data ? <div className="card-grid">{[1, 2, 3, 4].map((i) => <Skeleton key={i} h={340} r={26} />)}</div>
          : games.length ? <div className="card-grid">{games.slice(0, 8).map((g, i) => <GameCard key={g.id} g={g} booker={booker} i={i} />)}</div>
          : <div className="card pad" style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", justifyContent: "space-between" }}>
              <p className="muted" style={{ margin: 0 }}>The game list is being updated. PS5, racing simulator, pool: tell us what you want to play.</p>
              <Link to="/book" className="btn primary">Ask for a slot</Link>
            </div>}
      </section>

      <CategoryMarquee categories={data?.categories} />
      </>}

      {stage > 1 && <>
      {/* 3 — Happy hours */}
      {data?.happy_hours?.length > 0 && (
        <section className="container home-sec" id="happy-hours">
          <SectionHead title="Happy hours" sub="Book inside these hours and the discount comes off by itself." />
          <Reveal className="card" style={{ padding: 20, marginBottom: 18 }}>
            <HappyHourTimeline items={data.happy_hours} open={data.site.open_hour} close={data.site.close_hour} />
          </Reveal>
          <div className="card-grid">{data.happy_hours.map((h, i) => <Reveal key={h.id} i={i}><HappyHourCard h={h} /></Reveal>)}</div>
        </section>
      )}

      {/* 4 — Combo packs + WhatsApp */}
      {data?.combos?.length > 0 && (
        <section className="container home-sec" id="combos">
          <SectionHead title="Combo packs" sub="Game time and snacks in one price, for dates, squads and birthdays."
            action={<a className="btn whatsapp sm" target="_blank" rel="noopener noreferrer" href={whatsappLink(COMBO_TEXT, data.site.whatsapp)}><MessageCircle size={14} /> Ask on WhatsApp</a>} />
          <div className="card-grid">{data.combos.map((c, i) => <ComboCard key={c.id} c={c} booker={booker} i={i} />)}</div>
        </section>
      )}

      {/* 5 — Food & drinks (menu only — order at the counter or on WhatsApp) */}
      {data?.menu?.length > 0 && (
        <section className="container home-sec" id="food">
          <SectionHead title="Food & drinks" sub="Burgers, loaded fries, mojitos and shakes, served to your seat. Order at the counter or on WhatsApp."
            action={<Link to="/menu" className="btn sm">Full menu <ArrowRight size={14} /></Link>} />
          <MenuBoard items={data.menu} whatsapp={data.site?.whatsapp} limit={8} />
        </section>
      )}
      </>}

      {stage > 2 && <>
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
      </>}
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
    <div className="m-event tap" role="listitem">
      <Link to={`/events/${e.id}`}>
        <ItemArt item={e} icon="trophy" ratio="16/9" radius={20}>
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,transparent 35%,rgb(var(--scrim) / .85))" }} />
          <div className="m-date"><b>{new Date(e.date + "T00:00").getDate()}</b><span>{fmtDate(e.date, { month: "short" })}</span></div>
          <div style={{ position: "absolute", left: 14, right: 14, bottom: 12, color: "#fff" }}>
            <div style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 19, lineHeight: 1.15 }}>{clean(e.title)}</div>
            <div style={{ fontSize: 12.5, opacity: 0.85, marginTop: 4 }}><Clock size={12} style={{ verticalAlign: -2 }} /> {fmtTime(e.start_time)} · {inr(e.price)}/player · {plural(e.seats_left, "seat")} left</div>
          </div>
        </ItemArt>
      </Link>
      {e.seats_left > 0 ? <Link className="btn primary block" style={{ marginTop: 10 }} to={booker.to("event", e)}><Trophy size={15} /> Grab a seat</Link>
        : <button className="btn block" style={{ marginTop: 10 }} disabled>Sold out</button>}
    </div>
  );
}

function MobileGame({ g, booker }) {
  return (
    <div className="m-game card tap" role="listitem">
      <Link to={`/games/${g.id}`}><ItemArt item={g} ratio="4/3" radius={16}>{g.featured && <span className="pill" style={{ position: "absolute", top: 8, right: 8, background: "var(--lime)", color: "var(--on-lime)", border: 0 }}><Zap size={11} /> Hot</span>}</ItemArt></Link>
      <div style={{ padding: "10px 4px 2px" }}>
        <b style={{ fontSize: 15, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{clean(g.title)}</b>
        <div className="row between" style={{ marginTop: 2 }}>
          <span className="hint"><Users size={11} style={{ verticalAlign: -1 }} /> 1–{BOOKING_MAX_PLAYERS}</span>
          <b style={{ fontSize: 14 }}>{inr(g.default_rate)}<span className="hint">/hr</span></b>
        </div>
      </div>
      <Link className="btn primary block" style={{ marginTop: 8 }} to={booker.to("game", g)} aria-label={`Book ${clean(g.title)}`}>Book</Link>
    </div>
  );
}

function MobileHome({ data, booker, stage }) {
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
  const bookTo = bookPath(user);
  return (
    <div className="m-home">
      <header className="m-top">
        <Logo size={30} />
        {/* theme and profile live inside the menu */}
        <Burger open={menu} onClick={() => setMenu((o) => !o)} />
      </header>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />

      <section className="m-hero topo topo-hero" aria-labelledby="m-hero-title">
        <div>
          <NewYearStrip className="ny-strip-m" />
          {user && <div className="hint enter" style={at(30)}>{greet}, {user.first_name || "player"}</div>}
          <h1 id="m-hero-title">
            <span className="eyebrow hero-place">Gaming lounge in Kadavanthra, Kochi</span>
            <span className="hero-title-line" style={{ display: "block", overflow: "hidden" }}><span className="line-up" style={at(80)}>Ready for</span></span>
            <span className="rotating" style={{ overflow: "hidden" }}><span className="line-up" style={at(170)}><RotatingWord />?</span></span>
          </h1>
          <p className="enter" style={at(110)}>Kochi's friendliest gaming lounge — pick a game, choose your time, bring your people.</p>
          <div className="row wrap enter" style={{ gap: 6, marginTop: 14, ...at(190) }}>
            <OpenPill site={site} />
            {liveHH && <span className="pill ice"><Sparkles size={12} /> {liveHH.title} −{liveHH.discount_percent}%</span>}
          </div>
          <div className="m-hero-cta enter" style={at(270)}>
            <Link to={bookTo} className="btn primary">Book a session <ArrowRight size={17} className="arrow" /></Link>
            {user ? <Link to="/games" className="btn outline">All games</Link> : <Link to="/login" className="btn outline">Sign in</Link>}
          </div>
          <div className="enter" style={at(350)}><WalkTeaser small /></div>
        </div>
      </section>

      <StoryBubbles cats={usedCats} />
      <div style={{ padding: "14px 16px 0" }}><TonightBoard site={site} liveHH={liveHH} nextEvent={nextEvent} nextHH={nextHH} /></div>
      <div style={{ padding: "12px 16px 0" }}><SiteStats compact /></div>
      <Bento bookTo={bookTo} member={member} liveHH={liveHH} eventsCount={data?.events?.length} />
      {data ? <div style={{ padding: "16px 16px 0" }}><HeroCarousel compact events={data.events || []} games={data.games || []} bookTo={booker.to} /></div> : null}

      {stage > 0 && <>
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
        {!data ? <div style={{ padding: "0 16px" }}><Skeleton h={220} /></div> : <Rail label="Games">{games.map((g) => <MobileGame key={g.id} g={g} booker={booker} />)}</Rail>}
      </MobileSection>
      </>}

      {stage > 1 && <>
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
                <Link className="btn primary block" style={{ marginTop: 10 }} to={booker.to("combo", c)}>Book this pack</Link>
              </div>
            ))}
          </Rail>
        </MobileSection>
      )}

      <section className="m-sec" style={{ padding: "0 16px" }}><TheatreSection spaces={data?.spaces} booker={booker} compact /></section>
      </>}

      {stage > 2 && <>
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
      </>}
    </div>
  );
}

/* ═════════════════════════════ PAGE ═════════════════════════════ */
export default function Home() {
  const data = useHome();
  const { hash, key } = useLocation(), ready = !!data, here = useRef(false);
  useEffect(() => { // links like /#theatre: straight there on arrival, gliding when the page is open already
    if (!ready) return;
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: here.current ? "smooth" : "instant", block: "start" });
    here.current = true;
  }, [hash, key, ready]);
  const booker = useBooker();
  const mobile = useIsMobile();
  const stage = useStages(3, !!hash);
  useSeo({ ...pageMeta("/", data?.site), jsonLd: [businessLd(data?.site), websiteLd()] });
  useLayoutEffect(() => { // before the page is painted: the phone version has its own header, and nothing may jump
    document.documentElement.classList.toggle("m-home-on", mobile);
    // The hero draws its own line composition, so the fixed page-wide lines are hidden on the home page.
    document.documentElement.classList.add("home-on");
    return () => document.documentElement.classList.remove("m-home-on", "home-on");
  }, [mobile]);
  return (
    <>
      {mobile ? <MobileHome data={data} booker={booker} stage={stage} /> : <DesktopHome data={data} booker={booker} stage={stage} />}
      {booker.el}
    </>
  );
}
