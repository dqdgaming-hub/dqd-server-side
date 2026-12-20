import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useSite } from "../lib/context";
import { Balloon, Bunny, Burst, Confetti, Crescent, Diya, Egg, Flower, Gift, Konna, Lantern, SantaSleigh, SeasonEmblem, SPRITES, Star, Tree } from "./SeasonArt";
import { AutumnLeaf, Bat, BookStack, Butterfly, CandyCorn, Cauldron, Chakra, EasterBasket, Ghost, HangingSpider, HatchingChick, HauntedMoon, Heart, HeartBalloons, IndianFlag, JackOLantern, Kite, LoveControllers, Mahabali, MarigoldToran, MosqueSkyline, Nilavilakku, Palm, Pookalam, Rangoli, RicePlate, Rocket, RoseBouquet, SkyLantern, SnakeBoat, Snowman, SpiderWeb, TRI, WitchBroom } from "./SeasonScenes";

/**
 * fall / rise  sprites drifting down or floating up
 * parade       "sleigh" | "bunny" | "bursts" | "rockets" | "boat" | "kites" | "haunt" — a moment that crosses the screen now and then
 * Decor        fixed decorations at the edges (visitors only)
 */
export const ART = {
  christmas: { fall: ["snowflake"], parade: "sleigh", tint: "#b9e4f5" },
  new_year: { fall: ["star", "confetti"], parade: "rockets", tint: "#f6dc9b" },
  republic_day: { fall: ["tri"], parade: "kites", tint: "#FF9933" },
  ramadan: { rise: ["star"], tint: "#f4d98f" },
  eid_ul_fitr: { rise: ["star", "lantern"], parade: "bursts", tint: "#f4d98f" },
  vishu: { fall: ["konna"], parade: "bursts", tint: "#f6df7d" },
  easter: { fall: ["egg"], rise: ["butterfly"], parade: "egghunt", tint: "#f3c6dc" },
  eid_al_adha: { rise: ["star"], tint: "#f4d98f" },
  independence_day: { fall: ["tri"], parade: "kites", tint: "#138808" },
  onam: { fall: ["flower"], parade: "boat", tint: "#f8c98a" },
  diwali: { rise: ["skylantern", "ember"], parade: "rockets", tint: "#f8c477" },
  halloween: { fall: ["leaf", "candycorn"], rise: ["bat", "ghost"], parade: "haunt", tint: "#ff7a1a" },
  kerala_piravi: { fall: ["flower"], parade: "boat", tint: "#7fd08a" },
  vijayadashami: { fall: ["marigold"], rise: ["ember"], parade: "bursts", tint: "#ffb347" },
  valentines_day: { fall: ["heart", "petal"], parade: "hearts", tint: "#ff8fab" },
  annual_function: { rise: ["balloon"], fall: ["confetti"], parade: "bursts", tint: "#a9dcf2" },
};

// Extra drifting sprites for the Kerala / national festivals.
const SP = {
  ...SPRITES,
  tri: (s, i) => <Confetti size={s * 0.7} color={TRI[i % 3]} />,
  skylantern: (s) => <SkyLantern size={s * 1.1} />,
  chakra: (s) => <Chakra size={s} />,
  heart: (s, i) => <Heart size={s * 0.8} color={["#e5484d", "#ff8fab", "#c2185b", "#ffb3c6"][i % 4]} />,
  petal: (s, i) => <svg viewBox="0 0 10 14" width={s * 0.45} height={s * 0.6} aria-hidden="true"><path d="M5 0 C10 4 9 11 5 14 C1 11 0 4 5 0Z" fill={i % 2 ? "#e5484d" : "#ff8fab"} /></svg>,
  marigold: (s, i) => <Flower size={s * 0.8} petal={i % 2 ? "#ff9f1c" : "#ffd23f"} center={i % 2 ? "#ffd23f" : "#ff9f1c"} />,
  leaf: (s, i) => <AutumnLeaf size={s} color={["#e8742c", "#c2410c", "#f2c14e", "#9a3412"][i % 4]} />,
  candycorn: (s) => <CandyCorn size={s} />,
  bat: (s) => <Bat size={s * 1.5} />,
  ghost: (s) => <Ghost size={s * 0.9} />,
  butterfly: (s, i) => <Butterfly size={s * 1.1} color={["#ffb3d9", "#c8ffb3", "#fff0a6", "#d9c2ff"][i % 4]} accent={["#b3e5ff", "#ffd1a6", "#ffb3d9", "#b3e5ff"][i % 4]} />,
};
const SAFFRON_KITE = "#FF9933";
const GREEN_KITE = "#138808";

