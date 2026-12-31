import { Armchair, CalendarCheck, CarFront, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleDot, CupSoda, Droplets, Eye, Footprints, Gamepad2, Maximize, Minimize, PersonStanding, RotateCcw, UserRound, UtensilsCrossed, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FLOOR } from "./layout.js";
import { clock, isService, STATUS, statusWord } from "./logic.js";
import { AREA, OUTSIDE, solids } from "./walk/plan.js";
import { USES } from "./walk/things.js";

const WD = FLOOR.width / 2, DP = FLOOR.depth / 2;

/* ───────── arrows ───────── */

/** Three columns, two rows. The upper corners walk and turn at once, so a thumb can steer round a counter. */
const CELLS = [["up", "left"], ["up"], ["up", "right"], ["left"], ["down"], ["right"]];
const ARROWS = [["up", ChevronUp, "Walk forward", "Up"], ["left", ChevronLeft, "Turn left", "Left"], ["down", ChevronDown, "Walk back", "Down"], ["right", ChevronRight, "Turn right", "Right"]];
const CODES = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", ArrowRight: "right" };

/** @param pad "all", or "sides" for only left and right @param game while playing they aim or steer instead of walking */
function Arrows({ cafe, pad = "all", game = false }) {
  const box = useRef(null), fingers = useRef(new Map()), was = useRef(""), sides = pad === "sides";
  const [held, setHeld] = useState([]);
  const sync = () => {
    const now = [...new Set([...fingers.current.values()].flat())];
    if (now.join() === was.current) return;
    was.current = now.join(); setHeld(now);
    for (const [k] of ARROWS) cafe.press(k, now.includes(k));
  };
  const cell = (e) => {
    const r = box.current.getBoundingClientRect(), at = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n))), x = (e.clientX - r.left) / r.width;
    return sides ? [x < 0.5 ? "left" : "right"] : CELLS[at((e.clientY - r.top) / r.height, 2) * 3 + at(x, 3)];
  };
  const put = (e) => { fingers.current.set(e.pointerId, cell(e)); sync(); };
  const lift = (e) => { if (fingers.current.delete(e.pointerId)) sync(); };
  /** For switch and screen-reader users: one press is one step. */
  const nudge = (k) => { cafe.press(k, true); setHeld([k]); setTimeout(() => { cafe.press(k, false); setHeld([]); }, game ? 160 : 420); };
  useEffect(() => () => { for (const [k] of ARROWS) cafe.press(k, false); }, [cafe]);
  useEffect(() => { // light up the arrows while the real keys are held
    const f = (e) => { const k = CODES[e.code]; if (k && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) setHeld((h) => (e.type === "keydown" ? [...new Set([...h, k])] : h.filter((x) => x !== k))); };
    const none = () => setHeld([]);
    window.addEventListener("keydown", f); window.addEventListener("keyup", f); window.addEventListener("blur", none);
    return () => { window.removeEventListener("keydown", f); window.removeEventListener("keyup", f); window.removeEventListener("blur", none); };
  }, []);
  return (
    <div ref={box} className={`lv-arrows ${sides ? "sides" : ""}`} role="group" aria-label={game ? "Aim with the arrows" : "Walk with the arrows"} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); put(e); }}
      onPointerMove={(e) => fingers.current.has(e.pointerId) && put(e)} onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift}>
      {ARROWS.map(([k, Icon, walk, aim]) => (sides && (k === "up" || k === "down") ? null
        : <button key={k} type="button" className={`lv-arrow ${k} ${held.includes(k) ? "on" : ""}`} aria-label={game ? aim : walk} onClick={(e) => e.detail === 0 && nudge(k)}><Icon size={28} strokeWidth={2.6} aria-hidden="true" /></button>))}
    </div>
  );
}

/* ───────── the big button ───────── */

const ICONS = { play: Gamepad2, drive: CarFront, film: Armchair, stool: Armchair, bench: Armchair, carrom: CircleDot, pool: CircleDot, drink: CupSoda, wash: Droplets, sip: CupSoda, up: PersonStanding };

