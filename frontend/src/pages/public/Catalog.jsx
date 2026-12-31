import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ChevronsDownUp, ChevronsUpDown, Clapperboard, Clock, LayoutGrid, ListTree, Package, Share2, Sofa, Trophy, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CardActions, ComboCard, EventCard, GameCard, HappyHourCard, HappyHourTimeline, SpaceCard, TheatreDisclaimer, useBooker } from "../../components/Cards";
import { Empty, FallbackImg, fallbackImage, ItemArt, LucideIcon, SectionHead, Segmented, Skeleton, SkeletonCards } from "../../components/ui";
import { api } from "../../lib/api";
import { BOOKING_MAX_PLAYERS, HOURS } from "../../lib/constants";
import { useAuth, useSite } from "../../lib/context";
import { clean, fmtDate, fmtMinutes, fmtTime, hourLabel, inr, KIND_LABEL } from "../../lib/format";
import { knownItems, lastHome, useHome } from "../../lib/home";
import { breadcrumbLd, eventLd, itemLd, itemListLd, pageMeta, trailFor, useSeo } from "../../lib/seo";
import { detailMeta, KIND_LIST, PAGES } from "../../lib/seoData";
import { ExploreLinks } from "../../components/VisitInfo";
import { trackItemView } from "../../lib/visitor";
import NotFound from "./NotFound";

// Page heading and intro per catalogue. Search titles and descriptions live in lib/seoData.js (PAGES).
const META = {
  game: { noun: "games", eyebrow: "Play in Kadavanthra, Kochi", head: "Games & gaming setups", sub: "PS5, VR, racing sims, PC and tabletop, all in one lounge. Prices are per player, per hour." },
  event: { noun: "events", head: "Gaming events & tournaments", sub: "Esports cups, game nights and community events in Kochi. Limited seats, live screens and prizes worth playing for." },
  combo: { noun: "combo packs", head: "Combo packs for groups", sub: "Bundled hours, snacks and perks at a better price, for squads, birthday parties, dates and team outings." },
  space: { noun: "screening spaces", head: "Private screening space", sub: "Rent the whole room by the hour and watch what you like — live sports, movies or series on your own accounts. Book on WhatsApp." },
};

/** Games grouped by category: one collapsible row per category; open a row to see its games (each card has
 *  Book + WhatsApp buttons), tap a game for its details page. */
function GameCategories({ items, cats, booker, open, setOpen }) {
  const groups = useMemo(() => {
    const known = cats.map((c) => ({ c, games: items.filter((g) => g.category === c.id) })).filter((x) => x.games.length);
    const rest = items.filter((g) => !cats.some((c) => c.id === g.category));
    return rest.length ? [...known, { c: { id: "other", slug: "other", name: "More games", icon: "gamepad-2" }, games: rest }] : known;
  }, [items, cats]);
  const toggle = (slug) => setOpen((o) => (o.includes(slug) ? o.filter((x) => x !== slug) : [...o, slug]));
  return (
    <div className="gcat-list">
      {groups.map(({ c, games }) => {
        const isOpen = open.includes(c.slug);
        const from = Math.min(...games.map((g) => Number(g.default_rate) || 0));
        const players = BOOKING_MAX_PLAYERS;
        return (
          <section key={c.id} id={`cat-${c.slug}`} className={`gcat ${isOpen ? "open" : ""}`}>
            <button type="button" className="gcat-head" aria-expanded={isOpen} aria-controls={`cat-panel-${c.slug}`} onClick={() => toggle(c.slug)}>
              <span className="gcat-ic"><LucideIcon name={c.icon} size={22} /></span>
              <span className="gcat-title">
                <b>{c.name}</b>
                <small>{games.length} game{games.length === 1 ? "" : "s"} · from {inr(from)} per player / hr · up to {players} players</small>
              </span>
              <span className="gcat-thumbs" aria-hidden="true">
                {games.slice(0, 3).map((g) => <FallbackImg key={g.id} src={g.image_url} fallback={fallbackImage("game", g)} loading="lazy" />)}
                {games.length > 3 && <span className="gcat-more">+{games.length - 3}</span>}
              </span>
              <ChevronDown size={20} className="gcat-caret" />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div id={`cat-panel-${c.slug}`} className="gcat-panel" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
                  <div className="gcat-grid">{games.map((g, i) => <GameCard key={g.id} g={g} booker={booker} i={i} />)}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        );
      })}
    </div>
  );
}

