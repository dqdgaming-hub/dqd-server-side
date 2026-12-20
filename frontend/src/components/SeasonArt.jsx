/* Hand-drawn, animated SVG art for festive seasons (no emoji, no bitmap clip-art).
   Every piece animates with CSS transforms only, so it stays smooth on phones. */

const GOLD = "#f2c14e";

/* ───────────── Christmas ───────────── */
function Reindeer({ x = 0, nose = false, phase = 0 }) {
  const legDelay = (d) => ({ animationDelay: `${-(phase + d) * 0.12}s` });
  return (
    <g transform={`translate(${x} 0)`}>
      {/* back legs */}
      <g className="sa-leg" style={{ transformOrigin: "40px 56px", ...legDelay(0) }}><path d="M38 56 L33 80 L37 81 L43 58 Z" fill="#6d4427" /><rect x="31" y="79" width="7" height="4" rx="1.5" fill="#3b2415" /></g>
      <g className="sa-leg" style={{ transformOrigin: "46px 56px", ...legDelay(2) }}><path d="M44 56 L42 81 L46 82 L50 57 Z" fill="#7a4c2c" /><rect x="40" y="80" width="7" height="4" rx="1.5" fill="#3b2415" /></g>
      {/* body */}
      <ellipse cx="57" cy="47" rx="31" ry="14" fill="#8a5a36" />
      <ellipse cx="60" cy="53" rx="21" ry="6" fill="#b07a4f" />
      <circle cx="27" cy="41" r="4.5" fill="#f3e3d0" />
      {/* harness */}
      <path d="M74 36 Q78 50 74 58" stroke="#c62f3a" strokeWidth="4" fill="none" />
      <circle cx="77" cy="47" r="2.2" fill={GOLD} />
      {/* front legs */}
      <g className="sa-leg" style={{ transformOrigin: "74px 56px", ...legDelay(1) }}><path d="M72 55 L70 81 L74 82 L78 56 Z" fill="#7a4c2c" /><rect x="68" y="80" width="7" height="4" rx="1.5" fill="#3b2415" /></g>
      <g className="sa-leg" style={{ transformOrigin: "80px 56px", ...legDelay(3) }}><path d="M78 55 L82 80 L86 80 L83 55 Z" fill="#6d4427" /><rect x="81" y="79" width="7" height="4" rx="1.5" fill="#3b2415" /></g>
      {/* neck + head */}
      <path d="M74 42 L82 38 L97 21 L90 15 L79 30 Z" fill="#8a5a36" />
      <g className="sa-nod" style={{ transformOrigin: "92px 22px" }}>
        <ellipse cx="96" cy="18" rx="10.5" ry="7.5" fill="#8a5a36" />
        <ellipse cx="104" cy="20.5" rx="6" ry="4.6" fill="#a06a43" />
        <circle cx={nose ? 109 : 108.5} cy="19.5" r={nose ? 3.6 : 2.4} fill={nose ? "#ff4a4a" : "#3b2415"} className={nose ? "sa-glow" : ""} />
        <circle cx="95" cy="15" r="1.6" fill="#1d120b" />
        <ellipse cx="87" cy="12" rx="4.5" ry="2.2" fill="#6d4427" transform="rotate(-25 87 12)" />
        <path d="M92 11 L88 1 M89.5 6 L83.5 3 M98 10 L103 0 M100.5 5 L107 2.5" stroke="#d7b48a" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      </g>
    </g>
  );
}