/**
 * What you can do right here: sit down, play, take a drink.  In a game it is held down for power; how much shows as a
 * ring (phones) or a bar (computers), set straight on the element so that nothing is drawn again while it grows.
 */
function Act({ cafe, hud, touch, icon, word, text, keyName, hold = false, off = false }) {
  const el = useRef(null), Icon = icon && ICONS[icon];
  useEffect(() => { const h = hud.current; h.power = (p) => el.current?.style.setProperty("--power", p.toFixed(3)); return () => { h.power = null; }; }, [hud]);
  const up = () => cafe.act(false);
  return (
    <button ref={el} type="button" className={`lv-act ${hold ? "hold" : ""} ${off ? "off" : ""}`} aria-label={hold ? `${text}. Hold for power, let go to play` : text} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); cafe.act(true); }} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (e.detail === 0) { cafe.act(true); setTimeout(up, hold ? 700 : 0); } }}>
      {touch ? <>{Icon && <Icon size={24} aria-hidden="true" />}<b>{word}</b>{hold && <small>hold</small>}</> : <><kbd>{keyName}</kbd><span>{text}</span></>}
    </button>
  );
}

/* ───────── small map ───────── */

const FURNITURE = solids().filter((s) => !s.street && !s.staff && s.z0 !== DP + 0.14);