/** Emblem for greeting cards and banners (falls back to the original set). */
export function Emblem({ season, size = 48 }) {
  switch (season) {
    case "republic_day": case "independence_day": return <Chakra size={size} />;
    case "ramadan": return <Crescent size={size} />;
    case "vijayadashami": return <RicePlate size={size * 1.1} />;
    case "valentines_day": return <Heart size={size * 0.85} />;
    case "kerala_piravi": return <Palm size={size * 0.7} />;
    case "onam": return <Pookalam size={size} />;
    case "vishu": return <Nilavilakku size={size * 0.65} />;
    case "diwali": return <Diya size={size} />;
    case "halloween": return <JackOLantern size={size} />;
    default: return <SeasonEmblem season={season} size={size} />;
  }
}

const LEVEL = {
  guest: { count: 14, parade: 16000, decor: true, card: true },
  user: { count: 6, parade: 34000, decor: false, card: false },
  admin: { count: 4, parade: 0, decor: false, card: false },
};

/** True once the festival's greeting may be shown (New Year: from 12:00 AM on 1 January). Re-checks every 15 s. */
function useGreetReady(season) {
  const from = season?.greet_from ? Date.parse(season.greet_from) : 0;
  const [ready, setReady] = useState(() => !from || Date.now() >= from);
  useEffect(() => {
    if (!from) { setReady(true); return undefined; }
    setReady(Date.now() >= from);
    if (Date.now() >= from) return undefined;
    const t = setInterval(() => { if (Date.now() >= from) { setReady(true); clearInterval(t); } }, 15000);
    return () => clearInterval(t);
  }, [from]);
  return ready;
}

const audienceFor = (path) => (path.startsWith("/admin") ? "admin" : path.startsWith("/dashboard") ? "user" : "guest");
const rnd = (a, b) => a + Math.random() * (b - a);

function Drifters({ names, count, up }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => ({
    i, name: names[i % names.length], left: rnd(0, 100), size: rnd(16, 34), dur: rnd(13, 26), delay: -rnd(0, 26),
    sway: rnd(14, 40) * (Math.random() > 0.5 ? 1 : -1), spin: rnd(-200, 200), opacity: rnd(0.55, 0.95),
  })), [names, count]);
  return items.map((s) => (
    <div key={s.i} className="season-sprite"
      style={{ left: `${s.left}%`, top: up ? "auto" : "-70px", bottom: up ? "-120px" : "auto", opacity: s.opacity,
        animation: `${up ? "seasonRise" : "seasonFall"} ${s.dur}s linear ${s.delay}s infinite`, "--sway": `${s.sway}px`, "--spin": up ? "0deg" : `${s.spin}deg` }}>
      {SP[s.name]?.(s.size, s.i)}
    </div>
  ));
}

