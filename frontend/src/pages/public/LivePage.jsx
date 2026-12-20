import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Box, CalendarCheck, Eye, Layers3, Map as MapIcon, Radio, RotateCcw, Ticket, Users, Wrench, X } from "lucide-react";
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ThemeToggle } from "../../components/Layout";
import { FallbackImg, fallbackImage, Logo } from "../../components/ui";
import FloorPlan2D from "../../live/FloorPlan2D";
import { STATIONS, VIEWS, ZONE_FILTERS } from "../../live/layout";
import { fmtDuration, isService, matchesFilter, MODE_LABEL, overallText, sessionSeconds, STATUS, statusLabel, summarize, zoneLabel } from "../../live/logic";
import { useLive } from "../../live/useLive";
import { useAuth } from "../../lib/context";
import { useSeo } from "../../lib/seo";
import { trackVisit } from "../../lib/visitor";

const CafeScene = lazy(() => import("../../live/CafeScene"));

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

/** If the 3D scene throws (old GPU, driver issue), fall back to the 2D plan instead of a blank page. */
class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn("3D scene failed, showing 2D plan", err); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function useMedia(q) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const f = (e) => setM(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}

const ZONE_ORDER = [["ps5", "PS5 zone"], ["theatre", "Streaming theatre"], ["pool", "Pool / snooker"], ["counter", "Counter & kitchen"]];

function ConnBadge({ conn }) {
  if (conn === "live") return <span className="lv-live"><i /> LIVE</span>;
  if (conn === "polling") return <span className="lv-live poll" title="Real-time connection unavailable — refreshing every 15 seconds"><i /> UPDATING EVERY 15S</span>;
  return <span className="lv-live poll"><i /> CONNECTING…</span>;
}

const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

function availabilityText(s) {
  if (s.frozen) return "Switched off for maintenance — back soon";
  if (isService(s)) return s.status === "available" ? "Open — order at the counter" : s.status === "occupied" ? "Busy — orders are being prepared" : "Closed right now";
  return { available: "Free now — walk in or book a slot", occupied: "In use — check with the café", reserved: "Reserved", maintenance: "Under maintenance — back soon", closed: "Closed right now" }[s.status] || "Check with the café";
}

function bookLink(s, member) {
  if (s.kind === "stream") return "/#theatre";
  if (member) return "/dashboard/book";
  return s.kind === "pool" ? "/games?category=pool" : "/games";
}

function StationCard({ s, now, onClose, member }) {
  const st = STATUS[s.status] || STATUS.closed;
  const secs = sessionSeconds(s, Math.max(now, Date.now()));
  const busy = s.status === "occupied";
  const game = s.game?.title || (s.kind === "ps5" ? s.activity : "");
  const rows = [
    ["Status", statusLabel(s)],
    !isService(s) && (s.modes || []).length > 1 ? ["Mode", MODE_LABEL[s.mode] || "—"] : null,
    !isService(s) ? ["Players", busy && s.players ? `${s.players}${s.players > s.capacity ? ` (${s.capacity} seated, ${s.players - s.capacity} standing)` : ""}` : `${s.capacity} seats · groups up to 10`] : null,
    busy && game ? ["Game", s.game?.category ? `${game} · ${s.game.category}` : game] : null,
    busy && !isService(s) && s.session_started_at ? ["Started", `${clock(s.session_started_at)} · ${secs ? fmtDuration(secs) : "just now"}`] : null,
    s.status === "reserved" && s.starts_at ? ["Starts", clock(s.starts_at)] : null,
    s.activity && !(busy && game === s.activity) ? [isService(s) ? "Now" : s.kind === "stream" ? (busy ? "Showing" : "Booked for") : s.status === "reserved" ? "Booked for" : "Activity", s.activity] : null,
    s.expected_free_at && !s.frozen ? [s.status === "reserved" ? "Reserved until" : s.status === "maintenance" ? "Back at" : "Expected free", clock(s.expected_free_at)] : null,
    ["Availability", availabilityText(s)],
  ].filter(Boolean);
  return (
    <div className="lv-card" style={{ "--st": st.color }}>
      <div className="lv-card-head">
        <div>
          <span className="lv-card-code">{s.code}</span>
          <h3>{s.name}</h3>
        </div>
        <button className="btn icon sm ghost" onClick={onClose} aria-label="Close details"><X size={16} /></button>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="lv-chip" style={{ "--st": st.color }}><i />{statusLabel(s).toUpperCase()}</span>
        {s.frozen && <span className="lv-chip" style={{ "--st": STATUS.maintenance.color }}><Wrench size={11} /> FROZEN</span>}
        {s.booked && <span className="lv-chip" style={{ "--st": "#29AAE4" }}><Ticket size={11} /> BOOKED ONLINE</span>}
      </div>
      {busy && s.game && <FallbackImg className="lv-cover" src={s.game.image} fallback={fallbackImage("game", s.game)} alt={`${s.game.title} cover`} loading="lazy" />}
      <dl className="lv-dl">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {!isService(s) && s.status === "available" && <Link className="btn primary block" to={bookLink(s, member)}><CalendarCheck size={16} /> Book this</Link>}
    </div>
  );
}