const inUse = (cats) => (cats || []).filter((c) => c.games_count);
/** The category that is open at first: the one from the link (?category=ps5), else the first one with games. */
const openFirst = ({ items, cats }, slug) => {
  const c = cats.find((x) => x.slug === slug) || cats.find((x) => items?.some((g) => g.category === x.id));
  return c ? [c.slug] : [];
};

export function CatalogPage({ kind }) {
  const [params, setParams] = useSearchParams();
  const catSlug = params.get("category");
  const [data, setData] = useState(() => ({ items: knownItems(kind), cats: kind === "game" ? inUse(lastHome()?.categories) : [] })); // what we know already, at once
  const { items, cats } = data;
  const [open, setOpen] = useState(() => openFirst(data, catSlug));
  const booker = useBooker();
  const m = META[kind];
  const path = KIND_LIST[kind];
  const { site } = useSite() || {};
  useSeo({
    ...pageMeta(path, site),
    jsonLd: [breadcrumbLd(trailFor(path)), ...(items?.length ? (kind === "event" ? items.map((e) => eventLd(e, site)) : [itemListLd(kind, items)]) : [])],
  });
  useEffect(() => {
    let here = true;
    Promise.all([ // games and their categories together, so the list is drawn once and nothing moves
      api.get(`/catalog/${kind}`).then((r) => r.data).catch(() => items || []),
      kind === "game" ? api.get("/categories").then((r) => inUse(r.data)).catch(() => cats) : [],
    ]).then(([now, groups]) => {
      if (!here) return;
      const next = { items: now, cats: groups };
      if (!items) setOpen(openFirst(next, catSlug));
      setData(next);
    });
    return () => { here = false; };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const cat = cats.find((c) => c.slug === catSlug);
  const list = (items || []).filter((g) => !cat || g.category === cat.id);
  const [view, setView] = useState("categories");
  // a link to one category (?category=ps5): open it and go there
  useEffect(() => {
    if (!cat) return undefined;
    setOpen((o) => (o.includes(cat.slug) ? o : [cat.slug]));
    const t = setTimeout(() => document.getElementById(`cat-${cat.slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
    return () => clearTimeout(t);
  }, [cat?.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const usedCats = cats.filter((c) => (items || []).some((g) => g.category === c.id));
  const allOpen = usedCats.length > 0 && usedCats.every((c) => open.includes(c.slug));
  const grid = kind === "event" ? "repeat(auto-fit, minmax(min(100%, 360px), 1fr))" : "repeat(auto-fill, minmax(min(100%, 280px), 1fr))";
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page eyebrow={m.eyebrow} title={m.head} sub={m.sub} />
      {kind === "game" && items?.length > 0 && (
        <div className="gcat-bar">
          <Segmented value={view} onChange={setView} layoutId="games-view" options={[
            { value: "categories", label: <><ListTree size={14} /> By category</> },
            { value: "all", label: <><LayoutGrid size={14} /> All games</> },
          ]} />
          {view === "categories" && usedCats.length > 1 && (
            <button type="button" className="btn sm ghost" onClick={() => setOpen(allOpen ? [] : usedCats.map((c) => c.slug))}>
              {allOpen ? <><ChevronsDownUp size={15} /> Collapse all</> : <><ChevronsUpDown size={15} /> Expand all</>}
            </button>
          )}
        </div>
      )}
      {kind === "game" && view === "all" && cats.length > 1 && (
        <div className="chips" style={{ marginBottom: 16 }}>
          <button className={`pill ${!cat ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setParams({})}>All</button>
          {cats.map((c) => <button key={c.id} className={`pill ${cat?.id === c.id ? "ice" : ""}`} style={{ cursor: "pointer", padding: "8px 14px" }} onClick={() => setParams({ category: c.slug })}><LucideIcon name={c.icon} size={14} /> {c.name}</button>)}
        </div>
      )}
      {!items ? (
        <div className="grid" style={{ gridTemplateColumns: grid }}>{[1, 2, 3].map((i) => <Skeleton key={i} h={360} r={26} />)}</div>
      ) : kind === "game" && view === "categories" && items.length ? (
        <GameCategories items={items} cats={cats} booker={booker} open={open} setOpen={setOpen} />
      ) : kind === "game" && !items.length ? (
        <Empty icon="Gamepad2" title="The game list is being updated" action={<Link to="/book" className="btn primary">Ask for a slot</Link>}>PS5, racing simulator, pool: tell us what you want to play and we'll hold it for you.</Empty>
      ) : !list.length ? (
        <Empty icon={kind === "event" ? "CalendarX" : "Gamepad2"} title={`No ${m.noun} right now`} action={<Link to="/book" className="btn">Book a session</Link>}>New ones drop often — follow us on WhatsApp or check back soon.</Empty>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: grid, gap: 20 }}>
          {list.map((it, i) =>
            kind === "game" ? <GameCard key={it.id} g={it} booker={booker} i={i} />
              : kind === "event" ? <EventCard key={it.id} e={it} booker={booker} />
              : kind === "combo" ? <ComboCard key={it.id} c={it} booker={booker} i={i} />
              : <SpaceCard key={it.id} s={it} booker={booker} i={i} />
          )}
        </div>
      )}
      {kind === "space" && items?.length > 0 && <TheatreDisclaimer />}
      <ExploreLinks exclude={path} />
      {booker.el}
    </section>
  );
}

export function HappyHoursPage() {
  const data = useHome()?.happy_hours;
  const { site } = useSite() || {};
  useSeo({ ...pageMeta("/happy-hours"), jsonLd: breadcrumbLd(trailFor("/happy-hours")) });
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page title="Happy hours" sub="Book a slot inside these hours and the discount comes off by itself. No codes." />
      {!data ? <SkeletonCards count={3} min={280} art={false} /> : !data.length ? <Empty icon="Clock" title="No happy hours right now" /> : (
        <>
          <div className="card" style={{ padding: 20, marginBottom: 18 }}><HappyHourTimeline items={data} open={site?.open_hour ?? HOURS.open} close={site?.close_hour ?? HOURS.close} /></div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>{data.map((h) => <HappyHourCard key={h.id} h={h} />)}</div>
        </>
      )}
      <ExploreLinks exclude="/happy-hours" />
    </section>
  );
}

