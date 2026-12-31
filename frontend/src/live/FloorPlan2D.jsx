import { FLOOR, STATIONS } from "./layout";
import { fmtDuration, isService, MAX_GROUP, matchesFilter, sessionSeconds, STATUS, statusLabel, zoneLabel } from "./logic";
import { THEATRE } from "./walk/plan";

/**
 * Illustrated top-down plan of the café — the 2D view (and the fallback when WebGL isn't available).
 * Drawn in metres from layout.js, so it always matches the 3D scene. Every place is clickable / keyboard
 * focusable and shows its status in words, not colour only. People appear on the seats that are in use.
 */
const W = FLOOR.width;
const D = FLOOR.depth;
const X = (x) => x + W / 2;
const Z = (z) => z + D / 2;
const SKIN = ["#f1c7a5", "#d9a37c", "#a8714d", "#7a4b2f"];
const SHIRT = ["#29AAE4", "#f97316", "#a855f7", "#22c55e", "#ef4444", "#eab308", "#ec4899", "#14b8a6"];
/** SVG text drawn at 40x then scaled down: browsers clamp tiny font sizes (we work in metres), which garbles text. */
const K = 40;
function T({ x = 0, y = 0, size = 0.22, anchor, className, fill, children }) {
  return (
    <text x={x * K} y={y * K} transform={`scale(${1 / K})`} textAnchor={anchor} className={className} style={{ fontSize: size * K, fill }}>
      {children}
    </text>
  );
}
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

/** Little top-down person (shoulders + head) facing `rot` degrees (0 = up the plan). */
function Person({ x, y, rot = 0, i = 0, cue = false }) {
  return (
    <g className="pl-person" transform={`translate(${x} ${y}) rotate(${rot})`}>
      <ellipse rx="0.2" ry="0.12" fill={SHIRT[i % SHIRT.length]} />
      <circle cy="-0.02" r="0.1" fill={SKIN[(i * 3) % SKIN.length]} />
      <path d="M-0.07 -0.06 a0.08 0.08 0 0 1 0.14 0" fill="#1f2937" />
      {cue && <line x1="0.05" y1="-0.1" x2="0.35" y2="-1.1" className="pl-cue" />}
    </g>
  );
}

/** People without a seat, standing in a small grid and pacing a little (CSS, so it costs nothing). */
function Standing({ n, x0, y0, cols = 4, gap = 0.27, seed = 0 }) {
  return Array.from({ length: n }, (_, k) => (
    <g key={k} className="pl-walker" style={{ animationDelay: `${-((k * 0.7 + seed) % 3)}s`, animationDirection: k % 2 ? "alternate-reverse" : "alternate" }}>
      <Person x={x0 + (k % cols) * gap} y={y0 + Math.floor(k / cols) * gap * 1.25} rot={k % 2 ? 160 : 20} i={k + seed} />
    </g>
  ));
}

function Pad({ s, w, h, x, y, sel }) {
  const st = STATUS[s.status] || STATUS.closed;
  return (
    <g>
      {sel && <rect x={x - w / 2 - 0.12} y={y - h / 2 - 0.12} width={w + 0.24} height={h + 0.24} rx="0.32" className="pl-sel" style={{ stroke: st.color }} />}
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="0.22" className={`pl-pad ${s.status === "occupied" ? "busy" : ""}`}
        style={{ fill: st.soft, stroke: st.color }} />
      {s.frozen && <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="0.22" fill="url(#pl-hatch)" />}
    </g>
  );
}

