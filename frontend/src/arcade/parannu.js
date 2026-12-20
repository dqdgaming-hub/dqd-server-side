/**
 * PARANNU ADIKKADA! — a jet dogfight over the Kerala coast for 2–6 phones, or you against CPU jets.
 * Drag anywhere to fly (your jet turns toward your thumb), hold FIRE to shoot. Three hits and you're down for two
 * seconds. Clouds hide you from the others, x3 gives triple shot, + repairs. Most kills in 2 minutes wins (or first to 10).
 *
 * Networking (api.net: { me, host, match: { id, seed, players }, send, on } from an online.js room):
 * each phone flies its own jet and sends where it is ~15 times a second, announces its shots, and reports when it gets
 * hit: the phone that was hit decides, so what you see on your own screen is what counts. The host phone spawns the
 * power-ups and ends the match. In a match the clock (and the drifting clouds) follow real time, so a slow phone stays
 * in step with the others (api.now() in seconds, for tests). Without api.net it's practice against CPU jets;
 * api.demo = CPU jets only (menu cover and lobby backdrop).
 */
import { clamp, hint, lerp, makeCallout } from "./kit.js";
import { SEATS } from "./online.js";

const TAU = Math.PI * 2;
const VIEW = 640; // world units across the shorter side of the screen
const R = 15; // a jet's hit radius
const MIN_SPEED = 125, MAX_SPEED = 275, TURN = 4.4;
const BULLET_SPEED = 680, BULLET_LIFE = 0.95, FIRE_GAP = 0.19, SPREAD = 0.2;
const HP = 3, RESPAWN = 2.2, SHIELD = 1.8, TRIPLE_TIME = 8;
export const MATCH_TIME = 120;
const PRACTICE_TIME = 90, KILLS_TO_WIN = 10, COUNTDOWN = 3;
const SEND_EVERY = 1 / 15, STICK = 56; // css px for a full stick push
const PICKUP_EVERY = 8, PICKUP_R = 20, MAX_PICKUPS = 2;

export const arenaSize = (n) => 900 + 130 * Math.max(2, n);
export function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : null);
const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const KEYDIR = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };

/** Top-down jet, nose up at a = 0; s = pixels per world unit. */
function jet(g, x, y, a, s, color, alpha, flame) {
  g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = alpha;
  if (flame > 0) {
    g.fillStyle = "rgba(255,190,90,.9)";
    g.beginPath(); g.moveTo(-4 * s, 12 * s); g.lineTo(0, (17 + flame * 11) * s); g.lineTo(4 * s, 12 * s); g.closePath(); g.fill();
  }
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -19 * s); g.lineTo(5 * s, -5 * s); g.lineTo(18 * s, 6 * s); g.lineTo(18 * s, 10 * s); g.lineTo(5 * s, 7 * s); g.lineTo(7 * s, 14 * s);
  g.lineTo(-7 * s, 14 * s); g.lineTo(-5 * s, 7 * s); g.lineTo(-18 * s, 10 * s); g.lineTo(-18 * s, 6 * s); g.lineTo(-5 * s, -5 * s); g.closePath();
  g.fill();
  g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 1.6 * s; g.stroke();
  g.fillStyle = "rgba(255,255,255,.88)"; g.beginPath(); g.ellipse(0, -7 * s, 2.6 * s, 5.2 * s, 0, 0, TAU); g.fill();
  g.restore(); g.globalAlpha = 1;
}