function Parade({ kind, every }) {
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!every || !kind) return;
    const first = setTimeout(() => setRun(1), 2500);
    const t = setInterval(() => setRun((r) => r + 1), every);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [every, kind]);
  if (!kind || !run) return null;
  if (kind === "bursts") {
    return (
      <AnimatePresence>
        {[0, 1, 2].map((k) => (
          <motion.div key={`${run}-${k}`} className="season-sprite" style={{ left: `${rnd(8, 82)}%`, top: `${rnd(6, 38)}%` }}
            initial={{ scale: 0.1, opacity: 0 }} animate={{ scale: [0.1, 1.1, 1.2], opacity: [0, 1, 0] }} transition={{ duration: 1.9, delay: k * 0.55, ease: "easeOut" }}>
            <Burst size={rnd(90, 150)} color={["#8ad1f0", "#86e0c6", "#ff9ecf"][k]} />
          </motion.div>
        ))}
      </AnimatePresence>
    );
  }
  if (kind === "hearts") {
    // a few big hearts pop in, beat twice and float away upwards
    return (
      <AnimatePresence>
        {[0, 1, 2].map((k) => (
          <motion.div key={`${run}-${k}`} className="season-sprite" style={{ left: `${rnd(8, 84)}%`, top: `${rnd(14, 50)}%` }}
            initial={{ scale: 0.2, opacity: 0, y: 0 }} animate={{ scale: [0.2, 1.1, 0.95, 1.15, 1], opacity: [0, 1, 1, 1, 0], y: [0, 0, -10, -30, -120] }}
            transition={{ duration: 3.2, delay: k * 0.7, times: [0, 0.18, 0.32, 0.46, 1], ease: "easeOut" }}>
            <Heart size={rnd(54, 84)} color={["#e5484d", "#ff8fab", "#c2185b"][k]} />
          </motion.div>
        ))}
      </AnimatePresence>
    );
  }
  if (kind === "rockets") {
    // rockets shoot up from the bottom, then burst near the top
    return (
      <AnimatePresence>
        {[0, 1, 2].map((k) => {
          const left = `${rnd(10, 85)}%`;
          const top = rnd(10, 34);
          return (
            <div key={`${run}-${k}`}>
              <motion.div className="season-sprite" style={{ left, bottom: 0 }} initial={{ y: 40, opacity: 1 }}
                animate={{ y: -(window.innerHeight * (1 - top / 100) - 40), opacity: [1, 1, 0] }} transition={{ duration: 1.1, delay: k * 0.6, ease: "easeOut" }}>
                <Rocket size={28} />
              </motion.div>
              <motion.div className="season-sprite" style={{ left, top: `${top}%`, translate: "-45% -50%" }}
                initial={{ scale: 0.1, opacity: 0 }} animate={{ scale: [0.1, 1.15, 1.25], opacity: [0, 1, 0] }} transition={{ duration: 1.6, delay: k * 0.6 + 1.05, ease: "easeOut" }}>
                <Burst size={rnd(100, 150)} color={["#29AAE4", "#FF8FAB", "#FFD369"][k]} />
              </motion.div>
            </div>
          );
        })}
      </AnimatePresence>
    );
  }
  if (kind === "boat") {
    // Vallam kali: a snake boat rows across the bottom of the screen
    const w = Math.min(460, window.innerWidth * 0.9);
    return (
      <motion.div key={run} className="season-sprite" style={{ bottom: 18, left: 0 }}
        initial={{ x: -w - 30 }} animate={{ x: window.innerWidth + 30, y: [0, -3, 0, -3, 0, -3, 0] }} transition={{ duration: 16, ease: "linear" }}>
        <SnakeBoat width={w} />
      </motion.div>
    );
  }
  if (kind === "kites") {
    return (
      <>
        {[0, 1].map((k) => (
          <motion.div key={`${run}-${k}`} className="season-sprite" style={{ top: `${12 + k * 16}%`, left: 0 }}
            initial={{ x: -90 }} animate={{ x: window.innerWidth + 90, y: [0, -30, 10, -20, 0] }} transition={{ duration: 14 + k * 3, delay: k * 1.5, ease: "linear" }}>
            <Kite size={k ? 46 : 58} colors={k ? [GREEN_KITE, "#fff", SAFFRON_KITE] : [SAFFRON_KITE, "#fff", GREEN_KITE]} />
          </motion.div>
        ))}
      </>
    );
  }
  if (kind === "egghunt") {
    // the bunny hops across with a basket; painted eggs pop up behind it and hatch into chicks
    const spots = [18, 44, 70];
    return (
      <>
        <motion.div key={`b${run}`} className="season-sprite" style={{ bottom: 70, left: 0 }}
          initial={{ x: "-14vw" }} animate={{ x: "110vw", y: [0, -46, 0, -46, 0, -46, 0, -46, 0] }} transition={{ duration: 9, ease: "linear" }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4 }}><Bunny size={64} /><EasterBasket size={44} /></div>
        </motion.div>
        <AnimatePresence>
          {spots.map((left, k) => (
            <motion.div key={`${run}-${k}`} className="season-sprite" style={{ left: `${left}%`, bottom: 64 }}
              initial={{ y: 60, opacity: 0, scale: 0.6 }} animate={{ y: [60, -8, 0, 0, 20], opacity: [0, 1, 1, 1, 0], scale: [0.6, 1.05, 1, 1, 0.9] }}
              transition={{ duration: 6.5, delay: 1.6 + k * 1.9, times: [0, 0.15, 0.25, 0.85, 1] }}>
              <HatchingChick size={50} />
            </motion.div>
          ))}
        </AnimatePresence>
      </>
    );
  }
  if (kind === "haunt") {
    // a witch rides her broom across the sky with a flock of bats, then a ghost pops up from the bottom — boo!
    const w = Math.min(230, window.innerWidth * 0.55);
    return (
      <>
        <motion.div key={`w${run}`} className="season-sprite" style={{ top: "11%", left: 0 }}
          initial={{ x: -w - 20, y: 30, rotate: -6 }} animate={{ x: window.innerWidth + 40, y: [30, -18, 12, -26, 18], rotate: [-6, 3, -3, 4, -2] }}
          transition={{ duration: 11, ease: "linear" }}>
          <WitchBroom width={w} />
        </motion.div>
        {[0, 1, 2, 3, 4].map((k) => (
          <motion.div key={`b${run}-${k}`} className="season-sprite" style={{ top: `${14 + k * 6}%`, left: 0 }}
            initial={{ x: -80 }} animate={{ x: window.innerWidth + 80, y: [0, -36, 18, -28, 0] }}
            transition={{ duration: 6.5 + k * 0.7, delay: 1.4 + k * 0.3, ease: "linear" }}>
            <Bat size={30 + (k % 3) * 9} />
          </motion.div>
        ))}
        <AnimatePresence>
          <motion.div key={`g${run}`} className="season-sprite" style={{ left: `${rnd(12, 78)}%`, bottom: 24 }}
            initial={{ y: 90, opacity: 0, scale: 0.6 }} animate={{ y: [90, -14, 0, 0, -90], opacity: [0, 1, 1, 1, 0], scale: [0.6, 1.12, 1, 1, 0.9], rotate: [0, -8, 6, -4, 0] }}
            transition={{ duration: 4.2, delay: 6.5, times: [0, 0.18, 0.3, 0.75, 1], ease: "easeOut" }}>
            <Ghost size={66} />
          </motion.div>
        </AnimatePresence>
      </>
    );
  }
  if (kind === "bunny") {
    return (
      <motion.div key={run} className="season-sprite" style={{ bottom: 70, left: 0 }}
        initial={{ x: "-12vw" }} animate={{ x: "108vw", y: [0, -46, 0, -46, 0, -46, 0, -46, 0] }} transition={{ duration: 9, ease: "linear" }}>
        <Bunny size={64} />
      </motion.div>
    );
  }
  // Santa's sleigh flies in a gentle arc across the sky
  const w = Math.min(380, window.innerWidth * 0.72);
  return (
    <motion.div key={run} className="season-sprite" style={{ top: "9%", left: 0 }}
      initial={{ x: -w - 20, y: 40, rotate: -4 }} animate={{ x: window.innerWidth + 40, y: [40, -10, 10, -20, 30], rotate: [-4, 2, -2, 3, -3] }}
      transition={{ duration: 12, ease: "linear" }}>
      <SantaSleigh width={w} />
      <div className="sa-trail" />
    </motion.div>
  );
}

