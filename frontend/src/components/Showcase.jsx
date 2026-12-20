import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight, Beef, CalendarDays, ChevronLeft, ChevronRight, Clock, Coffee, CupSoda, Drumstick, Flame, GlassWater, IceCreamCone,
  Leaf, Martini, MessageCircle, Milk, Popcorn, Sandwich, Star, Trophy, Users, UtensilsCrossed, Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CONTACT, whatsappLink } from "../lib/constants";
import { clean, fmtDate, fmtTime, inr } from "../lib/format";
import { ItemArt } from "./ui";

/* ───────────────────────── hero banners: image + title + description; actions fixed on the right ───────────────────────── */
const BRAND_SLIDES = [
  { kind: "brand", image: "/images/hero-arcade.webp", alt: "Players at the gaming stations inside DQD Gaming Hub", eyebrow: "Welcome to DQD", title: "Kochi's friendliest gaming lounge",
    text: "PS5, VR, racing sims, PC eSports and board games under one roof. Book a slot in seconds.", to: "/games", cta: "Explore games" },
  { kind: "brand", image: "/images/hero-player.webp", alt: "A player gaming with a controller in front of a big screen", eyebrow: "Compete & win", title: "Weekly tournaments, real prizes",
    text: "Grab a seat at our live events and play on the big screens with the crowd behind you.", to: "/events", cta: "See events" },
  { kind: "brand", image: "/images/space.webp", alt: "The private screening room with recliners and a large screen", eyebrow: "Private screening space", title: "Your own big-screen room",
    text: "Recliners, big sound and just your group, for match nights, movies and surprise parties.", to: "/spaces", cta: "View the space" },
];