/** Status chip: name, status in words, then players / timing / game. */
function Chip({ s, x, y, now, w = 2.5 }) {
  const st = STATUS[s.status] || STATUS.closed;
  const secs = sessionSeconds(s, now);
  const extra = s.frozen ? "Switched off for maintenance"
    : isService(s) ? s.activity
    : s.status === "occupied" ? [s.players ? `${s.players} player${s.players === 1 ? "" : "s"}` : "", secs ? fmtDuration(secs) : "", s.expected_free_at ? `till ${clock(s.expected_free_at)}` : ""].filter(Boolean).join(" · ")
    : s.status === "reserved" ? (s.starts_at ? `Booked · starts ${clock(s.starts_at)}` : s.expected_free_at ? `till ${clock(s.expected_free_at)}` : "Reserved")
    : s.status === "available" ? `Free · up to ${s.capacity}` : "";
  const stacked = w < 2.2; // narrow chips (PS5 bays): name / status / details on their own lines
  const h = stacked ? (extra ? 1.0 : 0.74) : extra ? 0.78 : 0.5;
  const maxChars = Math.floor((w - 0.55) / 0.085);
  const top = -h / 2;
  return (
    <g transform={`translate(${x} ${y})`} className="pl-chip">
      <rect x={-w / 2} y={top} width={w} height={h} rx="0.2" style={{ stroke: st.color }} />
      <circle cx={-w / 2 + 0.25} cy={top + (stacked || extra ? 0.24 : h / 2)} r="0.08" fill={st.color} className={s.status === "occupied" ? "pl-blink" : ""} />
      <T x={-w / 2 + 0.42} y={top + (stacked || extra ? 0.31 : 0.32)} size={stacked ? 0.18 : 0.22} className="pl-chip-name">{s.name.length > (stacked ? 14 : 18) ? `${s.name.slice(0, stacked ? 13 : 17)}…` : s.name}</T>
      {stacked
        ? <T x={-w / 2 + 0.42} y={top + 0.58} size={0.16} className="pl-chip-status" fill={st.color}>{statusLabel(s).toUpperCase()}</T>
        : <T x={w / 2 - 0.15} y={top + (extra ? 0.31 : 0.32)} size={0.16} anchor="end" className="pl-chip-status" fill={st.color}>{statusLabel(s).toUpperCase()}</T>}
      {extra && <T x={-w / 2 + 0.42} y={top + (stacked ? 0.84 : 0.6)} size={0.16} className="pl-chip-extra">{extra.length > maxChars ? `${extra.slice(0, maxChars - 1)}…` : extra}</T>}
    </g>
  );
}

function Station({ s, selected, filter, onSelect, children }) {
  const dim = !matchesFilter(s, filter);
  return (
    <g className={`pl-st ${selected ? "on" : ""} ${dim ? "dim" : ""}`} onClick={() => onSelect?.(s.code)} role="button" tabIndex={0}
      aria-label={`${s.name}: ${statusLabel(s)}${s.frozen ? ", under maintenance" : ""}`} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect?.(s.code))}>
      {children}
    </g>
  );
}

