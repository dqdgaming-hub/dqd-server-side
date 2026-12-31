import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Box, CalendarCheck, Footprints, Layers3, RotateCcw, Ticket, X } from "lucide-react";
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ThemeToggle } from "../../components/Layout";
import { FallbackImg, fallbackImage, Logo } from "../../components/ui";
import { api } from "../../lib/api";
import { bookPath } from "../../lib/booking";
import { useAuth } from "../../lib/context";
import { breadcrumbLd, pageMeta, trailFor, useSeo } from "../../lib/seo";
import { trackVisit } from "../../lib/visitor";
import FloorPlan2D from "../../live/FloorPlan2D";
import { VIEWS, ZONE_FILTERS } from "../../live/layout";
import { clock, fmtDuration, isService, matchesFilter, MODE_LABEL, sessionSeconds, STATUS, statusWord, summarize, zoneLabel } from "../../live/logic";
import { useLive } from "../../live/useLive";
import WalkHud from "../../live/WalkHud";

const CafeView = lazy(() => import("../../live/CafeView")); // three.js comes with this one

function webglAvailable() {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

/** If the 3D view throws (old graphics chip, driver trouble), the drawn floor plan takes its place. */
class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn("3D view failed, showing the floor plan", err); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function useMedia(q) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const f = (e) => setM(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}

const ZONE_ORDER = [["ps5", "PS5 zone"], ["theatre", "Theatre"], ["pool", "Pool table"], ["counter", "Food & help"]];
const hour12 = (h) => (h === undefined || h === null ? "" : `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`);
const bookable = (s) => !isService(s) && !s.frozen && s.status !== "maintenance";
const people = (s) => `${s.players} ${s.kind === "stream" ? (s.players > 1 ? "people" : "person") : `player${s.players > 1 ? "s" : ""}`}`;

function ConnBadge({ conn }) {
  if (conn === "live") return <span className="lv-live"><i /> LIVE</span>;
  return <span className="lv-live poll" title={conn === "polling" ? "No live connection right now. The page asks for news every 15 seconds." : undefined}><i /> {conn === "polling" ? "EVERY 15 S" : "CONNECTING"}</span>;
}

/** The answer most people come for, in one line: how many places are free, and until when we are open. */
function NowStrip({ cafe, summary, known }) {
  const open = cafe ? cafe.open : true;
  const title = !known ? "Checking what's free…" : !open ? (cafe.closed_today ? "Closed today" : "Closed right now") : summary.overall === "full" ? "Every place is in use" : `${summary.available} of ${summary.total} places free now`;
  const sub = !known ? "" : !open ? (cafe.closed_today && cafe.note) || `We open at ${hour12(cafe.open_hour)}` : cafe ? `Open till ${hour12(cafe.close_hour)}` : "";
  const counts = [["Free", summary.available, "available"], ["In use", summary.occupied, "occupied"], ["Booked", summary.reserved, "reserved"], ["Back soon", summary.maintenance, "maintenance"]].filter(([, n], i) => i < 3 || n);
  return (
    <div className="lv-now" role="status" aria-live="polite">
      <p><b>{title}</b>{sub && <small>{sub}</small>}</p>
      {known && open && <ul>{counts.map(([l, n, st]) => <li key={l} style={{ "--st": STATUS[st].color }}><i /><b>{n}</b> {l}</li>)}</ul>}
    </div>
  );
}

/** Everything about one place, with the way to book it or to walk there. */
function StationCard({ s, now, user, onClose, onWalk }) {
  const st = STATUS[s.status] || STATUS.closed, secs = sessionSeconds(s, Math.max(now, Date.now())), busy = s.status === "occupied";
  const game = s.game?.title || (s.kind === "ps5" ? s.activity : "");
  const rows = [
    busy && game ? ["Playing", s.game?.category ? `${game} · ${s.game.category}` : game] : null,
    !isService(s) && (s.modes || []).length > 1 && busy ? ["Set up as", MODE_LABEL[s.mode] || "PS5"] : null,
    !isService(s) ? ["Seats", busy && s.players ? `${s.capacity} · ${people(s)} now` : `${s.capacity} · groups up to 10`] : null,
    busy && !isService(s) && s.session_started_at ? ["Started", `${clock(s.session_started_at)}${secs ? ` · ${fmtDuration(secs)} ago` : ""}`] : null,
    s.activity && !(busy && game === s.activity) ? [isService(s) ? "Now" : s.kind === "stream" && busy ? "Showing" : s.status === "reserved" ? "Booked for" : "Now", s.activity] : null,
    s.expected_free_at && !s.frozen ? [s.status === "reserved" ? "Booked until" : s.status === "maintenance" ? "Back at" : "Free at about", clock(s.expected_free_at)] : null,
    isService(s) && s.status !== "closed" ? ["Orders", "At the counter. We bring them to your seat."] : null,
  ].filter(Boolean);
  return (
    <div className="lv-card" style={{ "--st": st.color }}>
      <div className="lv-card-head">
        <div><h3>{s.name}</h3><span className="lv-chip"><i />{statusWord(s, now)}</span>{s.booked && <span className="lv-chip" style={{ "--st": "var(--primary)" }}><Ticket size={12} aria-hidden="true" /> Booked online</span>}</div>
        <button type="button" className="btn icon ghost" onClick={onClose} aria-label="Close details"><X size={18} /></button>
      </div>
      {busy && s.game && <FallbackImg className="lv-cover" src={s.game.image} fallback={fallbackImage("game", s.game)} alt="" loading="lazy" />}
      {rows.length > 0 && <dl className="lv-dl">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <div className="lv-card-foot">
        {bookable(s) && <Link className="btn primary" to={bookPath(user, s.kind === "stream" ? "space" : "game")}><CalendarCheck size={17} aria-hidden="true" /> {s.status === "available" ? "Book this" : "Book for later"}</Link>}
        {onWalk && <button type="button" className="btn" onClick={() => onWalk(s.code)}><Footprints size={17} aria-hidden="true" /> Walk there</button>}
      </div>
    </div>
  );
}

/** The same information as the picture, in words: every place with its status and a Book button. */
function PlaceList({ stations, filter, setFilter, selected, flash, now, user, onPick, phone }) {
  const shown = phone ? stations : stations.filter((s) => matchesFilter(s, filter));
  return (
    <aside className="lv-side" aria-label="All places">
      {!phone && <div className="lv-filters" role="group" aria-label="Show">{ZONE_FILTERS.map((f) => <button key={f.key} type="button" aria-pressed={filter === f.key} className={filter === f.key ? "on" : ""} onClick={() => setFilter(f.key)}>{f.label}</button>)}</div>}
      <div className="lv-list">
        {ZONE_ORDER.map(([z, label]) => {
          const list = shown.filter((s) => s.zone === z);
          if (!list.length) return null;
          return (
            <section key={z}>
              <h2>{z === "theatre" ? "Private screen" : label}</h2>
              {list.map((s) => (
                <div key={s.code} className={`lv-row ${selected === s.code ? "on" : ""} ${flash === s.code ? "flash" : ""}`} style={{ "--st": (STATUS[s.status] || STATUS.closed).color }}>
                  <button type="button" className="lv-row-main" onClick={() => onPick(s.code)}>
                    <i /><span><b>{s.name}</b><small><em>{statusWord(s, now)}</em>{[s.status === "occupied" && !isService(s) && s.players ? people(s) : "", s.status === "occupied" && s.mode === "simulator" ? "Racing sim" : "", s.game?.title || s.activity].filter(Boolean).map((t) => ` · ${t}`)}</small></span>
                  </button>
                  {bookable(s) && <Link className={`btn sm ${s.status === "available" ? "primary" : ""}`} to={bookPath(user, s.kind === "stream" ? "space" : "game")} aria-label={`Book ${s.name}`}>Book</Link>}
                </div>
              ))}
            </section>
          );
        })}
        {stations.length > 0 && !shown.length && <p className="hint">Nothing matches this right now.</p>}
      </div>
      <p className="lv-note">What you see follows our booking calendar and the staff&apos;s updates. No cameras, no customer names: the people in the picture are drawn.</p>
    </aside>
  );
}

const WALKED = "dqd-walked";
const readWalked = () => { try { return localStorage.getItem(WALKED) === "1"; } catch { return false; } };

export default function LivePage() {
  const { user } = useAuth(), nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const phone = useMedia("(max-width: 860px)"), touch = useMedia("(pointer: coarse)"), reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [works, setWorks] = useState(webglAvailable);
  const walking = works && params.get("view") === "walk";
  const [flash, setFlash] = useState(null);
  const live = useLive({ onEvent: (e) => { if (e.station?.code) { setFlash(e.station.code); setTimeout(() => setFlash(null), 2200); } } });
  const [zone, setZone] = useState("overview"), [selected, setSelected] = useState(null), [hovered, setHovered] = useState(null), [filter, setFilter] = useState("all");
  const [ready, setReady] = useState(false), [place, setPlace] = useState(null), [eye, setEye] = useState(phone || touch), [full, setFull] = useState(false), [walked, setWalked] = useState(readWalked), [note, setNote] = useState("");
  const [now, setNow] = useState(Date.now()), [menu, setMenu] = useState(null);
  const cafe = useRef(null), hud = useRef({}), spot = useRef(null), came = useRef(false);
  const immersive = walking && (phone || touch || full);
  // Decided once: how much this device can take.
  const [options] = useState(() => ({ phone, touch: phone || touch, reduced, eye, walk: walking, weak: phone || touch || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 }));

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { trackVisit(); }, []);
  useEffect(() => { document.documentElement.classList.add("live-on"); return () => document.documentElement.classList.remove("live-on"); }, []);
  useEffect(() => { document.documentElement.classList.toggle("lv-lock", immersive); return () => document.documentElement.classList.remove("lv-lock"); }, [immersive]);
  useSeo({ ...pageMeta("/live"), jsonLd: breadcrumbLd(trailFor("/live")) });

  const { stations, cafe: hours } = live, summary = live.summary || summarize(stations), open = hours ? hours.open : true;
  const sel = stations.find((s) => s.code === selected) || null, here = stations.find((s) => s.code === place) || null;

  /* ───── walking ───── */
  const enter = useCallback((to = null) => { spot.current = to; came.current = true; setSelected(null); setParams({ view: "walk" }); }, [setParams]);
  const leave = useCallback(() => { setFull(false); if (came.current) { came.current = false; nav(-1); } else setParams({}, { replace: true }); }, [nav, setParams]);
  useEffect(() => {
    if (!ready) return;
    cafe.current?.mode(walking ? "walk" : "over", spot.current); spot.current = null;
    if (walking) document.querySelector(".lv-host")?.focus({ preventScroll: true }); else { setZone("overview"); setPlace(null); }
  }, [walking, ready]);
  useEffect(() => { cafe.current?.eye(eye); }, [eye, ready]);
  useEffect(() => { // the board over the counter shows the real menu
    if (walking && !menu) api.get("/menu", { silent: true }).then((r) => setMenu((r.data.items || r.data || []).filter((m) => m.price).slice(0, 8).map((m) => ({ name: m.name, price: Math.round(m.price) })))).catch(() => setMenu([]));
  }, [walking, menu]);
  const say = useRef(0);
  const tell = useCallback((text, ms = 3000) => { setNote(text); clearTimeout(say.current); say.current = setTimeout(() => setNote(""), ms); }, []);
  const learned = useCallback(() => {
    if (readWalked()) return;
    setWalked(true); tell("White dots show what you can use: sit down, play, take a drink.", 6000);
    try { localStorage.setItem(WALKED, "1"); } catch { /* private window */ }
  }, [tell]);
  useEffect(() => () => clearTimeout(say.current), []);
  useEffect(() => {
    if (!walking) return undefined;
    const f = (e) => {
      if (e.defaultPrevented || document.querySelector(".overlay, .tour-layer")) return;
      if (e.key === "Escape") { if (cafe.current?.stop()) return; if (full && !phone && !touch) setFull(false); else leave(); }
      else if (e.key === "Enter" && here && bookable(here) && !cafe.current?.doing?.use && (document.activeElement === document.body || document.activeElement?.classList.contains("lv-host"))) nav(bookPath(user, here.kind === "stream" ? "space" : "game"));
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [walking, full, phone, touch, leave, here, nav, user]);

  /* ───── looking from above ───── */
  const pick = useCallback((code) => {
    if (walking) { if (code) cafe.current?.goTo(code); return; }
    setSelected(code); if (code) cafe.current?.pick(code);
  }, [walking]);
  useEffect(() => { cafe.current?.dim(filter === "all" ? null : stations.filter((s) => !matchesFilter(s, filter)).map((s) => s.code)); }, [filter, stations, ready]);
  const close = () => { setSelected(null); cafe.current?.view(zone); };
  const look = (key) => { setZone(key); setSelected(null); cafe.current?.view(key); };

  const zones = useMemo(() => Object.entries(VIEWS).filter(([k]) => k !== "top").map(([k, v]) => [k, k === "theatre" || k === "pool" ? zoneLabel(stations, k, v.label) : v.label]), [stations]);
  const bookTo = (s) => bookPath(user, s.kind === "stream" ? "space" : "game");
  const chips = works && !walking && <div className="lv-zones" role="group" aria-label="Look at">{zones.map(([k, label]) => <button key={k} type="button" aria-pressed={zone === k} className={zone === k ? "on" : ""} onClick={() => look(k)}>{label}</button>)}</div>;
  const plan = <FloorPlan2D stations={stations} selected={selected} onSelect={pick} filter={filter} now={now} open={open} />;

  return (
    <div className={`lv ${phone ? "is-phone" : ""} ${walking ? "walking" : ""} ${immersive ? "immersive" : ""}`}>
      <header className="lv-head">
        <Link to="/" className="lv-back" aria-label="Back to home"><ArrowLeft size={19} /></Link>
        {!phone && <Link to="/" aria-label="DQD Gaming Hub home"><Logo size={30} /></Link>}
        <h1>Live café</h1>
        <ConnBadge conn={live.conn} />
        <div className="lv-head-actions">{!phone && <ThemeToggle />}<Link className="btn primary" to={bookPath(user)}><CalendarCheck size={17} aria-hidden="true" /> {phone ? "Book" : "Book a slot"}</Link></div>
      </header>

      <NowStrip cafe={hours} summary={summary} known={stations.length > 0} />

      <div className="lv-body">
        <section className="lv-stage" aria-label={works ? "The café in 3D" : "Floor plan of the café"}>
          {works ? (
            <SceneBoundary onFail={() => setWorks(false)}>
              <Suspense fallback={<div className="lv-opening" role="status"><span className="lv-bar"><span>Opening the café…</span><i style={{ transform: "scaleX(.04)" }} /></span></div>}>
                <CafeView stations={stations} open={open} menu={menu} options={options} cafeRef={cafe}
                  labels={walking ? null : { selected, hovered, filter: phone ? "all" : filter, now, onPick: pick, onZone: look }}
                  on={{ ready: () => setReady(true), fail: () => setWorks(false), pick, hover: setHovered, place: setPlace, step: (...a) => hud.current.step?.(...a), staff: () => tell("Staff only. Order at the counter, we bring it to your seat."), walked: learned, doing: (d) => hud.current.doing?.(d), power: (p) => hud.current.power?.(p), note: tell }} />
              </Suspense>
            </SceneBoundary>
          ) : <>{plan}<p className="lv-flat">The 3D walk needs a newer phone or browser, so here is our floor plan.</p></>}

          {works && !immersive && (
            <div className="lv-switch" role="group" aria-label="View">
              <button type="button" aria-pressed={!walking} className={walking ? "" : "on"} onClick={() => walking && leave()}><Box size={16} aria-hidden="true" /> 3D</button>
              <button type="button" aria-pressed={walking} className={walking ? "on" : ""} onClick={() => !walking && enter(selected)}><Footprints size={16} aria-hidden="true" /> 4D walk</button>
            </div>
          )}
          {ready && works && !walking && (
            <>
              <div className="lv-tools">
                <button type="button" className={`lv-round ${zone === "top" ? "on" : ""}`} aria-pressed={zone === "top"} onClick={() => look(zone === "top" ? "overview" : "top")} aria-label="Look straight down" title="Look straight down"><Layers3 size={19} /></button>
                {!phone && <button type="button" className="lv-round" onClick={() => look("overview")} aria-label="Show the whole café" title="Show the whole café"><RotateCcw size={18} /></button>}
              </div>
              <div className="lv-foot">
                {!phone && chips}
                <button type="button" className="btn primary lv-enter" onClick={() => enter(selected)}><Footprints size={20} aria-hidden="true" /> {sel && !phone ? "Walk there" : "Walk inside"}</button>
              </div>
            </>
          )}
          {ready && walking && cafe.current && (
            <WalkHud cafe={cafe.current} hud={hud} stations={stations} place={place} now={now} open={open} hours={hour12(hours?.close_hour)} phone={phone || touch} touch={phone || touch} eye={eye} onEye={() => setEye((v) => !v)}
              full={full} onFull={() => setFull((v) => !v)} onLeave={leave} bookTo={bookTo} walked={walked} onHint={learned} note={note} />
          )}
          <AnimatePresence>
            {sel && !phone && !walking && (
              <motion.div className="lv-card-float" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.2 }}>
                <StationCard s={sel} now={now} user={user} onClose={close} />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
        {phone && chips}
        <PlaceList stations={stations} filter={filter} setFilter={setFilter} selected={selected} flash={flash} now={now} user={user} onPick={pick} phone={phone} />
      </div>

      <AnimatePresence>
        {sel && phone && !walking && (
          <motion.div className="lv-sheet" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", bounce: 0.12, duration: 0.4 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 80 && close()}>
            <span className="lv-sheet-grip" aria-hidden="true" />
            <StationCard s={sel} now={now} user={user} onClose={close} onWalk={works ? enter : null} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
