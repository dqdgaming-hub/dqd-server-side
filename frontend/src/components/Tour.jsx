import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, CheckCheck, Compass, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { bookPath } from "../lib/booking";
import { useAuth } from "../lib/context";
import { markTourDone, placeCard, TOUR_EVENT, tourDone, tourSteps } from "../lib/tour";

/** Laid out and not hidden (display:none gives an empty box). */
function hasBox(el) {
  const r = el.getBoundingClientRect();
  return r.width >= 2 && r.height >= 2 && getComputedStyle(el).visibility !== "hidden";
}
/** Shown on screen right now. */
function visible(el) {
  if (!hasBox(el)) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

/** Match each step to the element it highlights at the current screen size; drop steps with nothing to show. */
function resolve(audience, user) {
  const out = [];
  for (const s of tourSteps(audience)) {
    if (s.guest && user) continue;
    let el = null;
    let alt = false;
    for (const [n, key] of (s.targets || []).entries()) {
      const found = [...document.querySelectorAll(`[data-tour="${key}"]`)].find(s.far ? hasBox : visible);
      if (found) { el = found; alt = n > 0; break; }
    }
    if (s.targets && !el && (s.optional || audience === "visitor")) continue;
    if (s.skipIfSame && el && out.length && out[out.length - 1].el === el) continue;
    out.push({ ...s, el, title: alt && s.altTitle ? s.altTitle : s.title, body: alt && s.alt ? s.alt : s.body });
  }
  return out;
}

/** How booking works, in three small pictures that play one after the other. */
function BookingArt({ still }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (still) return undefined;
    const t = setInterval(() => setN((x) => (x + 1) % 4), 1300);
    return () => clearInterval(t);
  }, [still]);
  const at = (k) => (still || n >= k ? "on" : "");
  return (
    <ol className="tour-art">
      <li className={at(0)}><span className="ta-pic ta-game" aria-hidden="true"><img src="/images/cat/ps5.webp" alt="" /><i><Check size={13} strokeWidth={3} /></i></span><span><b>Pick</b> a game</span></li>
      <li className={at(1)}><span className="ta-pic ta-times" aria-hidden="true"><i>6 PM</i><i>7 PM</i><i>8 PM</i></span><span><b>Choose</b> a time</span></li>
      <li className={at(2)}><span className="ta-pic ta-chat" aria-hidden="true"><i>See you at 7! <CheckCheck size={13} /></i></span><span><b>Send</b> it on WhatsApp</span></li>
    </ol>
  );
}

const PAGE_BUSY = ".overlay, .bday-pop, .cookie-bar";
const VISITOR_BUSY = `${PAGE_BUSY}, .m-menu, .ny, .season-card, .brand-loader.full`;

/**
 * First-visit guided tour: of the website for visitors ("visitor"), of the dashboard for players and staff. Replay it
 * with replayTour() from lib/tour.
 * @param run visitors: goes up each time somebody asks for the tour (the dashboard's tour hears replayTour() itself)
 */