function Ps5({ s, selected, filter, onSelect, now }) {
  const p = STATIONS[s.code];
  const cx = X(p.x), cy = Z(p.z);
  const sim = (s.modes || []).includes("simulator");
  const busy = s.status === "occupied";
  const n = busy ? Math.min(s.players || 1, MAX_GROUP) : 0;
  const driving = busy && s.mode === "simulator";
  const onSofa = Math.min(sim ? 2 : 3, Math.max(0, n - (driving ? 1 : 0)));
  const standing = Math.max(0, n - onSofa - (driving ? 1 : 0));
  const sofaX = cx + (sim ? 0.28 : 0);
  const sofaW = sim ? 1.1 : 1.45;
  const spots = onSofa === 1 ? [0] : onSofa === 2 ? [-0.3, 0.3] : [-0.45, 0, 0.45];
  return (
    <Station s={s} selected={selected} filter={filter} onSelect={onSelect}>
      <Pad s={s} w={1.62} h={2.7} x={cx} y={cy} sel={selected} />
      {/* TV on the wall, glowing with the game when in use */}
      <rect x={cx - 0.68} y={Z(-5.42)} width="1.36" height="0.12" rx="0.04" className={`pl-tv ${busy ? "on" : ""}`} />
      {busy && <path d={`M${cx - 0.6} ${Z(-5.3)} L${cx + 0.6} ${Z(-5.3)} L${cx + 0.95} ${Z(-4.5)} L${cx - 0.95} ${Z(-4.5)} Z`} className="pl-beam" />}
      {busy && (s.game?.title || s.activity) && <T x={cx} y={Z(-4.72)} size={0.19} anchor="middle" className="pl-game">{(s.game?.title || s.activity).slice(0, 16)}</T>}
      <rect x={cx - 0.55} y={Z(-4.95)} width="1.1" height="0.32" rx="0.06" className="pl-unit" />
      {sim && (
        <g className="pl-rig">
          <rect x={cx - 0.78} y={cy - 0.98} width="0.55" height="1.25" rx="0.1" />
          <circle cx={cx - 0.5} cy={cy - 0.66} r="0.16" className="pl-wheel" />
        </g>
      )}
      <g className="pl-sofa">
        <rect x={sofaX - sofaW / 2} y={cy + 0.4} width={sofaW} height="0.72" rx="0.14" />
        <rect x={sofaX - sofaW / 2} y={cy + 0.96} width={sofaW} height="0.16" rx="0.06" className="pl-sofa-back" />
      </g>
      {driving && <Person x={cx - 0.5} y={cy - 0.1} i={1} />}
      {spots.slice(0, onSofa).map((dx, i) => <Person key={i} x={sofaX + dx} y={cy + 0.72} i={i + 2} />)}
      {standing > 0 && <Standing n={standing} x0={sim ? cx - 0.08 : cx - 0.42} y0={cy - 0.4} cols={sim ? 3 : 4} seed={s.code.length} />}
      {s.frozen && <Cone x={cx} y={cy - 0.2} />}
      <Chip s={s} x={cx} y={cy + 1.95} now={now} w={1.72} />
    </Station>
  );
}

function Cone({ x, y }) {
  return (
    <g className="pl-cone" transform={`translate(${x} ${y})`}>
      <path d="M0 -0.32 L0.26 0.22 L-0.26 0.22 Z" />
      <rect x="-0.3" y="0.2" width="0.6" height="0.08" rx="0.03" />
      <path d="M-0.12 -0.06 L0.12 -0.06" className="pl-cone-band" />
    </g>
  );
}

function Theatre({ s, selected, filter, onSelect, now }) {
  const p = STATIONS[s.code];
  const cx = X(p.x), cy = Z(p.z);
  const busy = s.status === "occupied";
  const total = busy ? Math.min(s.players || 1, MAX_GROUP) : 0;
  const n = Math.min(total, 8);
  const rows = [0.7, -0.75]; // front row nearest the screen (screen on the right, seats face it)
  const cols = [-0.6, 0.23, 1.07, 1.9];
  const seats = rows.flatMap((dx) => cols.map((dz) => [cx + dx, cy + dz]));
  return (
    <Station s={s} selected={selected} filter={filter} onSelect={onSelect}>
      <Pad s={s} w={4.9} h={4.7} x={cx} y={cy + 0.05} sel={selected} />
      <rect x={cx + 2.36} y={cy - 0.7} width="0.14" height="2.9" rx="0.05" className={`pl-tv ${busy ? "on" : ""}`} />
      {busy && <path d={`M${cx + 2.3} ${cy - 0.6} L${cx + 2.3} ${cy + 2.1} L${cx + 1.2} ${cy + 2.5} L${cx + 1.2} ${cy - 1.0} Z`} className="pl-beam" />}
      <rect x={cx - 1.2} y={cy - 1.0} width="0.9" height="3.3" rx="0.1" className="pl-riser" />
      {seats.map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 0.3} y={y - 0.32} width="0.6" height="0.64" rx="0.14" className={`pl-seat ${i < n ? "taken" : ""}`} />
          <rect x={x - 0.36} y={y - 0.32} width="0.12" height="0.64" rx="0.05" className="pl-seat-back" />
          {i < n && <Person x={x + 0.04} y={y} rot={90} i={i} />}
        </g>
      ))}
      {total > n && <Standing n={total - n} x0={cx - 1.9} y0={cy - 0.5} cols={1} gap={0.42} seed={7} />}
      <T x={cx + 2.2} y={cy - 0.85} size={0.18} anchor="end" className="pl-small">SCREEN ▸</T>
      {busy && s.activity && <T x={cx + 0.4} y={cy - 1.3} size={0.2} anchor="middle" className="pl-game">{s.activity.length > 26 ? `${s.activity.slice(0, 25)}…` : s.activity}</T>}
      {s.frozen && <Cone x={cx + 0.4} y={cy + 0.6} />}
      <Chip s={s} x={cx} y={cy - 2.0} now={now} w={3.6} />
    </Station>
  );
}