function Santa() {
  return (
    <g>
      {/* gift sack */}
      <path d="M22 56 Q16 26 40 22 Q62 26 56 56 Z" fill="#a37a4f" />
      <rect x="27" y="14" width="14" height="12" rx="2" fill="#4fa3d1" /><rect x="33" y="14" width="2.5" height="12" fill={GOLD} />
      <rect x="40" y="10" width="13" height="14" rx="2" fill="#5cc49b" /><rect x="40" y="16" width="13" height="2.5" fill="#fff" />
      {/* Santa body */}
      <rect x="86" y="30" width="34" height="30" rx="12" fill="#c62f3a" />
      <rect x="86" y="46" width="34" height="5" fill="#2a1a14" />
      <rect x="99" y="45" width="8" height="7" rx="1.5" fill="none" stroke={GOLD} strokeWidth="2" />
      <rect x="86" y="54" width="34" height="5" rx="2.5" fill="#fff" />
      {/* waving arm */}
      <g className="sa-wave" style={{ transformOrigin: "116px 36px" }}>
        <path d="M114 34 Q130 26 132 12" stroke="#c62f3a" strokeWidth="8" strokeLinecap="round" fill="none" />
        <circle cx="132" cy="10" r="5" fill="#2a1a14" />
        <circle cx="130.5" cy="15" r="3.2" fill="#fff" />
      </g>
      {/* reins arm */}
      <path d="M92 38 Q104 46 122 44" stroke="#b02835" strokeWidth="7" strokeLinecap="round" fill="none" />
      <circle cx="123" cy="44" r="4.2" fill="#2a1a14" />
      {/* head */}
      <circle cx="104" cy="22" r="10" fill="#f6d2b5" />
      <path d="M93 22 Q94 40 104 40 Q114 40 115 22 Q110 29 104 29 Q98 29 93 22 Z" fill="#fff" />
      <ellipse cx="104" cy="27" rx="5" ry="2" fill="#fff" />
      <circle cx="104" cy="24.5" r="2" fill="#f0a08a" />
      <circle cx="100" cy="19.5" r="1.4" fill="#2a1a14" /><circle cx="108" cy="19.5" r="1.4" fill="#2a1a14" />
      <g className="sa-hat" style={{ transformOrigin: "104px 14px" }}>
        <path d="M93 15 Q100 -2 116 4 Q112 8 115 15 Z" fill="#c62f3a" />
        <rect x="92" y="12.5" width="24" height="5" rx="2.5" fill="#fff" />
        <circle cx="117" cy="4" r="3.6" fill="#fff" />
      </g>
    </g>
  );
}

/** Santa's sleigh pulled by two galloping reindeer. */
export function SantaSleigh({ width = 360 }) {
  return (
    <svg viewBox="0 0 400 112" width={width} height={width * 0.28} aria-hidden="true" className="sa-bob">
      <path d="M124 44 Q190 30 240 36 Q300 24 352 30" stroke="#8b5e34" strokeWidth="1.6" fill="none" />
      <g transform="translate(150 6)"><Reindeer phase={0} /></g>
      <g transform="translate(262 0)"><Reindeer nose phase={2} /></g>
      {/* sleigh */}
      <g transform="translate(0 6)">
        <Santa />
        <path d="M12 52 Q10 84 42 86 L124 86 Q140 84 140 66 L140 52 L118 52 L108 64 L36 64 L34 52 Z" fill="#c62f3a" stroke={GOLD} strokeWidth="2.5" />
        <path d="M44 72 Q76 64 108 72" stroke={GOLD} strokeWidth="2" fill="none" opacity=".8" />
        <path d="M2 100 L128 100 Q150 100 150 86" stroke={GOLD} strokeWidth="4" strokeLinecap="round" fill="none" />
        <path d="M40 86 L36 100 M108 86 L112 100" stroke={GOLD} strokeWidth="3" />
      </g>
    </svg>
  );
}

export function Gift({ size = 56, color = "#4fa3d1", ribbon = "#f2c14e", delay = 0 }) {
  return (
    <svg viewBox="0 0 60 64" width={size} height={size} aria-hidden="true">
      <rect x="8" y="26" width="44" height="34" rx="4" fill={color} />
      <rect x="27" y="26" width="6" height="34" fill={ribbon} />
      <g className="sa-lid" style={{ animationDelay: `${delay}s`, transformOrigin: "30px 26px" }}>
        <rect x="5" y="18" width="50" height="10" rx="3" fill={color} />
        <rect x="5" y="18" width="50" height="10" rx="3" fill="#fff" opacity=".14" />
        <rect x="27" y="18" width="6" height="10" fill={ribbon} />
        <path d="M30 18 Q18 4 14 12 Q12 18 30 18 Z M30 18 Q42 4 46 12 Q48 18 30 18 Z" fill={ribbon} />
      </g>
    </svg>
  );
}