/** Fixed decorations at the screen edges for visitors. */
function Decor({ season }) {
  const corner = (side, children, i = 0) => (
    <motion.div className="season-sprite season-corner" style={{ bottom: 14, [side]: 12, display: "flex", alignItems: "flex-end", gap: 2 }}
      initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", bounce: 0.35, delay: 0.6 + i * 0.2 }}>
      {children}
    </motion.div>
  );
  const top = (children) => <div className="season-sprite season-corner" style={{ top: 70, left: 0, right: 0, display: "flex", justifyContent: "space-between", padding: "0 3vw" }}>{children}</div>;
  switch (season) {
    case "christmas":
      return <>{corner("left", <><Tree size={64} /><Snowman size={58} /><div className="sa-hop"><Gift size={44} color="#c62f3a" /></div></>)}{corner("right", <><Gift size={40} color="#4fa3d1" delay={0.6} /><div className="sa-hop" style={{ animationDelay: ".4s" }}><Gift size={50} color="#5cc49b" ribbon="#fff" delay={1.2} /></div></>, 1)}</>;
    case "new_year":
    case "annual_function":
      return <>{corner("left", <><Balloon size={34} color="#8ad1f0" /><Balloon size={30} color="#ff9ecf" /></>)}{corner("right", <><Balloon size={30} color="#86e0c6" /><Balloon size={36} color="#f2c14e" /></>, 1)}</>;
    case "onam":
      return <>{corner("left", <><Pookalam size={96} /><Flower size={30} petal="#ffd23f" /></>)}{corner("right", <Mahabali size={84} />, 1)}</>;
    case "halloween":
      return (
        <>
          <div className="sa-fog" />
          <div className="season-sprite season-corner" style={{ top: 58, left: 0 }}><SpiderWeb size={120} /></div>
          <div className="season-sprite season-corner" style={{ top: 58, right: "12vw" }}><HangingSpider size={30} drop={90} /></div>
          <div className="season-sprite season-corner" style={{ top: 130, right: "4vw" }}><HauntedMoon size={74} /></div>
          {corner("left", <><JackOLantern size={74} /><Cauldron size={66} /><div className="sa-hop"><JackOLantern size={44} grin={1} /></div></>)}
          {corner("right", <><div className="sa-hop" style={{ animationDelay: ".6s" }}><CandyCorn size={28} /></div><Ghost size={62} /><JackOLantern size={56} grin={1} /></>, 1)}
        </>
      );
    case "kerala_piravi":
      return <>{corner("left", <Palm size={96} />)}{corner("right", <Palm size={110} flip />, 1)}</>;
    case "vishu":
      return <>{top(<><Konna size={90} /><Konna size={70} /><Konna size={84} /><Konna size={66} /></>)}{corner("right", <Nilavilakku size={58} />, 1)}</>;
    case "easter":
      return <>{corner("left", <><EasterBasket size={70} /><HatchingChick size={52} /><Egg size={30} color="#fff0a6" /></>)}{corner("right", <><Egg size={26} color="#b3e5ff" /><Bunny size={58} /></>, 1)}</>;
    case "republic_day":
    case "independence_day":
      return <>{corner("left", <IndianFlag size={78} />)}<div className="season-sprite season-corner" style={{ top: 90, right: "5vw" }}><Kite size={46} /></div>{corner("right", <Chakra size={52} />, 1)}</>;
    case "ramadan":
      return (
        <>
          {top(<><Lantern size={30} /><Lantern size={40} /><Lantern size={28} /><Lantern size={36} /></>)}
          <div className="season-sprite season-corner" style={{ top: 130, right: "5vw" }}><Crescent size={60} /></div>
          <div className="season-sprite season-corner skyline" style={{ bottom: 0, left: 0, right: 0, display: "flex", justifyContent: "center" }}><MosqueSkyline width={Math.min(900, window.innerWidth)} /></div>
        </>
      );
    case "eid_ul_fitr":
    case "eid_al_adha":
      return <>{top(<><Lantern size={34} /><Lantern size={42} /><Lantern size={30} /></>)}<div className="season-sprite season-corner" style={{ top: 140, right: "4vw" }}><Crescent size={64} /></div>{corner("left", <Star size={30} />)}</>;
    case "vijayadashami":
      return (
        <>
          <div className="season-sprite season-corner" style={{ top: 58, left: 0, right: 0, display: "flex", justifyContent: "center" }}><MarigoldToran width={Math.min(1100, window.innerWidth)} /></div>
          {corner("left", <><Nilavilakku size={58} /><RicePlate size={110} /></>)}
          {corner("right", <BookStack size={78} />, 1)}
        </>
      );
    case "valentines_day":
      return <>{corner("left", <><RoseBouquet size={64} /><LoveControllers size={120} /></>)}{corner("right", <HeartBalloons size={78} />, 1)}</>;
    case "diwali":
      return <>{corner("left", <><Diya size={44} /><Rangoli size={86} /></>)}{corner("right", <><Diya size={38} /><Diya size={44} /></>, 1)}</>;
    default:
      return null;
  }
}

