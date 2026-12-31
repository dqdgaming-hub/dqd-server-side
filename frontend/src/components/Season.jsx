import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, Lightbulb, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth, useSite, useTheme } from "../lib/context";
import { countdownLabel, greetingAt, SEASON_LOOK, seasonMode } from "../lib/season";
import { visitorTourDue } from "../lib/tour";
import SeasonSprite from "./SeasonSprite";

/**
 * The festive side of the website: the effects over the page, the greeting, and the visitor's on/off switch.
 * What moves and how is in src/fx (its own worker, loaded only while a festival is on). When it runs is decided by
 * the server (hub/services/seasons.py); the rules on this side are in lib/season.js.
 */
const STORE = "dqd-season-hide-"; // "1" = off, "0" = full effects on although their days haven't started
const CHANGED = "dqd-season-toggle";
const memory = {}; // private mode: the choice still works until the tab is closed
const readChoice = (key) => {
  let v = memory[key];
  try { v = localStorage.getItem(STORE + key) ?? v; } catch { /* storage blocked */ }
  return v === "1" ? "off" : v === "0" ? "live" : null;
};

/** { season, mode: "off" | "decor" | "live", choose("off" | "live" | null) } for the festival that is on, if any. */
export function useSeason() {
  const { season } = useSite() || {};
  const key = season?.key;
  const [choice, setChoice] = useState(() => (key ? readChoice(key) : null));
  useEffect(() => {
    const read = () => setChoice(key ? readChoice(key) : null);
    read();
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, [key]);
  const choose = useCallback((v) => {
    memory[key] = v === "off" ? "1" : v === "live" ? "0" : null;
    try { if (v) localStorage.setItem(STORE + key, memory[key]); else localStorage.removeItem(STORE + key); } catch { /* storage blocked */ }
    window.dispatchEvent(new Event(CHANGED));
  }, [key]);
  return { season, mode: seasonMode(season, season?.mode === "preview" ? null : choice), choose };
}

export function Emblem({ season, size = 46 }) {
  const look = SEASON_LOOK[season];
  return look ? <SeasonSprite name={look.emblem} size={size} /> : null;
}

/** The greeting for right now. Swaps by itself when "Happy New Year" is due at midnight. */
function useGreeting(season) {
  const from = season?.greet_from ? Date.parse(season.greet_from) : 0;
  const [, tick] = useState(0);
  useEffect(() => {
    const wait = from - Date.now();
    if (!from || wait <= 0 || wait > 2 ** 31 - 1) return undefined;
    const t = setTimeout(() => tick((n) => n + 1), wait + 50);
    return () => clearTimeout(t);
  }, [from]);
  return greetingAt(season);
}

/* ───────── the effects ───────── */
const PLAIN = ["/login", "/signup", "/forgot-password", "/live"]; // sign-in stays plain; the live café has its own 3D scene
const AMOUNT = {
  guest: { density: 1, calm: 0 },
  booking: { density: 0.6, calm: 0.75, quiet: true }, // choosing a time comes first: a little of what falls, nothing hung across the page
  user: { density: 0.6, calm: 0.4 },
  admin: { density: 0.35, calm: 0.75, quiet: true }, // staff are working: a little of it, no fireworks
};
const placeFor = (path) => (path.startsWith("/admin") ? "admin" : path === "/book" || path === "/dashboard/book" ? "booking" : path.startsWith("/dashboard") ? "user" : "guest");

function Effects({ season, live, place }) {
  const host = useRef(null);
  const fx = useRef(null);
  const { theme } = useTheme();
  const { pathname } = useLocation();
  const still = !!useReducedMotion(); // "reduce motion": the decorations are there, nothing moves
  const dark = theme === "dark";
  const now = useRef(dark);
  now.current = dark;
  useEffect(() => {
    let gone = false;
    const begin = () => import("../fx/mount").then(({ mountFx }) => {
      if (!gone && host.current) fx.current = mountFx(host.current, { key: season, live, still, dark: now.current, ...AMOUNT[place] });
    }).catch(() => { /* decoration only: never break the page */ });
    // the page itself always comes first
    const idle = window.requestIdleCallback ? window.requestIdleCallback(begin, { timeout: 2500 }) : setTimeout(begin, 700);
    return () => {
      gone = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else clearTimeout(idle);
      fx.current?.destroy();
      fx.current = null;
    };
  }, [season, live, still, place]);
  useEffect(() => { fx.current?.theme(dark); }, [dark]);
  useEffect(() => { const t = setTimeout(() => fx.current?.measure(), 450); return () => clearTimeout(t); }, [pathname]);
  return <div className="season-layer" ref={host} aria-hidden="true" />;
}

/* ───────── the greeting: once per visit, after the cookie choice and the quick tour, never over a dialog ───────── */
const BUSY = ".overlay, .bday-pop, .cookie-bar, .tour-layer, .m-menu, .ny, .brand-loader.full";

function Greeting({ season, text, onHide }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const signedIn = useRef(user);
  signedIn.current = user;
  const seen = `dqd-season-greeted-${season.key}-${text.length}`;
  useEffect(() => {
    if (!text) return undefined;
    try { if (season.mode !== "preview" && sessionStorage.getItem(seen)) return undefined; } catch { /* storage blocked */ }
    let close;
    const wait = setInterval(() => {
      if (document.hidden || document.querySelector(BUSY) || visitorTourDue(signedIn.current)) return;
      clearInterval(wait);
      try { sessionStorage.setItem(seen, "1"); } catch { /* storage blocked */ }
      setOpen(true);
      close = setTimeout(() => setOpen(false), 9000);
    }, 1400);
    return () => { clearInterval(wait); clearTimeout(close); };
  }, [text, seen, season.mode]);
  const days = countdownLabel(season);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="glass season-card" role="status" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
          <div className="season-card-emblem"><Emblem season={season.key} size={44} /></div>
          <div className="season-card-body">
            <div className="season-card-kicker"><span>{season.name}</span>{days && <em>{days}</em>}</div>
            <p className="season-card-text">{text}</p>
            <button type="button" className="season-card-hide" onClick={onHide}>Hide effects</button>
          </div>
          <button type="button" className="btn icon sm ghost season-card-x" onClick={() => setOpen(false)} aria-label="Close greeting"><X size={13} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Mounted once in App. */
export default function SeasonLayer() {
  const { season, mode, choose } = useSeason();
  const { pathname } = useLocation();
  const text = useGreeting(season);
  const key = mode === "off" ? null : season.key;
  useEffect(() => {
    if (!key) return undefined;
    document.documentElement.dataset.season = key;
    return () => { delete document.documentElement.dataset.season; };
  }, [key]);
  const preview = season?.mode === "preview";
  if (!key && !preview) return null;
  const place = placeFor(pathname);
  const plain = PLAIN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <>
      {key && !plain && <Effects season={key} live={mode === "live"} place={place} />}
      {key && !plain && place === "guest" && season.phase !== "decor" && <Greeting key={text} season={season} text={text} onHide={() => choose("off")} />}
      {preview && <a className="season-preview" href={`${pathname}?season=off`}><Eye size={14} aria-hidden="true" /> Preview: {season.name} <b>End</b></a>}
    </>
  );
}

/** Festive effects switch: avatar menu, phone menu and footer. Renders nothing when no festival is on. */
export function SeasonEffectsToggle({ className = "" }) {
  const { season, mode, choose } = useSeason();
  if (!SEASON_LOOK[season?.key]) return null;
  // On decoration-only days (Christmas from 1 December) the full effects are off until someone asks for them.
  const early = season.phase === "decor";
  const options = early
    ? [["live", "Show effects", Sparkles], ["decor", "Lights only", Lightbulb], ["off", "Off", X]]
    : [["live", "On", Sparkles], ["off", "Off", X]];
  return (
    <div className={className}>
      <div className="pmenu-label">Festive effects · {season.name}</div>
      <div className={`pmenu-theme ${early ? "three" : ""}`} role="radiogroup" aria-label={`${season.name} effects`}>
        {options.map(([value, label, I]) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} className={mode === value ? "on" : ""}
            onClick={() => choose(value === "off" ? "off" : value === "live" && early ? "live" : null)}><I size={15} aria-hidden="true" /> {label}</button>
        ))}
      </div>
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

/** Greeting strip at the top of the dashboards, on the same days as the greeting on the website. */
export function SeasonBanner({ audience = "user" }) {
  const { season, mode } = useSeason();
  const text = useGreeting(season);
  const on = mode !== "off" && season.phase !== "decor";
  const seen = useSeenOnce(on ? season : null);
  const [open, setOpen] = useState(true);
  if (!on || seen) return null;
  const compact = audience === "admin";
  const days = countdownLabel(season);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className={`season-banner ${compact ? "compact" : ""}`} style={{ "--tint": SEASON_LOOK[season.key].tint }}
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}>
          <Emblem season={season.key} size={compact ? 28 : 42} />
          <div className="season-banner-text">
            <b>{season.name}{compact ? " effects are on the website" : ""}</b>
            <span className="hint">{compact ? `${days || "Shown now"}${season.mode === "manual" ? " (forced in Settings)" : ""}` : `${text}${days ? ` · ${days}` : ""}`}</span>
            <span className="hint small">Turn the effects on or off any time from your profile menu (top right).</span>
          </div>
          <button type="button" className="btn icon sm ghost" onClick={() => setOpen(false)} aria-label="Close" title="Close"><X size={16} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