export function Tree({ size = 70 }) {
  const lights = [[38, 40, "#ff6b6b"], [28, 56, GOLD], [48, 58, "#7cc8ff"], [32, 74, "#ff9ecf"], [52, 78, GOLD], [22, 88, "#7cc8ff"], [44, 92, "#ff6b6b"], [60, 94, GOLD]];
  return (
    <svg viewBox="0 0 80 112" width={size} height={size * 1.4} aria-hidden="true">
      <rect x="35" y="96" width="10" height="14" rx="2" fill="#7a4c2c" />
      <path d="M40 18 L14 60 L66 60 Z" fill="#2f8f5b" />
      <path d="M40 34 L8 82 L72 82 Z" fill="#287a4e" />
      <path d="M40 52 L4 100 L76 100 Z" fill="#226b44" />
      <path d="M20 60 Q40 70 62 58 M14 82 Q40 92 68 80" stroke={GOLD} strokeWidth="1.6" fill="none" opacity=".7" />
      {lights.map(([cx, cy, c], i) => <circle key={i} cx={cx} cy={cy} r="3" fill={c} className="sa-twinkle" style={{ animationDelay: `${i * 0.35}s` }} />)}
      <path className="sa-twinkle" d="M40 4 L43.5 13 L53 13 L45.5 18.5 L48.5 28 L40 22 L31.5 28 L34.5 18.5 L27 13 L36.5 13 Z" fill={GOLD} />
    </svg>
  );
}

export function Snowflake({ size = 24, color = "#ffffff" }) {
  return (
    <svg viewBox="-12 -12 24 24" width={size} height={size} aria-hidden="true">
      {[0, 60, 120].map((r) => (
        <g key={r} transform={`rotate(${r})`} stroke={color} strokeWidth="1.5" strokeLinecap="round">
          <line x1="0" y1="-10" x2="0" y2="10" /><line x1="0" y1="-6" x2="-3" y2="-9" /><line x1="0" y1="-6" x2="3" y2="-9" />
          <line x1="0" y1="6" x2="-3" y2="9" /><line x1="0" y1="6" x2="3" y2="9" />
        </g>
      ))}
    </svg>
  );
}

/* ───────────── New Year / Annual function ───────────── */
export function Burst({ size = 120, color = "#8ad1f0" }) {
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} aria-hidden="true" className="sa-burst">
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return <line key={i} x1={Math.cos(a) * 10} y1={Math.sin(a) * 10} x2={Math.cos(a) * 44} y2={Math.sin(a) * 44} stroke={i % 2 ? color : GOLD} strokeWidth="2.4" strokeLinecap="round" />;
      })}
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        return <circle key={i} cx={Math.cos(a) * 30} cy={Math.sin(a) * 30} r="2.6" fill="#fff" />;
      })}
    </svg>
  );
}

export function Balloon({ size = 44, color = "#8ad1f0" }) {
  return (
    <svg viewBox="0 0 40 90" width={size} height={size * 2.2} aria-hidden="true" className="sa-sway" style={{ transformOrigin: "20px 0" }}>
      <ellipse cx="20" cy="22" rx="16" ry="20" fill={color} />
      <ellipse cx="14" cy="14" rx="4" ry="7" fill="#fff" opacity=".35" />
      <path d="M17 42 L23 42 L20 46 Z" fill={color} />
      <path d="M20 46 Q14 60 22 72 Q28 82 20 90" stroke="#9fb3bd" strokeWidth="1.2" fill="none" />
    </svg>
  );
}

export function Confetti({ size = 12, color = "#8ad1f0" }) {
  return <svg viewBox="0 0 10 6" width={size} height={size * 0.6} aria-hidden="true"><rect width="10" height="6" rx="1" fill={color} /></svg>;
}

export function Star({ size = 22, color = GOLD }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="sa-twinkle">
      <path d="M12 2 L14.6 9 L22 9 L16 13.6 L18.3 21 L12 16.6 L5.7 21 L8 13.6 L2 9 L9.4 9 Z" fill={color} />
    </svg>
  );
}

/* ───────────── Onam / Vishu ───────────── */
export function Flower({ size = 30, petal = "#ff8a3d", center = "#ffd23f" }) {
  return (
    <svg viewBox="-20 -20 40 40" width={size} height={size} aria-hidden="true">
      {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="0" cy="-10" rx="6.5" ry="10" fill={petal} transform={`rotate(${r})`} />)}
      <circle r="5.5" fill={center} />
      <circle r="2.2" fill="#c0631a" />
    </svg>
  );
}

