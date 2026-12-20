import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Clock, Home, PartyPopper, Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { istClock, nyNow, nyPhase, pad2, split } from "../lib/newyear";
import { Button, Logo } from "./ui";

/**
 * New Year's Eve (31 Dec, Kochi time):
 *  - NewYearStrip      countdown + clock on the home page all day, with a button that opens the full screen
 *  - NewYearTakeover   full-screen night street with fireworks; opens by itself from 7 PM (last 5 hours)
 *                      once per visit on public pages. "Back to home" closes it and goes to the home page.
 * After midnight new visits get the normal site (the season greeting takes over).
 * Preview any phase with ?ny=<minutes before midnight> (see lib/newyear.js).
 */
const OPEN_EVENT = "dqd:ny-open";
// staff tools, accounts, auth and confirmation pages never get the takeover
const SKIP = ["/admin", "/dashboard", "/login", "/signup", "/forgot-password", "/live", "/welcome", "/booking"];

export const openCountdown = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** Countdown state. Ticks every second on 31 Dec (or when `fast`), otherwise re-checks once a minute. */
export function useNewYear(fast = false) {
  const [now, setNow] = useState(nyNow);
  const info = nyPhase(now);
  const live = fast || info.phase !== "off";
  useEffect(() => {
    const wait = live ? 1000 - (nyNow() % 1000) + 10 : 60000;
    const id = setTimeout(() => setNow(nyNow()), wait);
    return () => clearTimeout(id);
  }, [now, live]);
  return { ...info, now };
}

function Unit({ value, label }) {
  const reduce = useReducedMotion();
  const v = pad2(value);
  return (
    <div className="ny-unit">
      <div className="ny-digits">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span key={v} initial={reduce ? false : { y: "-60%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={reduce ? undefined : { y: "60%", opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>{v}</motion.span>
        </AnimatePresence>
      </div>
      <span className="ny-label">{label}</span>
    </div>
  );
}

/** The canvas scene loads only when the takeover opens. */
function NightScene({ msLeft, party, year }) {
  const ref = useRef(null);
  const scene = useRef(null);
  const reduced = useReducedMotion();
  const latest = useRef({ msLeft, celebrating: party, year });
  latest.current = { msLeft, celebrating: party, year };
  useEffect(() => {
    let dead = false;
    import("./NewYearScene").then(({ createNightScene }) => {
      if (dead || !ref.current) return;
      scene.current = createNightScene(ref.current, { reduced: !!reduced });
      scene.current.update(latest.current);
    });
    return () => { dead = true; scene.current?.destroy(); scene.current = null; };
  }, [reduced]);
  useEffect(() => { scene.current?.update({ msLeft, celebrating: party, year }); }, [msLeft, party, year]);
  return <canvas ref={ref} className="ny-canvas" aria-hidden="true" />;
}

export function NewYearTakeover() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [target, setTarget] = useState(0); // the midnight being counted down to; 0 = closed
  const ny = useNewYear(!!target);
  const homeRef = useRef(null);
  const reduce = useReducedMotion();
  const skip = SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const seenKey = `dqd-ny-seen-${ny.year}`;

  // From 7 PM: show once per visit
  useEffect(() => {
    if (target || skip || ny.phase !== "final") return;
    try { if (sessionStorage.getItem(seenKey)) return; sessionStorage.setItem(seenKey, "1"); } catch { /* storage blocked: still show once */ }
    setTarget(ny.target);
  }, [ny.phase, ny.target, skip, seenKey, target]);

  // "Watch the countdown" on the home page
  useEffect(() => {
    const open = () => { const p = nyPhase(nyNow()); if (p.phase !== "off") setTarget(p.target); };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  const close = () => {
    setTarget(0);
    navigate("/");
    window.scrollTo(0, 0);
  };

  const open = !!target;
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focus = setTimeout(() => homeRef.current?.focus(), 50);
    const onKey = (e) => { if (e.key === "Escape") { setTarget(0); navigate("/"); } };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; clearTimeout(focus); window.removeEventListener("keydown", onKey); };
  }, [open, navigate]);

  const msLeft = target ? target - ny.now : 0;
  const party = open && msLeft <= 0;
  const year = target ? new Date(target + 330 * 60000).getUTCFullYear() : ny.year;
  const { h, m, s, total } = split(msLeft);
  const last10 = !party && total > 0 && total <= 10;

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="ny" className="ny" role="dialog" aria-modal="true" aria-labelledby="ny-title"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          <NightScene msLeft={msLeft} party={party} year={year} />
          <div className="ny-shade" aria-hidden="true" />
          <header className="ny-top">
            <Logo size={34} />
            <div className="ny-clock" title="Time in Kochi">
              <Clock size={16} aria-hidden="true" />
              <span className="ny-time">{istClock(ny.now)}</span>
              <small>Kochi</small>
            </div>
          </header>

          <div className="ny-center">
            {party ? (
              <motion.div className="ny-party" initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.45, duration: 0.9 }}>
                <p className="ny-kicker"><PartyPopper size={16} aria-hidden="true" /> It's midnight in Kochi</p>
                <h1 id="ny-title" className="ny-hny">Happy New Year <span>{year}</span></h1>
                <p className="ny-sub">From all of us at DQD Gaming Hub. See you on the sofas.</p>
              </motion.div>
            ) : (
              <>
                <p className="ny-kicker"><PartyPopper size={16} aria-hidden="true" /> New Year's Eve at DQD</p>
                <h1 id="ny-title" className="ny-sr">Countdown to {year}</h1>
                {last10 ? (
                  <div className="ny-final" aria-hidden="true">
                    <AnimatePresence mode="popLayout">
                      <motion.span key={total} initial={reduce ? false : { scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={reduce ? undefined : { scale: 0.4, opacity: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>{total}</motion.span>
                    </AnimatePresence>
                  </div>
                ) : (
                  <div className="ny-count" aria-hidden="true">
                    <Unit value={h} label="Hours" />
                    <span className="ny-colon">:</span>
                    <Unit value={m} label="Minutes" />
                    <span className="ny-colon">:</span>
                    <Unit value={s} label="Seconds" />
                  </div>
                )}
                <p className="ny-until">until <b>{year}</b></p>
                <p className="ny-sr" aria-live="polite">{h} hours {m} minutes to go</p>
              </>
            )}
            <Button ref={homeRef} className="primary lg ny-home" onClick={close}><Home size={18} aria-hidden="true" /> Back to home</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Home page strip for 31 December: time left, the clock, and a button for the full-screen countdown. */
export function NewYearStrip({ className = "" }) {
  const ny = useNewYear();
  if (ny.phase === "off") return null;
  const { h, m, s } = split(ny.msLeft);
  return (
    <div className={`ny-strip ${className}`} role="status" aria-live="off">
      <span className="ny-strip-ic" aria-hidden="true"><PartyPopper size={18} /></span>
      <div className="ny-strip-text">
        <b>New Year's Eve · <span className="ny-strip-count">{pad2(h)}:{pad2(m)}:{pad2(s)}</span> to {ny.year}</b>
        <span><Clock size={12} aria-hidden="true" /> {istClock(ny.now)} in Kochi</span>
      </div>
      <button type="button" className="btn sm primary" onClick={openCountdown}><Timer size={15} aria-hidden="true" /> Watch the countdown</button>
    </div>
  );
}