function Pool({ s, selected, filter, onSelect, now }) {
  const p = STATIONS[s.code];
  const cx = X(p.x), cy = Z(p.z);
  const busy = s.status === "occupied";
  const n = busy ? Math.min(4, s.players || 1) : 0;
  const extra = busy ? Math.max(0, Math.min(s.players || 1, MAX_GROUP) - 4) : 0;
  const around = [[-1.0, 0.3, 90], [1.0, -0.5, -90], [0.1, 1.75, 0], [-0.2, -1.8, 180]];
  const balls = ["#f5c518", "#1f4fd8", "#d62828", "#5b2a86", "#f77f00", "#1b7f3b", "#111", "#f5c518", "#1f4fd8", "#d62828"];
  return (
    <Station s={s} selected={selected} filter={filter} onSelect={onSelect}>
      <Pad s={s} w={3.6} h={5.2} x={cx} y={cy} sel={selected} />
      <rect x={cx - 0.72} y={cy - 1.34} width="1.44" height="2.68" rx="0.12" className="pl-rail" />
      <rect x={cx - 0.6} y={cy - 1.22} width="1.2" height="2.44" rx="0.04" className="pl-felt" />
      {[[-0.6, -1.22], [0.6, -1.22], [-0.6, 1.22], [0.6, 1.22], [-0.62, 0], [0.62, 0]].map(([x, y], i) => <circle key={i} cx={cx + x} cy={cy + y} r="0.07" className="pl-pocket" />)}
      {balls.map((c, i) => {
        const row = i < 1 ? 0 : i < 3 ? 1 : i < 6 ? 2 : 3;
        const k = [0, 0, 1, 0, 1, 2, 0, 1, 2, 3][i];
        return <circle key={i} cx={cx + (k - row / 2) * 0.09} cy={cy - 0.6 - row * 0.08} r="0.04" fill={c} />;
      })}
      <circle cx={cx} cy={cy + 0.7} r="0.045" fill="#f8f8f2" />
      {around.slice(0, n).map(([dx, dy, r], i) => <Person key={i} x={cx + dx} y={cy + dy} rot={r} i={i + 4} cue={i === 0} />)}
      {extra > 0 && <Standing n={extra} x0={cx - 1.45} y0={cy - 2.25} cols={2} gap={2.9} seed={4} />}
      {s.frozen && <Cone x={cx} y={cy} />}
      <Chip s={s} x={cx} y={cy + 2.95} now={now} w={2.9} />
    </Station>
  );
}