/** Kani konna (golden shower) — drooping chain of yellow blossoms. */
export function Konna({ size = 70 }) {
  const blooms = [[30, 18], [26, 30], [33, 40], [27, 52], [32, 64], [28, 76], [31, 88]];
  return (
    <svg viewBox="0 0 60 100" width={size * 0.6} height={size} aria-hidden="true" className="sa-sway" style={{ transformOrigin: "30px 0" }}>
      <path d="M30 0 Q24 30 30 50 Q36 70 30 96" stroke="#7a8f3a" strokeWidth="1.6" fill="none" />
      {blooms.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${1 - i * 0.07})`}>
          {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="0" cy="-4.5" rx="3" ry="4.8" fill={i % 2 ? "#ffd400" : "#ffe45c"} transform={`rotate(${r})`} />)}
          <circle r="1.8" fill="#c78a00" />
        </g>
      ))}
    </svg>
  );
}

/* ───────────── Easter ───────────── */
export function Egg({ size = 30, color = "#ffb3d9", band = "#8ad1f0" }) {
  return (
    <svg viewBox="0 0 30 38" width={size} height={size * 1.27} aria-hidden="true">
      <path d="M15 1 C25 1 29 18 29 24 C29 32 23 37 15 37 C7 37 1 32 1 24 C1 18 5 1 15 1 Z" fill={color} />
      <path d="M2 20 L7 16 L12 20 L17 16 L22 20 L27 16 L29 19 L29 24 L1 24 Z" fill={band} />
      <circle cx="10" cy="30" r="1.6" fill="#fff" /><circle cx="18" cy="31" r="1.6" fill="#fff" /><circle cx="14" cy="10" r="1.6" fill="#fff" />
    </svg>
  );
}

export function Bunny({ size = 64 }) {
  return (
    <svg viewBox="0 0 70 70" width={size} height={size} aria-hidden="true">
      <ellipse cx="30" cy="48" rx="20" ry="15" fill="#f4f1ee" />
      <circle cx="11" cy="46" r="5" fill="#fff" />
      <circle cx="50" cy="34" r="12" fill="#f4f1ee" />
      <g className="sa-ear" style={{ transformOrigin: "47px 24px" }}><ellipse cx="45" cy="12" rx="4.5" ry="13" fill="#f4f1ee" /><ellipse cx="45" cy="13" rx="2" ry="9" fill="#ffc2d6" /></g>
      <g className="sa-ear" style={{ transformOrigin: "54px 24px", animationDelay: ".2s" }}><ellipse cx="55" cy="13" rx="4.5" ry="13" fill="#f4f1ee" transform="rotate(14 55 13)" /><ellipse cx="55" cy="14" rx="2" ry="9" fill="#ffc2d6" transform="rotate(14 55 14)" /></g>
      <circle cx="55" cy="32" r="1.8" fill="#2a1a14" /><circle cx="61" cy="36" r="2" fill="#ff9eb5" />
      <ellipse cx="40" cy="61" rx="7" ry="3.5" fill="#e8e2dc" /><ellipse cx="20" cy="61" rx="7" ry="3.5" fill="#e8e2dc" />
    </svg>
  );
}

/* ───────────── Eid ───────────── */
export function Lantern({ size = 46, glow = "#ffcf6e" }) {
  return (
    <svg viewBox="0 0 50 100" width={size} height={size * 2} aria-hidden="true" className="sa-sway" style={{ transformOrigin: "25px 0" }}>
      <line x1="25" y1="0" x2="25" y2="18" stroke="#c9a24c" strokeWidth="1.4" />
      <circle cx="25" cy="20" r="3" fill="none" stroke="#c9a24c" strokeWidth="1.6" />
      <path d="M14 30 L36 30 L30 22 L20 22 Z" fill="#b9892f" />
      <path d="M12 32 L38 32 L42 50 L36 74 L14 74 L8 50 Z" fill={glow} className="sa-flicker-soft" />
      <path d="M12 32 L38 32 L42 50 L36 74 L14 74 L8 50 Z M25 32 L25 74 M8 50 L42 50" fill="none" stroke="#b9892f" strokeWidth="2" />
      <path d="M16 76 L34 76 L28 84 L22 84 Z" fill="#b9892f" />
      <path d="M25 84 L25 96" stroke="#c62f3a" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Crescent({ size = 60 }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden="true">
      <path d="M38 6 A24 24 0 1 0 54 44 A19 19 0 1 1 38 6 Z" fill="#f6dc8a" />
      <path className="sa-twinkle" d="M46 14 L47.8 18.6 L52.6 18.8 L48.8 21.8 L50.2 26.4 L46 23.6 L41.8 26.4 L43.2 21.8 L39.4 18.8 L44.2 18.6 Z" fill="#fff3b0" />
    </svg>
  );
}

/* ───────────── Diwali ───────────── */
export function Diya({ size = 52 }) {
  return (
    <svg viewBox="0 0 70 60" width={size} height={size * 0.86} aria-hidden="true">
      <defs>
        <radialGradient id="diya-glow"><stop offset="0" stopColor="#ffd27a" stopOpacity=".75" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="35" cy="20" r="20" fill="url(#diya-glow)" className="sa-flicker-soft" />
      <g className="sa-flame" style={{ transformOrigin: "35px 34px" }}>
        <path d="M35 8 C41 18 42 26 35 34 C28 26 29 18 35 8 Z" fill="#ff9f2e" />
        <path d="M35 16 C38 22 38 27 35 32 C32 27 32 22 35 16 Z" fill="#fff3b0" />
      </g>
      <path d="M6 36 Q35 30 64 36 Q58 56 35 56 Q12 56 6 36 Z" fill="#c0632b" />
      <path d="M6 36 Q35 42 64 36" stroke="#e2843f" strokeWidth="2" fill="none" />
      {[16, 26, 35, 44, 54].map((x) => <circle key={x} cx={x} cy="47" r="1.8" fill={GOLD} />)}
    </svg>
  );
}

/* ───────────── registry ───────────── */
const PALETTE = ["#8ad1f0", "#86e0c6", "#f2c14e", "#ff9ecf", "#a98bff", "#ff8a6b"];
export const SPRITES = {
  snowflake: (s) => <Snowflake size={s} />,
  star: (s, i) => <Star size={s} color={i % 2 ? "#f2c14e" : "#fff3b0"} />,
  confetti: (s, i) => <Confetti size={s * 0.6} color={PALETTE[i % PALETTE.length]} />,
  balloon: (s, i) => <Balloon size={s} color={PALETTE[i % PALETTE.length]} />,
  flower: (s, i) => <Flower size={s} petal={["#ff8a3d", "#ffd23f", "#ff5e7e", "#ffffff", "#c04bd6"][i % 5]} />,
  konna: (s) => <Flower size={s * 0.8} petal="#ffd400" center="#ffe45c" />,
  egg: (s, i) => <Egg size={s} color={["#ffb3d9", "#b3e5ff", "#c8ffb3", "#fff0a6", "#d9c2ff"][i % 5]} band={PALETTE[(i + 2) % PALETTE.length]} />,
  lantern: (s) => <Lantern size={s * 0.8} />,
  ember: (s) => <svg viewBox="0 0 10 10" width={s * 0.4} height={s * 0.4} aria-hidden="true"><circle cx="5" cy="5" r="4" fill="#ffcf6e" /></svg>,
  gift: (s, i) => <Gift size={s} color={PALETTE[i % PALETTE.length]} ribbon={i % 2 ? "#fff" : GOLD} />,
};

/** Small emblem for greeting cards and banners. */
export function SeasonEmblem({ season, size = 48 }) {
  switch (season) {
    case "christmas": return <Gift size={size} color="#c62f3a" />;
    case "new_year": case "annual_function": return <Balloon size={size * 0.6} color="#8ad1f0" />;
    case "onam": return <Flower size={size} />;
    case "vishu": return <Konna size={size} />;
    case "easter": return <Egg size={size * 0.8} />;
    case "eid_ul_fitr": case "eid_al_adha": return <Crescent size={size} />;
    case "diwali": return <Diya size={size} />;
    default: return <Star size={size} />;
  }
}