function GreetingCard({ season, onHide }) {
  const [open, setOpen] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOpen(false), 9000); return () => clearTimeout(t); }, []);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="glass season-card" role="status"
          initial={{ opacity: 0, y: 30, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ type: "spring", bounce: 0.35, delay: 1.2 }}>
          <motion.div className="season-card-emblem" animate={{ rotate: [0, -6, 6, 0] }} transition={{ duration: 2.6, repeat: Infinity }}><Emblem season={season.key} size={46} /></motion.div>
          <div className="season-card-body">
            <div className="season-card-kicker"><Sparkles size={11} /> <span>{season.name}</span>{season.days_left > 0 ? <em>{season.days_left} day{season.days_left === 1 ? "" : "s"} to go</em> : season.days_left === 0 ? <em>{season.running ? "happening now" : "today"}</em> : null}</div>
            <p className="season-card-text">{season.greeting}</p>
            <button className="season-card-hide" onClick={onHide}>Hide effects</button>
          </div>
          <button className="btn icon sm ghost season-card-x" onClick={() => setOpen(false)} aria-label="Close greeting"><X size={13} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function useHidden(key) {
  const storeKey = key ? `dqd-season-hide-${key}` : null;
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!storeKey) return;
    const read = () => { try { setHidden(localStorage.getItem(storeKey) === "1"); } catch { /* private mode */ } };
    read();
    window.addEventListener("dqd-season-toggle", read);
    return () => window.removeEventListener("dqd-season-toggle", read);
  }, [storeKey]);
  const set = (v) => {
    try { v ? localStorage.setItem(storeKey, "1") : localStorage.removeItem(storeKey); } catch { /* ignore */ }
    setHidden(v);
    window.dispatchEvent(new Event("dqd-season-toggle"));
  };
  return [hidden, () => set(true), () => set(false)];
}