function SceneLoader() {
  return <div className="lv-loading"><span className="lv-spinner" /><span>Building the 3D café…</span></div>;
}

const ZONE_TAGS = [["zone-ps5", "PS5 ZONE", -5.3, 0.05, -1.0], ["zone-theatre", "STREAMING THEATRE", -5.0, 0.05, 4.6], ["zone-kitchen", "KITCHEN", 0.3, 0.05, -2.95],
  ["zone-counter", "MAIN COUNTER", 0.3, 0.05, 2.25], ["zone-pool", "POOL / SNOOKER", 5.6, 0.05, 3.0], ["zone-entrance", "ENTRANCE", 0, 0.05, 6.2], ["zone-carrom", "CARROM CORNER", 3.7, 0.05, 8.9]];
const LABEL_Y = { "PS5-01": 2.3, "PS5-02": 2.95, "PS5-03": 2.3 };

/** DOM labels positioned by the 3D scene (CafeScene → LabelProjector). Always readable text, never colour only. */
function SceneLabels({ stations, labelRef, selected, hovered, filter, now, onSelect, showZones }) {
  const reg = (key, anchor) => (el) => {
    if (!labelRef.current) labelRef.current = new Map();
    if (el) { el.__anchor = anchor; labelRef.current.set(key, el); } else labelRef.current.delete(key);
  };
  return (
    <div className="lv-labels" aria-hidden="true">
      {showZones && ZONE_TAGS.map(([k, t, x, y, z]) => <span key={k} ref={reg(k, [x, y, z])} className="lv-anchor"><span className="lv-zone">{zoneLabel(stations, k.slice(5), t).toUpperCase()}</span></span>)}
      {stations.map((s) => {
        const p = STATIONS[s.code];
        if (!p) return null;
        const st = STATUS[s.status] || STATUS.closed;
        const secs = sessionSeconds(s, now);
        const extra = isService(s) ? s.activity
          : s.frozen ? "Under maintenance"
          : s.status === "occupied" ? [s.players ? `${s.players} player${s.players > 1 ? "s" : ""}` : "", secs ? fmtDuration(secs) : "", s.expected_free_at ? `till ${clock(s.expected_free_at)}` : "", s.mode === "simulator" ? "Simulator" : ""].filter(Boolean).join(" · ")
          : s.status === "reserved" ? (s.starts_at ? `Booked · ${clock(s.starts_at)}` : s.expected_free_at ? `till ${clock(s.expected_free_at)}` : "") : "";
        return (
          <span key={s.code} ref={reg(s.code, [p.x, LABEL_Y[s.code] ?? p.label.y, p.z])} className="lv-anchor">
            <button type="button" tabIndex={-1} className={`lv-tag ${selected === s.code ? "on" : ""} ${hovered === s.code ? "hover" : ""} ${matchesFilter(s, filter) ? "" : "dim"}`} style={{ "--st": st.color }} onClick={() => onSelect(s.code)}>
              <span className="lv-tag-code">{s.code}</span>
              <span className="lv-tag-status"><i />{statusLabel(s).toUpperCase()}</span>
              {extra && <span className="lv-tag-extra">{extra}</span>}
              {!isService(s) && s.status === "occupied" && (s.game?.title || s.activity) && <span className="lv-tag-game">{s.game?.title || s.activity}</span>}
            </button>
          </span>
        );
      })}
    </div>
  );
}

