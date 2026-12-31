/**
 * Who is in the café, where, and what they are doing.  Players come from the live status of each place: when a session
 * starts, people walk in and sit down; when it ends they leave.  Staff, the friends at the carrom table and a few
 * regulars are there whenever the café is open.
 */
import * as THREE from "three";
import { CARROM, SPOTS } from "../walk/plan.js";
import { FLOOR, STATIONS, WALK } from "../layout.js";
import { ease, route, turnTo } from "../walk/steer.js";
import { barStool, carromStools, cinemaSeats, hasRig, rigSeat, sameSeat, sofaSeats } from "../walk/things.js";
import { makeHuman } from "./human.js";
import { carrom, chat, chop, cook, cue, drive, glance, perch, play, stand, stride, type, walk, watch, wave } from "./pose.js";
import { look, STAFF } from "./shape.js";

const PI = Math.PI, D = FLOOR.depth / 2, PS5 = ["PS5-01", "PS5-02", "PS5-03"];
const POOL = STATIONS["POOL-01"], RIM = { x: 1.05, z: 1.67 }; // where people stand around the pool table
const faceTo = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
const rnd = Math.random;

/** Seats of a place, best first: { x, y, z, yaw, act, driver }. `act(pose, t, n)` */
export function seatsAt(code, s) {
  const p = STATIONS[code];
  if (PS5.includes(code)) {
    const sim = hasRig(s), on = [];
    if (sim && s.mode === "simulator") on.push({ ...rigSeat(code), act: (q, t, n) => drive(q, t, n, 0.4), driver: code });
    for (const seat of sofaSeats(code, sim)) on.push({ ...seat, act: s.mode === "simulator" ? (q, t, n) => watch(q, t, n, 0.47) : (q, t, n) => play(q, t, n, 0.47) });
    for (const [dx, dz] of [[-0.42, 1.52], [0.62, 1.5]]) on.push({ x: p.x + dx, y: 0, z: p.z + dz, yaw: dx * -0.25, act: chat, stands: true });
    return on;
  }
  return code === "STREAM-01" ? cinemaSeats().map((seat) => ({ ...seat, act: (q, t, n) => watch(q, t, n, 0.49) })) : [];
}
/** Point on the walkway around the pool table on the far side of the cue ball, and how to get there round the corners. */
export function stance(ball, a) {
  const dx = -Math.cos(a), dz = -Math.sin(a), tx = dx ? (Math.sign(dx) * RIM.x - ball.x) / dx : Infinity, tz = dz ? (Math.sign(dz) * RIM.z - ball.z) / dz : Infinity, k = Math.min(tx, tz);
  return { x: ball.x + dx * k, z: ball.z + dz * k };
}
export function around(from, to) {
  const { x: X, z: Z } = RIM, L = 4 * (X + Z), at = (p) => (Math.abs(p.z) / Z > Math.abs(p.x) / X ? (p.z < 0 ? p.x + X : 2 * X + 2 * Z + (X - p.x)) : p.x > 0 ? 2 * X + p.z + Z : 4 * X + 2 * Z + (Z - p.z));
  const corners = [[2 * X, { x: X, z: -Z }], [2 * X + 2 * Z, { x: X, z: Z }], [4 * X + 2 * Z, { x: -X, z: Z }], [L, { x: -X, z: -Z }]], a = at(from), b = at(to), fwd = (((b - a) % L) + L) % L, dir = fwd < L / 2 ? 1 : -1, len = dir > 0 ? fwd : L - fwd;
  return [...corners.map(([c, p]) => [((((c - a) * dir) % L) + L) % L, p]).filter(([d]) => d > 0.02 && d < len - 0.02).sort((p, q) => p[0] - q[0]).map(([, p]) => p), { x: to.x, z: to.z }];
}

/**
 * @param o { mats, moving, grid, max, detail }
 * @returns { group, set, tick, walkers, dispose }
 */