function Counter({ counter, kitchen, selected, filter, onSelect, now }) {
  const c = STATIONS["COUNTER-01"], k = STATIONS["KITCHEN-01"];
  const stools = Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI * 1.5 + (i - 2.5) * 0.36;
    return [X(c.x) + Math.cos(a) * 2.45, Z(c.z) - Math.sin(a) * 1.55];
  });
  return (
    <>
      <rect x={X(-1.8)} y={Z(-5.5)} width="4.2" height="2.9" className="pl-tiles" />
      {kitchen && (
        <Station s={kitchen} selected={selected === kitchen.code} filter={filter} onSelect={onSelect}>
          <Pad s={kitchen} w={4.0} h={2.7} x={X(k.x)} y={Z(k.z)} sel={selected === kitchen.code} />
          <rect x={X(k.x) - 1.8} y={Z(k.z) - 1.36} width="3.6" height="0.62" rx="0.06" className="pl-steel" />
          {[-1.0, -0.6].map((dx) => [-0.12, 0.12].map((dy) => <circle key={`${dx}${dy}`} cx={X(k.x) + dx} cy={Z(k.z) - 1.05 + dy} r="0.08" className="pl-burner" />))}
          <rect x={X(k.x) + 1.18} y={Z(k.z)} width="0.75" height="0.7" rx="0.05" className="pl-steel" />
          <rect x={X(k.x) - 1.1} y={Z(k.z) + 0.3} width="1.4" height="0.7" rx="0.05" className="pl-steel" />
          <Chip s={kitchen} x={X(k.x)} y={Z(k.z) + 0.05} now={now} w={2.9} />
        </Station>
      )}
      {counter && (
        <Station s={counter} selected={selected === counter.code} filter={filter} onSelect={onSelect}>
          <Pad s={counter} w={4.6} h={2.9} x={X(c.x)} y={Z(c.z)} sel={selected === counter.code} />
          <ellipse cx={X(c.x)} cy={Z(c.z)} rx="2" ry="1.15" className="pl-counter" />
          <ellipse cx={X(c.x)} cy={Z(c.z)} rx="1.45" ry="0.62" className="pl-counter-in" />
          {stools.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.19" className="pl-stool" />)}
          <Chip s={counter} x={X(c.x)} y={Z(c.z) + 0.02} now={now} w={2.75} />
        </Station>
      )}
    </>
  );
}

/** Outside the entrance: the carrom corner (decoration — people hang out there while the café is open). */
function CarromCorner2D({ open }) {
  const x = X(3.7), y = D + 1.0;
  return (
    <g className="pl-carrom" aria-hidden="true">
      <rect x={x - 1.6} y={y - 0.62} width="3.2" height="1.3" rx="0.12" className="pl-patio" />
      <rect x={x - 0.32} y={y - 0.32} width="0.64" height="0.64" rx="0.05" className="pl-carrom-frame" />
      <rect x={x - 0.26} y={y - 0.26} width="0.52" height="0.52" className="pl-carrom-top" />
      <circle cx={x} cy={y} r="0.08" className="pl-carrom-ring" />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy]) => <circle key={`${dx}${dy}`} cx={x + dx * 0.22} cy={y + dy * 0.22} r="0.035" fill="#111" />)}
      {open && (
        <>
          <Person x={x} y={y + 0.48} i={13} />
          <Person x={x - 0.48} y={y} rot={90} i={14} />
          <Person x={x} y={y - 0.48} rot={180} i={15} />
          <g className="pl-walker"><Person x={x + 0.72} y={y + 0.32} rot={-60} i={17} /></g>
          <g className="pl-walker" style={{ animationDelay: "-1.3s" }}><Person x={x + 0.78} y={y - 0.3} rot={-120} i={19} /></g>
        </>
      )}
      <T x={x - 1.5} y={y + 0.58} size={0.17} className="pl-small">CARROM CORNER</T>
    </g>
  );
}