/** The floor plan with you on it. The engine moves the arrow without drawing the page again. */
function SmallMap({ stations, hud, cafe }) {
  const me = useRef(null);
  useEffect(() => {
    const h = hud.current, put = (x, z, yaw) => me.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${((-yaw * 180) / Math.PI).toFixed(1)})`);
    h.step = put; const at = cafe.at; if (at) put(at.x, at.z, at.yaw);
    return () => { h.step = null; };
  }, [hud, cafe]);
  const tone = (c) => (STATUS[stations.find((s) => s.code === c)?.status] || STATUS.closed).color;
  return (
    <svg className="lv-map" viewBox={`${-WD - 0.9} ${-DP - 0.8} ${2 * WD + 1.8} ${2 * DP + 6.7}`} role="img" aria-label="Small map of the café with your position">
      <rect className="pave" x={-WD - 0.6} y={DP} width={2 * WD + 1.2} height={OUTSIDE.z1 - DP} rx="0.4" />
      <rect className="floor" x={-WD - 0.2} y={-DP - 0.2} width={2 * WD + 0.4} height={2 * DP + 0.35} rx="0.3" />
      {Object.entries(AREA).map(([c, [x, z, w, d]]) => <rect key={c} x={x - w / 2} y={z - d / 2} width={w} height={d} rx="0.25" style={{ fill: tone(c), fillOpacity: 0.34 }} />)}
      {FURNITURE.map((s, i) => (s.rx ? <ellipse key={i} className="thing" cx={s.x} cy={s.z} rx={s.rx} ry={s.rz} /> : <rect key={i} className={s.wall ? "wall" : "thing"} x={s.x0} y={s.z0} width={s.x1 - s.x0} height={s.z1 - s.z0} />))}
      <g ref={me}><path className="see" d="M0 0 L-2.5 -4.4 A5 5 0 0 1 2.5 -4.4 Z" /><path className="me" d="M0 -1.05 L0.78 0.85 L0 0.42 L-0.78 0.85 Z" /></g>
    </svg>
  );
}

/* ───────── everything over the picture while you walk ───────── */

const PLACES = [["ps5", "PS5 zone"], ["STREAM-01", "Theatre"], ["POOL-01", "Pool table"], ["COUNTER-01", "Counter"], ["drinks", "Drinks"], ["KITCHEN-01", "Kitchen"], ["carrom", "Carrom"], ["outside", "Outside"]];
const EXTRA = { carrom: ["Carrom corner", "Outside, next to the entrance"], drinks: ["Cold drinks", "Next to the kitchen"] };
/** Activities with their own view of things: the walking buttons make room for them. The others only sit. */
const OWN = { play: "Get up", drive: "Get up", carrom: "Get up", pool: "Stop", drink: "Close", wash: "Done" };
const FOOD = ["COUNTER-01", "KITCHEN-01", "drinks"];
const helped = new Set(); // how a game is played is explained once per visit

/** Card of the place you are standing at: what it is, whether it is free, and the way to book it. */
function PlaceCard({ s, extra, place, now, to }) {
  const menu = FOOD.includes(place) && <Link className="btn" to="/menu"><UtensilsCrossed size={17} aria-hidden="true" /> See the menu</Link>;
  if (extra) return <div className="lv-here"><span><b>{extra[0]}</b><small>{extra[1]}</small></span>{menu}</div>;
  const free = s.status === "available" && !s.frozen;
  return (
    <div className="lv-here" style={{ "--st": (STATUS[s.status] || STATUS.closed).color }}>
      <span><b>{s.name}</b><small className="st"><i />{statusWord(s, now)}</small></span>
      {isService(s) ? menu : <Link className="btn primary" to={to(s)}><CalendarCheck size={17} aria-hidden="true" /> {free ? "Book this" : "Book for later"}</Link>}
    </div>
  );
}

export default function WalkHud({ cafe, hud, stations, place, now, open, hours, phone, touch, eye, onEye, full, onFull, onLeave, bookTo, walked, onHint, note }) {
  const [going, setGoing] = useState(""), [d, setDoing] = useState(() => cafe.doing), [help, setHelp] = useState("");
  useEffect(() => { const h = hud.current; h.doing = setDoing; setDoing(cafe.doing); return () => { h.doing = null; }; }, [hud, cafe]);
  const s = stations.find((x) => x.code === place), extra = EXTRA[place];
  const free = useMemo(() => stations.find((x) => x.kind === "ps5" && x.status === "available" && !x.frozen)?.code || "PS5-02", [stations]);
  const go = (k) => { setGoing(k); cafe.goTo(k === "ps5" ? free : k, () => setGoing("")); onHint(); };

  const busy = d?.use && (d.phase === "in" || d.phase === "on"), own = busy && OWN[d.use], seated = busy && !own, end = own && d.end;
  const shown = d?.use, playing = own && d.phase === "on" && d.help;
  useEffect(() => { // the first time a game is played: how
    if (!playing || helped.has(shown)) { setHelp(""); return undefined; }
    helped.add(shown); setHelp(playing);
    const t = setTimeout(() => setHelp(""), 9000);
    return () => clearTimeout(t);
  }, [playing, shown]);
  const shut = useCallback(() => setHelp(""), []);
  useEffect(() => { if (own && !d.aiming) setHelp(""); }, [own, d]);

  const station = own && stations.find((x) => x.code === d.code), sip = d?.item && !d.item.busy;
  const act = end || !d ? null
    : own ? d.verb && d.phase === "on" && <Act cafe={cafe} hud={hud} touch={touch} hold off={!d.aiming} word={d.verb} text={d.wait ? "Wait for your turn" : `Hold to ${d.verb.toLowerCase()}`} keyName="Space" />
      : seated ? d.phase === "on" && (sip ? <Act cafe={cafe} hud={hud} touch={touch} icon="sip" word="Sip" text="Take a sip" keyName="E" /> : <Act cafe={cafe} hud={hud} touch={touch} icon="up" word="Get up" text="Get up" keyName="E" />)
        : !d.use && (d.near ? <Act cafe={cafe} hud={hud} touch={touch} icon={d.near.use} word={USES[d.near.use][0]} text={USES[d.near.use][1]} keyName="E" /> : sip && <Act cafe={cafe} hud={hud} touch={touch} icon="sip" word="Sip" text="Take a sip" keyName="E" />);
  const more = seated && d.phase === "on" && sip && <button type="button" className="lv-off" onClick={() => cafe.stop()}>Get up</button>;
  const says = own && d.note ? d.note : note;

  return (
    <div className={`lv-walk ${touch ? "touch" : ""} ${own ? `own ${d.use}` : ""}`} onMouseDown={(e) => e.preventDefault()}>
      <div className="lv-walk-top">
        {own ? <button type="button" className="lv-off" onClick={() => cafe.stop()}><X size={18} aria-hidden="true" /> {OWN[d.use]}{!touch && <kbd>Esc</kbd>}</button>
          : phone && <button type="button" className="lv-round" onClick={onLeave} aria-label="Leave the walk"><X size={21} /></button>}
        {own ? <span className="lv-game"><b>{d.title}</b>{d.line && !end && <small>{d.line}</small>}</span>
          : <span className="lv-clock"><i className={open ? "on" : ""} /> <b>{clock(new Date(now).toISOString())}</b> <span>{open ? "Open" : "Closed"}{open && hours ? ` till ${hours}` : ""}</span></span>}
        <span className="lv-walk-tools">
          {!own && <button type="button" className="lv-round" onClick={onEye} aria-pressed={!eye} aria-label={eye ? "Show the person walking" : "See through the person's eyes"} title={eye ? "Show the person" : "Eye view"}>{eye ? <UserRound size={20} /> : <Eye size={20} />}</button>}
          {!phone && <button type="button" className="lv-round" onClick={onFull} aria-pressed={full} aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"}>{full ? <Minimize size={18} /> : <Maximize size={18} />}</button>}
        </span>
      </div>
      {!own && (
        <div className="lv-go" role="group" aria-label="Go to">
          <span aria-hidden="true">Go to</span>
          {PLACES.map(([k, label]) => <button key={k} type="button" className={going === k ? "on" : ""} onClick={() => go(k)}>{label}</button>)}
        </div>
      )}
      {says && !end && <p key={says} className="lv-note-pill" role="status">{says}</p>}
      <div className="lv-mid">
        {end && (
          <div className="lv-end" role="status">
            <h3>{end.title}</h3>
            <p>{end.text}</p>
            <div>
              <button type="button" className="btn" onClick={() => cafe.again()}><RotateCcw size={17} aria-hidden="true" /> Play again</button>
              {station && <Link className="btn primary" to={bookTo(station)}><CalendarCheck size={17} aria-hidden="true" /> Book the real one</Link>}
            </div>
          </div>
        )}
        {help && !end && <div className="lv-how" role="note"><p>{help}</p><button type="button" onClick={shut} aria-label="Got it, hide this tip"><X size={16} /></button></div>}
        {!walked && !busy && (
          <div className="lv-how" role="note">
            <Footprints size={22} aria-hidden="true" />
            <p>{touch ? <><b>Hold an arrow to walk.</b> Swipe the picture to look around, or tap the floor to go there.</> : <><b>Walk with the arrow keys.</b> Drag to look around, or click the floor to go there.</>}</p>
            <button type="button" onClick={onHint} aria-label="Got it, hide this tip"><X size={16} /></button>
          </div>
        )}
        {own && d.choices && d.phase === "on" && (
          <div className="lv-pick" role="group" aria-label={d.line}>
            {d.choices.map((c, i) => <button key={c.key} type="button" onClick={() => cafe.choose(c.key)}><i style={{ background: c.tone }} /><b>{c.name}</b>{!touch && <kbd>{i + 1}</kbd>}</button>)}
          </div>
        )}
      </div>
      <div className="lv-walk-foot">
        {!own && (s || extra) && <PlaceCard s={s} extra={extra} place={place} now={now} to={bookTo} />}
        <div className="lv-ways">
          {(!own || (d.pad && !end)) && <Arrows key={own ? "game" : "walk"} cafe={cafe} pad={own ? d.pad : "all"} game={!!own} />}
          {!own && <SmallMap stations={stations} hud={hud} cafe={cafe} />}
        </div>
        {(act || more) && <div className="lv-acts">{more}{act}</div>}
      </div>
    </div>
  );
}
