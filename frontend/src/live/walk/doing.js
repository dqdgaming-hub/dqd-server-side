/**
 * What the visitor does besides walking: sitting down, playing, taking a drink, washing their hands.  It moves the
 * visitor and the camera, gives them hands, and passes the buttons on to the games in ../play.
 *
 * One thing at a time: walk there ("go"), sit down or step up ("in"), use it ("on"), get up again ("out").
 */
import * as THREE from "three";
import { FIXTURES, STATIONS } from "../layout.js";
import { FLICKED, GRIP, HOLD, between, makeHands } from "../people/hands.js";
import { carrom as leaning, drive as driving, play as playing, rest, sip, washing, watch } from "../people/pose.js";
import { BONES, VISITOR } from "../people/shape.js";
import { guide, toWall } from "../play/guide.js";
import { KICKS, makePenalty } from "../play/penalty.js";
import { makeRace } from "../play/race.js";
import { CARROM as COINS, makeShots, POOL as BALLS } from "../play/shots.js";
import { SHELF, SHELVES } from "../scene/building.js";
import { BOARD, SEATED_COINS, TABLE } from "../scene/moving.js";
import { DRINKS, makeCan, makeFoam, makeLine, makePad, makeWater } from "../scene/props.js";
import { CARROM, EYE } from "./plan.js";
import { ease, turnTo } from "./steer.js";
import { thingsFor, within } from "./things.js";

const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TV = { w: 1.22, h: 0.686 }, CLOTH = 0.802, STAND = EYE - 0.06, SIT = 0.73; // eyes above the seat
/** Where the cue lies on the bridge hand: beside its middle, above the table, in front of the wrist (see HOLD.bridge). */
const BRIDGE = { side: 0.046, up: 0.0413, ahead: 0.085, rail: 0.046 };
const GAMES = new Set(["play", "drive", "pool", "carrom"]), OWN_EYES = new Set([...GAMES, "drink", "wash"]);
/** How the figure sits: what you see of yourself while the camera goes into your eyes, and all the time on a bench. */
const SEATED = { play: playing, drive: driving, film: watch, stool: rest, bench: rest, carrom: (p, t, n, h) => leaning(p, t, n, 0, h) };
const grade = (n, steps) => steps.find(([least]) => n >= least)[1];

/** Camera at E that shows something flat (w × h, middle T) as big as fits. `cy`: how far down in the picture its middle is. */
export function frame(E, T, w, h, aspect, { wide = 0.94, high = 0.62, cy = 0.45 } = {}) {
  const dx = T.x - E.x, dy = T.y - E.y, dz = T.z - E.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy), tv = Math.max(h / 2 / d / high, w / 2 / d / wide / aspect);
  return { ...E, yaw: Math.atan2(-dx, -dz), tilt: -Math.atan2(dy, flat) + Math.atan((0.5 - cy) * 2 * tv), fov: (Math.atan(tv) * 360) / PI };
}

/**
 * @param o { scene, camera, mats, hq, renderer, moving, crowd, walker, guest: () → figure or null, glide(seconds): move
 *   the camera from where it is to its new place, touch, call(name, …), redraw }
 */