export function DetailPage({ kind }) {
  const { id } = useParams();
  const known = () => knownItems(kind)?.find((x) => x.id === id);
  const [item, setItem] = useState(known); // undefined: still loading, null: doesn't exist (any more)
  const booker = useBooker();
  const { user } = useAuth();
  const { site } = useSite() || {};
  useEffect(() => {
    setItem(known);
    api.get(`/catalog/${kind}/${id}`).then((r) => setItem(r.data)).catch((e) => setItem((x) => (e.response || !x ? null : x)));
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (item?.id) trackItemView(kind, item.id); }, [kind, item?.id]); // admin view counts (after cookie consent only)
  const title = item ? clean(item.title || item.name) : "";
  const back = KIND_LIST[kind];
  // Until the item loads, keep the listing page's title so the tab never flashes a generic one.
  useSeo(item ? {
    ...detailMeta(kind, item),
    image: item.image_url || undefined,
    jsonLd: [breadcrumbLd(trailFor(back, [title, `${back}/${item.id}`])), itemLd(kind, item, site)],
  } : item === null ? { title: "Page not found", noindex: true } : { title: PAGES[back].title, description: PAGES[back].description(site) });
  if (item === null) return <NotFound />;
  const facts = !item ? [] : kind === "game" ? [
    [Users, `1–${BOOKING_MAX_PLAYERS} players`], [Clock, `${inr(item.default_rate)} per player / hour`], [Trophy, item.category_name],
  ] : kind === "event" ? [
    [CalendarDays, fmtDate(item.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })], [Clock, `${fmtTime(item.start_time)} – ${fmtTime(item.end_time)}`],
    [Users, `${item.seats_left} of ${item.capacity} seats left`], [Trophy, item.prize || "Prizes for winners"],
  ] : kind === "combo" ? [
    [Clock, `${item.duration_hours} hours`], [Users, `Up to ${Math.min(item.max_players, BOOKING_MAX_PLAYERS)} players`], [Package, item.game_titles?.join(", ") || "Any setup"],
  ] : [[Sofa, `Up to ${item.capacity} people`], [Clock, `${inr(item.hourly_rate)} per hour, whole room`], [Clapperboard, "Your content: sports, movies, series on your own accounts"]];
  const price = !item ? "" : kind === "game" ? `${inr(item.default_rate)}/hr` : kind === "event" ? `${inr(item.price)}/player` : kind === "combo" ? inr(item.price) : `${inr(item.hourly_rate)}/hr`;
  return (
    <section className="container" style={{ paddingTop: 24 }}>
      <Link to={back} className="btn sm ghost" style={{ marginBottom: 14 }}><ArrowLeft size={15} /> Back</Link>
      {!item ? <Skeleton h={420} r={30} /> : (
        <div className="detail-grid">
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
            <ItemArt item={item} ratio="4/3" radius={30} eager alt={`${title}${kind === "event" ? ", an event" : kind === "space" ? ", the private screening room" : ""} at DQD Gaming Hub, Kochi`}
              icon={kind === "event" ? "trophy" : kind === "combo" ? "package" : kind === "space" ? "clapperboard" : undefined} />
          </motion.div>
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }}>
            <div className="eyebrow">{KIND_LABEL[kind]}{item.category_name ? ` · ${item.category_name}` : ""}</div>
            <h1 style={{ fontSize: "var(--fs-h1)", marginTop: 10 }}>{title}</h1>
            {item.tagline && <p className="text-2" style={{ fontSize: 18, marginTop: 8 }}>{clean(item.tagline)}</p>}
            <p className="text-2" style={{ marginTop: 16, whiteSpace: "pre-line" }}>{clean(item.description)}</p>
            <div className="stack" style={{ gap: 10, margin: "22px 0" }}>
              {facts.map(([I, t], i) => <div key={i} className="row"><span className="avatar" style={{ width: 34, height: 34, borderRadius: 12 }}><I size={16} /></span><span>{t}</span></div>)}
            </div>
            {kind === "game" && item.duration_prices?.length > 0 && (
              <div className="card" style={{ padding: 14, marginBottom: 18 }}>
                <b style={{ fontSize: 14 }}>Prices by length (per player)</b>
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>{item.duration_prices.map((p) => <span key={p.minutes} className="pill mint">{fmtMinutes(p.minutes)} · {inr(p.price)}</span>)}</div>
              </div>
            )}
            {kind === "game" && !item.duration_prices?.length && item.hour_rates?.length > 0 && (
              <div className="card" style={{ padding: 14, marginBottom: 18 }}>
                <b style={{ fontSize: 14 }}>Special hourly rates</b>
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>{item.hour_rates.map((r) => <span key={r.hour} className="pill mint">{hourLabel(r.hour)} · {inr(r.rate)}</span>)}</div>
              </div>
            )}
            {kind === "space" && item.amenities?.length > 0 && <div className="row wrap" style={{ gap: 6, marginBottom: 18 }}>{item.amenities.map((a) => <span key={a} className="pill ice">{a}</span>)}</div>}
            {kind === "space" ? (
              <div style={{ maxWidth: 460 }}>
                <span style={{ fontFamily: "var(--display)", fontSize: 30, fontWeight: 800 }}>{price}</span>
                <CardActions kind="space" item={item} booker={booker} primary="Book the room" />
                <TheatreDisclaimer />
              </div>
            ) : (
            <div className="row wrap" style={{ gap: 10 }}>
              <span style={{ fontFamily: "var(--display)", fontSize: 30, fontWeight: 800, marginRight: 8 }}>{price}</span>
              {kind === "event" && item.seats_left <= 0 ? <button className="btn lg" disabled>Sold out</button>
                : <Link className="btn primary lg" to={booker.to(kind, item)}>Book now <ArrowRight size={18} className="arrow" /></Link>}
              <button className="btn lg" onClick={() => booker.share(kind, item)}><Share2 size={17} /> Share</button>
            </div>
            )}
            {!user && kind !== "space" && <p className="hint" style={{ marginTop: 12 }}>No account needed. <Link to="/login" style={{ color: "var(--ice)" }}>Sign in</Link> if you'd like e-tickets and loyalty points.</p>}
          </motion.div>
        </div>
      )}
      {item && (
        <ExploreLinks exclude={back} title="More at DQD Gaming Hub" extra={[
          kind === "game" && item.category_slug
            ? { to: `/games?category=${item.category_slug}`, label: `More ${item.category_name || "games"}`, text: "Other games in this category" }
            : { to: back, label: `All ${META[kind].noun}`, text: META[kind].head },
        ]} />
      )}
      {booker.el}
      <style>{`.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-items:start}@media(max-width:860px){.detail-grid{grid-template-columns:1fr;gap:24px}}`}</style>
    </section>
  );
}