export default function LivePage() {
  const { user } = useAuth();
  const member = user?.role === "user";
  const [flash, setFlash] = useState(null);
  const live = useLive({ onEvent: (e) => { if (e.station?.code) { setFlash(e.station.code); setTimeout(() => setFlash(null), 2200); } } });
  const mobile = useMedia("(max-width: 860px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [webgl] = useState(webglAvailable);
  const quality = useMemo(() => (mobile || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 ? "low" : "high"), [mobile]);
  const [mode, setMode] = useState(webgl ? "3d" : "plan");
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [filter, setFilter] = useState("all");
  const [zone, setZone] = useState("overview");
  const [now, setNow] = useState(Date.now());
  const cam = useRef(null);
  const labelRef = useRef(new Map());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { trackVisit(); }, []);
  useEffect(() => { document.documentElement.classList.add("live-on"); return () => document.documentElement.classList.remove("live-on"); }, []);
  useSeo({
    title: "Live Café — see what's free right now",
    description: "See which PS5 stations, the racing sim, the pool table and the private theatre at DQD Gaming Hub are free right now, in a live 3D view.",
    keywords: ["DQD Gaming live", "PS5 free now Kochi", "gaming cafe availability", "live gaming lounge status"],
  });

  const stations = live.stations;
  const summary = live.summary || summarize(stations);
  const sel = stations.find((s) => s.code === selected) || null;
  const select = useCallback((code) => {
    setSelected(code);
    if (code) cam.current?.focus(code);
  }, []);
  const goZone = (key) => { setZone(key); setSelected(null); cam.current?.view(key); };
  const cafeOpen = live.cafe ? live.cafe.open : true;
  const ui = useMemo(() => ({ selected, hovered, setHovered, onSelect: select, filter, compact: mobile, reduced, zoneTags: !mobile, now, cafeOpen }),
    [selected, hovered, select, filter, mobile, reduced, now, cafeOpen]);
  const updated = live.updated_at ? new Date(live.updated_at) : null;
  const cafe = live.cafe;
  const counts = [
    ["Free", summary.available, "available"], ["In use", summary.occupied, "occupied"], ["Reserved", summary.reserved, "reserved"],
    ["Maintenance", summary.maintenance, "maintenance"],
  ];
  const plan = <FloorPlan2D stations={stations} selected={selected} onSelect={select} filter={filter} now={now} open={cafeOpen} />;

  return (
    <div className={`lv ${mobile ? "is-mobile" : ""}`}>
      <header className="lv-head">
        <Link to="/" className="lv-back" aria-label="Back to home"><ArrowLeft size={18} /></Link>
        <Link to="/" aria-label="DQD Gaming Hub home" className="hide-sm"><Logo size={30} /></Link>
        <div className="lv-title">
          <h1>Live Café</h1>
          <div className="lv-sub"><ConnBadge conn={live.conn} /><span className="hint">{updated ? `Updated ${updated.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" })}` : "Loading…"}</span></div>
        </div>
        <div className="lv-head-actions">
          <ThemeToggle />
          <Link className="btn primary sm" to={member ? "/dashboard/book" : "/games"}><CalendarCheck size={15} /> <span className="hide-sm">Book a slot</span><span className="show-sm">Book</span></Link>
        </div>
      </header>

      <div className="lv-stats" role="status" aria-live="polite">
        <div className={`lv-stat overall ${summary.overall}`}><Radio size={15} /><span><b>{overallText(summary, cafe)}</b><small>{cafe?.closed_today && cafe.note ? cafe.note : `${summary.total} gaming spaces`}</small></span></div>
        {counts.map(([l, n, st]) => <div key={l} className="lv-stat" style={{ "--st": STATUS[st].color }}><i /><span><b>{n}</b><small>{l}</small></span></div>)}
        <div className="lv-stat"><Users size={15} /><span><b>{summary.active_sessions}</b><small>Active sessions</small></span></div>
      </div>

      <div className="lv-body">
        <section className="lv-stage" aria-label="Café floor">
          <div className="lv-canvas">
            {mode === "3d" && webgl ? (
              <SceneBoundary fallback={plan}>
                <Suspense fallback={<SceneLoader />}>
                  <CafeScene stations={stations} ui={ui} cameraRef={cam} labelRef={labelRef} quality={quality} mobile={mobile} />
                  <SceneLabels stations={stations} labelRef={labelRef} selected={selected} hovered={hovered} filter={filter} now={now} onSelect={select} showZones={!mobile} />
                </Suspense>
              </SceneBoundary>
            ) : plan}
            {!stations.length && <div className="lv-loading"><span className="lv-spinner" /><span>Connecting to the café…</span></div>}
          </div>

          <div className="lv-zonebar">
            <div className="lv-zones" role="tablist" aria-label="Camera">
              {Object.entries(VIEWS).filter(([k]) => k !== "top").map(([k, v]) => (
                <button key={k} role="tab" aria-selected={zone === k} className={zone === k ? "on" : ""} onClick={() => goZone(k)} disabled={mode !== "3d"}>{v.label}</button>
              ))}
            </div>
            <div className="lv-tools">
              <button className={`lv-tool ${zone === "top" ? "on" : ""}`} onClick={() => goZone("top")} disabled={mode !== "3d"} title="Top-down view" aria-label="Top-down view"><Layers3 size={16} /></button>
              <button className="lv-tool" onClick={() => goZone("overview")} disabled={mode !== "3d"} title="Reset camera" aria-label="Reset camera"><RotateCcw size={16} /></button>
              {webgl && <button className="lv-tool wide" onClick={() => setMode((m) => (m === "3d" ? "plan" : "3d"))} aria-label={mode === "3d" ? "Show 2D plan" : "Show 3D view"}>{mode === "3d" ? <><MapIcon size={15} /> 2D</> : <><Box size={15} /> 3D</>}</button>}
            </div>
          </div>


          <AnimatePresence>
            {sel && !mobile && (
              <motion.div className="lv-card-float" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.2 }}>
                <StationCard s={sel} now={now} onClose={() => setSelected(null)} member={member} />
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <aside className="lv-side" aria-label="Stations">
          <div className="lv-filters" role="tablist" aria-label="Filter">
            {ZONE_FILTERS.map((f) => <button key={f.key} role="tab" aria-selected={filter === f.key} className={`pill ${filter === f.key ? "ice" : ""}`} onClick={() => setFilter(f.key)}>{f.label}</button>)}
          </div>
          <div className="lv-legend" aria-label="Status colours">{Object.entries(STATUS).map(([k, v]) => <span key={k} style={{ "--st": v.color }}><i />{v.label}</span>)}</div>
          <div className="lv-list">
            {ZONE_ORDER.map(([z, label]) => {
              const list = stations.filter((s) => s.zone === z && matchesFilter(s, filter));
              if (!list.length) return null;
              return (
                <div key={z} className="lv-group">
                  <div className="lv-group-head">{zoneLabel(stations, z, label)}</div>
                  {list.map((s) => {
                    const st = STATUS[s.status] || STATUS.closed;
                    const secs = sessionSeconds(s, now);
                    return (
                      <button key={s.code} className={`lv-row ${selected === s.code ? "on" : ""} ${flash === s.code ? "flash" : ""}`} style={{ "--st": st.color }} onClick={() => select(s.code)}>
                        <span className="lv-row-dot" />
                        <span className="lv-row-main">
                          <b>{s.name}</b>
                          <small>{s.frozen ? "Switched off for maintenance" : [s.code, s.status === "occupied" && s.players ? `${s.players} player${s.players > 1 ? "s" : ""}` : "", s.mode === "simulator" && s.status === "occupied" ? "Simulator" : "", s.game?.title || s.activity, s.status === "reserved" && s.starts_at ? `from ${clock(s.starts_at)}` : ""].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className="lv-row-right">
                          <span className="lv-row-status">{statusLabel(s)}</span>
                          {secs > 0 && <small>{fmtDuration(secs)}</small>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {stations.length > 0 && !stations.some((s) => matchesFilter(s, filter)) && <p className="hint" style={{ padding: 12 }}>Nothing matches this filter right now.</p>}
          </div>
          <p className="lv-note"><Eye size={13} /> Drag to rotate, scroll or pinch to zoom, right-drag (two fingers) to pan. Statuses follow our booking calendar and staff updates as sessions start and end — no cameras or sensors involved. Never shows customer names.</p>
        </aside>
      </div>

      <AnimatePresence>
        {sel && mobile && (
          <motion.div className="lv-sheet" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", bounce: 0.12, duration: 0.4 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 80 && setSelected(null)}>
            <span className="lv-sheet-grip" aria-hidden="true" />
            <StationCard s={sel} now={now} onClose={() => setSelected(null)} member={member} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