export default function FloorPlan2D({ stations, selected, onSelect, filter = "all", now = Date.now(), open = true }) {
  const by = Object.fromEntries(stations.map((s) => [s.code, s]));
  const common = { filter, onSelect, now };
  return (
    <div className="pl-wrap">
      <svg className="pl" viewBox={`-0.6 -0.6 ${W + 1.2} ${D + 2.45}`} role="img" aria-label="Illustrated café floor plan with live status">
        <defs>
          <pattern id="pl-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" className="pl-gridline" /></pattern>
          <pattern id="pl-carpet" width="0.4" height="0.4" patternUnits="userSpaceOnUse"><circle cx="0.2" cy="0.2" r="0.03" className="pl-carpet-dot" /></pattern>
          <pattern id="pl-hatch" width="0.35" height="0.35" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.17" height="0.35" fill="rgba(245,158,11,.22)" /></pattern>
          <radialGradient id="pl-glow"><stop offset="0" stopColor="#29AAE4" stopOpacity=".35" /><stop offset="1" stopColor="#29AAE4" stopOpacity="0" /></radialGradient>
        </defs>
        {/* building */}
        <rect x="-0.18" y="-0.18" width={W + 0.36} height={D + 0.36} rx="0.35" className="pl-wall" />
        <rect x="0" y="0" width={W} height={D} rx="0.22" className="pl-floor" />
        <rect x="0" y="0" width={W} height={D} rx="0.22" fill="url(#pl-grid)" />
        {/* zones */}
        <rect x={X(-8)} y={Z(-5.5)} width="5.4" height="5.1" className="pl-zone ps5" />
        <rect x={X(-8)} y={Z(0.4)} width="5.4" height="5.1" className="pl-zone theatre" />
        <rect x={X(-8)} y={Z(0.4)} width="5.4" height="5.1" fill="url(#pl-carpet)" />
        <rect x={X(3.2)} y={Z(-4.2)} width="4.8" height="7.8" className="pl-zone pool" />
        <line x1={X(-2.6)} y1={Z(-5.5)} x2={X(-2.6)} y2={Z(-2.3)} className="pl-partition" />
        <line x1={X(-2.6)} y1={Z(0.4)} x2={X(-2.6)} y2={Z(5.5)} className="pl-partition" />
        <line x1={X(-8)} y1={Z(0.4)} x2={X(THEATRE.door[0])} y2={Z(0.4)} className="pl-partition" />
        <line x1={X(THEATRE.door[1])} y1={Z(0.4)} x2={X(-2.6)} y2={Z(0.4)} className="pl-partition" />
        <line x1={X(-1.8)} y1={Z(-2.6)} x2={X(2.4)} y2={Z(-2.6)} className="pl-partition glass" />
        <T x={X(-7.75)} y={Z(-0.7)} size={0.26} className="pl-zlabel">PS5 GAMING ZONE</T>
        <g transform={`translate(${X(-7.68)} ${Z(5.3)}) rotate(-90)`}><T size={0.24} className="pl-zlabel">{zoneLabel(stations, "theatre", "Streaming theatre").toUpperCase()}</T></g>
        <T x={X(3.45)} y={Z(-3.85)} size={0.26} className="pl-zlabel">{zoneLabel(stations, "pool", "Pool / snooker").toUpperCase()}</T>
        <T x={X(-1.65)} y={Z(-2.8)} size={0.22} className="pl-zlabel">KITCHEN</T>
        {["PS5-01", "PS5-02", "PS5-03"].map((c) => by[c] && <Ps5 key={c} s={by[c]} selected={selected === c} {...common} />)}
        {by["STREAM-01"] && <Theatre s={by["STREAM-01"]} selected={selected === "STREAM-01"} {...common} />}
        {by["POOL-01"] && <Pool s={by["POOL-01"]} selected={selected === "POOL-01"} {...common} />}
        <Counter counter={by["COUNTER-01"]} kitchen={by["KITCHEN-01"]} selected={selected} {...common} />
        {/* entrance */}
        <rect x={X(-1.2)} y={D - 0.06} width="2.4" height="0.3" className="pl-door" />
        <path d={`M${X(-1.05)} ${D} a1 1 0 0 1 1 -1`} className="pl-swing" />
        <path d={`M${X(1.05)} ${D} a1 1 0 0 0 -1 -1`} className="pl-swing" />
        <circle cx={X(0)} cy={D + 0.55} r="0.9" fill="url(#pl-glow)" />
        <CarromCorner2D open={open} />
        <T x={X(0)} y={D + 0.86} size={0.26} anchor="middle" className="pl-zlabel entry">ENTRANCE</T>
        <g transform={`translate(${W - 0.75} ${D + 0.75})`} className="pl-compass"><circle r="0.36" /><path d="M0 -0.26 L0.1 0.06 L0 0 L-0.1 0.06 Z" /><T y={-0.42} size={0.2} anchor="middle">N</T></g>
      </svg>
    </div>
  );
}
