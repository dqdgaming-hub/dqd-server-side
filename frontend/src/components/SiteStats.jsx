import { useReducedMotion } from "framer-motion";
import { CalendarCheck, Eye, HeartHandshake } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

/** Real counters from the API (/stats): website visitors, bookings made, happy customers. Hidden when switched off or zero. */
export function useSiteStats() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get("/stats", { silent: true }).then((r) => alive && setStats(r.data)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return stats;
}

const fmt = (n) => Number(n || 0).toLocaleString("en-IN");

const STEPS = 20;

/** Counts up when it is first seen: twenty steps, quick at first. A new number on every picture would only slow the page down. */
function CountUp({ value }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce || typeof IntersectionObserver === "undefined") { setN(value); return undefined; }
    let t;
    const io = new IntersectionObserver((list) => {
      if (!list.some((e) => e.isIntersecting)) return;
      io.disconnect();
      let k = 0;
      t = setInterval(() => { k += 1; setN(Math.round(value * (1 - (1 - k / STEPS) ** 3))); if (k === STEPS) clearInterval(t); }, 60);
    }, { rootMargin: "-40px" });
    io.observe(ref.current);
    return () => { io.disconnect(); clearInterval(t); };
  }, [value, reduce]);
  return <span ref={ref} aria-label={`${fmt(value)}+`}>{fmt(n)}<span className="ss-plus" aria-hidden="true">+</span></span>;
}

export default function SiteStats({ compact = false }) {
  const s = useSiteStats();
  if (!s || !s.show) return null;
  const items = [
    { key: "visitors", label: "Website visitors", hint: "and counting", icon: Eye, value: s.visitors },
    { key: "bookings", label: "Bookings made", hint: "games, events & theatre", icon: CalendarCheck, value: s.bookings },
    { key: "happy", label: "Happy customers", hint: "came, played, smiled", icon: HeartHandshake, value: s.happy_customers },
  ].filter((i) => i.value > 0);
  if (!items.length) return null;
  return (
    <section className={`site-stats ${compact ? "compact" : ""} ${items.length < 3 ? "few" : ""}`} aria-label="DQD Gaming Hub in numbers" style={{ "--n": items.length }}>
      {items.map(({ key, label, hint, icon: I, value }) => (
        <div key={key} className={`ss-item ss-${key}`}>
          <span className="ss-ic" aria-hidden="true"><I size={compact ? 17 : 22} /></span>
          <div className="ss-text">
            <b className="ss-num"><CountUp value={value} /></b>
            <span className="ss-label">{label}</span>
            {!compact && <small className="ss-hint">{hint}</small>}
          </div>
        </div>
      ))}
    </section>
  );
}