export default function Tour({ audience, run = 0 }) {
  const { user } = useAuth();
  const visitor = audience === "visitor";
  const who = visitor ? null : user; // visitors: remembered for the device, not for an account
  const reduce = useReducedMotion();
  const [plan, setPlan] = useState(null); // resolved steps while the tour runs
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const [pos, setPos] = useState({ left: 12, top: 12, placement: "center" });
  const card = useRef(null);
  const nextBtn = useRef(null);
  const back = useRef(null);
  const home = useRef(0); // how far the page was scrolled before the tour moved it

  const start = useCallback(() => {
    back.current = document.activeElement;
    home.current = window.scrollY;
    setI(0);
    setPlan(resolve(audience, user));
  }, [audience, user]);

  const finish = useCallback(() => {
    markTourDone(who, audience);
    setPlan(null);
    setRect(null);
    if (back.current?.isConnected) back.current.focus?.({ preventScroll: true });
  }, [who, audience]);

  // First visit: start once the page has settled and no other window (birthday pop-up, dialog) is open.
  useEffect(() => {
    if ((!visitor && !user) || tourDone(who, audience)) return undefined;
    let tries = 0;
    let t = 0;
    const attempt = () => {
      const busy = document.querySelector(visitor ? VISITOR_BUSY : PAGE_BUSY) || document.hidden;
      const booking = document.documentElement.classList.contains("booking-on"); // never in the middle of a booking
      const reading = visitor && window.scrollY >= innerHeight; // already looking around: wait until they are back at the top
      if (booking || reading || (busy && (visitor || tries++ < 20))) { t = setTimeout(attempt, visitor ? 700 : 1500); return; }
      start();
    };
    t = setTimeout(attempt, 1200);
    return () => clearTimeout(t);
  }, [who?.id, audience]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!run) return undefined;
    const t = setTimeout(start, 450); // the page may still be opening
    return () => clearTimeout(t);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (visitor) return undefined;
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, [start, visitor]);

  const step = plan?.[i];

  // Measure the highlighted element; follow it on scroll / resize (and re-match steps if the layout switched).
  useLayoutEffect(() => {
    if (!step) return undefined;
    let raf = 0;
    const measure = () => {
      const el = step.el?.isConnected && hasBox(step.el) ? step.el : null;
      if (step.el && !el) { setPlan(resolve(audience, user)); return; }
      const r = el?.getBoundingClientRect();
      setRect(r ? { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom } : null);
    };
    if (step.el) {
      const r = step.el.getBoundingClientRect();
      if (step.far) { // under the menu bar, with room for the card below it
        const top = Math.max(80, Math.min((innerHeight - r.height) * 0.3, innerHeight - r.height - 330));
        if (r.top < 80 || r.bottom > innerHeight - 100) window.scrollTo({ top: window.scrollY + r.top - top, behavior: "instant" });
      }
      else if (r.top < 0 || r.bottom > innerHeight) step.el.scrollIntoView({ block: "nearest", behavior: "auto" });
    }
    if (!step.far && visitor && Math.abs(window.scrollY - home.current) > 4) window.scrollTo({ top: home.current, behavior: "instant" });
    measure();
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    window.addEventListener("resize", on);
    window.addEventListener("scroll", on, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", on); window.removeEventListener("scroll", on, true); };
  }, [step, audience]);

  // Keep the step index valid if the plan was re-matched to fewer steps.
  useEffect(() => { if (plan && i > plan.length - 1) setI(Math.max(0, plan.length - 1)); }, [plan, i]);

  // Place the card next to the highlight once we know its size.
  useLayoutEffect(() => {
    if (!step || !card.current) return;
    const c = card.current.getBoundingClientRect();
    const pad = 8;
    const hole = rect && { left: rect.left - pad, top: rect.top - pad, right: rect.right + pad, bottom: rect.bottom + pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
    setPos(placeCard(hole, { w: c.width, h: c.height }, { w: innerWidth, h: innerHeight }));
  }, [step, rect]);

  useEffect(() => { if (step) nextBtn.current?.focus({ preventScroll: true }); }, [step]);

  if (!plan || !step) return null;
  const last = i === plan.length - 1;
  const intro = visitor && !step.targets; // the welcome card is not one of the stops
  const go = (d) => (last && d > 0 ? finish() : setI((n) => Math.min(plan.length - 1, Math.max(0, n + d))));
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); finish(); }
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft" && i > 0) go(-1);
    else if (e.key === "Tab") {
      // keep focus inside the card
      const f = [...card.current.querySelectorAll("button:not([disabled]), a[href]")];
      const at = f.indexOf(document.activeElement);
      if (e.shiftKey && at <= 0) { e.preventDefault(); f[f.length - 1]?.focus(); }
      else if (!e.shiftKey && at === f.length - 1) { e.preventDefault(); f[0]?.focus(); }
    }
  };
  const pad = 8;
  const t = reduce ? { duration: 0 } : { type: "spring", bounce: 0.15, duration: 0.45 };

  return createPortal(
    <div className="tour-layer" onKeyDown={onKey}>
      {rect ? (
        <motion.div className="tour-spot" aria-hidden="true" initial={false} transition={t}
          animate={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      ) : <div className="tour-scrim" aria-hidden="true" />}
      <motion.div ref={card} className={`tour-card at-${pos.placement} ${intro ? "intro" : ""}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"
          initial={{ opacity: 0, left: pos.left, top: pos.top }} animate={{ opacity: 1, left: pos.left, top: pos.top }} transition={t}>
          <div className="tour-top">
            <span className="tour-count" aria-live="polite"><Compass size={14} /> {intro ? "Quick tour" : visitor ? `${i} of ${plan.length - 1}` : `Step ${i + 1} of ${plan.length}`}</span>
            {!intro && !(visitor && last) && <button type="button" className="tour-skip" onClick={finish}>Skip tour <X size={14} /></button>}
          </div>
          <h3 id="tour-title">{step.title}</h3>
          {step.art === "booking" && <BookingArt still={reduce} />}
          <p id="tour-body">{step.body}</p>
          {!intro && <div className="tour-dots" aria-hidden="true">{plan.slice(visitor ? 1 : 0).map((_, n) => <i key={n} className={n === (visitor ? i - 1 : i) ? "on" : n < (visitor ? i - 1 : i) ? "done" : ""} />)}</div>}
          <div className="tour-nav">
            {intro ? <button type="button" className="btn ghost" onClick={finish}>Not now</button>
              : visitor && last ? <button type="button" className="btn ghost" onClick={finish}>Look around</button>
                : <button type="button" className="btn ghost" onClick={() => go(-1)} disabled={i === 0}><ArrowLeft size={16} /> Back</button>}
            {visitor && last ? <Link ref={nextBtn} className="btn primary" to={bookPath(user)} onClick={finish}>Book a session <ArrowRight size={16} /></Link>
              : (
                <button type="button" ref={nextBtn} className="btn primary" onClick={() => go(1)}>
                  {last ? <>Done <Check size={16} /></> : <>{step.next || "Next"} <ArrowRight size={16} /></>}
                </button>
              )}
          </div>
        </motion.div>
    </div>,
    document.body
  );
}
