/* Kerala festival artwork for the season layer. Pure SVG; motion is CSS transforms (cheap) or SMIL for cloth.
   Onam: snake boat race, Mahabali, pookalam · Kerala Piravi: coconut palms + boat · Republic / Independence Day:
   waving flag, Ashoka chakra, tricolour kites · Ramadan / Eid: mosque skyline · Diwali: rockets, sky lanterns, rangoli ·
   Vishu: nilavilakku · Easter: hatching chick · Christmas: snowman · Valentine's Day: hearts, rose bouquet, heart
   balloons, "Player 2" controllers · Navaratri & Vijayadashami: marigold toran, Vidyarambham rice plate, books. */
const INK = "#1d2226";
const SAFFRON = "#FF9933";
const GREEN = "#138808";
const NAVY = "#1a237e";
const GOLD = "#f2c14e";

/* ───────── Onam / Kerala ───────── */
export function SnakeBoat({ width = 420 }) {
  const rowers = Array.from({ length: 13 }, (_, i) => 52 + i * 22);
  return (
    <svg viewBox="0 0 420 96" width={width} height={width * 0.23} aria-hidden="true">
      <g className="sa-wave-x"><path d="M-20 80 q20-6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" stroke="#7fd0f2" strokeWidth="3" fill="none" opacity=".7" /></g>
      {rowers.map((x, i) => (
        <g key={x}>
          <line className="sa-oar" style={{ transformOrigin: `${x}px 52px`, animationDelay: `${(i % 2) * 0.02}s` }} x1={x} y1="52" x2={x - 16} y2="82" stroke="#a1662f" strokeWidth="2.6" strokeLinecap="round" />
          <rect x={x - 4} y="40" width="8" height="12" rx="2" fill="#fff" />
          <circle cx={x} cy="35" r="5" fill="#8d5a3b" />
          <path d={`M${x - 5} 33 q5-6 10 0`} fill="#e5484d" />
        </g>
      ))}
      <path d="M8 58 Q200 74 352 56 Q378 46 390 6 L398 8 Q394 54 364 66 Q200 84 10 64 Z" fill="#2a1d14" stroke={INK} strokeWidth="2" />
      <path d="M14 62 Q200 78 360 60" stroke={GOLD} strokeWidth="2.4" fill="none" />
      <g className="sa-sway" style={{ transformOrigin: "388px 30px" }}>
        <line x1="388" y1="10" x2="388" y2="-4" stroke="#a1662f" strokeWidth="2" />
        <path d="M374 4 q14-14 28 0 z" fill="#e5484d" stroke={GOLD} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function Mahabali({ size = 96 }) {
  return (
    <svg viewBox="0 0 100 130" width={size} height={size * 1.3} aria-hidden="true">
      <g className="sa-sway" style={{ transformOrigin: "78px 70px" }}>
        <line x1="78" y1="70" x2="78" y2="14" stroke="#7a5230" strokeWidth="3" />
        <path d="M52 22 Q78 -2 104 22 Z" fill="#c8a24a" stroke={INK} strokeWidth="2" />
        <path d="M58 22 l4 8 M70 22 l2 9 M86 22 l-2 9 M98 22 l-4 8" stroke="#8a6a2a" strokeWidth="1.5" />
      </g>
      <ellipse cx="44" cy="96" rx="30" ry="28" fill="#f2c18d" stroke={INK} strokeWidth="2" />
      <path d="M16 104 Q44 124 72 104 L70 126 H18 Z" fill="#fff8e7" stroke={INK} strokeWidth="2" />
      <path d="M18 112 H70" stroke={GOLD} strokeWidth="3" />
      <circle cx="44" cy="52" r="20" fill="#f2c18d" stroke={INK} strokeWidth="2" />
      <path d="M26 40 L30 14 L38 30 L44 8 L50 30 L58 14 L62 40 Z" fill={GOLD} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <circle cx="44" cy="26" r="3" fill="#e5484d" />
      <circle cx="37" cy="52" r="2.4" fill={INK} /><circle cx="51" cy="52" r="2.4" fill={INK} />
      <path d="M34 60 q5-5 10 0 q5-5 10 0 q-5 6 -10 2 q-5 4 -10-2z" fill={INK} />
      <path d="M38 66 q6 4 12 0" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M44 72 v10" stroke={GOLD} strokeWidth="5" strokeLinecap="round" />
      <g className="sa-wave" style={{ transformOrigin: "18px 82px" }}>
        <path d="M18 82 L4 60" stroke="#f2c18d" strokeWidth="8" strokeLinecap="round" />
        <circle cx="4" cy="58" r="5" fill="#f2c18d" stroke={INK} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/** Pookkalam — a traditional Onam flower carpet, drawn ring by ring like the real thing (8 / 16-fold symmetry):
 *  green leaf border · marigold arches on chrysanthemum yellow · thumba-white band with chethi-red dots ·
 *  an eight-point star of maroon and kakka-poovu purple · white thumba petals · a lit nilavilakku at the heart. */
export function Pookalam({ size = 110 }) {
  const R = Math.PI / 180;
  const P = (r, a) => [r * Math.sin(a * R), -r * Math.cos(a * R)];
  const f = (n) => n.toFixed(2);
  const pts = (list) => list.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");
  // a petal / arch between two angles, bulging out to radius r1
  const arch = (r0, r1, a0, a1) => {
    const [x0, y0] = P(r0, a0), [x1, y1] = P(r0, a1), [cx, cy] = P(r1 * 1.08, (a0 + a1) / 2), [tx, ty] = P(r1, (a0 + a1) / 2);
    return `M${f(x0)} ${f(y0)} Q${f(cx * 0.92 + x0 * 0.08)} ${f(cy * 0.92 + y0 * 0.08)} ${f(tx)} ${f(ty)} Q${f(cx * 0.92 + x1 * 0.08)} ${f(cy * 0.92 + y1 * 0.08)} ${f(x1)} ${f(y1)} Z`;
  };
  const kite = (r0, r1, a, half) => pts([P(r0, a), P((r0 + r1) / 2, a - half), P(r1, a), P((r0 + r1) / 2, a + half)]);
  const leaves = Array.from({ length: 32 }, (_, i) => i * 11.25);
  const arches = Array.from({ length: 16 }, (_, i) => i * 22.5);
  return (
    <svg viewBox="-64 -64 128 128" width={size} height={size} aria-hidden="true">
      {/* leaf border */}
      <circle r="61" fill="#1f5a1c" />
      {leaves.map((a, i) => <polygon key={`l${i}`} points={pts([P(55, a - 5), P(63, a), P(55, a + 5)])} fill={i % 2 ? "#3c8f2f" : "#2e7a26"} />)}
      {/* chrysanthemum yellow ring with marigold-orange arches */}
      <circle r="55" fill="#ffc300" />
      {arches.map((a, i) => <path key={`a${i}`} d={arch(42, 54, a + 1.5, a + 21)} fill={i % 2 ? "#ff7b00" : "#e85d04"} />)}
      {arches.map((a, i) => <circle key={`ad${i}`} cx={f(P(48, a + 11.25)[0])} cy={f(P(48, a + 11.25)[1])} r="1.6" fill="#ffe8a3" />)}
      <circle r="42" fill="none" stroke="#7a1f1f" strokeWidth="1.2" />
      {/* thumba white band with chethi red dots */}
      <circle r="41.4" fill="#fffaf0" />
      {Array.from({ length: 32 }, (_, i) => { const [x, y] = P(38, i * 11.25); return <circle key={`d${i}`} cx={f(x)} cy={f(y)} r="1.7" fill="#d00000" />; })}
      <circle r="34.6" fill="none" stroke="#7a1f1f" strokeWidth="1.2" />
      {/* eight-point star: maroon and purple diamonds on yellow */}
      <circle r="34" fill="#ffd60a" />
      {Array.from({ length: 8 }, (_, i) => <polygon key={`k${i}`} points={kite(13, 33.5, i * 45, 13)} fill="#9d0208" />)}
      {Array.from({ length: 8 }, (_, i) => <polygon key={`p${i}`} points={kite(16, 29, i * 45 + 22.5, 9)} fill="#7b2cbf" />)}
      {Array.from({ length: 8 }, (_, i) => <polygon key={`pi${i}`} points={kite(19, 26, i * 45 + 22.5, 4.5)} fill="#c77dff" />)}
      {/* orange disc with white thumba petals */}
      <circle r="14" fill="#ff8500" stroke="#7a1f1f" strokeWidth="1" />
      {Array.from({ length: 12 }, (_, i) => <path key={`t${i}`} d={arch(6.5, 13, i * 30 + 3, i * 30 + 27)} fill="#ffffff" />)}
      {/* nilavilakku at the centre */}
      <circle r="6.8" fill="#d00000" />
      <circle r="4.6" fill="#ffe066" />
      <path d="M0 -4.8 C2.2 -2.4 2 0.4 0 1.4 C-2 0.4 -2.2 -2.4 0 -4.8Z" fill="#ff9e00" className="sa-glow" />
      <rect x="-2.4" y="1.4" width="4.8" height="1.6" rx=".8" fill="#b8860b" />
    </svg>
  );
}

export function Palm({ size = 120, flip }) {
  return (
    <svg viewBox="0 0 100 160" width={size} height={size * 1.6} aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M48 160 Q40 100 60 40" stroke="#8a5a32" strokeWidth="9" fill="none" strokeLinecap="round" />
      {[110, 90, 70, 55].map((y) => <path key={y} d={`M${44 + (160 - y) * 0.1} ${y} h10`} stroke="#6e4426" strokeWidth="2" />)}
      <g className="sa-sway" style={{ transformOrigin: "60px 40px" }}>
        {[-150, -110, -70, -30, 10, 50, 90].map((r, i) => (
          <path key={r} d="M60 40 q22 -6 44 10 q-20 -2 -44 -6z" fill={i % 2 ? "#3f9a3f" : "#2f7d32"} transform={`rotate(${r} 60 40)`} />
        ))}
        <circle cx="55" cy="46" r="5" fill="#7a4e22" /><circle cx="64" cy="47" r="5" fill="#7a4e22" /><circle cx="59" cy="53" r="5" fill="#6a421c" />
      </g>
    </svg>
  );
}

/* ───────── Republic Day / Independence Day ───────── */
export function Chakra({ size = 30, color = NAVY, spin = true }) {
  // 24 spokes, a hub and the small dots between spokes on the rim
  return (
    <svg viewBox="-12 -12 24 24" width={size} height={size} x={-size / 2} y={-size / 2} aria-hidden="true" className={spin ? "sa-spin" : ""} overflow="visible">
      <circle r="10.6" fill="none" stroke={color} strokeWidth="1.2" />
      {Array.from({ length: 24 }, (_, i) => <path key={i} d="M0 -1.6 L0.55 -6 L0 -10.4 L-0.55 -6 Z" fill={color} transform={`rotate(${i * 15})`} />)}
      {Array.from({ length: 24 }, (_, i) => <circle key={`d${i}`} cx="0" cy="-10.1" r=".45" fill={color} transform={`rotate(${i * 15 + 7.5})`} />)}
      <circle r="1.9" fill={color} />
    </svg>
  );
}

/** Indian national flag: 3:2 cloth, three equal bands (saffron, white, India green) and a navy Ashoka Chakra with 24
 *  spokes whose diameter is ¾ of the white band, centred. The cloth ripples (SMIL), the pole stays still. */
export function IndianFlag({ size = 110 }) {
  const x0 = 10, x1 = 100, y0 = 10, band = 20; // cloth 90 × 60 → 3:2
  const wave = (top, bot, k) => {
    const a = 3.2 * k;
    return `M${x0} ${top} C${x0 + 30} ${top - a * 0.6} ${x0 + 60} ${top + a} ${x1} ${top + a * 0.3} L${x1} ${bot + a * 0.3} C${x0 + 60} ${bot + a} ${x0 + 30} ${bot - a * 0.6} ${x0} ${bot} Z`;
  };
  const colors = [SAFFRON, "#ffffff", GREEN];
  return (
    <svg viewBox="0 0 110 160" width={size} height={size * (160 / 110)} aria-hidden="true">
      <defs>
        <linearGradient id="flag-light" x1="0" x2="1"><stop offset="0" stopColor="#000" stopOpacity=".10" /><stop offset=".45" stopColor="#fff" stopOpacity=".18" /><stop offset="1" stopColor="#000" stopOpacity=".12" /></linearGradient>
      </defs>
      <rect x="5" y="4" width="4" height="154" rx="2" fill="#9aa0a6" />
      <circle cx="7" cy="5" r="4" fill={GOLD} />
      {colors.map((c, i) => {
        const top = y0 + i * band;
        const a = wave(top, top + band, 1);
        const b = wave(top, top + band, -1);
        return <path key={c} d={a} fill={c} stroke={i === 1 ? "#e6e6e6" : "none"} strokeWidth=".3"><animate attributeName="d" dur="2.6s" repeatCount="indefinite" values={`${a};${b};${a}`} /></path>;
      })}
      <g transform={`translate(${(x0 + x1) / 2} ${y0 + band * 1.5})`}><Chakra size={band * 0.75} spin={false} /></g>
      <path d={wave(y0, y0 + band * 3, 1)} fill="url(#flag-light)"><animate attributeName="d" dur="2.6s" repeatCount="indefinite" values={`${wave(y0, y0 + band * 3, 1)};${wave(y0, y0 + band * 3, -1)};${wave(y0, y0 + band * 3, 1)}`} /></path>
    </svg>
  );
}

export function Kite({ size = 70, colors = [SAFFRON, "#fff", GREEN] }) {
  return (
    <svg viewBox="0 0 60 140" width={size} height={size * 2.3} aria-hidden="true" className="sa-kite" style={{ transformOrigin: "30px 130px" }}>
      <path d="M30 2 L56 30 L30 58 L4 30 Z" fill={colors[1]} stroke={INK} strokeWidth="1.5" />
      <path d="M30 2 L56 30 L4 30 Z" fill={colors[0]} />
      <path d="M4 30 L56 30 L30 58 Z" fill={colors[2]} opacity=".95" />
      <path d="M30 2 V58 M4 30 H56" stroke={INK} strokeWidth="1" opacity=".5" />
      <path d="M30 58 l-6 10 h12z" fill={colors[0]} />
      <path d="M30 68 Q20 100 36 138" stroke="#c9cdd2" strokeWidth="1" fill="none" />
    </svg>
  );
}

/* ───────── Ramadan / Eid ───────── */
export function MosqueSkyline({ width = 640 }) {
  const fill = "rgba(18, 22, 26, .55)";
  return (
    <svg viewBox="0 0 640 140" width={width} height={width * 0.22} aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      <g fill={fill}>
        <rect x="40" y="40" width="10" height="100" /><path d="M36 40 h18 l-9-16z" /><circle cx="45" cy="20" r="3" />
        <path d="M90 140 V90 q0-34 40-50 q40 16 40 50 V140z" />
        <rect x="200" y="20" width="12" height="120" /><path d="M195 20 h22 l-11-18z" />
        <path d="M240 140 V100 q0-50 70-70 q70 20 70 70 V140z" />
        <path d="M300 30 q10-12 20 0" />
        <rect x="408" y="30" width="12" height="110" /><path d="M403 30 h22 l-11-18z" />
        <path d="M450 140 V96 q0-30 36-44 q36 14 36 44 V140z" />
        <rect x="560" y="50" width="10" height="90" /><path d="M556 50 h18 l-9-16z" />
        <rect x="0" y="128" width="640" height="12" />
      </g>
      {[[120, 110], [140, 110], [290, 112], [320, 112], [470, 112], [500, 112]].map(([x, y]) => (
        <rect key={x} className="sa-flicker-soft" x={x} y={y} width="7" height="14" rx="3.5" fill="#ffd27a" opacity=".85" />
      ))}
      <path d="M310 4 a9 9 0 1 0 8 13 a7 7 0 1 1 -8-13z" fill="#f6dc8a" />
    </svg>
  );
}

/* ───────── Diwali / New Year ───────── */
export function Rocket({ size = 26 }) {
  return (
    <svg viewBox="0 0 20 60" width={size * 0.5} height={size * 1.5} aria-hidden="true">
      <path d="M10 0 L14 10 V26 H6 V10 Z" fill="#e5484d" stroke={INK} strokeWidth="1" />
      <path d="M10 26 V58" stroke="#c9a24c" strokeWidth="1.5" />
      <path className="sa-flame" style={{ transformOrigin: "10px 26px" }} d="M6 26 Q10 40 14 26 Z" fill="#ffd27a" />
    </svg>
  );
}

export function SkyLantern({ size = 34 }) {
  return (
    <svg viewBox="0 0 40 52" width={size} height={size * 1.3} aria-hidden="true">
      <defs><radialGradient id="sky-l" cx=".5" cy=".75"><stop offset="0" stopColor="#fff2b0" /><stop offset="1" stopColor="#ff9f2e" /></radialGradient></defs>
      <path d="M6 4 H34 L30 44 H10 Z" fill="url(#sky-l)" opacity=".92" />
      <path d="M6 4 H34" stroke="#c0632b" strokeWidth="2" />
      <ellipse className="sa-flicker-soft" cx="20" cy="42" rx="5" ry="3" fill="#fff8d6" />
    </svg>
  );
}

export function Rangoli({ size = 100 }) {
  const petals = (n, r, color, w, h) => Array.from({ length: n }, (_, i) => <ellipse key={`${r}${i}`} cx="0" cy={-r} rx={w} ry={h} fill={color} transform={`rotate(${(i / n) * 360})`} />);
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} aria-hidden="true">
      <g className="sa-spin-slow">
        {petals(8, 30, "#e5484d", 9, 16)}
        {petals(8, 30, "#ffd23f", 4, 9)}
        {petals(16, 44, "#c04bd6", 3, 5)}
        {petals(8, 16, "#29aae4", 5, 9)}
      </g>
      <circle r="8" fill="#ff9f2e" /><circle r="3.5" fill="#fff3b0" className="sa-flicker-soft" />
    </svg>
  );
}

/* ───────── Vishu ───────── */
export function Nilavilakku({ size = 70 }) {
  const flames = [22, 30, 38, 46, 54];
  return (
    <svg viewBox="0 0 76 120" width={size} height={size * 1.6} aria-hidden="true">
      <defs><radialGradient id="nila-glow"><stop offset="0" stopColor="#ffd27a" stopOpacity=".65" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient></defs>
      <ellipse cx="38" cy="22" rx="34" ry="18" fill="url(#nila-glow)" className="sa-flicker-soft" />
      {flames.map((x, i) => (
        <path key={x} className="sa-flame" style={{ transformOrigin: `${x}px 30px`, animationDelay: `${i * 0.07}s` }} d={`M${x} 14 q5 9 0 16 q-5-7 0-16z`} fill="#ff9f2e" />
      ))}
      <path d="M10 32 Q38 44 66 32 L60 38 Q38 48 16 38 Z" fill="#d4a017" stroke="#9c7410" strokeWidth="1.5" />
      <rect x="35" y="44" width="6" height="52" fill="#d4a017" />
      <ellipse cx="38" cy="60" rx="8" ry="3" fill="#b8860b" /><ellipse cx="38" cy="76" rx="9" ry="3" fill="#b8860b" />
      <path d="M18 112 Q38 92 58 112 Z" fill="#d4a017" stroke="#9c7410" strokeWidth="1.5" />
      <rect x="14" y="110" width="48" height="6" rx="3" fill="#b8860b" />
    </svg>
  );
}

/* ───────── Easter ───────── */
/** Pastel butterfly (Easter): wings flap with a cheap CSS scaleX. */
export function Butterfly({ size = 28, color = "#ffb3d9", accent = "#b3e5ff" }) {
  return (
    <svg viewBox="-20 -16 40 32" width={size} height={size * 0.8} aria-hidden="true" overflow="visible">
      <g className="sa-flap">
        <path d="M0 0 C-6 -14 -20 -14 -18 -2 C-17 4 -8 4 0 0Z" fill={color} stroke={INK} strokeWidth=".8" />
        <path d="M0 0 C-5 6 -14 12 -12 4 C-11 1 -6 1 0 0Z" fill={accent} stroke={INK} strokeWidth=".8" />
        <path d="M0 0 C6 -14 20 -14 18 -2 C17 4 8 4 0 0Z" fill={color} stroke={INK} strokeWidth=".8" />
        <path d="M0 0 C5 6 14 12 12 4 C11 1 6 1 0 0Z" fill={accent} stroke={INK} strokeWidth=".8" />
        <circle cx="-10" cy="-6" r="2" fill="#fff" opacity=".8" /><circle cx="10" cy="-6" r="2" fill="#fff" opacity=".8" />
      </g>
      <path d="M0 -6 V7" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M0 -6 q-3 -5 -5 -6 M0 -6 q3 -5 5 -6" stroke={INK} strokeWidth=".8" fill="none" />
    </svg>
  );
}

/** Easter basket with painted eggs. */
export function EasterBasket({ size = 70 }) {
  return (
    <svg viewBox="0 0 80 70" width={size} height={size * 0.875} aria-hidden="true">
      <path d="M14 30 Q40 -6 66 30" stroke="#a0703c" strokeWidth="4" fill="none" />
      {[["#ffb3d9", 24], ["#b3e5ff", 36], ["#fff0a6", 48], ["#c8ffb3", 58]].map(([c, x], i) => <ellipse key={x} cx={x} cy={30 - (i % 2) * 3} rx="7" ry="9" fill={c} stroke={INK} strokeWidth="1.4" />)}
      <path d="M8 32 H72 L64 64 Q40 70 16 64 Z" fill="#c98b4b" stroke={INK} strokeWidth="1.6" />
      {[40, 48, 56].map((y) => <path key={y} d={`M${12 + (y - 32) / 4} ${y} H${68 - (y - 32) / 4}`} stroke="#8a5a2b" strokeWidth="1.4" />)}
      {[20, 32, 44, 56].map((x) => <path key={x} d={`M${x} 33 V63`} stroke="#8a5a2b" strokeWidth="1.2" opacity=".7" />)}
      <path d="M8 32 Q40 40 72 32" stroke="#7bc96f" strokeWidth="3" fill="none" />
    </svg>
  );
}

export function HatchingChick({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 70" width={size} height={size * 1.1} aria-hidden="true">
      <g className="sa-peek">
        <circle cx="32" cy="30" r="14" fill="#ffd93d" stroke={INK} strokeWidth="2" />
        <circle cx="27" cy="27" r="2" fill={INK} /><circle cx="37" cy="27" r="2" fill={INK} />
        <path d="M30 32 l2 4 2-4z" fill="#ff9f2e" />
        <path d="M30 16 q2-6 4 0" stroke="#ffb703" strokeWidth="2" fill="none" />
      </g>
      <path d="M12 40 l6 -6 6 6 6 -6 6 6 6 -6 6 6 6 -6 V52 Q32 76 12 52 Z" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M18 50 q6 4 12 0 M36 54 q6 3 10 -1" stroke="#ffb3d9" strokeWidth="2.5" fill="none" />
    </svg>
  );
}

/* ───────── Christmas ───────── */
export function Snowman({ size = 70 }) {
  return (
    <svg viewBox="0 0 80 110" width={size} height={size * 1.38} aria-hidden="true">
      <circle cx="40" cy="80" r="24" fill="#fff" stroke="#cfe3ee" strokeWidth="2" />
      <circle cx="40" cy="40" r="17" fill="#fff" stroke="#cfe3ee" strokeWidth="2" />
      <rect x="27" y="14" width="26" height="8" rx="2" fill={INK} /><rect x="31" y="0" width="18" height="16" rx="2" fill={INK} />
      <rect x="31" y="11" width="18" height="4" fill="#e5484d" />
      <circle cx="34" cy="37" r="2.2" fill={INK} /><circle cx="46" cy="37" r="2.2" fill={INK} />
      <path d="M40 41 l12 3 -12 2z" fill="#ff8a3d" />
      <path d="M33 47 q7 5 14 0" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M24 56 q16 8 32 0 l-2 8 q-14 5 -28 0z" fill="#e5484d" />
      {[72, 82, 92].map((y) => <circle key={y} cx="40" cy={y} r="2.4" fill={INK} />)}
      <path d="M18 74 L4 62" stroke="#7a5230" strokeWidth="3" strokeLinecap="round" />
      <g className="sa-wave" style={{ transformOrigin: "62px 74px" }}><path d="M62 74 L78 58 M74 62 l4 -2 M72 64 l1 4" stroke="#7a5230" strokeWidth="3" strokeLinecap="round" /></g>
    </svg>
  );
}

/* ───────── Valentine's Day ───────── */
const ROSE = "#e5484d";
const BLUSH = "#ff8fab";

/** A plump heart (sprite, emblem, balloons). */
export function Heart({ size = 30, color = ROSE, shine = true }) {
  return (
    <svg viewBox="0 0 40 36" width={size} height={size * 0.9} aria-hidden="true">
      <path d="M20 34 C6 24 0 17 0 10 C0 4 5 0 10.5 0 C14.5 0 18 2.4 20 6 C22 2.4 25.5 0 29.5 0 C35 0 40 4 40 10 C40 17 34 24 20 34Z" fill={color} />
      {shine && <ellipse cx="11" cy="9" rx="4.5" ry="3" fill="#fff" opacity=".45" transform="rotate(-30 11 9)" />}
    </svg>
  );
}

/** Three heart balloons on strings, bobbing (CSS). */
export function HeartBalloons({ size = 80 }) {
  const b = [[18, 16, ROSE, 0], [40, 6, BLUSH, 0.4], [60, 18, "#c04bd6", 0.8]];
  return (
    <svg viewBox="0 0 80 120" width={size} height={size * 1.5} aria-hidden="true">
      {b.map(([x, y, c, d]) => (
        <g key={x} className="sa-bob" style={{ animationDelay: `${d}s`, transformOrigin: `${x}px ${y + 22}px` }}>
          <path d={`M${x} ${y + 26} Q${x + (x < 40 ? 6 : -6)} ${y + 60} 40 112`} stroke="#d8d8d8" strokeWidth="1.2" fill="none" />
          <path transform={`translate(${x - 14} ${y})`} d="M14 27 C4 19 0 14 0 8 C0 3 4 0 8 0 C11 0 13 2 14 4.5 C15 2 17 0 20 0 C24 0 28 3 28 8 C28 14 24 19 14 27Z" fill={c} />
          <ellipse cx={x - 6} cy={y + 7} rx="3" ry="2" fill="#fff" opacity=".45" />
        </g>
      ))}
    </svg>
  );
}

/** A small rose bouquet tied with a ribbon. */
export function RoseBouquet({ size = 70 }) {
  const rose = (x, y, c) => (
    <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
      <circle r="9" fill={c} /><path d="M-5 -1 q5 -7 10 0 q-5 5 -10 0z" fill="#fff" opacity=".22" />
      <path d="M-4 2 q4 -5 8 0" stroke="#7a1022" strokeWidth="1.2" fill="none" />
    </g>
  );
  return (
    <svg viewBox="0 0 70 100" width={size} height={size * 1.43} aria-hidden="true">
      {[[22, 40], [35, 38], [48, 40]].map(([x, y]) => <path key={x} d={`M${x} ${y} L35 92`} stroke="#3f8f3a" strokeWidth="2.5" />)}
      <path d="M14 34 q-8 -6 -2 -14 q6 6 2 14z M56 34 q8 -6 2 -14 q-6 6 -2 14z" fill="#4caf50" />
      {rose(22, 30, ROSE)}{rose(48, 30, ROSE)}{rose(35, 22, "#c2185b")}{rose(28, 40, BLUSH)}{rose(43, 40, BLUSH)}
      <path d="M22 62 L35 58 L48 62 L44 74 L35 70 L26 74Z" fill="#f2c14e" />
      <path d="M35 66 l-10 14 M35 66 l10 14" stroke="#f2c14e" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** "Player 2 has entered the game": two controllers joined by a heart-shaped cord. */
export function LoveControllers({ size = 110 }) {
  const pad = (x, c) => (
    <g transform={`translate(${x} 34)`}>
      <path d="M0 8 Q0 0 9 0 H31 Q40 0 40 8 L44 22 Q46 30 38 30 Q33 30 30 24 H10 Q7 30 2 30 Q-6 30 -4 22Z" fill={c} />
      <rect x="7" y="9" width="9" height="3" rx="1" fill="#fff" /><rect x="10" y="6" width="3" height="9" rx="1" fill="#fff" />
      <circle cx="29" cy="8" r="2.2" fill="#fff" /><circle cx="33" cy="12" r="2.2" fill="#fff" />
    </g>
  );
  return (
    <svg viewBox="0 0 120 70" width={size} height={size * 0.58} aria-hidden="true">
      <path d="M24 64 C24 40 44 28 60 44 C76 28 96 40 96 64" stroke={ROSE} strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
      {pad(4, "#29aae4")}{pad(76, BLUSH)}
      <g className="sa-bob" style={{ transformOrigin: "60px 16px" }}>
        <path transform="translate(50 4) scale(.5)" d="M20 34 C6 24 0 17 0 10 C0 4 5 0 10.5 0 C14.5 0 18 2.4 20 6 C22 2.4 25.5 0 29.5 0 C35 0 40 4 40 10 C40 17 34 24 20 34Z" fill={ROSE} />
      </g>
    </svg>
  );
}

/* ───────── Navaratri & Vijayadashami ───────── */
/** Toran across the top: marigold strings and mango leaves, swaying gently. */
export function MarigoldToran({ width = 640 }) {
  const n = Math.max(6, Math.round(width / 70));
  const step = width / n;
  return (
    <svg viewBox={`0 0 ${width} 70`} width={width} height={70} aria-hidden="true">
      <path d={`M0 6 ${Array.from({ length: n }, (_, i) => `Q${i * step + step / 2} 34 ${(i + 1) * step} 6`).join(" ")}`} stroke="#ff9f1c" strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray="1 10" />
      <path d={`M0 6 ${Array.from({ length: n }, (_, i) => `Q${i * step + step / 2} 34 ${(i + 1) * step} 6`).join(" ")}`} stroke="#ffd23f" strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray="1 10" strokeDashoffset="5" />
      {Array.from({ length: n + 1 }, (_, i) => (
        <g key={i} className="sa-sway" style={{ transformOrigin: `${i * step}px 8px`, animationDelay: `${(i % 3) * 0.3}s` }}>
          <path d={`M${i * step} 8 q-6 18 0 34 q6 -16 0 -34z`} fill="#3f9b3a" />
          <circle cx={i * step} cy="48" r="6" fill={i % 2 ? "#ff9f1c" : "#ffd23f"} />
          <circle cx={i * step} cy="60" r="4.5" fill={i % 2 ? "#ffd23f" : "#ff9f1c"} />
        </g>
      ))}
    </svg>
  );
}

/** Vidyarambham: a brass plate of rice with ഹരിശ്രീ traced in it. */
export function RicePlate({ size = 96 }) {
  return (
    <svg viewBox="0 0 120 70" width={size} height={size * 0.58} aria-hidden="true">
      <ellipse cx="60" cy="44" rx="56" ry="22" fill="#b8860b" />
      <ellipse cx="60" cy="40" rx="52" ry="19" fill="#d4a017" />
      <ellipse cx="60" cy="40" rx="45" ry="15" fill="#f7f1e1" />
      {Array.from({ length: 40 }, (_, i) => <ellipse key={i} cx={22 + ((i * 37) % 76)} cy={30 + ((i * 13) % 20)} rx="1.4" ry=".7" fill="#e6dcc3" />)}
      <text x="60" y="45" textAnchor="middle" fontSize="15" fontWeight="700" fill="#8a5a12" style={{ fontFamily: "'Noto Sans Malayalam', 'Manjari', sans-serif" }}>ഹരിശ്രീ</text>
      <circle cx="104" cy="26" r="5" fill="#ff9f1c" /><circle cx="16" cy="28" r="4" fill="#ffd23f" />
    </svg>
  );
}

/** A small stack of books with a marigold on top (Pooja Vaypu). */
export function BookStack({ size = 70 }) {
  return (
    <svg viewBox="0 0 70 60" width={size} height={size * 0.86} aria-hidden="true">
      <rect x="6" y="44" width="58" height="12" rx="2" fill="#1f6f9c" /><rect x="6" y="50" width="58" height="2" fill="#f7f1e1" />
      <rect x="10" y="32" width="50" height="12" rx="2" fill="#c0392b" /><rect x="10" y="38" width="50" height="2" fill="#f7f1e1" />
      <rect x="4" y="20" width="54" height="12" rx="2" fill="#2e8b57" /><rect x="4" y="26" width="54" height="2" fill="#f7f1e1" />
      <circle cx="40" cy="14" r="7" fill="#ff9f1c" /><circle cx="40" cy="14" r="3" fill="#ffd23f" />
      <path d="M30 18 q-8 -2 -10 -8 q8 0 10 8z" fill="#3f9b3a" />
    </svg>
  );
}

export const TRI = [SAFFRON, "#ffffff", GREEN];

/* ───────── Halloween ─────────
   Jack-o'-lanterns with flickering candle light, flapping bats, a floating ghost that blinks, a spider bobbing on its
   thread, a bubbling cauldron, a glowing moon, cobwebs, autumn leaves and candy corn, and a witch on a broom. */
const PUMPKIN = "#ff7a1a";
const PUMPKIN_DARK = "#d9570b";
const CANDLE = "#ffd23f";
const NIGHT = "#1b1420";

export function JackOLantern({ size = 64, grin = 0 }) {
  return (
    <svg viewBox="0 0 80 74" width={size} height={size * 0.925} aria-hidden="true">
      <defs>
        <radialGradient id="jol-glow"><stop offset="0" stopColor={CANDLE} stopOpacity=".9" /><stop offset="1" stopColor={PUMPKIN} stopOpacity="0" /></radialGradient>
      </defs>
      <path d="M38 14 C37 8 39 3 44 1 L46 4 C42 6 42 10 43 14 Z" fill="#4f7a28" />
      <path d="M44 6 C50 2 56 4 58 8 C53 7 49 8 45 10 Z" fill="#6aa03a" />
      <ellipse cx="22" cy="44" rx="18" ry="26" fill={PUMPKIN_DARK} />
      <ellipse cx="58" cy="44" rx="18" ry="26" fill={PUMPKIN_DARK} />
      <ellipse cx="40" cy="44" rx="22" ry="29" fill={PUMPKIN} />
      <path d="M40 16 C33 28 33 60 40 72 M40 16 C47 28 47 60 40 72" stroke={PUMPKIN_DARK} strokeWidth="1.6" fill="none" opacity=".6" />
      <circle cx="40" cy="46" r="24" fill="url(#jol-glow)" className="sa-flicker-soft" />
      <g fill={CANDLE} className="sa-candle">
        <path d="M20 36 L30 36 L25 27 Z" />
        <path d="M50 36 L60 36 L55 27 Z" />
        <path d="M37 45 L43 45 L40 40 Z" />
        {grin
          ? <path d="M18 52 Q40 70 62 52 Q40 60 18 52 Z" />
          : <path d="M16 51 L22 55 L26 51 L31 56 L35 52 L40 57 L45 52 L49 56 L54 51 L58 55 L64 51 Q58 66 40 66 Q22 66 16 51 Z" />}
      </g>
    </svg>
  );
}

export function Bat({ size = 44, color = NIGHT }) {
  const wing = "M48 22 C40 8 22 6 3 13 C10 18 12 24 10 31 C18 26 25 29 27 36 C33 30 41 30 48 31 Z";
  return (
    <svg viewBox="0 0 100 46" width={size} height={size * 0.46} aria-hidden="true">
      <path className="sa-flap" style={{ transformOrigin: "48px 24px" }} d={wing} fill={color} />
      <g transform="translate(100 0) scale(-1 1)"><path className="sa-flap" style={{ transformOrigin: "48px 24px" }} d={wing} fill={color} /></g>
      <path d="M43 14 L45 6 L48 12 L52 12 L55 6 L57 14 Z" fill={color} />
      <ellipse cx="50" cy="24" rx="8" ry="11" fill={color} />
      <circle cx="47" cy="19" r="1.6" fill="#ffd23f" /><circle cx="53" cy="19" r="1.6" fill="#ffd23f" />
    </svg>
  );
}

export function Ghost({ size = 56 }) {
  return (
    <svg viewBox="0 0 60 78" width={size} height={size * 1.3} aria-hidden="true">
      <g className="sa-float">
        <path d="M30 4 C14 4 6 17 6 33 L6 66 Q11 59 16 66 Q21 73 26 66 Q31 59 36 66 Q41 73 46 66 Q51 59 54 66 L54 33 C54 17 46 4 30 4 Z" fill="#f6f3ff" />
        <path d="M6 40 C1 42 0 48 3 50 C5 47 6 46 8 46 Z M54 40 C59 42 60 48 57 50 C55 47 54 46 52 46 Z" fill="#e9e4fb" />
        <g className="sa-blink" style={{ transformOrigin: "30px 27px" }}>
          <ellipse cx="22" cy="27" rx="4" ry="5.5" fill={NIGHT} />
          <ellipse cx="38" cy="27" rx="4" ry="5.5" fill={NIGHT} />
        </g>
        <ellipse cx="30" cy="40" rx="4.5" ry="6" fill={NIGHT} />
        <circle cx="16" cy="35" r="3" fill="#ffb3c6" opacity=".7" /><circle cx="44" cy="35" r="3" fill="#ffb3c6" opacity=".7" />
      </g>
    </svg>
  );
}

/** A spider bobbing up and down on its thread (hang it from the top of the screen). */
export function HangingSpider({ size = 34, drop = 70 }) {
  return (
    <svg viewBox={`0 0 40 ${drop + 40}`} width={size} height={(size * (drop + 40)) / 40} aria-hidden="true">
      <g className="sa-dangle">
        <line x1="20" y1={-60} x2="20" y2={drop + 6} stroke="#d8d2e8" strokeWidth=".8" />
        <g transform={`translate(0 ${drop})`}>
          {[-1, 1].map((sd) => (
            <g key={sd} stroke={NIGHT} strokeWidth="1.8" fill="none" strokeLinecap="round" className="sa-legs" style={{ transformOrigin: "20px 16px" }}>
              <path d={`M20 14 Q${20 + sd * 12} 6 ${20 + sd * 17} 12`} />
              <path d={`M20 16 Q${20 + sd * 13} 12 ${20 + sd * 18} 19`} />
              <path d={`M20 18 Q${20 + sd * 13} 20 ${20 + sd * 17} 27`} />
              <path d={`M20 20 Q${20 + sd * 10} 26 ${20 + sd * 13} 32`} />
            </g>
          ))}
          <ellipse cx="20" cy="22" rx="8" ry="9" fill={NIGHT} />
          <circle cx="20" cy="12" r="5.5" fill={NIGHT} />
          <circle cx="18" cy="11" r="1.3" fill="#ff5e5e" /><circle cx="22" cy="11" r="1.3" fill="#ff5e5e" />
        </g>
      </g>
    </svg>
  );
}

export function SpiderWeb({ size = 110, flip = false }) {
  const rays = [0, 18, 36, 54, 72, 90].map((a) => (a * Math.PI) / 180);
  const pt = (r, a) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <g className="sa-web" stroke="currentColor" strokeWidth=".9" fill="none" opacity=".75">
        {rays.map((a, i) => <path key={i} d={`M0 0 L${pt(100, a)}`} />)}
        {[22, 42, 62, 82].map((r) => <path key={r} d={rays.slice(1).reduce((d, a, i) => `${d} Q${pt(r * 0.86, (rays[i] + a) / 2)} ${pt(r, a)}`, `M${pt(r, rays[0])}`)} />)}
      </g>
    </svg>
  );
}

export function Cauldron({ size = 70 }) {
  return (
    <svg viewBox="0 0 90 84" width={size} height={size * 0.93} aria-hidden="true">
      {[24, 38, 52, 64].map((x, i) => (
        <circle key={x} className="sa-bubble" style={{ animationDelay: `${i * 0.55}s` }} cx={x} cy="26" r={2.5 + (i % 2) * 1.5} fill="#9dff7a" />
      ))}
      <g className="sa-flame" style={{ transformOrigin: "45px 82px" }}>
        <path d="M30 82 C30 74 36 72 36 66 C40 72 44 72 45 64 C48 72 52 72 54 66 C56 72 60 74 60 82 Z" fill="#ff9f2e" />
        <path d="M38 82 C38 77 42 76 42 72 C45 76 48 76 50 72 C51 77 52 78 52 82 Z" fill="#ffd23f" />
      </g>
      <path d="M10 36 Q8 72 45 72 Q82 72 80 36 Z" fill="#2a2433" />
      <path d="M22 70 L16 80 M68 70 L74 80" stroke="#2a2433" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="45" cy="36" rx="38" ry="8" fill="#7cdc5a" />
      <ellipse cx="45" cy="35" rx="30" ry="5" fill="#a6ff7f" className="sa-flicker-soft" />
      <rect x="4" y="32" width="82" height="7" rx="3.5" fill="#3a3346" />
      <path d="M58 6 L50 34" stroke="#8a5a36" strokeWidth="3.5" strokeLinecap="round" className="sa-stir" style={{ transformOrigin: "50px 34px" }} />
    </svg>
  );
}

export function HauntedMoon({ size = 70 }) {
  return (
    <svg viewBox="0 0 80 80" width={size} height={size} aria-hidden="true">
      <defs><radialGradient id="moon-halo"><stop offset=".55" stopColor="#fff3c4" stopOpacity=".5" /><stop offset="1" stopColor="#fff3c4" stopOpacity="0" /></radialGradient></defs>
      <circle cx="40" cy="40" r="40" fill="url(#moon-halo)" className="sa-flicker-soft" />
      <circle cx="40" cy="40" r="25" fill="#fff3c4" />
      <circle cx="32" cy="34" r="5" fill="#f2dfa0" /><circle cx="48" cy="48" r="7" fill="#f2dfa0" /><circle cx="47" cy="30" r="3" fill="#f2dfa0" />
      <g className="sa-flap-slow"><path d="M50 18 q3-3 6 0 q3-3 6 0 q-3 1-6 4 q-3-3-6-4Z" fill={NIGHT} /></g>
    </svg>
  );
}

/** A witch on her broom with a cat riding behind — the Halloween parade. */
export function WitchBroom({ width = 200 }) {
  return (
    <svg viewBox="0 0 200 110" width={width} height={width * 0.55} aria-hidden="true">
      <path d="M8 78 L160 64" stroke="#8a5a36" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 78 L-2 64 L0 74 L-8 72 L-1 80 L-8 86 L2 84 L0 92 Z" fill="#c99a4a" className="sa-sway" style={{ transformOrigin: "8px 78px" }} />
      <path d="M2 70 L14 66 L16 90 L2 88 Z" fill="#c99a4a" />
      {/* cat */}
      <g fill={NIGHT}>
        <ellipse cx="44" cy="68" rx="11" ry="7" />
        <circle cx="36" cy="60" r="6" />
        <path d="M31 57 L32 50 L36 55 Z M37 55 L41 50 L41 57 Z" />
        <path d="M55 66 C64 60 62 48 56 46" stroke={NIGHT} strokeWidth="3" fill="none" strokeLinecap="round" className="sa-sway" style={{ transformOrigin: "55px 66px" }} />
      </g>
      <circle cx="34" cy="59" r="1.2" fill={CANDLE} /><circle cx="38" cy="59" r="1.2" fill={CANDLE} />
      {/* witch */}
      <path d="M80 70 C76 52 86 40 100 40 C114 40 122 52 118 68 Z" fill="#3b2a55" />
      <path d="M86 50 C70 54 58 62 52 74 C66 68 76 66 88 64 Z" fill="#5b3f8a" className="sa-cape" style={{ transformOrigin: "88px 50px" }} />
      <path d="M104 66 L112 86 L118 84 M100 68 L102 88 L108 88" stroke="#2a1d3a" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M116 52 L140 62" stroke="#3b2a55" strokeWidth="6" strokeLinecap="round" />
      <circle cx="141" cy="63" r="3.5" fill="#9bd77a" />
      <circle cx="104" cy="32" r="10" fill="#9bd77a" />
      <path d="M112 32 L120 35 L112 36 Z" fill="#9bd77a" />
      <circle cx="107" cy="30" r="1.4" fill={NIGHT} />
      <path d="M94 30 C92 38 90 44 86 48 C92 46 96 42 98 36 Z" fill="#ff7a1a" />
      <path d="M84 24 L124 22 L118 18 L90 20 Z" fill="#2a1d3a" />
      <path d="M92 21 L114 20 L108 2 Q104 -6 98 4 Z" fill="#2a1d3a" className="sa-hat" style={{ transformOrigin: "103px 21px" }} />
      <rect x="92" y="17" width="22" height="3.5" fill="#ff7a1a" />
    </svg>
  );
}

export function AutumnLeaf({ size = 26, color = "#e8742c" }) {
  return (
    <svg viewBox="0 0 30 34" width={size * 0.8} height={size * 0.9} aria-hidden="true">
      <path d="M15 2 L18 9 L25 6 L22 13 L29 15 L22 18 L25 25 L17 22 L15 30 L13 22 L5 25 L8 18 L1 15 L8 13 L5 6 L12 9 Z" fill={color} />
      <path d="M15 8 L15 32" stroke="#7a3d12" strokeWidth="1.2" />
    </svg>
  );
}

export function CandyCorn({ size = 20 }) {
  return (
    <svg viewBox="0 0 20 24" width={size * 0.7} height={size * 0.84} aria-hidden="true">
      <path d="M10 1 C12 1 19 20 18 21 Q10 25 2 21 C1 20 8 1 10 1 Z" fill="#fff6e0" />
      <path d="M5.2 13 Q10 15 14.8 13 L18 21 Q10 25 2 21 Z" fill="#ffd23f" />
      <path d="M3.5 17.3 Q10 20 16.5 17.3 L18 21 Q10 25 2 21 Z" fill="#ff7a1a" />
    </svg>
  );
}