/* Falling petals (sakura-rain, a tiny canvas effect) on top of the season art for the festivals where petals fit.
 * Added alongside the existing drifters and parades, never instead of them. `null` = the package's own sakura pink.
 * Loaded only while one of these festivals is live, so it costs nothing the rest of the year. */
const PETALS = {
  valentines_day: null,
  new_year: ["#ffb7c9", "#ffd6e0", "#f783ac", "#f6dc9b", "#fff3c4"],
  easter: ["#ffb3d9", "#b3e5ff", "#c8ffb3", "#fff0a6", "#d9c2ff"],
  vishu: ["#ffd400", "#ffe45c", "#f6df7d", "#fff0a6"],
  onam: ["#ff8a3d", "#ffd23f", "#ff5e7e", "#ffffff", "#c04bd6"],
};
const PETAL_COUNT = { guest: 34, user: 16, admin: 8 };

function Petals({ colors, count }) {
  useEffect(() => {
    let rain = null;
    let gone = false;
    const n = window.matchMedia?.("(max-width: 720px)").matches ? Math.ceil(count / 2) : count;
    import("sakura-rain").then(({ SakuraRain }) => {
      if (gone) return;
      // z-index 60 = the season layer; the package itself stays off for "reduce motion".
      rain = new SakuraRain({ count: n, colors: colors || undefined, zIndex: 60, wind: 0.15, size: [10, 22], opacity: [0.5, 0.9] });
    }).catch(() => { /* effect only: never break the page */ });
    return () => { gone = true; rain?.destroy(); };
  }, [colors, count]);
  return null;
}

/** Global festive layer, mounted once in App. Intensity depends on who's looking (visitor / player / staff). */
export default function SeasonLayer() {
  const { season } = useSite() || {};
  const loc = useLocation();
  const key = season?.key;
  const art = ART[key];
  const [hidden, hide] = useHidden(key);
  const greet = useGreetReady(season);
  useEffect(() => {
    if (!key) return;
    document.documentElement.dataset.season = key;
    return () => { delete document.documentElement.dataset.season; };
  }, [key]);
  if (!art || hidden || loc.pathname.startsWith("/login") || loc.pathname.startsWith("/signup")) return null;
  const audience = audienceFor(loc.pathname);
  const level = LEVEL[audience];
  return (
    <div className="season-layer" aria-hidden="true">
      {key in PETALS && <Petals colors={PETALS[key]} count={PETAL_COUNT[audience]} />}
      {art.fall && <Drifters names={art.fall} count={art.rise ? Math.ceil(level.count / 2) : level.count} />}
      {art.rise && <Drifters names={art.rise} count={Math.ceil(level.count / (art.fall ? 2 : 1.4))} up />}
      {level.parade > 0 && <Parade kind={art.parade} every={level.parade} />}
      {greet && season.greet_from && <Parade kind="rockets" every={60000} key="midnight" />}
      {level.decor && <Decor season={key} />}
      {level.card && greet && <GreetingCard key={greet ? "on" : "off"} season={season} onHide={hide} />}
    </div>
  );
}

