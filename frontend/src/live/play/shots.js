/**
 * A visitor's round at the pool table or the carrom board: turn the aim, hold for power, let go.  A few shots; whatever
 * goes into a pocket gives another one.  Rules and state only — the balls roll in ../tableSim.js, hands and cue are in
 * ../walk/doing.js.
 */
import { easiest } from "./guide.js";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** The aim turns slowly at first, so that a short press moves it just a little. */
export const turning = (held) => 0.07 + Math.min(1, held / 0.9) ** 2 * 1.1;

export const POOL = { shots: 6, soft: 0.45, hard: 4.3, pull: 0.2, facing: -Math.PI / 2, worth: () => 1 };
/** Carrom: the striker starts on your own line (`side` of the board); friends take a turn in between. */
export const CARROM = { shots: 6, soft: 0.35, hard: 2.5, pull: 1, facing: Math.PI, side: [1, 0], line: 0.3, reach: 0.2, worth: (b) => ({ light: 20, dark: 10, queen: 50 })[b.tone] || 0 };

/**
 * @param sim makeTableSim(…) @param table { hw, hd, pockets } @param rules POOL or CARROM
 * @param friends { count(), play(k) }: who else plays, and how friend k takes a shot
 */
export function makeShots(sim, table, rules, friends = { count: () => 0 }) {
  const cue = sim.bodies.find((b) => b.cue), side = rules.side;
  let brk = true, before = [], t = 0, held = 0, way = 0, down = 0, next = 0, shift = 0;
  const me = { phase: "aim", a: 0, slide: 0, power: 0, holding: false, left: 0, points: 0, potted: 0, note: "", pull: 0, cue, friend: -1 };

  /** Put the striker on the line, beside any coin that lies there. */
  function place(slide, from = Math.sign(slide - me.slide) || 1) {
    const at = (s) => [side[0] * rules.line + (side[0] ? 0 : s), side[1] * rules.line + (side[1] ? 0 : s)], clear = (s) => { const [x, z] = at(s); return sim.bodies.every((b) => b === cue || !b.on || Math.hypot(b.x - x, b.z - z) > b.r + cue.r + 0.001); };
    let s = clamp(slide, -rules.reach, rules.reach);
    for (let i = 0; i < 90 && !clear(s); i++) { s += from * 0.005; if (Math.abs(s) > rules.reach) { from *= -1; s = clamp(slide, -rules.reach, rules.reach); } }
    me.slide = s; [cue.x, cue.z] = at(s); cue.vx = cue.vz = 0; cue.on = true;
  }
  /** Your turn: look at the middle of the easiest ball. The fine aim is up to you. */
  function ready() {
    me.phase = "aim"; me.power = 0; me.pull = 0; me.friend = -1; t = 0;
    if (side) { let best = null; for (const s of [0, -0.07, 0.07, -0.14, 0.14, -0.2, 0.2]) { place(s); const e = easiest(sim.bodies, cue, table.pockets, table); if (e && (!best || e.score > best.score + 0.02)) best = { ...e, slide: me.slide }; } place(best ? best.slide : 0); }
    const e = easiest(sim.bodies, cue, table.pockets, table);
    me.a = brk || !e ? rules.facing : Math.atan2(e.body.z - cue.z, e.body.x - cue.x);
  }
  const over = () => me.left <= 0 || !sim.left();
  function settle() { // everything lies still again: count, and whose turn is it?
    const gone = before.filter((b) => !b.on && b !== cue), won = gone.reduce((s, b) => s + rules.worth(b), 0);
    if (me.friend >= 0) { ready(); if (over()) me.phase = "end"; return; }
    me.potted += gone.length; me.points += won;
    if (!gone.length || cue.sunk) me.left -= 1;
    me.note = cue.sunk ? (side ? "The striker went in" : "The white ball went in") : gone.length > 1 ? `${gone.length} in one shot!` : gone.length ? (side ? `+${won}. Shoot again` : "Potted! Shoot again") : "";
    if (over()) { me.phase = "end"; return; }
    if ((!gone.length || cue.sunk) && friends.count()) { me.phase = "friend"; me.friend = next % friends.count(); next += 1; t = 0; } else ready();
  }
  return Object.assign(me, {
    start() { sim.reset(); cue.sunk = false; brk = true; Object.assign(me, { left: rules.shots, points: 0, potted: 0, note: "", holding: false }); ready(); },
    /** @param x −1 left … 1 right, @param y −1 down … 1 up: buttons that are being held */
    steer(x, y = 0) { if (x !== way) held = 0; way = x; shift = y; },
    /** Turn the aim by `a` radians (a finger or the mouse). */
    turn(a) { if (me.phase === "aim") me.a += a; },
    /** Carrom: the striker to this place on the line. */
    slideTo(s) { if (side && me.phase === "aim" && !me.holding) place(s); },
    press(yes) {
      if (yes) { if (me.phase === "aim") { me.holding = true; down = 0; me.note = ""; } return; }
      if (!me.holding) return;
      me.holding = false;
      if (down < 0.13) { me.power = 0; me.note = "Hold the button, then let go"; return; } // only a tap
      me.phase = "strike"; t = 0; before = sim.bodies.filter((b) => b.on); cue.sunk = false;
    },
    /** @returns whether something is moving */
    tick(dt) {
      if (me.phase === "aim") {
        if (way) { held += dt; me.a += way * turning(held) * dt; }
        if (shift && side) place(me.slide + shift * dt * 0.22);
        if (me.holding) { down += dt; me.power = Math.min(1, down / 1.25); me.pull = 0.1 + 0.9 * me.power; } else me.pull = Math.max(0, me.pull - dt * 4);
        return me.holding || !!way || !!shift || me.pull > 0;
      }
      t += dt;
      if (me.phase === "strike") {
        me.pull = Math.max(-0.1, me.pull - dt * 16);
        if (t > 0.08) { sim.shoot(brk && me.power > 0.35 && sim.left() > 5, { a: me.a, v: rules.soft + (rules.hard - rules.soft) * me.power ** 1.35 }); brk = false; me.phase = "roll"; t = 0; }
      } else if (me.phase === "roll") { if (sim.moving()) t = 0; else if (t > 0.3) settle(); } else if (me.phase === "friend" && t > 1.5) { before = sim.bodies.filter((b) => b.on); friends.play(me.friend); me.phase = "roll"; t = 0; }
      return me.phase !== "end";
    },
    /** How far friend k leans over the board, 0 … 1. */
    lean: (k) => (k !== me.friend ? 0 : me.phase === "friend" ? clamp((t - 0.2) / 0.6, 0, 1) : clamp(1 - t / 0.5, 0, 1)),
  });
}
