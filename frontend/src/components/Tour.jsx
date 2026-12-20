import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Compass, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
function resolve(audience) {
  const out = [];
  for (const s of tourSteps(audience)) {
    let el = null;
    let alt = false;
    for (const [n, key] of (s.targets || []).entries()) {
      const found = [...document.querySelectorAll(`[data-tour="${key}"]`)].find(visible);
      if (found) { el = found; alt = n > 0; break; }
    }
    if (s.targets && !el && s.optional) continue;
    if (s.skipIfSame && el && out.length && out[out.length - 1].el === el) continue;
    out.push({ ...s, el, title: alt && s.altTitle ? s.altTitle : s.title, body: alt && s.alt ? s.alt : s.body });
  }
  return out;
}

/** First-visit guided tour of the dashboard (player portal and staff console). Replay it with replayTour() from lib/tour. */
export default function Tour({ audience }) {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const [plan, setPlan] = useState(null); // resolved steps while the tour runs
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const [pos, setPos] = useState({ left: 12, top: 12, placement: "center" });
  const card = useRef(null);
  const nextBtn = useRef(null);
  const back = useRef(null);

  const start = useCallback(() => {
    back.current = document.activeElement;
    setI(0);
    setPlan(resolve(audience));
  }, [audience]);

  const finish = useCallback(() => {
    markTourDone(user, audience);
    setPlan(null);
    setRect(null);
    if (back.current?.isConnected) back.current.focus?.({ preventScroll: true });
  }, [user, audience]);

  // First visit: start once the page has settled and no other window (birthday pop-up, dialog) is open.
  useEffect(() => {
    if (!user || tourDone(user, audience)) return undefined;
    let tries = 0;
    let t = 0;
    const attempt = () => {
      const busy = document.querySelector(".overlay, .bday-pop, .cookie-bar") || document.hidden;
      if (busy && tries++ < 20) { t = setTimeout(attempt, 1500); return; }
      start();
    };
    t = setTimeout(attempt, 1200);
    return () => clearTimeout(t);
  }, [user?.id, audience]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, [start]);

  const step = plan?.[i];

  // Measure the highlighted element; follow it on scroll / resize (and re-match steps if the layout switched).
  useLayoutEffect(() => {
    if (!step) return undefined;
    let raf = 0;
    const measure = () => {
      const el = step.el?.isConnected && hasBox(step.el) ? step.el : null;
      if (step.el && !el) { setPlan(resolve(audience)); return; }
      const r = el?.getBoundingClientRect();
      setRect(r ? { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom } : null);
    };
    if (step.el) {
      const r = step.el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) step.el.scrollIntoView({ block: "nearest", behavior: "auto" });
    }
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
  const go = (d) => (last && d > 0 ? finish() : setI((n) => Math.min(plan.length - 1, Math.max(0, n + d))));
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); finish(); }
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft" && i > 0) go(-1);
    else if (e.key === "Tab") {
      // keep focus inside the card
      const f = [...card.current.querySelectorAll("button:not([disabled])")];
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
      <motion.div ref={card} className={`tour-card at-${pos.placement}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"
          initial={{ opacity: 0, left: pos.left, top: pos.top }} animate={{ opacity: 1, left: pos.left, top: pos.top }} transition={t}>
          <div className="tour-top">
            <span className="tour-count" aria-live="polite"><Compass size={14} /> Step {i + 1} of {plan.length}</span>
            <button type="button" className="tour-skip" onClick={finish}>Skip tour <X size={14} /></button>
          </div>
          <h3 id="tour-title">{step.title}</h3>
          <p id="tour-body">{step.body}</p>
          <div className="tour-dots" aria-hidden="true">{plan.map((_, n) => <i key={n} className={n === i ? "on" : n < i ? "done" : ""} />)}</div>
          <div className="tour-nav">
            <button type="button" className="btn ghost" onClick={() => go(-1)} disabled={i === 0}><ArrowLeft size={16} /> Back</button>
            <button type="button" ref={nextBtn} className="btn primary" onClick={() => go(1)}>
              {last ? <>Done <Check size={16} /></> : <>Next <ArrowRight size={16} /></>}
            </button>
          </div>
        </motion.div>
    </div>,
    document.body
  );
}