/** Shown once per festival per device: the first dashboard visit marks it seen; after that it stays hidden. */
function useSeenOnce(season) {
  const storeKey = season?.key ? `dqd-season-banner-${season.key}-${season.date || "manual"}` : null;
  const [seen] = useState(() => { try { return !!storeKey && localStorage.getItem(storeKey) === "1"; } catch { return false; } });
  useEffect(() => { if (storeKey) try { localStorage.setItem(storeKey, "1"); } catch { /* private mode */ } }, [storeKey]);
  return seen;
}

/** Festive effects on/off — lives in the avatar menu (DashShell). Renders nothing when no season is live. */
export function SeasonEffectsToggle() {
  const { season } = useSite() || {};
  const [hidden, hide, show] = useHidden(season?.key);
  if (!ART[season?.key]) return null;
  return (
    <>
      <div className="pmenu-label">Festive effects · {season.name}</div>
      <div className="pmenu-theme" role="radiogroup" aria-label={`${season.name} effects`}>
        <button type="button" role="radio" aria-checked={!hidden} className={!hidden ? "on" : ""} onClick={show}><Sparkles size={15} /> On</button>
        <button type="button" role="radio" aria-checked={hidden} className={hidden ? "on" : ""} onClick={hide}><X size={15} /> Off</button>
      </div>
    </>
  );
}

/** Festive strip at the top of dashboards (players get a warm one, staff a compact one). Shown once per festival;
 *  effects are switched on/off from the avatar menu afterwards. */
export function SeasonBanner({ audience = "user" }) {
  const { season } = useSite() || {};
  const art = ART[season?.key];
  const greet = useGreetReady(season);
  const seen = useSeenOnce(art ? season : null);
  const [open, setOpen] = useState(true);
  if (!art || seen) return null;
  const compact = audience === "admin";
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="season-banner" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
          style={{ marginBottom: 14, padding: compact ? "8px 12px" : undefined, background: `linear-gradient(120deg, ${art.tint}22, var(--mint-soft))`, overflow: "hidden" }}>
          <motion.div animate={{ y: [0, -4, 0] }} transition={{ duration: 2.2, repeat: Infinity }} style={{ flex: "0 0 auto", display: "grid" }}>
            <Emblem season={season.key} size={compact ? 26 : 40} />
          </motion.div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: compact ? 13.5 : 15 }}>{season.name}{compact ? " season is live" : ""}</b>
            {!compact && <div className="hint">{greet ? season.greeting : `${season.name}'s Eve — the countdown is on`}{greet && season.days_left > 0 ? ` · ${season.days_left} days to go` : ""}</div>}
            {compact && <span className="hint"> · the website is showing {season.name} effects{season.mode === "manual" ? " (forced in Settings)" : ""}</span>}
            <div className="hint" style={{ fontSize: 12, marginTop: 2 }}>Turn the effects on or off any time from your profile menu (top right).</div>
          </div>
          {!compact && season.key === "christmas" && <div className="hide-sm" style={{ width: 180, overflow: "hidden" }}><SantaSleigh width={180} /></div>}
          {!compact && season.key === "halloween" && <div className="hide-sm" style={{ width: 190, overflow: "hidden" }}><WitchBroom width={180} /></div>}
          {!compact && season.key === "onam" && <div className="hide-sm" style={{ width: 200, overflow: "hidden" }}><SnakeBoat width={200} /></div>}
          {!compact && (season.key === "republic_day" || season.key === "independence_day") && <div className="hide-sm" style={{ height: 48, overflow: "hidden" }}><IndianFlag size={40} /></div>}
          <button type="button" className="btn icon sm ghost" onClick={() => setOpen(false)} aria-label="Close" title="Close"><X size={16} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