export function makeDoing({ scene, camera, mats, hq, renderer, moving, crowd, walker, guest, glide, touch, call, redraw }) {
  const me = walker.me, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = new THREE.Quaternion(), E3 = new THREE.Euler(0, 0, 0, "YXZ");
  const lens = new THREE.Object3D(), hold = new THREE.Object3D(), stick = moving.cues[0].clone(); // the lens sits where the camera is; whatever hangs in it stays in view
  stick.visible = false; lens.rotation.order = "YXZ"; scene.add(lens, hold, stick);
  let list = [], live = { by: {}, open: true }, state = null, near = null, dwell = 0, now = null, view = null, item = null, dead = false, clock = 0, told = "", power = 0, wet = 0, door = 0, wide = 0, fit = 60;
  let offered = null, offeredFor = "";
  let hands = null, pad = null, stadium = null, can = null, water = null, foam = null, line = null;
  const keys = {}, X = () => (keys.right ? 1 : 0) - (keys.left ? 1 : 0), Y = () => (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  const say = (text) => call("note", text), aspect = () => camera.aspect, tall = () => aspect() < 0.9;

  /* ── things that are only made when somebody is about to use them ── */
  const later = {}, once = (key, make) => (later[key] ||= make().catch((e) => { delete later[key]; if (!dead) console.warn("Live café:", key, e); }));
  const add = async (made, o) => { if (dead) { made.dispose(); throw new Error("left"); } scene.add(o); await renderer.compileAsync(o, camera, scene); return made; };
  const needHands = () => once("hands", async () => { const h = await makeHands(VISITOR, hq ? 0.0026 : 0.0036, mats.extra.people); hands = await add(h, h.group); redraw(); });
  const needPad = () => once("pad", async () => { const p = await makePad(mats, hq ? 0.0021 : 0.0028); p.group.visible = false; await add(p, p.group); lens.add(p.group); pad = p; redraw(); });
  const needStadium = () => once("stadium", async () => { const { makeStadium } = await import("../play/stadium.js"), s = await makeStadium(hq ? 1024 : 768, hq ? 0.8 : 0.6); if (dead) return s.dispose(); await s.ready(renderer); stadium = s; redraw(); });
  const needCan = () => { if (!can) { can = makeCan(mats, hq); add(can, can.group).then(() => { scene.add(can.shelf); redraw(); }).catch(() => {}); } };
  const needWater = () => { if (water) return; const w = FIXTURES.washBasin; water = makeWater([w.x, 1.068, w.z + 0.172], 0.19); foam = makeFoam(mats, hq ? 90 : 50); add(water, water.group).catch(() => {}); add(foam, foam.mesh).catch(() => {}); };
  const needLine = () => { if (!line) { line = makeLine(0.006); add(line, line.group).catch(() => {}); } };
  /** Get ready for what the visitor stands next to, so that it is there when they press the button. */
  function prepare(use) { if (OWN_EYES.has(use)) needHands(); if (use === "play") { needPad(); needStadium(); } if (use === "drink") needCan(); if (use === "wash") needWater(); if (use === "pool" || use === "carrom") needLine(); }

  /** What is offered at the moment: no second drink, and on a narrow picture no front row in the theatre: the screen would not fit in. */
  function usable() {
    const key = `${!!item} ${tall()}`;
    if (!offered || key !== offeredFor) { offeredFor = key; offered = list.filter((q) => !(item && q.use === "drink") && !(tall() && q.use === "film" && !q.seat.y)); }
    return offered;
  }

  /* ── starting and stopping ── */
  function start(t) {
    if (!t || now) return false;
    if (t.seat && crowd.sits(t.seat)) { say("Somebody is sitting there"); return false; }
    prepare(t.use);
    const to = t.from || t.stand || { x: me.x, z: me.z, yaw: me.yaw }, arrived = () => { if (now?.phase === "go") begin(); };
    now = { t, use: t.use, phase: "go", at: 0 };
    if (Math.hypot(to.x - me.x, to.z - me.z) < 0.35 || !walker.goTo(to, arrived)) arrived();
    tell(); return true;
  }
  function begin() {
    walker.stop(); me.still = true; Object.assign(now, { phase: "in", at: 0, from: { x: me.x, y: me.y, z: me.z, yaw: me.yaw, low: me.low || 0 } });
    if (OWN_EYES.has(now.use)) { KINDS[now.use].begin(); aim(0, true); glide(0.95); } else {
      const { seat: s, look: l } = now.t; me.look.yaw = 0; me.look.pitch = 0;
      if (l) { // the theatre: look at the middle of the screen, and the film begins
        const far = Math.hypot(l.x - s.x, l.z - s.z), to = (z) => Math.atan2(s.x - l.x, s.z - z), face = to(l.z), side = Math.max(...[-0.5, 0.5].map((k) => Math.abs(turnTo(face, to(l.z + k * l.w)))));
        Object.assign(now, { face, side: Math.tan(side + 0.04), up: (l.h * 0.72) / far }); me.look.pitch = Math.atan2(l.y - s.y - s.h - SIT, far);
        moving.lend({ tv: now.t.code }); screen().show("film"); if (!me.eye) { now.eyes = true; me.eye = true; glide(0.95); }
      }
    }
    tell();
  }
  /** Where the visitor stands once they got up again. */
  const after = (t) => { const s = t.from || t.stand; return s ? { x: s.x, z: s.z, yaw: t.seat ? t.seat.yaw : me.yaw } : { x: me.x, z: me.z, yaw: me.yaw }; };
  function clear() { KINDS[now.use]?.stop?.(); moving.lend(); view = null; wet = 0; hands?.hide(); if (now.eyes) me.eye = false; if (power) call("power", (power = 0)); for (const k in keys) delete keys[k]; me.look.yaw = 0; me.look.pitch = 0; }
  function end(why) {
    if (!now || now.phase === "out") return;
    if (why) say(why);
    if (now.phase === "go") { walker.stop(); done(); return; }
    const own = OWN_EYES.has(now.use), to = after(now.t); clear();
    if (own && !me.eye) Object.assign(me, { x: to.x, y: 0, z: to.z, yaw: to.yaw, low: 0 }); // seen from behind again: the figure already stands there
    if (own || now.eyes) glide(0.8);
    Object.assign(now, { phase: "out", at: 0, from: { x: me.x, y: me.y, z: me.z, yaw: me.yaw, low: me.low || 0 }, to }); tell();
  }
  function done() { now = null; me.still = false; me.low = 0; near = undefined; tell(); }
  /** At once, without getting up first. */
  function drop() { if (!now) return; const to = after(now.t); if (now.phase !== "go") { if (now.phase !== "out") clear(); Object.assign(me, { x: to.x, y: 0, z: to.z, yaw: to.yaw }); } done(); }

  /* ── what each thing does ── */
  const W = V3(), A = V3(), B = V3(), F = V3(), U = V3(), P1 = V3(), P2 = V3();
  /** A point in the picture: x, y in half-pictures from the middle, d metres away. */
  const inView = (x, y, d, out) => { const k = Math.tan((view.fov * PI) / 360) * d; return out.set(x * k * aspect(), y * k, -d); };
  /** The visitor's own elbow (s: 1 right, −1 left), in the room. */
  const elbow = (s) => lens.localToWorld(W.set(s * 0.34, -0.36, 0.12));
  const half = () => Math.tan((view.fov * PI) / 360), screen = () => moving.screens[now.t.code];
  /** Where a line of sight meets something level at height y, seen from (x, z). */
  const onto = (p, y, o) => { const k = (y - p.from.y) / p.dir.y; return k > 0 ? { x: p.from.x + p.dir.x * k - o.x, z: p.from.z + p.dir.z * k - o.z } : null; };

  const KINDS = {
    /* a PS5: penalty shoot-out with the controller in both hands */
    play: {
      begin() { now.game = makePenalty(); now.game.start(); moving.lend({ tv: now.t.code }); screen().show("idle"); screen().say("PENALTIES", "Get ready…", "#9fdcff"); },
      view() { const s = now.t.seat, tv = screen().mesh.position; return frame({ x: mix(s.x, tv.x, 0.45), y: 1.24, z: s.z - 0.12 }, tv, TV.w, TV.h, aspect(), tall() ? { wide: 0.97, high: 0.6, cy: 0.33 } : { wide: 0.9, high: 0.64, cy: 0.4 }); },
      tick(dt) {
        const g = now.game; if (now.phase === "on") { g.steer(X(), Y()); g.tick(dt); }
        if (stadium && !now.on && now.at > 0.3) { now.on = true; screen().feed(stadium.texture); }
        if (!pad || !hands) return;
        now.lx = ease(now.lx || 0, clamp(g.aim.x / 3.6, -1, 1) * 0.35 + X() * 0.65, 9, dt); now.ly = ease(now.ly || 0, Y(), 9, dt); now.since = g.phase === "fly" ? (now.since || 0) + dt : 0;
        const k = g.holding ? g.power : 0, jolt = g.phase === "fly" ? Math.exp(-now.since * 9) * 0.02 : 0, p = pad.group;
        p.visible = true; pad.press(now.lx, now.ly, k); inView(0, tall() ? -0.5 : -0.8, tall() ? 0.5 : 0.58, p.position); p.position.y += 0.003 * Math.sin(clock * 1.7) + jolt; p.rotation.set(0.72 + jolt * 3, -now.lx * 0.07, -now.lx * 0.1); lens.updateMatrixWorld(true);
        const [thumb, first, ...more] = HOLD.pad.grip; // the left thumb is on the stick, the right first finger pulls the trigger
        hands.hold("L", p, HOLD.pad, elbow(-1), [[thumb[0] + now.lx * 0.12, thumb[1] - now.ly * 0.1, thumb[2], thumb[3]], first, ...more]);
        hands.hold("R", p, HOLD.pad, elbow(1), [thumb, [first[0], first[1], first[2] + k * 0.22, first[3] + k * 0.1], ...more]);
      },
      stop() { if (pad) pad.group.visible = false; },
      press(yes) { now.game.press(yes); }, drag(dx, dy) { now.game.move(dx * half() * aspect() * 13, -dy * half() * 13); },
      /** Tap a corner of the goal to aim there. */
      tap(p) { const tv = screen().mesh.position, k = (tv.z - p.from.z) / p.dir.z, u = (p.from.x + p.dir.x * k - tv.x) / TV.w, v = (p.from.y + p.dir.y * k - tv.y) / TV.h; if (stadium && Math.abs(u) < 0.5 && Math.abs(v) < 0.5) { const q = stadium.at(u * 2, v * 2), a = now.game.aim; now.game.move(q.x - a.x, q.y - a.y); } },
      info: (g) => ({ title: "Penalty shoot-out", line: `Kick ${Math.min(KICKS, g.kick + 1)} of ${KICKS}`, verb: "Kick", pad: "all", help: ["Tap a corner of the goal to aim, or use the arrows. Hold the round button for power, let go to kick.", "Aim with the arrow keys or the mouse. Hold Space for power, let go to kick."], end: g.phase === "end" && { title: `${g.goals} of ${KICKS} goals`, text: grade(g.goals, [[5, "Nobody can stop you!"], [3, "Well played!"], [1, "Not bad for a start."], [0, "The keeper had a good day. Try again?"]]) } }),
    },
    /* the racing rig */
    drive: {
      begin() { now.game = makeRace(); now.sway = 0; now.pull = 0; moving.lend({ tv: now.t.code }); screen().drive(now.game, 0); },
      view() { const s = now.t.seat, tv = screen().mesh.position, a = s.yaw, back = tall() ? 0.3 : 0.12; return frame({ x: mix(s.x + Math.sin(a) * back, tv.x, 0.12), y: tall() ? 1.27 : 1.2, z: s.z + Math.cos(a) * back - 0.05 }, tv, TV.w, TV.h, aspect(), tall() ? { wide: 0.9, high: 0.6, cy: 0.3 } : { wide: 0.9, high: 0.62, cy: 0.36 }); },
      tick(dt) {
        const g = now.game, wheel = moving.wheels[now.t.code]; if (now.phase === "on") { g.turn(X()); g.tick(dt); now.sway += g.bend * g.v * dt * 0.0042; } screen().drive(g, now.sway);
        if (!wheel) return;
        wheel.rotation.z = -g.steer * 1.05 + (g.bump > 0.2 ? Math.sin(clock * 50) * 0.02 * g.bump : 0); wheel.updateWorldMatrix(true, false);
        if (hands) for (const K of ["L", "R"]) hands.hold(K, wheel, HOLD.wheel, elbow(K === "L" ? -1 : 1), undefined, [0.145, 0, 0]);
      },
      press() {}, drag(dx) { now.pull = clamp(now.pull + dx * 2.4, -1, 1); now.game.drag(now.pull); }, drop() { now.pull = 0; now.game.drag(null); },
      info: (g) => ({ title: "Sunset drive", line: "45 seconds, as far as you can", pad: "sides", help: ["Steer with the two arrows, or slide a finger over the picture. The car does the rest.", "Steer with the ← and → keys, or drag with the mouse. The car does the rest."], end: g.phase === "end" && { title: `${(g.at / 1000).toFixed(2)} km, ${g.passed} passed`, text: g.at > 2350 ? "That was fast!" : "Stay on the road and you'll get further." } }),
    },
    /* pool, with the café's own table and balls */
    pool: {
      begin() { moving.lend({ pool: true }); now.game = makeShots(moving.sim, TABLE, BALLS); now.game.start(); moving.balls(); needLine(); now.wide = 0; now.in = 0; now.gap = 0.21; now.lift = 0; now.fresh = 0.7; },
      view() {
        const g = now.game, p = STATIONS["POOL-01"], b = g.cue, c = Math.cos(g.a), s = Math.sin(g.a), k = now.wide, far = tall() ? 1.05 : 0.82, x = b.x - c * far, z = b.z - s * far;
        return { x: p.x + mix(x, clamp(x * 1.25, -1.5, 1.5), k), y: CLOTH + mix(tall() ? 0.72 : 0.56, tall() ? 1.0 : 0.95, k), z: p.z + mix(z, clamp(z * 1.2, -2.2, 2.2), k), yaw: Math.atan2(-c, -s), tilt: mix(tall() ? 0.4 : 0.43, tall() ? 0.52 : 0.55, k), fov: tall() ? 74 : 52, rate: g.phase === "aim" ? (now.fresh > 0 ? 4 : 18) : 3 };
      },
      tick(dt) {
        const g = now.game, p = STATIONS["POOL-01"], on = now.phase === "on", ready = g.phase === "aim" || g.phase === "strike"; g.steer(on ? X() : 0); g.tick(dt); moving.balls(); now.wide = ease(now.wide, g.phase === "roll" ? 1 : 0, 2.6, dt); now.fresh = g.phase === "aim" ? Math.max(0, now.fresh - dt) : 0.7;
        if (ready) now.ball = { x: g.cue.x, z: g.cue.z }; now.in = ease(now.in, ready ? 1 : 0, ready ? 5 : 7, dt);
        const b = now.ball, c = Math.cos(g.a), s = Math.sin(g.a);
        if (line) { line.group.position.set(p.x, CLOTH + 0.0012, p.z); line.group.visible = on && g.phase === "aim"; if (line.group.visible) line.set(g.cue, guide(moving.sim.bodies, g.cue, g.a, TABLE), clock); }
        // the bridge hand lies on the cloth, or on the rail when the ball is close to it
        const room = toWall(b.x, b.z, -c, -s, 0, TABLE.hw, TABLE.hd), rail = room < 0.25; now.gap = ease(now.gap, rail ? room + 0.055 : Math.min(0.21, room - 0.13), 14, dt);
        const back = now.gap + BRIDGE.ahead + 0.02, hx = b.x - c * back + s * BRIDGE.side, hz = b.z - s * back - c * BRIDGE.side, over = !rail && moving.sim.bodies.some((q) => q.on && q !== g.cue && Math.hypot(q.x - hx, q.z - hz) < 0.1); // a ball where the hand would lie: reach over it
        now.lift = ease(now.lift, rail ? BRIDGE.rail : over ? 0.06 : 0, 14, dt);
        const away = (1 - now.in) * 0.55, tip = 0.04 + g.pull * BALLS.pull + away, high = now.lift + BRIDGE.up, slope = Math.max(0.06, (high - 0.036) / Math.max(0.05, now.gap - 0.03)), up = (d) => CLOTH + high + slope * (d - now.gap) + away * 0.12;
        stick.visible = now.in > 0.05; stick.position.set(p.x + b.x - c * tip, up(tip), p.z + b.z - s * tip); stick.lookAt(B.set(p.x + b.x - c * (tip + 1), up(tip + 1), p.z + b.z - s * (tip + 1)));
        if (!hands) return;
        if (now.in < 0.15) { hands.hide(); return; }
        const d = now.gap + BRIDGE.ahead + away * 0.8; hold.position.set(p.x + b.x - c * d + s * BRIDGE.side, CLOTH + now.lift + 0.001 + away * 0.12, p.z + b.z - s * d - c * BRIDGE.side); hold.rotation.set(0, Math.atan2(-c, -s), 0); hold.updateMatrixWorld(true); hands.hold("L", hold, HOLD.bridge, lens.localToWorld(W.set(-0.3, -0.34, 0.08)));
      },
      stop() { stick.visible = false; if (line) line.group.visible = false; },
      press(yes) { now.game.press(yes); }, drag(dx) { now.game.turn(dx * half() * aspect() * 0.62); },
      /** Tap a ball to aim at it. */
      tap(p) { const q = onto(p, CLOTH + 0.028, STATIONS["POOL-01"]), g = now.game; if (q && !g.holding && Math.hypot(q.x - g.cue.x, q.z - g.cue.z) > 0.06) g.turn(turnTo(g.a, Math.atan2(q.z - g.cue.z, q.x - g.cue.x))); },
      info: (g) => ({ title: "Pool", line: `${g.left} ${g.left === 1 ? "shot" : "shots"} left · ${g.potted} potted`, verb: "Shoot", pad: "sides", help: ["Tap a ball to aim at it, or turn with the arrows. Hold the round button for power, let go to shoot.", "Click a ball to aim at it, or turn with the ← and → keys. Hold Space for power, let go to shoot."], end: g.phase === "end" && { title: g.potted === 1 ? "1 ball potted" : `${g.potted} balls potted`, text: grade(g.potted, [[4, "You've done this before!"], [1, "Not bad at all."], [0, "The next one goes in."]]) } }),
    },
    /* carrom with the friends outside */
    carrom: {
      begin() { now.game = makeShots(moving.coins, BOARD, COINS, { count: () => (live.open ? crowd.friends() : 0), play: (k) => moving.friendShoots(k) }); now.game.start(); moving.lend({ carrom: true, lean: (k) => now?.game?.lean(k) || 0 }); needLine(); now.in = 0; now.flick = 0; now.slide = null; },
      view() { const w = tall() ? 1.02 : 1.0, d = tall() ? 1.36 : 1.02, a = tall() ? 1.0 : 0.88; return frame({ x: CARROM.x + Math.cos(a) * d + 0.05, y: SEATED_COINS + Math.sin(a) * d, z: CARROM.z }, { x: CARROM.x + 0.03, y: SEATED_COINS, z: CARROM.z }, w, w * Math.sin(a), aspect(), tall() ? { wide: 0.95, high: 0.7, cy: 0.5 } : { wide: 0.9, high: 0.78, cy: 0.52 }); },
      tick(dt) {
        const g = now.game, on = now.phase === "on", mine = g.phase === "aim" || g.phase === "strike"; g.steer(on ? X() : 0, on ? Y() : 0); g.tick(dt); const s = g.cue, c = Math.cos(g.a), n = Math.sin(g.a);
        if (line) { line.group.position.set(CARROM.x, SEATED_COINS + 0.0049, CARROM.z); line.group.visible = on && g.phase === "aim"; if (line.group.visible) line.set(s, guide(moving.coins.bodies, s, g.a, BOARD), clock); }
        now.in = ease(now.in, mine ? 1 : 0, mine ? 6 : 5, dt); now.flick = g.phase === "aim" ? 0 : Math.min(1, now.flick + dt * 16); if (mine) now.last = { x: s.x, z: s.z, c, n };
        if (!hands) return;
        if (now.in < 0.04) { hands.hide(); return; }
        const l = now.last, o = (1 - now.in) * 0.3, away = 0.154 + (g.phase === "aim" ? g.pull * 0.012 : 0); // the hand comes from your side of the board and goes back there
        hold.position.set(CARROM.x + l.x - l.c * away - l.n * 0.016 + o, SEATED_COINS - 0.004 + o * 0.35, CARROM.z + l.z - l.n * away + l.c * 0.016); hold.rotation.set(0, Math.atan2(-l.c, -l.n), 0); hold.updateMatrixWorld(true);
        hands.hold("R", hold, HOLD.flick, W.set(CARROM.x + 0.98, 1.1, CARROM.z - 0.36), between(HOLD.flick.grip, FLICKED, now.flick));
      },
      stop() { if (line) line.group.visible = false; },
      press(yes) { now.game.press(yes); },
      /** A finger on the striker moves it along its line, anywhere else it turns the aim. */
      grab(p) { const g = now.game, q = onto(p, SEATED_COINS, CARROM); now.slide = q && g.phase === "aim" && Math.hypot(q.x - g.cue.x, q.z - g.cue.z) < 0.085 ? q.z - g.slide : null; },
      drag(dx, dy, p) { if (now.slide === null) now.game.turn(dx * half() * aspect() * 1.5); else { const q = onto(p, SEATED_COINS, CARROM); if (q) now.game.slideTo(q.z - now.slide); } }, drop() { now.slide = null; },
      tap(p) { const q = onto(p, SEATED_COINS, CARROM), g = now.game; if (q && !g.holding && Math.hypot(q.x - g.cue.x, q.z - g.cue.z) > 0.05) g.turn(turnTo(g.a, Math.atan2(q.z - g.cue.z, q.x - g.cue.x))); },
      info: (g) => ({ title: "Carrom", line: g.friend >= 0 ? "Your friend's turn" : `${g.left} ${g.left === 1 ? "strike" : "strikes"} left · ${g.points} points`, verb: "Strike", pad: "sides", wait: g.friend >= 0, help: ["Slide the white striker along its line, tap a coin to aim at it. Hold the round button for power, let go to strike.", "Drag the white striker along its line, click a coin to aim at it. Hold Space for power, let go to strike."], end: g.phase === "end" && { title: `${g.points} points`, text: grade(g.points, [[91, "The board is yours!"], [1, "Good game!"], [0, "The next coin goes in, promise."]]) } }),
    },
    /* the drinks fridge: the door opens, a hand takes a can */
    drink: {
      begin() { now.kind = null; now.took = 0; if (can) can.group.visible = false; hands?.hide(); },
      view() { const v = FIXTURES.fridge, y = SHELF.y + 1.4 * SHELF.step; return frame({ x: v.x + (tall() ? 1.3 : 1.12), y: 1.36, z: v.z - 0.06 }, { x: v.x + 0.28, y, z: v.z }, tall() ? 0.74 : 0.9, tall() ? 0.95 : 0.98, aspect(), { wide: 0.96, high: tall() ? 0.55 : 0.82, cy: tall() ? 0.42 : 0.47 }); },
      tick(dt) {
        if (!now.kind || !hands || !can) return;
        const v = FIXTURES.fridge, n = DRINKS.findIndex((d) => d.key === now.kind), t = (now.took += dt), reach = smooth(0, 0.65, t), pull = smooth(0.95, 1.7, t), g = can.group;
        lens.updateMatrixWorld(true); lens.localToWorld(A.set(0.24, -0.42, -0.12)); lens.localToWorld(inView(tall() ? 0.12 : 0.16, tall() ? -0.16 : -0.3, 0.4, B));
        P1.set(v.x + SHELF.z, SHELF.y + n * SHELF.step + 0.061, v.z - (SHELF.x[0] + 3 * SHELF.x[1])); // on its shelf
        g.visible = t > 0.6; g.position.lerpVectors(P1, B, pull); g.position.y += Math.sin(pull * PI) * 0.05 + smooth(0.8, 1.0, t) * (1 - pull) * 0.02; g.rotation.set(0, PI / 2 + pull * 0.35, 0); g.updateMatrixWorld(true);
        hold.position.lerpVectors(A, g.position, reach); hold.rotation.set(0, PI / 2, 0); hold.updateMatrixWorld(true); hands.hold("R", hold, HOLD.can, elbow(1), between(GRIP.flat, HOLD.can.grip, smooth(0.6, 0.95, t)));
        if (t > 2) { item = { kind: now.kind, sips: 3, since: 9, k: 0 }; end(`${DRINKS[n].name}, ice cold. Take a sip!`); }
      },
      choose(kind) { if (now.kind || !DRINKS.some((d) => d.key === kind)) return; now.kind = kind; now.took = 0; item = null; needCan(); can.show(kind); tell(); },
      press() {}, drag() {}, info: () => ({ title: "Cold drinks", line: now.kind ? "" : "What would you like?", choices: now.kind ? null : DRINKS.map((d, i) => ({ key: d.key, name: d.name, tone: SHELVES[i][0] })) }),
    },
    /* the wash basin: wet, soap, rinse */
    wash: {
      begin() { needWater(); now.t = 0; if (can) can.group.visible = false; hands?.hide(); },
      view() { const w = FIXTURES.washBasin, v = frame({ x: w.x, y: 1.5, z: w.z + 0.83 }, { x: w.x, y: 0.98, z: w.z + 0.22 }, 0.52, 0.42, aspect(), { wide: tall() ? 0.98 : 0.9, high: tall() ? 0.66 : 0.55, cy: tall() ? 0.62 : 0.6 }); return { ...v, fov: Math.min(v.fov, 80) }; },
      tick(dt) {
        const w = FIXTURES.washBasin; if (!hands || !foam) return;
        const t = (now.t += dt), inn = smooth(0.1, 0.8, t) * (1 - smooth(6.9, 7.5, t)), rub = smooth(1.9, 2.3, t) * (1 - smooth(4.7, 5.1, t)), soap = smooth(1.7, 3.1, t) * (1 - smooth(4.9, 6.0, t)), shake = smooth(6.3, 6.45, t) * (1 - smooth(6.8, 6.95, t)), spots = [];
        wet = smooth(0.55, 0.75, t) * (1 - smooth(6.2, 6.35, t));
        for (const [K, s] of [["R", 1], ["L", -1]]) {
          const turn = Math.sin(clock * 7.5 + (s > 0 ? 0 : PI)) * rub, y = 0.985 + (1 - inn) * -0.12 + shake * Math.abs(Math.sin(clock * 16)) * 0.03 + rub * 0.006 * s, gap = mix(0.052, 0.017, rub);
          P1.set(w.x + s * (gap + (1 - inn) * 0.12), y + (s > 0 ? rub * 0.022 : -rub * 0.008), w.z + 0.3 + (1 - inn) * 0.34 + turn * 0.026); F.set(-s * mix(0.24, 0.42, rub), -0.12 - shake * 0.5, -1); U.set(s * mix(0.55, 0.35, rub), s > 0 ? mix(0.8, 1, rub) : mix(0.8, -0.72, rub), 0.1); P2.set(w.x + s * 0.3, 1.0, w.z + 0.72);
          hands.set(K, P1, F, U, P2, between(GRIP.flat, GRIP.rest, 0.3 + 0.4 * Math.abs(turn) * rub)); spots.push({ x: P1.x - s * 0.03, y: P1.y + 0.004, z: P1.z - 0.085 });
        }
        foam.tick(clock, soap, spots); if (t > 7.6) end("Clean hands. Ready to play!");
      },
      stop() { if (foam) foam.shown = foam.mesh.visible = false; },
      press() {}, drag() {}, info: () => ({ title: "Washing your hands", line: "" }),
    },
  };

  /* ── the can in your hand while you walk or sit ── */
  function carry(dt) {
    if (!item || !can) return;
    if (item.since < 2) item.since += dt;
    const s = item.since; item.k = s < 2 ? smooth(0, 0.55, s) * (1 - smooth(1.35, 1.9, s)) : 0;
    if (s >= 2 && item.sips <= 0) { item = null; can.group.visible = false; hands?.hide(); say("That was good!"); tell(); return; }
    if (view) { can.group.visible = false; return; }
    const g = can.group, body = guest(), k = item.k; g.visible = true;
    if (me.eye) {
      if (g.parent !== scene) scene.add(g);
      const v = Math.tan((camera.fov * PI) / 360), x = Math.min(0.17, v * aspect() * 0.25), y = Math.max(-0.2, -v * 0.42 * (tall() ? 0.3 : 0.62)), bob = Math.sin(me.ph * PI * 4) * 0.004 * Math.min(1, Math.abs(me.v));
      lens.localToWorld(g.position.set(mix(x, 0.004, k), mix(y + bob, -0.082, k), mix(-0.42, -0.165, k))); g.quaternion.copy(lens.quaternion).multiply(Q.setFromEuler(E3.set(mix(0.12, 1.15, k), mix(0.5, 0.2, k), mix(-0.06, 0, k)))); g.updateMatrixWorld(true);
      hands?.hold("R", g, HOLD.can, elbow(1));
    } else { hands?.hide(); if (body) { const bone = body.bones[BONES.indexOf("handR")]; if (g.parent !== bone) { bone.add(g); g.position.set(-0.036, -0.085, -0.012); g.rotation.set(-PI / 2, 0, 0); } } }
  }
  function drinkSome() { if (!item || item.since < 2 || item.sips <= 0) return; item.since = 0; item.sips -= 1; tell(); redraw(); }

  /* ── every moment ── */
  /** Move the lens to where this activity wants it. */
  function aim(dt, snap) {
    const w = KINDS[now.use].view(), k = 1 - Math.exp(-(w.rate || 10) * dt);
    view = !view || snap ? w : { x: mix(view.x, w.x, k), y: mix(view.y, w.y, k), z: mix(view.z, w.z, k), yaw: view.yaw + turnTo(view.yaw, w.yaw) * k, tilt: mix(view.tilt, w.tilt, k), fov: mix(view.fov, w.fov, k) };
    lens.position.set(view.x, view.y + 0.0035 * Math.sin(clock * 1.5), view.z); lens.rotation.set(-view.tilt, view.yaw, 0); lens.updateMatrixWorld(true);
  }
  /** What the page should show about it; only sent when something has changed. */
  function tell() {
    const out = { near: near && !now ? { id: near.id, use: near.use } : null, item: item ? { kind: item.kind, sips: item.sips, busy: item.since < 2 } : null, use: null };
    if (now) { const g = now.game, i = (KINDS[now.use] && (g || !GAMES.has(now.use)) && KINDS[now.use].info(g)) || {}; Object.assign(out, { use: now.use, id: now.t.id, code: now.t.code, phase: now.phase, game: GAMES.has(now.use), aiming: !g || g.phase === "aim", ...i, note: g && g.phase !== "end" && !(now.use === "play" && g.phase !== "aim") ? g.note : "", help: i.help?.[touch ? 0 : 1] }); }
    const key = JSON.stringify(out); if (key !== told) { told = key; state = out; call("doing", out); }
  }

  return {
    get view() { return view; }, get active() { return now; }, get item() { return item; }, get list() { return usable(); }, get near() { return near; }, get state() { return state; }, lens, drop,
    /** @param by { code: station } @param open is the café open */
    set(by, open) {
      live = { by, open }; list = thingsFor(by, open); offered = null; near = undefined;
      if (now && now.phase !== "out" && !list.some((t) => t.id === now.t.id || (t.code && t.code === now.t.code && t.use === now.use))) end("Somebody else is on this place now");
    },
    /** Use something: the thing next to you, or the one with this id. */
    use(id) { if (now && !OWN_EYES.has(now.use) && id && id !== now.t.id) drop(); return start(id ? list.find((q) => q.id === id) : near); },
    end: () => end(), choose(kind) { if (now?.use !== "drink" || now.phase === "out") return false; KINDS.drink.choose(kind); return true; }, drinks: DRINKS.map((d) => d.key),
    again() { if (!now?.game) return; now.game.start(); now.sway = 0; now.pull = 0; tell(); redraw(); },
    /** The big button. @returns true when it did something */
    primary(yes) {
      if (now?.game && now.phase === "on") { if (now.game.phase !== "end") KINDS[now.use].press(yes); else if (yes) this.again(); tell(); return true; }
      if (!yes) return false;
      if (now) { if (now.phase === "on" && !OWN_EYES.has(now.use)) { if (item) drinkSome(); else end(); } return true; }
      if (near) return start(near);
      if (item) drinkSome();
      return !!item;
    },
    /** An arrow. @returns true when it was meant for what you are doing, not for walking */
    key(k, on) {
      const name = { left2: "left", right2: "right" }[k] || k;
      if (on && now?.phase === "go") { done(); return false; }
      if (!now || !on) { delete keys[name]; return !!now && now.phase !== "go"; }
      if (name !== "run") keys[name] = true;
      if (now.phase === "on" && !OWN_EYES.has(now.use) && (name === "up" || name === "down")) end();
      return true;
    },
    letGo() { for (const k in keys) delete keys[k]; const g = now?.game; if (g?.holding) { g.holding = false; g.power = 0; } if (view) KINDS[now.use].drop?.(); },
    /** A finger or the mouse on the picture. @param p line of sight { from, dir } @param dx, dy in half-pictures */
    grab(p) { if (view && now.phase === "on") KINDS[now.use].grab?.(p); }, move(dx, dy, p) { if (view && now.phase === "on") KINDS[now.use].drag(dx, dy, p); }, release() { if (view) KINDS[now.use].drop?.(); }, tap(p) { if (view && now.phase === "on" && now.game?.phase === "aim") KINDS[now.use].tap?.(p); },
    /** How the visitor's figure sits, or null: they stand or walk. */
    pose() { if (now?.use === "wash" && (now.phase === "in" || now.phase === "on")) return (p) => washing(p, clock); const f = now?.t.seat && (now.phase === "in" || now.phase === "on") && SEATED[now.use]; return f ? (p) => f(p, clock, 3, now.t.seat.h) : null; },
    holding: (p) => (item && !view ? sip(p, item.k) : p),
    /** The camera's angle while nothing else decides it: in the theatre it opens until the whole screen is in the picture. */
    angle: (fov) => fov + (fit - fov) * wide,
    /** Take the visitor's own hands, as they see them, out of the picture for a moment (for the mirror). */
    hideHands(yes) { if (hands) hands.group.visible = !yes; if (foam) foam.mesh.visible = !yes && foam.shown; if (can && item && me.eye && !view) can.group.visible = !yes; },
    /** Before the camera is placed. @returns true while something moves */
    tick(dt) {
      clock += dt;
      if (now) {
        now.at += dt; const s = now.t.seat, own = OWN_EYES.has(now.use), f = now.from;
        if (now.phase === "go") { if (!me.path && !me.arrive && now.at > 0.3) done(); } else if (now.phase === "in") {
          const k = smooth(0, own ? 0.4 : 0.75, now.at), to = s || { x: f.x, y: f.y, z: f.z, yaw: now.t.stand ? now.t.stand.yaw : f.yaw };
          me.x = mix(f.x, to.x, k); me.y = mix(f.y, to.y, k); me.z = mix(f.z, to.z, k); me.yaw = f.yaw + turnTo(f.yaw, now.face ?? to.yaw) * k; me.low = s ? mix(f.low, STAND - s.h - SIT, k) : 0; if (now.at > (own ? 0.8 : 0.75)) { now.phase = "on"; now.at = 0; }
        } else if (now.phase === "on") { if (!own) { const a = X() * -1.7 * dt; if (me.eye) me.yaw += a; else me.look.yaw += a; } } else {
          const k = smooth(0, 0.6, now.at), to = now.to; me.x = mix(f.x, to.x, k); me.z = mix(f.z, to.z, k); me.y = mix(f.y, 0, k); me.yaw = f.yaw + turnTo(f.yaw, to.yaw) * k; me.low = mix(f.low, 0, k); if (now.at > 0.6) done();
        }
        if (now && own && now.phase !== "go" && now.phase !== "out") { aim(dt); KINDS[now.use].tick(dt); }
        if (now?.game) { const p = now.game.holding ? now.game.power : 0; if (p !== power) call("power", (power = p)); }
        if (now) tell();
      }
      if (!now) { const was = near; near = within(usable(), me, crowd.sits); if (near !== was) { dwell = 0; tell(); } else if (near && dwell >= 0 && (dwell += dt) > 0.6) { dwell = -1; prepare(near.use); } } // nothing is made for somebody who only walks past
      const film = now?.side && (now.phase === "in" || now.phase === "on") ? 1 : 0; // the whole screen comes into view
      if (film) fit = clamp((Math.atan(Math.max(now.side / aspect(), now.up)) * 360) / PI, 45, 98);
      if (Math.abs(wide - film) > 0.001) wide = ease(wide, film, 4.5, dt); else wide = film;
      const open = now?.use === "drink" && (now.phase === "on" || (now.phase === "in" && now.at > 0.35) || (now.phase === "out" && now.at < 0.45)) ? 1 : 0; // it closes when you have stepped back
      if (Math.abs(door - open) > 0.002) { door = ease(door, open, open ? 5 : 3.5, dt); moving.fridge.rotation.y = PI / 2 - door * 1.62; }
      return !!now || wide > 0 || (!!item && item.since < 2) || Math.abs(door - open) > 0.002;
    },
    /** Once the camera stands where it should: things that hang on it. @param px height of the picture in pixels */
    follow(dt, px) {
      if (!view) { lens.position.copy(camera.position); lens.quaternion.copy(camera.quaternion); lens.updateMatrixWorld(true); }
      if (water) water.tick(clock, wet, now?.use === "wash" ? -0.085 : -0.19, 0.045, px / (2 * Math.tan((camera.fov * PI) / 360)));
      carry(dt);
    },
    /** Not on foot any more. */
    away() { drop(); item = null; if (can) can.group.visible = false; hands?.hide(); tell(); },
    /** Pictures that are drawn before the café itself. */
    draw(dt) { if (now?.on && stadium && view) stadium.draw(renderer, now.game, clock, dt); },
    dispose() { dead = true; for (const x of [hands, pad, stadium, can, water, foam, line]) x?.dispose(); },
  };
}