export function HeroCarousel({ events = [], games = [], onWhatsApp, onBook, compact }) {
  const slides = useMemo(() => [
    BRAND_SLIDES[0],
    ...events.slice(0, 4).map((e) => ({ kind: "event", item: e, eyebrow: "Live event", title: clean(e.title), text: clean(e.tagline || e.description), to: `/events/${e.id}` })),
    BRAND_SLIDES[1],
    ...[...games].sort((a, b) => b.featured - a.featured).slice(0, 5).map((g) => ({ kind: "game", item: g, eyebrow: g.category_name, title: clean(g.title), text: clean(g.description), to: `/games/${g.id}` })),
    BRAND_SLIDES[2],
  ], [events, games]);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  const go = useCallback((d) => { setDir(d); setI((x) => (x + d + n) % n); }, [n]);
  const jump = (k) => { setDir(k > i ? 1 : -1); setI(k); };
  useEffect(() => { if (i >= n) setI(0); }, [n, i]);
  useEffect(() => {
    if (paused || n < 2) return;
    const t = setTimeout(() => go(1), 6500);
    return () => clearTimeout(t);
  }, [i, paused, n, go]);

  const s = slides[Math.min(i, n - 1)];
  const it = s.item;
  const price = s.kind === "event" ? `${inr(it.price)} / player` : s.kind === "game" ? `${inr(it.default_rate)} / hr` : null;
  const upNext = [1, 2, 3].map((k) => (i + k) % n).filter((k, idx, arr) => k !== i && arr.indexOf(k) === idx);
  const whatsapp = () => (it ? onWhatsApp?.(s.kind, it) : window.open(whatsappLink("Hi DQD Gaming Hub! I'd like to book a slot."), "_blank", "noopener"));

  return (
    <section className={`hero-banner ${compact ? "compact" : ""}`} aria-roledescription="carousel" aria-label="Featured at DQD Gaming Hub"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {/* banner: picture + title + description */}
      <div className="hb-stage">
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div key={`${s.to}-${i}`} className="hb-slide" custom={dir}
            initial={{ opacity: 0, x: dir * 50 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -50 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.16}
            onDragEnd={(_, info) => { if (info.offset.x < -60) go(1); else if (info.offset.x > 60) go(-1); }}>
            <motion.div className="hb-media" initial={{ scale: 1.1 }} animate={{ scale: 1 }} transition={{ duration: 7, ease: "linear" }}>
              {s.kind === "brand"
                ? <img src={s.image} alt={s.alt || ""} loading="eager" decoding="async" />
                : <ItemArt item={it} ratio="auto" radius={0} kind={s.kind === "event" ? "event" : "game"} eager />}
            </motion.div>
            <div className="hb-shade" />
            <div className="hb-body">
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="row wrap" style={{ gap: 8 }}>
                <span className="pill hb-pill strong">{s.kind === "event" ? <Trophy size={12} /> : s.kind === "game" ? <Zap size={12} /> : <Star size={12} />} {s.eyebrow}</span>
                {s.kind === "event" && <span className="pill hb-pill"><CalendarDays size={12} /> {fmtDate(it.date)} · {fmtTime(it.start_time)}</span>}
                {s.kind === "event" && it.seats_left > 0 && <span className="pill hb-pill"><Users size={12} /> {it.seats_left} seats left</span>}
                {s.kind === "game" && <span className="pill hb-pill"><Users size={12} /> 1–{it.max_players} players</span>}
              </motion.div>
              <motion.h2 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="hb-title">{s.title}</motion.h2>
              {s.text && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="hb-text">{s.text}</motion.p>}
            </div>
          </motion.div>
        </AnimatePresence>
        {n > 1 && (
          <>
            <button className="hb-arrow left" onClick={() => go(-1)} aria-label="Previous banner"><ChevronLeft size={22} /></button>
            <button className="hb-arrow right" onClick={() => go(1)} aria-label="Next banner"><ChevronRight size={22} /></button>
            <div className="hb-dots" role="tablist">
              {slides.map((x, k) => (
                <button key={k} role="tab" aria-selected={k === i} aria-label={`Banner ${k + 1}: ${x.title}`} className={`hb-dot ${k === i ? "on" : ""}`} onClick={() => jump(k)}>
                  {k === i && !paused && <motion.span className="hb-dot-fill" initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 6.5, ease: "linear" }} />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* fixed action panel on the right */}
      <aside className="hb-rail glass" aria-label="Actions for this banner">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="hb-rail-head">
            <span className="hint">{s.kind === "brand" ? "DQD Gaming Hub" : s.kind === "event" ? "Event" : "Game"}</span>
            <b className="hb-rail-title">{s.title}</b>
            {price && <span className="hb-price">{price}</span>}
          </motion.div>
        </AnimatePresence>
        <div className="hb-actions">
          {s.kind === "brand" ? (
            <Link to={s.to} className="btn primary lg block">{s.cta} <ArrowRight size={17} /></Link>
          ) : (
            <button className="btn primary lg block" onClick={() => (onBook ? onBook(s.kind, it) : whatsapp())}>Book now <ArrowRight size={17} /></button>
          )}
          <button className="btn whatsapp lg block" onClick={whatsapp}><MessageCircle size={18} /> Book on WhatsApp</button>
          {it && <Link to={s.to} className="btn lg block">Details</Link>}
        </div>
        {!compact && upNext.length > 0 && (
          <div className="hb-next">
            <span className="hint" style={{ fontWeight: 700 }}>Up next</span>
            {upNext.map((k) => {
              const x = slides[k];
              return (
                <button key={k} className="hb-next-item" onClick={() => jump(k)}>
                  <span className="hb-thumb">{x.kind === "brand" ? <img src={x.image} alt="" loading="lazy" /> : <ItemArt item={x.item} ratio="1/1" radius={10} kind={x.kind === "event" ? "event" : "game"} />}</span>
                  <span style={{ minWidth: 0, textAlign: "left" }}><b>{x.title}</b><small className="hint">{x.eyebrow}</small></span>
                </button>
              );
            })}
          </div>
        )}
      </aside>
    </section>
  );
}

/* ───────────────────────── food & drinks ───────────────────────── */
export const FOOD_ICON = {
  burgers: Beef, loaded: Popcorn, fries: Popcorn, snacks: Drumstick, sandwiches: Sandwich, mojitos: Martini, iced_tea: CupSoda,
  shakes: Milk, coffee: Coffee, soft_drinks: GlassWater, desserts: IceCreamCone,
};
const FOOD_HUE = { burgers: 28, loaded: 40, fries: 45, snacks: 18, sandwiches: 35, mojitos: 150, iced_tea: 30, shakes: 320, coffee: 25, soft_drinks: 195, desserts: 330 };
export const FOOD_ORDER_TEXT = "Hi DQD Gaming Hub! I'm playing at the hub and would like to order:\n• \nScreen / table: ";

export function MenuCard({ m, i = 0 }) {
  const I = FOOD_ICON[m.category] || UtensilsCrossed;
  const hue = FOOD_HUE[m.category] ?? 160;
  return (
    <motion.article initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 6) * 0.04 }} className="card menu-card">
      <ItemArt item={m} kind="food" ratio="4/3" radius={14}>
        <span className="menu-cat" style={{ "--h": hue }}><I size={13} /> {m.category_label}</span>
        {m.popular && <span className="pill" style={{ position: "absolute", top: 8, right: 8, background: "var(--lime)", color: "var(--on-lime)", border: 0 }}><Flame size={11} /> Popular</span>}
      </ItemArt>
      <div style={{ padding: "10px 4px 2px", flex: 1, display: "flex", flexDirection: "column" }}>
        <div className="row between" style={{ alignItems: "flex-start", gap: 8 }}>
          <b style={{ fontSize: 15 }}>{clean(m.name)}</b>
          <span className={`veg ${m.is_veg ? "on" : ""}`} title={m.is_veg ? "Vegetarian" : "Non-vegetarian"} aria-label={m.is_veg ? "Vegetarian" : "Non-vegetarian"}><span /></span>
        </div>
        {m.description && <p className="hint" style={{ marginTop: 4 }}>{clean(m.description)}</p>}
        <div className="row between" style={{ marginTop: "auto", paddingTop: 8 }}>
          <span className="menu-price">
            <b>{inr(m.price)}</b>
            {m.original_price && Number(m.original_price) > Number(m.price) && <><s>{inr(m.original_price)}</s><em>-{Math.round((1 - m.price / m.original_price) * 100)}%</em></>}
          </span>
          {m.spicy && <span className="pill danger" style={{ padding: "2px 8px" }}><Flame size={11} /> Spicy</span>}
        </div>
      </div>
    </motion.article>
  );
}

export function MenuBoard({ items = [], whatsapp, limit, showFilter = true }) {
  const cats = useMemo(() => [...new Map(items.map((x) => [x.category, x.category_label])).entries()], [items]);
  const [cat, setCat] = useState("all");
  const list = items.filter((x) => cat === "all" || x.category === cat);
  const shown = limit ? [...list].sort((a, b) => b.popular - a.popular).slice(0, limit) : list;
  return (
    <div>
      {showFilter && cats.length > 1 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className={`pill ${cat === "all" ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat("all")}>All</button>
          {cats.map(([k, label]) => {
            const I = FOOD_ICON[k] || UtensilsCrossed;
            return <button key={k} className={`pill ${cat === k ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setCat(k)}><I size={14} /> {label}</button>;
          })}
        </div>
      )}
      <div className="menu-grid">{shown.map((m, i) => <MenuCard key={m.id} m={m} i={i} />)}</div>
      <div className="card row wrap between menu-order" style={{ marginTop: 16 }}>
        <div className="row" style={{ gap: 12 }}>
          <span className="avatar" style={{ borderRadius: 14 }}><Clock size={18} /></span>
          <div><b>Order while you play</b><div className="hint">Ask at the counter or send your order on WhatsApp with your screen number — we bring it to your seat.</div></div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {limit && <Link to="/menu" className="btn">Full menu <ArrowRight size={15} /></Link>}
          <a className="btn whatsapp" href={whatsappLink(FOOD_ORDER_TEXT, whatsapp || CONTACT.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Order on WhatsApp</a>
        </div>
      </div>
      <p className="hint" style={{ marginTop: 8 }}><Leaf size={12} style={{ verticalAlign: -2, color: "var(--mint)" }} /> Green dot = vegetarian, red dot = non-vegetarian. Prices include taxes.</p>
    </div>
  );
}