export function parannuAdikkada(g, api) {
  const { dpr, demo } = api;
  let { W, H } = api;
  const net = demo ? null : api.net || null;
  const match = net?.match || null;
  const mid = match?.id ?? 0;
  const me = net ? net.me : 0;
  const host = !net || !!net.host; // keeps the clock, spawns power-ups, ends the match
  const shared = prng(match ? match.seed : (Math.random() * 2 ** 32) >>> 0); // same islands and clouds on every phone
  const rnd = prng((Math.random() * 2 ** 32) >>> 0); // this phone only
  const ids = net ? match.players.filter((id) => SEATS[id]) : [0, 1, 2, 3];
  if (net && !ids.includes(me)) ids.push(me);
  const SIZE = arenaSize(ids.length);
  const duration = net ? MATCH_TIME : PRACTICE_TIME;
  const zoom = () => Math.min(W, H) / (demo ? VIEW * 0.85 : VIEW);
  let k = zoom();
  const call = makeCallout();
  const sfx = (n) => { if (!demo) api.sfx?.(n); };
  const wall = api.now || (() => performance.now() / 1000);
  const t0 = wall();

  // the sea below: islands (shared), clouds drifting on top (shared, they hide jets)
  const islands = Array.from({ length: 5 + Math.floor(shared() * 3) }, () => {
    const r = 45 + shared() * 85;
    return { x: shared() * SIZE, y: shared() * SIZE, r, palms: Array.from({ length: 2 + Math.floor(r / 30) }, () => [(shared() - 0.5) * r, (shared() - 0.5) * r]) };
  });
  const clouds = Array.from({ length: 4 + ids.length }, () => {
    const r = 70 + shared() * 50;
    return { x: shared() * SIZE, y: shared() * SIZE, r, v: 6 + shared() * 12, blobs: Array.from({ length: 4 }, () => [(shared() - 0.5) * r, (shared() - 0.5) * r * 0.6, r * (0.45 + shared() * 0.3)]) };
  });

  const players = new Map();
  ids.forEach((id, i) => {
    const a = (i / ids.length) * TAU;
    const x = SIZE / 2 + Math.sin(a) * SIZE * 0.36, y = SIZE / 2 - Math.cos(a) * SIZE * 0.36;
    players.set(id, {
      id, name: SEATS[id].name, color: SEATS[id].color,
      local: !net || id === me, bot: demo || (!net && id !== me),
      x, y, vx: 0, vy: 0, a: a + Math.PI, hp: HP, alive: true, respawn: 0, shield: SHIELD, triple: 0,
      kills: 0, deaths: 0, fireT: 0, shots: 0, firing: false, sx: 0, sy: 0, aiT: 0, target: null, jink: 0, aimErr: 0,
      tx: x, ty: y, tvx: 0, tvy: 0, ta: a + Math.PI, heard: 0,
    });
  });

  const bullets = [];
  const pickups = new Map();
  const sparks = [];
  let state = "count", cd = COUNTDOWN, clock = 0, time = 0, sendT = 0, pickT = PICKUP_EVERY * 0.6, pickN = 0, shake = 0;
  const focus = players.get(me);
  let camX = focus.x, camY = focus.y;
  let stick = null, fireTouch = null, fireKey = false;
  const keys = new Set();

  const inCloud = (x, y) => clouds.some((c) => { const cx = (((c.x + c.v * time) % SIZE) + SIZE) % SIZE; return Math.hypot(cx - x, c.y - y) < c.r * 0.75; });
  const burst = (x, y, color, n, sp) => { for (let i = 0; i < n; i++) { const a = rnd() * TAU, v = sp * (0.3 + rnd()); sparks.push({ x, y, vx: Math.sin(a) * v, vy: Math.cos(a) * v, life: 0.5 + rnd() * 0.5, color }); } };
  const send = (msg) => net?.send({ ...msg, m: mid });

  function spawnShots(owner, x, y, a, n, kind) {
    const angles = kind === 3 ? [a - SPREAD, a, a + SPREAD] : [a];
    angles.forEach((ang, i) => bullets.push({ x, y, vx: Math.sin(ang) * BULLET_SPEED, vy: -Math.cos(ang) * BULLET_SPEED, life: BULLET_LIFE, owner, key: owner * 1e7 + n + i }));
  }
  function shoot(p) {
    p.fireT = FIRE_GAP;
    const kind = p.triple > 0 ? 3 : 1, n = p.shots;
    p.shots += 3;
    const x = p.x + Math.sin(p.a) * R, y = p.y - Math.cos(p.a) * R;
    spawnShots(p.id, x, y, p.a, n, kind);
    if (p.id === me) { sfx("shot"); if (net) send({ t: "f", x: Math.round(x), y: Math.round(y), a: Math.round(p.a * 1000) / 1000, n, k: kind }); }
  }
  function down(victim, by) { // a jet goes down: everyone counts it the same way
    victim.alive = false; victim.hp = 0; victim.deaths++; victim.respawn = RESPAWN; victim.firing = false;
    const killer = players.get(by);
    if (killer && killer !== victim) killer.kills++;
    burst(victim.x, victim.y, victim.color, 26, 260); burst(victim.x, victim.y, "#ffd60a", 14, 180);
    if (victim.id === me && !demo) { call.show(killer ? `SHOT DOWN BY ${killer.name.toUpperCase()}` : "SHOT DOWN", "#ff5d8f"); shake = 0.4; sfx("crash"); }
    else if (killer?.id === me && !demo) { call.show(`+1 · ${victim.name.toUpperCase()} DOWN`, "#7cf5c8"); sfx("boom"); }
  }
  function hitLocal(p, b) { // a bullet reached one of this phone's jets
    burst(b.x, b.y, "#ffffff", 6, 120);
    if (p.shield > 0) return;
    p.hp -= 1;
    if (p.id === me) { shake = Math.max(shake, 0.18); sfx("hurt"); }
    if (net) send({ t: "hit", by: b.owner, hp: p.hp, b: b.key });
    if (p.hp <= 0) down(p, b.owner);
  }
  function respawn(p) {
    let best = null, bestD = -1;
    for (let i = 0; i < 10; i++) {
      const x = 120 + rnd() * (SIZE - 240), y = 120 + rnd() * (SIZE - 240);
      let d = Infinity;
      for (const o of players.values()) if (o !== p && o.alive) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
      if (d > bestD) { bestD = d; best = [x, y]; }
    }
    Object.assign(p, { x: best[0], y: best[1], vx: 0, vy: 0, a: Math.atan2(SIZE / 2 - best[0], -(SIZE / 2 - best[1])), hp: HP, alive: true, shield: SHIELD, triple: 0 });
  }
  function applyPickup(p, kind) {
    if (kind === "triple") p.triple = TRIPLE_TIME; else { p.hp = HP; p.shield = Math.max(p.shield, 0.8); }
    if (p.id === me && !demo) { call.show(kind === "triple" ? "TRIPLE SHOT!" : "REPAIRED", kind === "triple" ? "#ffd60a" : "#7cf5c8"); sfx("coin"); }
  }
  function grant(pid, who) { // host / practice: the first jet to reach a power-up gets it
    const pk = pickups.get(pid);
    if (!pk) return;
    pickups.delete(pid);
    burst(pk.x, pk.y, pk.kind === "triple" ? "#ffd60a" : "#7cf5c8", 12, 150);
    if (net) send({ t: "got", p: pid, who });
    const p = players.get(who);
    if (p?.local) applyPickup(p, pk.kind);
  }
  function finish(board) {
    if (state === "over") return;
    state = "over";
    stick = null; fireTouch = null;
    if (demo) return;
    const rows = board.map(([id, kills, deaths]) => ({ id, kills, deaths, name: SEATS[id].name, color: SEATS[id].color }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
    const mine = rows.find((r) => r.id === me) || { kills: 0, deaths: 0 };
    const rank = 1 + rows.filter((r) => r.kills > mine.kills || (r.kills === mine.kills && r.deaths < mine.deaths)).length; // ties share a place
    const [top, second] = rows;
    const tie = !!second && second.kills === top.kills && second.deaths === top.deaths;
    const won = !tie && top.id === me;
    const cpu = net ? "" : " (CPU)";
    api.over(mine.kills, {
      won,
      title: won ? "You win!" : tie && top.kills === 0 ? "No one scored: a draw" : tie && rank === 1 ? "Shared first place!" : `${top.name}${cpu} wins`,
      sub: `You: ${mine.kills} ${mine.kills === 1 ? "kill" : "kills"} · ${ordinal(rank)} of ${rows.length}`,
      board: rows.map((r) => ({ name: r.name + (r.id === me ? " (you)" : cpu), color: r.color, kills: r.kills, deaths: r.deaths, me: r.id === me })),
    });
  }
  function endMatch() { // host / practice
    const board = [...players.values()].map((p) => [p.id, p.kills, p.deaths]);
    if (net) send({ t: "end", board });
    finish(board);
  }

  function think(p, dt) { // CPU pilot
    p.aiT -= dt;
    if (p.aiT <= 0) {
      p.aiT = 0.45 + rnd() * 0.45;
      p.jink = (rnd() - 0.5) * 1.4; p.aimErr = (rnd() - 0.5) * 0.24;
      let best = null, bd = Infinity;
      for (const o of players.values()) {
        if (o === p || !o.alive || (inCloud(o.x, o.y) && rnd() < 0.7)) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y) * (o.id === me && !demo ? 0.85 : 1);
        if (d < bd) { bd = d; best = o; }
      }
      p.target = best?.id ?? null;
    }
    let tx = SIZE / 2 + Math.sin(time * 0.3 + p.id) * SIZE * 0.25, ty = SIZE / 2 + Math.cos(time * 0.27 + p.id) * SIZE * 0.25;
    const tg = players.get(p.target);
    let aimed = false, d = Infinity;
    if (tg?.alive) {
      d = Math.hypot(tg.x - p.x, tg.y - p.y);
      const lead = d / BULLET_SPEED;
      tx = tg.x + tg.vx * lead; ty = tg.y + tg.vy * lead;
      aimed = Math.abs(angDiff(p.a, Math.atan2(tx - p.x, -(ty - p.y)))) < 0.2;
    }
    for (const pk of pickups.values()) if (Math.hypot(pk.x - p.x, pk.y - p.y) < Math.min(d, 260)) { tx = pk.x; ty = pk.y; }
    const edge = 150;
    if (p.x < edge || p.x > SIZE - edge || p.y < edge || p.y > SIZE - edge) { tx = SIZE / 2; ty = SIZE / 2; }
    const want = Math.atan2(tx - p.x, -(ty - p.y)) + p.aimErr + (d < 160 ? p.jink : 0);
    const mag = d < 200 ? 0.55 : 1;
    p.sx = Math.sin(want) * mag; p.sy = -Math.cos(want) * mag;
    p.firing = aimed && d < 560;
  }
  function fly(p, dt) {
    const mag = Math.min(1, Math.hypot(p.sx, p.sy));
    if (mag > 0.2) p.a += clamp(angDiff(p.a, Math.atan2(p.sx, -p.sy)), -TURN * dt, TURN * dt);
    const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * (mag > 0.2 ? mag : 0);
    const f = Math.min(1, dt * 2.6);
    p.vx = lerp(p.vx, Math.sin(p.a) * speed, f); p.vy = lerp(p.vy, -Math.cos(p.a) * speed, f);
    p.x += p.vx * dt; p.y += p.vy * dt;
    let bounced = false;
    if (p.x < R) { p.x = R; p.vx = Math.abs(p.vx); bounced = true; } else if (p.x > SIZE - R) { p.x = SIZE - R; p.vx = -Math.abs(p.vx); bounced = true; }
    if (p.y < R) { p.y = R; p.vy = Math.abs(p.vy); bounced = true; } else if (p.y > SIZE - R) { p.y = SIZE - R; p.vy = -Math.abs(p.vy); bounced = true; }
    if (bounced) p.a = Math.atan2(p.vx, -p.vy);
  }

  const onMessage = (m, from) => {
    if (m.t === "left") {
      const p = players.get(m.id);
      if (!p || m.id === me) return;
      players.delete(m.id);
      if (!demo && state !== "over") call.show(`${p.name.toUpperCase()} LEFT`, "#ffffff");
      if (host && state !== "over" && players.size < 2) endMatch();
      return;
    }
    if (m.m !== mid || from === me) return;
    const p = players.get(from);
    if (m.t === "s" && p && !p.local) {
      const x = num(m.x, -50, SIZE + 50), y = num(m.y, -50, SIZE + 50), a = num(m.a, -1e4, 1e4);
      if (x === null || y === null || a === null) return;
      const vx = num(m.vx, -600, 600) ?? 0, vy = num(m.vy, -600, 600) ?? 0;
      if (m.al && !p.alive) { p.alive = true; p.x = x; p.y = y; p.a = a; } // back after being shot down
      p.tx = x; p.ty = y; p.tvx = vx; p.tvy = vy; p.ta = a; p.heard = time;
      if (p.alive) { p.hp = num(m.hp, 0, HP) ?? p.hp; p.shield = m.sh ? 0.5 : 0; p.triple = m.tr ? 1 : 0; }
    } else if (m.t === "f" && p && !p.local) {
      const x = num(m.x, -50, SIZE + 50), y = num(m.y, -50, SIZE + 50), a = num(m.a, -1e4, 1e4);
      if (x === null || y === null || a === null || !Number.isInteger(m.n)) return;
      spawnShots(from, x, y, a, m.n, m.k === 3 ? 3 : 1);
    } else if (m.t === "hit" && p && !p.local && p.alive) {
      const i = bullets.findIndex((b) => b.key === m.b);
      if (i >= 0) { burst(bullets[i].x, bullets[i].y, "#ffffff", 6, 120); bullets.splice(i, 1); }
      p.hp = num(m.hp, 0, HP) ?? p.hp;
      if (p.hp <= 0) down(p, players.has(m.by) ? m.by : -1);
    } else if (m.t === "pk" && !host && typeof m.p === "number") {
      const x = num(m.x, 0, SIZE), y = num(m.y, 0, SIZE);
      if (x !== null && y !== null) pickups.set(m.p, { id: m.p, x, y, kind: m.kind === "heal" ? "heal" : "triple", asked: -9 });
    } else if (m.t === "grab" && host && p) grant(m.p, from);
    else if (m.t === "got" && !host) {
      const pk = pickups.get(m.p);
      if (pk) { pickups.delete(m.p); burst(pk.x, pk.y, pk.kind === "triple" ? "#ffd60a" : "#7cf5c8", 12, 150); }
      const who = players.get(m.who);
      if (pk && who?.local) applyPickup(who, pk.kind);
    } else if (m.t === "end" && !host && Array.isArray(m.board)) {
      const board = m.board.filter((r) => Array.isArray(r) && SEATS[r[0]]).map(([id, kl, dt]) => [id, num(kl, 0, 999) ?? 0, num(dt, 0, 999) ?? 0]);
      if (board.length) finish(board);
    }
  };
  const off = net?.on(onMessage);

  return {
    destroy() { off?.(); },
    resize(w, h) { W = w; H = h; k = zoom(); stick = null; fireTouch = null; }, // rotating a phone mustn't restart a match
    input(e) {
      if (demo || state === "over") return;
      if (e.type === "tap") {
        if (!stick) stick = { id: e.id, ox: e.x, oy: e.y, x: e.x, y: e.y };
        else if (fireTouch === null) fireTouch = e.id; // a second finger fires
      } else if (e.type === "move") {
        if (stick && e.id === stick.id) { stick.x = e.x; stick.y = e.y; }
      } else if (e.type === "release" && e.key === undefined) {
        if (stick && e.id === stick.id) stick = null;
        if (e.id === fireTouch) fireTouch = null;
      } else if (e.type === "key") {
        if (e.key === " ") fireKey = true; else if (KEYDIR[e.key]) keys.add(e.key);
      } else if (e.type === "release") {
        if (e.key === " ") fireKey = false; else keys.delete(e.key);
      }
    },
    step(dt) {
      time = net ? wall() - t0 : time + dt;
      call.step(dt);
      shake = Math.max(0, shake - dt);
      if (state === "count") { cd = net ? COUNTDOWN - time : cd - dt; if (cd <= 0) { state = "play"; if (!demo) call.show("GO!", "#ffd60a"); sfx("whoosh"); } }
      const live = state === "play";
      const before = clock;
      if (live) clock = net ? Math.max(0, time - COUNTDOWN) : clock + dt;
      // this phone's own stick / keys
      const mine = players.get(me);
      if (mine && !mine.bot) {
        let sx = 0, sy = 0;
        if (stick) { sx = (stick.x - stick.ox) / (STICK * dpr); sy = (stick.y - stick.oy) / (STICK * dpr); }
        for (const kk of keys) { sx += KEYDIR[kk][0]; sy += KEYDIR[kk][1]; }
        const m = Math.hypot(sx, sy);
        if (m > 1) { sx /= m; sy /= m; }
        mine.sx = sx; mine.sy = sy;
        mine.firing = fireKey || fireTouch !== null;
      }
      for (const p of players.values()) {
        if (!p.local) { // follow what its phone reports, smoothly
          p.tx += p.tvx * dt; p.ty += p.tvy * dt;
          const f = Math.min(1, dt * 10);
          p.x = lerp(p.x, p.tx, f); p.y = lerp(p.y, p.ty, f); p.vx = p.tvx; p.vy = p.tvy;
          p.a += angDiff(p.a, p.ta) * Math.min(1, dt * 12);
          continue;
        }
        if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0 && live) respawn(p); continue; }
        if (state === "count") continue; // engines warming up
        if (p.bot) think(p, dt);
        fly(p, dt);
        p.shield = Math.max(0, p.shield - dt); p.triple = Math.max(0, p.triple - dt);
        p.fireT -= dt;
        if (live && p.firing && p.fireT <= 0) shoot(p);
        if (live) for (const pk of [...pickups.values()]) {
          if (Math.hypot(pk.x - p.x, pk.y - p.y) > R + PICKUP_R) continue;
          if (host) grant(pk.id, p.id);
          else if (time - pk.asked > 1) { pk.asked = time; send({ t: "grab", p: pk.id }); }
        }
      }
      // bullets: this phone judges hits on its own jets only (all of them in practice)
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        let gone = b.life <= 0 || b.x < -20 || b.y < -20 || b.x > SIZE + 20 || b.y > SIZE + 20;
        if (!gone) for (const p of players.values()) {
          if (p.id === b.owner || !p.alive || Math.hypot(p.x - b.x, p.y - b.y) > R + 3) continue;
          if (p.local) hitLocal(p, b); else burst(b.x, b.y, "#ffffff", 4, 90); // the other phone decides; hide the bullet meanwhile
          gone = true;
          break;
        }
        if (gone) bullets.splice(i, 1);
      }
      if (host && live) {
        pickT -= dt;
        if (pickT <= 0) {
          pickT = PICKUP_EVERY;
          if (pickups.size < MAX_PICKUPS) {
            const pk = { id: ++pickN, x: 100 + rnd() * (SIZE - 200), y: 100 + rnd() * (SIZE - 200), kind: rnd() < 0.55 ? "triple" : "heal", asked: -9 };
            pickups.set(pk.id, pk);
            if (net) send({ t: "pk", p: pk.id, x: Math.round(pk.x), y: Math.round(pk.y), kind: pk.kind });
          }
        }
        if (!demo && (clock >= duration || [...players.values()].some((p) => p.kills >= KILLS_TO_WIN))) endMatch();
      }
      if (!demo && live && clock >= duration - 10 && before < duration - 10) call.show("10 SECONDS!", "#ffffff");
      if (demo && clock > duration) { clock = 0; for (const p of players.values()) { p.kills = 0; p.deaths = 0; } }
      if (net && (state === "play" || state === "count")) {
        sendT -= dt;
        if (sendT <= 0 && mine) {
          sendT = SEND_EVERY;
          send({ t: "s", x: Math.round(mine.x), y: Math.round(mine.y), a: Math.round(mine.a * 1000) / 1000, vx: Math.round(mine.vx), vy: Math.round(mine.vy),
            hp: mine.hp, al: mine.alive ? 1 : 0, sh: mine.shield > 0 ? 1 : 0, tr: mine.triple > 0 ? 1 : 0 });
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94; s.life -= dt;
        if (s.life <= 0) sparks.splice(i, 1);
      }
      if (focus) { const f = Math.min(1, dt * 6); camX = lerp(camX, focus.x, f); camY = lerp(camY, focus.y, f); }
      // keep the view over the arena (the edge shows, the empty space beyond it doesn't)
      const hw = W / 2 / k - 30, hh = H / 2 / k - 30;
      camX = hw * 2 >= SIZE ? SIZE / 2 : clamp(camX, hw, SIZE - hw);
      camY = hh * 2 >= SIZE ? SIZE / 2 : clamp(camY, hh, SIZE - hh);
    },
    draw() {
      const jx = shake > 0 ? (rnd() - 0.5) * 14 * dpr * shake : 0, jy = shake > 0 ? (rnd() - 0.5) * 14 * dpr * shake : 0;
      const SX = (x) => (x - camX) * k + W / 2 + jx, SY = (y) => (y - camY) * k + H / 2 + jy;
      const onScreen = (x, y, m = 40) => { const a = SX(x), b = SY(y); return a > -m && b > -m && a < W + m && b < H + m; };
      g.fillStyle = "#071722"; g.fillRect(0, 0, W, H);
      const sea = g.createLinearGradient(0, SY(0), 0, SY(SIZE));
      sea.addColorStop(0, "#0f4c63"); sea.addColorStop(1, "#0b3a52");
      g.fillStyle = sea; g.fillRect(SX(0), SY(0), SIZE * k, SIZE * k);
      // grid so you can feel the speed
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      g.beginPath();
      for (let x = 0; x <= SIZE; x += 100) { const sx = SX(x); if (sx > -2 && sx < W + 2) { g.moveTo(sx, Math.max(0, SY(0))); g.lineTo(sx, Math.min(H, SY(SIZE))); } }
      for (let y = 0; y <= SIZE; y += 100) { const sy = SY(y); if (sy > -2 && sy < H + 2) { g.moveTo(Math.max(0, SX(0)), sy); g.lineTo(Math.min(W, SX(SIZE)), sy); } }
      g.stroke();
      for (const is of islands) {
        if (!onScreen(is.x, is.y, is.r * k + 20)) continue;
        const x = SX(is.x), y = SY(is.y);
        g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.arc(x, y, (is.r + 10) * k, 0, TAU); g.fill();
        g.fillStyle = "#d9c08a"; g.beginPath(); g.arc(x, y, is.r * k, 0, TAU); g.fill();
        g.fillStyle = "#2f8f4e"; g.beginPath(); g.arc(x, y, is.r * 0.82 * k, 0, TAU); g.fill();
        g.fillStyle = "#1f6b3a";
        for (const [px, py] of is.palms) {
          const cx = x + px * 0.7 * k, cy = y + py * 0.7 * k;
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.beginPath(); g.ellipse(cx + Math.sin(a) * 6 * k, cy - Math.cos(a) * 6 * k, 7 * k, 2.6 * k, a + Math.PI / 2, 0, TAU); g.fill(); }
        }
      }
      // arena edge
      g.strokeStyle = "rgba(255,93,143,.7)"; g.lineWidth = 3 * dpr; g.setLineDash([12 * dpr, 10 * dpr]);
      g.strokeRect(SX(0), SY(0), SIZE * k, SIZE * k); g.setLineDash([]);
      for (const pk of pickups.values()) {
        if (!onScreen(pk.x, pk.y)) continue;
        const x = SX(pk.x), y = SY(pk.y), r = PICKUP_R * k * (1 + Math.sin(time * 5) * 0.08), col = pk.kind === "triple" ? "#ffd60a" : "#7cf5c8";
        g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(x, y, r * 1.5, 0, TAU); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.fillStyle = "#10202a"; g.font = `900 ${r * 1.1}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(pk.kind === "triple" ? "x3" : "+", x, y + r * 0.06);
      }
      for (const b of bullets) {
        const col = SEATS[b.owner]?.color || "#ffffff";
        const x = SX(b.x), y = SY(b.y), tx = x - b.vx * 0.03 * k, ty = y - b.vy * 0.03 * k;
        g.strokeStyle = col; g.globalAlpha = 0.35; g.lineWidth = 6 * k; g.lineCap = "round";
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
        g.globalAlpha = 1; g.strokeStyle = "#ffffff"; g.lineWidth = 2.2 * k;
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke(); g.lineCap = "butt";
      }
      const drawJet = (p) => {
        if (!p.alive || !onScreen(p.x, p.y)) return;
        const hidden = inCloud(p.x, p.y);
        const blink = p.shield > 0 && Math.floor(time * 12) % 2 === 0;
        const alpha = p.id === me ? (hidden ? 0.6 : 1) : hidden ? 0.1 : 1;
        const x = SX(p.x), y = SY(p.y);
        jet(g, x, y, p.a, k, p.color, blink ? alpha * 0.45 : alpha, Math.hypot(p.vx, p.vy) / MAX_SPEED * (0.7 + rnd() * 0.3));
        if (hidden && p.id !== me) return;
        if (p.shield > 0) { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(x, y, (R + 9) * k, 0, TAU); g.stroke(); }
        if (p.triple > 0) { g.strokeStyle = "rgba(255,214,10,.6)"; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(x, y, (R + 5) * k, time * 4, time * 4 + 4); g.stroke(); }
        if (demo) return;
        const pw = 7 * dpr, gap = 3 * dpr, py = y + (R + 15) * k;
        for (let i = 0; i < HP; i++) { g.fillStyle = i < p.hp ? p.color : "rgba(255,255,255,.22)"; g.fillRect(x - (HP * pw + (HP - 1) * gap) / 2 + i * (pw + gap), py, pw, 3 * dpr); }
        g.font = `800 ${11 * dpr}px 'Inter', sans-serif`; g.textAlign = "center"; g.textBaseline = "bottom";
        g.fillStyle = "rgba(0,0,0,.55)"; g.fillText(p.id === me ? "YOU" : p.name, x + dpr, y - (R + 10) * k + dpr);
        g.fillStyle = "#ffffff"; g.fillText(p.id === me ? "YOU" : p.name, x, y - (R + 10) * k);
      };
      for (const p of players.values()) if (p.id !== me) drawJet(p);
      for (const s of sparks) { g.globalAlpha = clamp(s.life * 1.6, 0, 1); g.fillStyle = s.color; g.fillRect(SX(s.x) - 2 * dpr, SY(s.y) - 2 * dpr, 4 * dpr, 4 * dpr); }
      g.globalAlpha = 1;
      for (const c of clouds) {
        const cx = (((c.x + c.v * time) % SIZE) + SIZE) % SIZE;
        if (!onScreen(cx, c.y, c.r * k * 1.3)) continue;
        g.fillStyle = "rgba(236,244,250,.5)";
        for (const [bx, by, br] of c.blobs) { g.beginPath(); g.arc(SX(cx + bx), SY(c.y + by), br * k, 0, TAU); g.fill(); }
      }
      if (focus) drawJet(focus); // your jet stays on top so you never lose it
      if (demo) return;
      // jets off the screen: arrows on the edge
      for (const p of players.values()) {
        if (p.id === me || !p.alive || onScreen(p.x, p.y, 0) || inCloud(p.x, p.y)) continue;
        const a = Math.atan2(SX(p.x) - W / 2, -(SY(p.y) - H / 2)), m = 26 * dpr;
        const ex = clamp(W / 2 + Math.sin(a) * W, m, W - m), ey = clamp(H / 2 - Math.cos(a) * H, m + 50 * dpr, H - m);
        g.save(); g.translate(ex, ey); g.rotate(a); g.fillStyle = p.color; g.globalAlpha = 0.9;
        g.beginPath(); g.moveTo(0, -10 * dpr); g.lineTo(8 * dpr, 7 * dpr); g.lineTo(-8 * dpr, 7 * dpr); g.closePath(); g.fill(); g.restore();
      }
      if (stick) {
        const r = STICK * dpr, dx = stick.x - stick.ox, dy = stick.y - stick.oy, d = Math.hypot(dx, dy), f = d > r ? r / d : 1;
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(stick.ox, stick.oy, r, 0, TAU); g.stroke();
        g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.arc(stick.ox + dx * f, stick.oy + dy * f, 20 * dpr, 0, TAU); g.fill();
      }
      // clock (top centre) and kills (top right, clear of the Back and sound buttons)
      const left = Math.max(0, Math.ceil(duration - clock));
      const clockText = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      g.font = `800 ${20 * dpr}px 'Barlow Condensed', 'Inter', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      const cw = g.measureText(clockText).width + 26 * dpr, cy = 37 * dpr;
      g.fillStyle = left <= 10 && state === "play" ? "rgba(255,93,143,.85)" : "rgba(0,0,0,.5)";
      g.beginPath(); g.roundRect(W / 2 - cw / 2, cy - 16 * dpr, cw, 32 * dpr, 16 * dpr); g.fill();
      g.fillStyle = "#ffffff"; g.fillText(clockText, W / 2, cy + dpr);
      const board = [...players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      g.font = `800 ${14 * dpr}px 'Barlow Condensed', 'Inter', sans-serif`; g.textAlign = "right";
      board.forEach((p, i) => {
        const y = 24 * dpr + i * 26 * dpr, w = 64 * dpr, x = W - 14 * dpr;
        g.fillStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.roundRect(x - w, y - 11 * dpr, w, 22 * dpr, 11 * dpr); g.fill();
        if (p.id === me) { g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5 * dpr; g.stroke(); }
        g.fillStyle = p.color; g.beginPath(); g.arc(x - w + 13 * dpr, y, 5 * dpr, 0, TAU); g.fill();
        g.fillStyle = "#ffffff"; g.fillText(`${p.id === me ? "YOU" : p.name.slice(0, 3).toUpperCase()} ${p.kills}`, x - 9 * dpr, y + dpr);
      });
      g.textAlign = "left"; g.textBaseline = "alphabetic";
      const mine = players.get(me);
      if (state === "count") {
        g.save(); g.font = `900 ${80 * dpr}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
        g.lineWidth = 8 * dpr; g.strokeStyle = "rgba(0,0,0,.5)"; const n = `${Math.ceil(cd)}`; g.strokeText(n, W / 2, H * 0.36); g.fillStyle = "#ffffff"; g.fillText(n, W / 2, H * 0.36); g.restore();
      } else if (mine && !mine.alive && state === "play") {
        g.save(); g.font = `800 ${26 * dpr}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = "#ffffff"; g.fillText(`BACK IN ${Math.max(1, Math.ceil(mine.respawn))}…`, W / 2, H * 0.58); g.restore();
      }
      call.draw(g, W, H, dpr);
      if (state === "play" && net && !host && clock >= duration) hint(g, W, H * 0.5, dpr, "Time! Waiting for the host's final score…");
      else if (time < 7 && state !== "over") hint(g, W, H * 0.66, dpr, "Drag anywhere to fly: your jet turns toward your thumb. Hold FIRE (or Space) to shoot. Hide in clouds.");
    },
  };
}
