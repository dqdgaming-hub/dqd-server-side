import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createCafe } from "./engine.js";
import { STATIONS } from "./layout.js";
import { isService, matchesFilter, shortName, STATUS, statusWord } from "./logic.js";

/** Where each label points at (metres in the café). */
const PIN = Object.fromEntries(Object.entries(STATIONS).map(([c, p]) => [c, { ps5: [p.x, 1.8, p.z - 0.7], theatre: [p.x - 0.2, 1.0, p.z], pool: [p.x, 0.95, p.z], counter: c === "KITCHEN-01" ? [p.x, 1.9, p.z - 0.3] : [p.x, 1.1, p.z + 0.5] }[p.zone]]));

/** One label; the engine moves it with the place it belongs to. */
function Pin({ cafe, id, at, stem = 20, tone, className = "", children }) {
  const el = useRef(null);
  useLayoutEffect(() => { cafe.label(id, el.current, at, stem); return () => cafe.label(id, null); }, [cafe, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={el} className={`lv-pin ${className}`} style={{ "--st": tone }}>{children}</span>;
}

/** Readable labels over the building: name and status in words, never only a colour. The list below says the same. */
function Labels({ cafe, stations, selected, hovered, filter, now, grouped, onPick, onZone }) {
  const ps5 = stations.filter((s) => s.kind === "ps5"), free = ps5.filter((s) => s.status === "available" && !s.frozen).length;
  const list = grouped ? stations.filter((s) => s.kind !== "ps5") : stations;
  return (
    <div className="lv-labels" aria-hidden="true">
      {grouped && ps5.length > 0 && (
        <Pin cafe={cafe} id="ps5" at={PIN["PS5-02"]} tone={(free ? STATUS.available : ps5.some((s) => s.status !== "closed") ? STATUS.occupied : STATUS.closed).color}>
          <button type="button" tabIndex={-1} className="lv-tag" onClick={() => onZone("ps5")}><b>PS5 zone</b><small><i />{ps5.every((s) => s.status === "closed") ? "Closed" : free ? `${free} of ${ps5.length} free` : "All in use"}</small></button>
        </Pin>
      )}
      {list.map((s) => PIN[s.code] && (
        <Pin key={s.code} cafe={cafe} id={s.code} at={PIN[s.code]} tone={(STATUS[s.status] || STATUS.closed).color} className={`${matchesFilter(s, filter) ? "" : "dim"} ${selected === s.code || hovered === s.code ? "on" : ""}`}>
          <button type="button" tabIndex={-1} className={`lv-tag ${isService(s) ? "quiet" : ""}`} onClick={() => onPick(s.code)}>
            <b>{shortName(s)}</b><small><i />{statusWord(s, now)}</small>
          </button>
        </Pin>
      ))}
    </div>
  );
}

/**
 * The 3D café: starts the engine, hands it the live data, draws the labels on top.
 * @param on callbacks of engine.js @param cafeRef gets the running engine
 */
export default function CafeView({ stations, open, menu, options, on, cafeRef, labels }) {
  const host = useRef(null), calls = useRef(on);
  calls.current = on;
  const [cafe, setCafe] = useState(null), [ready, setReady] = useState(false), [part, setPart] = useState(0), [grouped, setGrouped] = useState(false);

  useEffect(() => {
    let c = null;
    const pass = (name) => (...a) => calls.current[name]?.(...a);
    try {
      c = createCafe(host.current, options, {
        progress: setPart, grouped: setGrouped, ready: () => { setReady(true); calls.current.ready?.(); },
        ...Object.fromEntries(["fail", "pick", "hover", "place", "step", "staff", "walked", "doing", "note", "power"].map((n) => [n, pass(n)])),
      });
    } catch (e) { calls.current.fail?.(e); return undefined; }
    cafeRef.current = c; setCafe(c);
    if (import.meta.env.DEV) window.__cafe = c;
    return () => { cafeRef.current = null; c.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cafe?.set(stations, open); }, [cafe, stations, open]);
  useEffect(() => { if (menu?.length) cafe?.menu(menu); }, [cafe, menu]);


  return (
    <>
      <div ref={host} className="lv-host" tabIndex={0} role="application" aria-label="3D view of the café. The list next to it says the same in words." />
      {ready && labels && <Labels cafe={cafe} stations={stations} grouped={grouped} {...labels} />}
      <Opening done={ready} part={part} />
    </>
  );
}

/** What you see while the café is being put together: a still picture of it, and how far along it is. */
export function Opening({ done = false, part = 0 }) {
  return (
    <div className={`lv-opening ${done ? "done" : ""}`} role="status" aria-live="polite">
      <picture><source media="(max-width: 860px)" srcSet="/images/live-cafe-m.webp" /><img src="/images/live-cafe.webp" alt="" decoding="async" /></picture>
      {!done && <span className="lv-bar"><span>Opening the café…</span><i style={{ transform: `scaleX(${Math.max(0.06, part)})` }} /></span>}
    </div>
  );
}