export function makeCrowd({ mats, moving, grid, max, detail }) {
  const group = new THREE.Group(), all = new Map(), next = new Map(Object.keys(WALK.nodes).map((k) => [k, []]));
  for (const [a, b] of WALK.edges) { next.get(a).push(b); next.get(b).push(a); }
  const node = (k) => ({ x: WALK.nodes[k][0], z: WALK.nodes[k][1] });
  let first = true, dead = false, clock = 0, state = { by: {}, open: true };

  /* soft shadows under everybody, one draw */
  const SHADES = max + 4, shadeGeo = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-PI / 2), shades = new THREE.InstancedMesh(shadeGeo, mats.extra.shade, SHADES), M = new THREE.Matrix4(), gone = new THREE.Matrix4().makeScale(0, 0, 0);
  shades.frustumCulled = false; shades.renderOrder = 1; group.add(shades);

  /** Start a person's next activity; they blend into it. */
  const act = (me, fn, sec = 0.5) => { me.act = fn; me.human?.change(sec); };
  function go(me, points, then) { me.path = points.map((p) => ({ ...p })); me.then = then; act(me, null, 0.3); }
  const find = (me, to) => route(grid, me, to) || [to];
  /** Sit down (or stand) at a seat: walk there first unless they are already placed. */
  function take(me, seat, walkIn) {
    me.seat = seat;
    const settle = () => { me.home = seat; me.settle = me.settle === undefined && !walkIn ? 1 : 0; me.from = { x: me.x, y: me.y, z: me.z, yaw: me.yaw }; act(me, seat.act, walkIn ? 0.8 : 0.01); };
    if (!walkIn) { me.x = seat.x; me.y = seat.y; me.z = seat.z; me.yaw = seat.yaw; settle(); } else go(me, find(me, seat), settle);
  }
  function leave(me) {
    if (me.leaving) return;
    me.leaving = true; me.home = null; me.plan = null; me.job = null; me.y = 0;
    const side = rnd() < 0.5 ? -8.6 : 8.6;
    go(me, [...find(me, SPOTS.outside), { x: side, z: 9 + rnd() }], () => drop(me));
  }
  function drop(me) { all.delete(me.id); me.human?.dispose(); me.gone = true; }

  /* regulars who wander about */
  function wander(me) {
    const from = me.at, ways = next.get(from).filter((k) => k !== me.was), to = ways.length ? ways[Math.floor(rnd() * ways.length)] : me.was;
    me.was = from; me.at = to;
    const p = node(to), q = { x: p.x + (rnd() - 0.5) * 0.3, z: p.z + (rnd() - 0.5) * 0.25 };
    go(me, [to === "door" ? p : q], () => {
      if (!WALK.hangout.includes(to) || rnd() < 0.45) return wander(me);
      const n = me.n, look1 = [...PS5.map((c) => STATIONS[c]), STATIONS["COUNTER-01"], POOL, CARROM, SPOTS["KITCHEN-01"]].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      me.turn = faceTo(me, look1); me.wait = 5 + rnd() * 14; me.then = () => wander(me);
      act(me, rnd() < 0.5 ? stand : chat); me.n = n;
    });
  }

  /* pool: walk to a spot behind the cue ball, go down on the shot, play it, make room for the other one */
  const poolGame = { who: 0, step: "wait", wait: 1.5, brk: true, shot: null, aim: 0 };
  function poolTick(dt, players) {
    const g = poolGame, sim = moving.sim, me = players[g.who % players.length], ball = sim.bodies.find((b) => b.cue);
    if (!me?.human) return;
    if (g.step === "wait") {
      if (sim.moving()) { g.wait = 1.1; return; }
      if ((g.wait -= dt) > 0) return;
      if (sim.left() < 3) { sim.reset(); moving.balls(); g.brk = true; g.wait = 2.5; return; }
      g.shot = sim.aim(g.brk);
      if (!g.shot) return;
      const to = stance(ball, g.shot.a), here = { x: me.x - POOL.x, z: me.z - POOL.z };
      g.step = "walk"; me.aim = 0;
      go(me, around(here, to).map((p) => ({ x: p.x + POOL.x, z: p.z + POOL.z })), () => { me.turn = Math.atan2(-Math.cos(g.shot.a), -Math.sin(g.shot.a)); g.step = "aim"; g.aim = 0; act(me, (p, t, n) => cue(p, t, n, me.aim, me.pull), 0.4); });
    } else if (g.step === "aim") {
      g.aim += dt;
      const t = g.aim; me.aim = Math.min(1, Math.max(0, (t - 0.35) / 0.8)); me.pull = t < 1.5 ? 0 : t < 3.1 ? 0.05 + 0.05 * Math.sin((t - 1.5) * 7.5) : t < 3.45 ? 0.05 + 0.13 * ((t - 3.1) / 0.35) : Math.max(-0.05, 0.18 - (t - 3.45) * 3.2);
      g.hit = { x: ball.x, z: ball.z };
      if (t > 3.5) { sim.shoot(g.brk, g.shot); g.brk = false; g.step = "after"; g.aim = 0; }
    } else if (g.step === "after") {
      g.aim += dt; me.pull = -0.05; me.aim = Math.max(0, 1 - Math.max(0, g.aim - 0.5) / 0.6);
      if (g.aim > 1.2) { g.step = "wait"; g.wait = 1.1; g.who += 1; me.aim = 0; act(me, (p, t, n) => cue(p, t, n, 0), 0.4); }
    }
  }
  const tip = new THREE.Vector3(), butt = new THREE.Vector3();
  /** Lay the cue stick into the player's hands. */
  function holdCue(me, stick, playing) {
    stick.visible = !!me?.human && me.human.mesh.visible && !me.leaving;
    if (!stick.visible) return;
    const g = poolGame, down = playing && me.aim > 0.02 ? me.aim : 0, s = me.human.look.h || 1;
    const up = new THREE.Vector3(me.x + Math.cos(me.yaw) * 0.32 - Math.sin(me.yaw) * 0.16, 1.44, me.z - Math.sin(me.yaw) * 0.32 - Math.cos(me.yaw) * 0.16), foot = up.clone().setY(0.02);
    if (down) {
      const ball = moving.sim.bodies.find((b) => b.cue), a = g.shot.a, ax = Math.cos(a), az = Math.sin(a), back = 0.035 + (me.pull || 0), hx = g.step === "after" ? g.hit.x : ball.x, hz = g.step === "after" ? g.hit.z : ball.z;
      tip.set(POOL.x + hx - ax * (0.028 + back), 0.838, POOL.z + hz - az * (0.028 + back)); butt.set(tip.x - ax * 1.44, 0.99 * (0.9 + 0.1 * s), tip.z - az * 1.44);
      tip.lerpVectors(up, tip, down); butt.lerpVectors(foot, butt, down);
    } else { tip.copy(up); butt.copy(foot); }
    stick.position.copy(tip); stick.lookAt(butt); // the stick runs along +z from its tip
  }

  /* who should be here right now */
  function wanted(by, open) {
    const list = [], put = (id, n, o) => list.push({ id, n, ...o });
    if (!open) return list;
    const up = (c) => by[c] && !by[c].frozen && !["closed", "maintenance"].includes(by[c].status), busy = (c) => up(c) && by[c].status === "occupied";
    if (!by["COUNTER-01"] || up("COUNTER-01")) put("counter", 1, { look: STAFF.counter, role: "counter" });
    if (!by["KITCHEN-01"] || up("KITCHEN-01")) put("chef", 2, { look: STAFF.chef, role: "chef" });
    const extra = [];
    [...PS5, "STREAM-01"].forEach((c, i) => {
      if (!busy(c)) return;
      const seats = seatsAt(c, by[c]), n = Math.max(1, by[c].players || 1);
      for (let k = 0; k < n; k++) (seats[k] ? put(`${c}/${k}`, 3 + i * 9 + k, { seat: seats[k], first: k < 2 }) : extra.push(`${c}/${k}`));
    });
    if (busy("POOL-01")) { const n = Math.max(2, by["POOL-01"].players || 2); for (let k = 0; k < n; k++) (k < 4 ? put(`POOL-01/${k}`, 41 + k, { role: "pool", k, first: k < 2 }) : extra.push(`POOL-01/${k}`)); }
    carromStools().slice(0, 3).forEach((s, k) => put(`carrom/${k}`, 51 + k * 3, { role: "carrom", k, seat: { ...s, act: (p, t, n) => carrom(p, t, n, moving.lean(k)) } })); // the fourth stool is the visitor's
    put("stool", 62, { seat: { ...barStool(2), act: (p, t, n) => perch(p, t, n, 0.77) } });
    for (let k = 0; k < 2; k++) put(`walk/${k}`, 70 + k * 5, { role: "walk", start: ["f3", "q1"][k] });
    put("carrom/3", 66, { role: "stands", seat: { x: CARROM.x - 0.78, y: 0, z: CARROM.z + 0.86, yaw: faceTo({ x: -0.78, z: 0.86 }, { x: 0, z: 0 }), act: chat, stands: true } });
    extra.slice(0, 5).forEach((id, k) => put(id, 80 + k, { role: "walk", start: ["p2", "f1", "q2", "a1", "c2"][k] }));
    const first = (p) => (p.first || p.role === "counter" || p.role === "chef" ? 0 : p.seat && !p.id.startsWith("carrom") ? 1 : 2);
    return list.map((p, i) => [first(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((q) => q[2]);
  }

  const CH = STATIONS["KITCHEN-01"], COOK = { x: CH.x - 0.8, z: CH.z - 0.42 }, SIT = { x: 0.55, y: 0, z: 0.85, yaw: PI };
  function begin(me, o) {
    const walkIn = !first && o.role !== "counter" && o.role !== "chef";
    if (walkIn) { me.x = rnd() < 0.5 ? -8.8 : 8.8; me.z = 9.6; me.yaw = me.x < 0 ? -PI / 2 : PI / 2; }
    if (o.role === "counter") { take(me, { ...SIT, act: (p, t, n) => type(p, t, n, 0.6) }, false); me.job = "counter"; me.rest = 18 + rnd() * 20; } else if (o.role === "chef") { me.x = COOK.x; me.z = COOK.z; me.yaw = 0; me.job = "chef"; me.act = (p, t) => cook(p, t, me.toss || 0); } else if (o.role === "pool") {
      const spot = [[-1.05, 0.3], [1.05, -0.5], [-0.4, 1.95], [0.5, -2.0]][o.k], at = { x: POOL.x + spot[0], y: 0, z: POOL.z + spot[1], yaw: faceTo({ x: spot[0], z: spot[1] }, { x: 0, z: 0 }) };
      take(me, { ...at, act: o.k < 2 ? (p, t, n) => cue(p, t, n, 0) : chat, stands: true }, walkIn); me.pool = o.k;
    } else if (o.role === "walk") { const p = node(o.start); me.at = o.start; if (walkIn) go(me, find(me, p), () => wander(me)); else { me.x = p.x; me.z = p.z; wander(me); } } else take(me, o.seat, walkIn);
  }

  return {
    group,
    /** Everyone who is on their feet and in the way: { x, z }. */
    walkers: [],
    set(by, open) {
      state = { by, open };
      const want = wanted(by, open), ids = new Set(want.map((w) => w.id));
      for (const me of [...all.values()]) if (!ids.has(me.id)) { if (first || !open || me.role === "counter" || me.role === "chef") drop(me); else leave(me); }
      for (const o of want) {
        const old = all.get(o.id);
        if (old && !old.leaving) { if (o.seat && old.home && Math.hypot(o.seat.x - old.home.x, o.seat.z - old.home.z) > 0.05) { old.y = 0; take(old, o.seat, true); } else if (o.seat && old.home) old.home = o.seat; continue; }
        if (old) { all.delete(o.id); all.set(o.id + "~", Object.assign(old, { id: o.id + "~" })); }
        const me = { id: o.id, n: o.n, role: o.role, x: 0, y: 0, z: 0, yaw: 0, v: 0, ph: rnd(), aim: 0, pull: 0, path: [] };
        all.set(o.id, me); begin(me, o);
        makeHuman(o.look || look(o.n), detail, mats.extra.people).then((h) => { if (dead || me.gone) h.dispose(); else { me.human = h; h.mesh.position.set(me.x, me.y, me.z); group.add(h.mesh); } });
      }
      first = false;
    },
    /** @param guest { x, z } the visitor, or null @param frustum what the camera sees */
    tick(t, dt, { guest = null, frustum = null } = {}) {
      clock = t;
      const list = [...all.values()], feet = [], sphere = new THREE.Sphere();
      if (state.open) {
        const players = list.filter((m) => m.pool < 2 && !m.leaving && (m.home || m.path.length)).sort((a, b) => a.pool - b.pool);
        if (players.length > 1 && players.every((m) => m.home)) poolTick(dt, players);
        [0, 1].forEach((i) => holdCue(players[i], moving.cues[i], poolGame.who % 2 === i && ["aim", "after"].includes(poolGame.step)));
        if (!players.length) moving.cues.forEach((c) => { c.visible = false; });
      } else moving.cues.forEach((c) => { c.visible = false; });
      for (const me of list) {
        if (me.gone) continue;
        const close = guest ? Math.hypot(guest.x - me.x, guest.z - me.z) : 99;
        if (me.path.length) { // walking somewhere
          const to = me.path[0], dx = to.x - me.x, dz = to.z - me.z, d = Math.hypot(dx, dz), last = me.path.length === 1, yaw = faceTo(me, to), off = turnTo(me.yaw, yaw);
          const inWay = close < 0.85 && Math.abs(turnTo(yaw, faceTo(me, guest))) < 1 && (me.stuck = (me.stuck || 0) + dt) < 4;
          if (!inWay && close > 1.2) me.stuck = 0;
          const v = inWay ? 0 : Math.min(1.2 + (me.n % 5) * 0.05, last ? 0.35 + d * 1.6 : 9) * Math.max(0.15, Math.cos(Math.min(1.5, Math.abs(off))));
          me.v = ease(me.v, v, 5, dt); me.yaw += Math.max(-4 * dt, Math.min(4 * dt, off * Math.min(1, dt * 7)));
          const m = Math.min(d, me.v * dt); if (d > 1e-4) { me.x += (dx / d) * m; me.z += (dz / d) * m; }
          me.ph += dt / stride(me.v).T;
          if (d - m < (last ? 0.03 : 0.14)) { me.path.shift(); if (!me.path.length) { const f = me.then; me.then = null; f?.(); } }
        } else {
          me.v = ease(me.v, 0, 8, dt);
          if (me.settle < 1) { me.settle = Math.min(1, me.settle + dt / 0.8); const k = me.settle * me.settle * (3 - 2 * me.settle), h = me.home; if (h) { me.x = me.from.x + (h.x - me.from.x) * k; me.y = me.from.y + (h.y - me.from.y) * k; me.z = me.from.z + (h.z - me.from.z) * k; me.yaw = me.from.yaw + turnTo(me.from.yaw, h.yaw) * k; } }
          if (me.turn !== undefined) { const off = turnTo(me.yaw, me.turn); me.yaw += off * Math.min(1, dt * 5); if (Math.abs(off) < 0.01) me.turn = undefined; }
          if (me.wait > 0 && (me.wait -= dt) <= 0) { const f = me.then; me.then = null; f?.(); }
        }
        if (me.job === "chef") {
          const c = t % 12, at = c < 8, q = (c % 3) - 2.2; me.toss = at && q > 0 && q < 0.6 ? Math.sin((q / 0.6) * PI) : 0;
          if (me.at2 !== at) { me.at2 = at; act(me, at ? (p, s) => cook(p, s, me.toss || 0) : chop, 0.6); } me.yaw = ease(me.yaw, at ? 0 : PI, 5, dt); me.z = ease(me.z, at ? COOK.z : COOK.z + 0.38, 4, dt); me.x = ease(me.x, at ? COOK.x : CH.x - 0.6, 4, dt);
        } else if (me.job === "counter" && me.home && !me.path.length) {
          if (guest && close < 3.1 && guest.z > me.z + 1 && !me.greeted) { me.greeted = 1; me.hello = 3.2; }
          if ((me.rest -= dt) < 0 && close > 3.4) { // off to the kitchen hatch and back
            const s = rnd() < 0.5 ? { x: -1.9, z: -0.75 } : { x: 2.5, z: -0.75 }, out = [{ x: 0.3, z: 0.2 }, { x: 0.3, z: -0.72 }, s]; me.home = null; me.rest = 40 + rnd() * 30;
            go(me, out, () => { me.wait = 4 + rnd() * 4; me.turn = s.x < 0 ? PI / 2 : -PI / 2; act(me, stand); me.then = () => go(me, [out[1], out[0], { x: SIT.x, z: SIT.z - 0.1 }], () => { me.settle = 0; me.home = SIT; me.from = { x: me.x, y: 0, z: me.z, yaw: me.yaw }; act(me, (p, q, n) => type(p, q, n, 0.6), 0.8); }); });
          }
        }
        const h = me.human;
        if (!me.home || me.home.stands) feet.push(me);
        if (!h) continue;
        h.mesh.position.set(me.x, me.y, me.z); h.mesh.rotation.y = me.yaw;
        sphere.center.set(me.x, me.y + 0.9, me.z); sphere.radius = 1.15;
        h.mesh.visible = !frustum || frustum.intersectsSphere(sphere);
        if (!h.mesh.visible && !me.home?.driver) continue;
        me.see = ease(me.see || 0, close < 2.3 && !me.path.length && !me.job?.startsWith("chef") ? 1 : 0, 4, dt); if (me.hello > 0) me.hello -= dt;
        h.play((p) => {
          if (me.path.length || !me.act) walk(p, me.ph, me.v); else me.act(p, t, me.n);
          if (me.see > 0.02 && guest) { const off = turnTo(me.yaw, faceTo(me, guest)); if (Math.abs(off) < 1.9) glance(p, off, me.home && !me.home.stands ? 0.3 : 0.02, me.see * 0.85); }
          if (me.hello > 0) wave(p, t, Math.min(1, me.hello * 2, (3.2 - me.hello) * 3));
        }, dt);
        if (me.home?.driver && moving.wheels[me.home.driver]) moving.wheels[me.home.driver].rotation.z = (h.pose.steer || 0) * 1.4;
      }
      this.walkers = feet;
      let i = 0;
      for (const m of feet) if (i < SHADES - 1) shades.setMatrixAt(i++, M.makeTranslation(m.x, m.y + 0.006, m.z));
      if (guest?.shade) shades.setMatrixAt(i++, M.makeTranslation(guest.x, (guest.y || 0) + 0.007, guest.z));
      while (i < SHADES) shades.setMatrixAt(i++, gone);
      shades.instanceMatrix.needsUpdate = true;
    },
    count: () => all.size,
    /** Does somebody sit there, or are they on their way to it? */
    sits: (seat) => { for (const me of all.values()) if (!me.leaving && me.seat && sameSeat(me.seat, seat)) return true; return false; },
    /** How many friends sit at the carrom table right now. */
    friends: () => { let n = 0; for (const me of all.values()) if (me.role === "carrom" && me.home && !me.leaving) n++; return n; },
    dispose() { dead = true; for (const me of all.values()) { me.gone = true; me.human?.dispose(); } all.clear(); shadeGeo.dispose(); shades.dispose(); },
    clock: () => clock, D,
  };
}
