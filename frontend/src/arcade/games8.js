/**
 * PATTAM POR — a fighter-kite duel over a Kerala beach at sunset. Hold to pull: the kite darts the way its nose points.
 * Let go and it goes slack and spins, so you time each pull. Pull through a rival's string to cut it; don't let a rival
 * kite slice across yours.
 *
 * METER CHAYA — the tea-shop "meter" pour. Keep a falling stream of tea in a swaying glass; pull the pour higher for
 * more points (and more froth), but the higher it starts, the later it lands.
 *
 * Everything is drawn on canvas. api.demo = true runs a self-playing attract mode (used for the arcade menu covers).
 */
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit.js";

const TAU = Math.PI * 2;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** Distance from point (px, py) to segment (ax, ay)-(bx, by). */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const u = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * u), py - (ay + dy * u));
}

/* ───────────────────────── PATTAM POR ───────────────────────── */
const RIVAL_COLS = [["#5ec8ff", "#ffffff"], ["#2dc653", "#ffd60a"], ["#c77dff", "#ff9f1c"], ["#ff9f1c", "#1d3557"], ["#ffffff", "#e63946"]];

/** Diamond fighter kite, nose up at ang = 0. */
export function kite(g, x, y, ang, s, c1, c2, alpha = 1) {
  g.save(); g.translate(x, y); g.rotate(ang); g.globalAlpha = alpha;
  g.fillStyle = c1; g.beginPath(); g.moveTo(0, -17 * s); g.lineTo(-14 * s, -2 * s); g.lineTo(0, 15 * s); g.closePath(); g.fill();
  g.fillStyle = c2; g.beginPath(); g.moveTo(0, -17 * s); g.lineTo(14 * s, -2 * s); g.lineTo(0, 15 * s); g.closePath(); g.fill();
  g.strokeStyle = "rgba(40,25,10,.8)"; g.lineWidth = 1.2 * s;
  g.beginPath(); g.moveTo(0, -17 * s); g.lineTo(0, 15 * s); g.moveTo(-14 * s, -2 * s); g.quadraticCurveTo(0, -9 * s, 14 * s, -2 * s); g.stroke();
  g.fillStyle = c1; g.beginPath(); g.moveTo(0, 13 * s); g.lineTo(-5 * s, 23 * s); g.lineTo(5 * s, 23 * s); g.closePath(); g.fill(); // tail
  g.restore(); g.globalAlpha = 1;
}

/** House crow in flight, facing right; flap -1..1. */
export function crow(g, x, y, r, dir, flap) {
  g.save(); g.translate(x, y); g.scale(dir, 1);
  g.fillStyle = "#1d1d26";
  g.beginPath(); g.ellipse(0, 0, r, r * 0.45, 0, 0, TAU); g.fill(); // body
  g.beginPath(); g.arc(r * 0.95, -r * 0.15, r * 0.38, 0, TAU); g.fill(); // head
  g.fillStyle = "#4a4a55"; g.beginPath(); g.ellipse(r * 0.6, 0, r * 0.4, r * 0.3, 0, 0, TAU); g.fill(); // grey neck
  g.fillStyle = "#0b0b0f"; g.beginPath(); g.moveTo(r * 1.25, -r * 0.2); g.lineTo(r * 1.75, -r * 0.05); g.lineTo(r * 1.25, r * 0.05); g.closePath(); g.fill(); // beak
  g.fillStyle = "#14141b"; // tail + wing
  g.beginPath(); g.moveTo(-r * 0.8, -r * 0.1); g.lineTo(-r * 1.7, -r * 0.25); g.lineTo(-r * 1.6, r * 0.25); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(r * 0.3, -r * 0.2); g.quadraticCurveTo(-r * 0.2, -r * (0.4 + flap * 1.2), -r * 0.8, -r * (0.2 + flap * 1.3)); g.lineTo(-r * 0.4, 0); g.closePath(); g.fill();
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(r * 1.05, -r * 0.25, r * 0.08, 0, TAU); g.fill(); // eye
  g.restore();
}

/** A kid on the sand holding a spool (charkhi). */
export function flyer(g, x, y, s, col) {
  g.fillStyle = "#3a2416"; g.beginPath(); g.arc(x, y - 30 * s, 6 * s, 0, TAU); g.fill();
  g.fillStyle = col; g.beginPath(); g.roundRect(x - 6 * s, y - 24 * s, 12 * s, 16 * s, 4 * s); g.fill();
  g.strokeStyle = "#3a2416"; g.lineWidth = 3.5 * s; g.lineCap = "round";
  g.beginPath(); g.moveTo(x - 3 * s, y - 8 * s); g.lineTo(x - 4 * s, y + 2 * s); g.moveTo(x + 3 * s, y - 8 * s); g.lineTo(x + 4 * s, y + 2 * s); g.stroke();
  g.beginPath(); g.moveTo(x - 5 * s, y - 21 * s); g.lineTo(x - 2 * s, y - 34 * s); g.moveTo(x + 5 * s, y - 21 * s); g.lineTo(x + 2 * s, y - 34 * s); g.stroke();
  g.lineCap = "butt";
}

export function pattamPor(g, api) {
  const { W, H, dpr, demo } = api;
  const S = Math.min(W / 480, H / 640);
  const seaY = H * 0.7, groundY = H * 0.84;
  const anchor = { x: W / 2, y: H * 0.9 - 34 * S };
  const LMAX = H * 0.86, KR = 12 * S;
  const PULL = 1500 * S, VMAX = 430 * S, SPIN = 3.1, SINK = 55 * S;
  const parts = makeParticles(), call = makeCallout();
  const clouds = Array.from({ length: 6 }, () => ({ x: rnd(0, W), y: rnd(H * 0.08, H * 0.4), w: rnd(90, 200) * S }));
  let k, lost, rivals, crows, t, alive, pulling, lives, inv, respawn, cuts, chain, chainT, bonus, nextRival, nextCrow, gust, nextGust, dead, lastReport, started;

  const points = () => Math.floor(alive * 2) + bonus;
  const report = () => {
    const x = `${cuts} cut${cuts === 1 ? "" : "s"} · ${lives} kite${lives === 1 ? "" : "s"}`, pts = points();
    if (`${pts}|${x}` !== lastReport) { lastReport = `${pts}|${x}`; api.score(pts, x); }
  };
  const newKite = () => ({ x: anchor.x, y: H * 0.48, vx: 0, vy: 0, ang: 0, va: 0 });
  const reset = () => {
    k = newKite(); lost = []; rivals = []; crows = [];
    t = 0; alive = 0; pulling = false; lives = 3; inv = 2; respawn = 0; cuts = 0; chain = 0; chainT = 0; bonus = 0;
    nextRival = 1.5; nextCrow = 16; gust = null; nextGust = 12; dead = false; lastReport = ""; started = !!demo;
  };
  const wind = () => (Math.sin(t * 0.13) * 25 + (gust ? gust.dir * 170 * Math.min(1, gust.t) : 0)) * S;

  const spawnRival = () => {
    let ax;
    do ax = rnd(W * 0.06, W * 0.94); while (Math.abs(ax - anchor.x) < W * 0.16);
    const [c1, c2] = RIVAL_COLS[(Math.random() * RIVAL_COLS.length) | 0];
    rivals.push({ ax, ay: H * 0.93 - 30 * S, x: ax, y: groundY - 40 * S, ang: 0, c1, c2, hunter: Math.random() < 0.3 + Math.min(0.4, alive / 150),
      f: rnd(0.5, 0.85), tx: ax, ty: H * 0.3, retarget: 0, cut: false, vx: 0, vy: 0, va: 0, fade: 1 });
  };
  const loseKite = (why) => {
    if (respawn > 0 || dead) return;
    lost.push({ ...k, va: rnd(4, 7) * (Math.random() < 0.5 ? -1 : 1), vy: -60 * S, fade: 1, slack: { x: anchor.x, y: anchor.y } });
    parts.burst(k.x, k.y, "#ff5d8f", 16, 3 * S);
    if (demo) { respawn = 1.2; return; }
    lives--; chain = 0;
    api.sfx?.(lives > 0 ? "hurt" : "crash");
    call.show(why, "#ff5d8f");
    if (lives <= 0) { dead = true; api.over(points()); } else respawn = 1.3;
  };
  const cutRival = (r) => {
    r.cut = true; r.vx = rnd(-60, 60) * S; r.vy = -40 * S; r.va = rnd(3, 6);
    chain = chainT > 0 ? chain + 1 : 1; chainT = 4;
    const gain = 100 * chain;
    cuts++; if (!demo) bonus += gain;
    parts.burst(r.x, r.y, r.c1, 18, 3.5 * S, 0.02);
    api.sfx?.(chain > 1 ? "six" : "rope");
    call.show(chain > 1 ? `${chain}× CHAIN +${gain}` : "PAECH! CUT +100", chain > 1 ? "#ffd60a" : "#7cf5c8");
  };

  function autopilot() {
    let tx = W / 2, ty = H * 0.3, best = Infinity;
    for (const r of rivals) {
      if (r.cut) continue;
      const mx = lerp(r.ax, r.x, 0.75), my = lerp(r.ay, r.y, 0.75), d = Math.hypot(mx - k.x, my - k.y);
      if (d < best) { best = d; tx = mx; ty = my; }
    }
    if (k.y > groundY - 160 * S) { tx = k.x; ty = H * 0.25; }
    pulling = Math.abs(angDiff(k.ang, Math.atan2(tx - k.x, -(ty - k.y)))) < 0.45;
  }

  reset();
  report();

  return {
    input(e) {
      if (demo || dead) return;
      const press = e.type === "tap" || (e.type === "key" && !e.repeat && (e.key === " " || e.key === "ArrowUp"));
      if (press) { pulling = true; started = true; }
      if (e.type === "release" && (e.key === undefined || e.key === " " || e.key === "ArrowUp")) pulling = false;
    },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      for (const c of clouds) { c.x += (8 * S + wind() * 0.05) * dt; if (c.x > W + c.w) c.x = -c.w; if (c.x < -c.w) c.x = W + c.w; }
      if (gust) { gust.t -= dt; if (gust.t <= 0) gust = null; }
      if (!dead && started) {
        alive += dt;
        nextGust -= dt;
        if (nextGust <= 0) { gust = { t: 2.2, dir: Math.random() < 0.5 ? -1 : 1 }; nextGust = rnd(10, 16); if (!demo) { call.show(gust.dir > 0 ? "GUST →" : "← GUST", "#ffffff"); api.sfx?.("whoosh"); } }
      }
      const wx = wind();
      chainT = Math.max(0, chainT - dt);
      inv = Math.max(0, inv - dt);
      // player kite
      if (respawn > 0) { respawn -= dt; if (respawn <= 0 && !dead) { k = newKite(); inv = 2.5; } }
      else if (!dead) {
        if (demo) autopilot();
        if (pulling && started) {
          k.va *= Math.exp(-10 * dt);
          const nx = Math.sin(k.ang), ny = -Math.cos(k.ang);
          k.vx += nx * PULL * dt; k.vy += ny * PULL * dt;
          const along = k.vx * nx + k.vy * ny; // taut kites track their nose: bleed off sideways drift
          k.vx = lerp(k.vx, along * nx, Math.min(1, dt * 6)); k.vy = lerp(k.vy, along * ny, Math.min(1, dt * 6));
        } else {
          k.va = lerp(k.va, SPIN, Math.min(1, dt * 6));
          k.vx += (wx - k.vx) * 1.6 * dt; k.vy += ((started ? SINK : 0) - k.vy) * 1.6 * dt;
        }
        k.vx += wx * 0.25 * dt;
        const sp = Math.hypot(k.vx, k.vy);
        if (sp > VMAX) { k.vx *= VMAX / sp; k.vy *= VMAX / sp; }
        k.ang += k.va * dt;
        k.x += k.vx * dt; k.y += k.vy * dt;
        const dx = k.x - anchor.x, dy = k.y - anchor.y, d = Math.hypot(dx, dy);
        if (d > LMAX) { // the string is fully let out
          k.x = anchor.x + (dx / d) * LMAX; k.y = anchor.y + (dy / d) * LMAX;
          const vr = (k.vx * dx + k.vy * dy) / d;
          if (vr > 0) { k.vx -= (vr * dx) / d; k.vy -= (vr * dy) / d; }
        }
        if (k.x < 16 * S || k.x > W - 16 * S) { k.x = clamp(k.x, 16 * S, W - 16 * S); k.vx *= -0.3; }
        if (k.y < 24 * S) { k.y = 24 * S; k.vy = Math.max(0, k.vy); }
        if (k.y > groundY - 14 * S) { if (demo) { k.y = groundY - 14 * S; k.vy = -200 * S; } else loseKite("NOSE-DIVE!"); }
      }
      // rivals
      if (!dead && started) {
        nextRival -= dt;
        const want = Math.min(6, 1 + Math.floor(alive / 22));
        if (nextRival <= 0 && rivals.filter((r) => !r.cut).length < want) { spawnRival(); nextRival = rnd(1.5, 3); }
        nextCrow -= dt;
        if (nextCrow <= 0) { const dir = Math.random() < 0.5 ? 1 : -1; crows.push({ x: dir > 0 ? -30 * S : W + 30 * S, y: rnd(H * 0.12, H * 0.55), dir, fl: 0 }); nextCrow = rnd(5, 9); }
      }
      const speed = (110 + Math.min(150, alive * 1.5)) * S;
      for (const r of rivals) {
        if (r.cut) { r.vy += 30 * S * dt; r.vx += (wx - r.vx) * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.ang += r.va * dt; r.fade -= dt * 0.35; continue; }
        r.retarget -= dt;
        if (r.hunter && respawn <= 0 && !dead) { r.tx = lerp(anchor.x, k.x, r.f); r.ty = lerp(anchor.y, k.y, r.f); }
        else if (r.retarget <= 0) { r.retarget = rnd(2, 4); r.tx = rnd(W * 0.08, W * 0.92); r.ty = rnd(H * 0.1, H * 0.55); }
        r.ty = Math.min(r.ty, groundY - 90 * S);
        const want = Math.atan2(r.tx - r.x, -(r.ty - r.y)), turn = angDiff(r.ang, want);
        r.ang += clamp(turn, -2.4 * dt, 2.4 * dt);
        const v = speed * (r.hunter ? 1.15 : 1) * (1 - Math.min(0.6, Math.abs(turn) / 3));
        r.x += Math.sin(r.ang) * v * dt + wx * 0.3 * dt; r.y += -Math.cos(r.ang) * v * dt;
        r.x = clamp(r.x, 14 * S, W - 14 * S); r.y = clamp(r.y, 24 * S, groundY - 30 * S);
      }
      // cuts: your pulled kite through their string cuts it; their kite across your string cuts yours
      if (!dead && respawn <= 0) {
        for (const r of rivals) {
          if (r.cut) continue;
          if (pulling && segDist(k.x, k.y, r.ax, r.ay, r.x, r.y) < KR) cutRival(r);
          else if (inv <= 0 && segDist(r.x, r.y, anchor.x, anchor.y, k.x, k.y) < KR * 0.9) loseKite("STRING CUT!");
        }
      }
      rivals = rivals.filter((r) => !r.cut || (r.fade > 0 && r.y < H + 40 * S));
      for (const c of crows) {
        c.x += c.dir * 170 * S * dt; c.fl += dt * 12; c.y += Math.sin(c.fl * 0.3) * 20 * S * dt;
        if (!dead && respawn <= 0 && inv <= 0 && Math.hypot(c.x - k.x, c.y - k.y) < 22 * S) { loseKite("CROW ATTACK!"); c.hit = true; }
      }
      crows = crows.filter((c) => c.x > -60 * S && c.x < W + 60 * S);
      for (const l of lost) { l.vy += 60 * S * dt; l.vx += (wx - l.vx) * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.ang += l.va * dt; l.fade -= dt * 0.4; }
      lost = lost.filter((l) => l.fade > 0);
      if (!dead) report();
    },
    draw() {
      const sky = g.createLinearGradient(0, 0, 0, seaY);
      sky.addColorStop(0, "#2b3f8f"); sky.addColorStop(0.45, "#c86b8a"); sky.addColorStop(0.8, "#ffb07a"); sky.addColorStop(1, "#ffd59a");
      g.fillStyle = sky; g.fillRect(0, 0, W, seaY);
      const sx = W * 0.72, sr = 58 * S;
      const sg = g.createRadialGradient(sx, seaY, 0, sx, seaY, sr * 4);
      sg.addColorStop(0, "rgba(255,230,160,.7)"); sg.addColorStop(1, "rgba(255,230,160,0)");
      g.fillStyle = sg; g.fillRect(0, 0, W, seaY);
      g.fillStyle = "#ffe8a8"; g.beginPath(); g.arc(sx, seaY, sr, Math.PI, TAU); g.fill();
      g.fillStyle = "rgba(255,240,230,.5)";
      for (const c of clouds) { g.beginPath(); g.ellipse(c.x, c.y, c.w, c.w * 0.07, 0, 0, TAU); g.ellipse(c.x + c.w * 0.3, c.y - c.w * 0.05, c.w * 0.5, c.w * 0.06, 0, 0, TAU); g.fill(); }
      const sea = g.createLinearGradient(0, seaY, 0, groundY);
      sea.addColorStop(0, "#6c5a8e"); sea.addColorStop(1, "#2f4f74");
      g.fillStyle = sea; g.fillRect(0, seaY, W, groundY - seaY);
      g.fillStyle = "rgba(255,225,160,.55)"; // sun path glittering on the water
      for (let i = 0; i < 14; i++) { const yy = seaY + 6 * S + i * ((groundY - seaY) / 14), w = (40 - i * 1.5) * S * (0.6 + 0.4 * Math.sin(t * 3 + i)); g.fillRect(sx - w / 2, yy, w, 2 * S); }
      const sand = g.createLinearGradient(0, groundY, 0, H);
      sand.addColorStop(0, "#d9b27c"); sand.addColorStop(1, "#b98a55");
      g.fillStyle = sand; g.fillRect(0, groundY, W, H - groundY);
      g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3 * S; g.beginPath();
      for (let x = 0; x <= W; x += 12 * S) g.lineTo(x, groundY + Math.sin(x / (30 * S) + t * 2) * 3 * S);
      g.stroke();
      if (gust) { // wind streaks
        g.strokeStyle = `rgba(255,255,255,${0.25 * Math.min(1, gust.t)})`; g.lineWidth = 1.5 * S;
        for (let i = 0; i < 14; i++) { const yy = (i * 97) % (seaY * 0.95), xx = ((t * 900 * gust.dir + i * 173) % W + W) % W; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx - gust.dir * 60 * S, yy); g.stroke(); }
      }
      // strings sag a little; slack strings sag more
      const string = (ax, ay, x, y, col, slack, w = 1.2) => {
        const mx = (ax + x) / 2, my = (ay + y) / 2 + Math.hypot(x - ax, y - ay) * (slack ? 0.1 : 0.03);
        g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx, my, x, y); g.stroke();
      };
      for (const r of rivals) { if (!r.cut) string(r.ax, r.ay, r.x, r.y, "rgba(255,255,255,.7)", false); }
      for (const r of rivals) {
        g.globalAlpha = r.cut ? Math.max(0, r.fade) : 1;
        if (r.cut) string(r.x, r.y + 60 * S, r.x, r.y, "rgba(255,255,255,.5)", true);
        kite(g, r.x, r.y, r.ang, S, r.c1, r.c2, r.cut ? Math.max(0, r.fade) : 1);
        g.globalAlpha = 1;
      }
      for (const l of lost) { string(l.x - 30 * S, l.y + 80 * S, l.x, l.y, `rgba(255,93,143,${l.fade * 0.6})`, true); kite(g, l.x, l.y, l.ang, S, "#ff5d8f", "#ffd60a", Math.max(0, l.fade)); }
      if (!dead && respawn <= 0) {
        string(anchor.x, anchor.y, k.x, k.y, "#ff5d8f", !pulling, pulling ? 1.8 : 1.4);
        const blink = inv > 0 && Math.floor(t * 10) % 2 === 0;
        kite(g, k.x, k.y, k.ang, S * 1.15, "#ff5d8f", "#ffd60a", blink ? 0.4 : 1);
        // nose pointer: where a pull will send the kite
        const nx = Math.sin(k.ang), ny = -Math.cos(k.ang), d0 = 26 * S;
        g.strokeStyle = pulling ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.55)"; g.lineWidth = 2.2 * S; g.lineCap = "round";
        g.beginPath(); g.moveTo(k.x + nx * d0, k.y + ny * d0); g.lineTo(k.x + nx * (d0 + 14 * S), k.y + ny * (d0 + 14 * S));
        g.lineTo(k.x + nx * (d0 + 8 * S) - ny * 5 * S, k.y + ny * (d0 + 8 * S) + nx * 5 * S);
        g.moveTo(k.x + nx * (d0 + 14 * S), k.y + ny * (d0 + 14 * S)); g.lineTo(k.x + nx * (d0 + 8 * S) + ny * 5 * S, k.y + ny * (d0 + 8 * S) - nx * 5 * S); g.stroke();
        g.lineCap = "butt";
      }
      for (const c of crows) crow(g, c.x, c.y, 13 * S, c.dir, Math.sin(c.fl));
      for (const r of rivals) if (r.ax > -20 * S && r.ax < W + 20 * S) flyer(g, r.ax, H * 0.93, S * 0.8, r.c1);
      flyer(g, anchor.x, H * 0.93, S, "#ff5d8f");
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && alive < 6) hint(g, W, H * 0.62, dpr, "Hold to pull: the kite darts where its nose points. Let go and it spins. Pull through rival strings to cut them.");
    },
  };
}

/* ───────────────────────── METER CHAYA ───────────────────────── */

export function meterChaya(g, api) {
  const { W, H, dpr, demo } = api;
  const S = Math.min(W / 480, H / 700);
  const counterY = H * 0.86, GH = 74 * S;
  const mouthY = counterY - 6 * S - GH;
  const minDrop = 90 * S, maxDrop = Math.max(minDrop + 80 * S, mouthY - 110 * S);
  const G = 1500 * S, RATE = 55, TOTAL = 300;
  const parts = makeParticles(), call = makeCallout();
  let drops, puddles, hand, glass, round, banked, spill, t, dead, state, stateT, keys, holding, aim, lastReport;

  const glassAt = (tt) => {
    const n = round.n, A = Math.min(W * 0.34, (55 + n * 14) * S);
    const w1 = 0.8 + n * 0.12, w2 = 2 + n * 0.2;
    return W / 2 + A * (Math.sin(w1 * tt + 1.3) * 0.72 + Math.sin(w2 * tt + 0.4) * 0.28) + glass.bump;
  };
  const mouthHalf = () => Math.max(17 * S, 27 * S - round.n * 0.9 * S);
  const lipY = () => mouthY - lerp(minDrop, maxDrop, hand.h);
  const mult = () => 1 + 4 * hand.h;
  const roundPts = () => Math.round(round.pts);
  const points = () => banked + roundPts();
  const report = () => {
    const x = `Round ${round.n} · spill ${Math.min(100, Math.round(spill))}%`, pts = points();
    if (`${pts}|${x}` !== lastReport) { lastReport = `${pts}|${x}`; api.score(pts, x); }
  };

  const newRound = (n) => { round = { n, left: TOTAL, caught: 0, spilled: 0, pts: 0, mSum: 0 }; state = "ready"; stateT = 1.3; call.show(n === 1 ? "ONE METER CHAYA!" : `ROUND ${n}`, "#ffd60a"); };
  const reset = () => {
    drops = []; puddles = [];
    hand = { x: W / 2, vx: 0, h: 0.15 };
    glass = { x: W / 2, bump: 0, bumpTo: 0, nextBump: 6 };
    banked = 0; spill = 0; t = 0; dead = false; keys = new Set(); holding = false; aim = W / 2; lastReport = "";
    newRound(1);
  };

  function autopilot() {
    // aim where the glass will be when tea poured now lands
    const fall = mouthY - lipY(), tf = (-40 * S + Math.sqrt((40 * S) ** 2 + 2 * G * fall)) / G;
    aim = glassAt(t + tf) - hand.vx * 0.85 * tf * 0.5;
    holding = Math.sin(t * 0.9) > -0.2;
  }

  reset();
  report();

  return {
    input(e) {
      if (demo || dead) return;
      if (e.type === "tap") { holding = true; aim = e.x; }
      else if (e.type === "move" && (e.pointer === "mouse" || holding)) aim = e.x;
      else if (e.type === "key") { keys.add(e.key); if (e.key === " " || e.key === "ArrowUp") holding = true; }
      else if (e.type === "release") {
        if (e.key === undefined) holding = false;
        else {
          keys.delete(e.key);
          if (e.key === " " || e.key === "ArrowUp") holding = false;
          if (["ArrowLeft", "ArrowRight", "a", "d"].includes(e.key)) aim = hand.x; // stop where the key was let go
        }
      }
    },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      if (demo) autopilot();
      // the pouring hand: follows the aim with a top speed, rises while held
      const kx = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
      if (kx) aim = clamp(hand.x + kx * 140 * S, 40 * S, W - 40 * S);
      const prev = hand.x, maxStep = (kx ? 560 : 1300) * S * dt;
      hand.x += clamp(clamp(aim, 30 * S, W - 30 * S) - hand.x, -maxStep, maxStep);
      hand.vx = lerp(hand.vx, (hand.x - prev) / Math.max(dt, 1e-3), Math.min(1, dt * 20));
      hand.h = clamp(hand.h + (holding && !dead ? 0.75 : -1.1) * dt, 0, 1);
      // the customer's glass sways, and later rounds add sudden bumps
      glass.nextBump -= dt;
      if (round.n >= 3 && glass.nextBump <= 0 && state === "pour") { glass.bumpTo = rnd(-70, 70) * S; glass.nextBump = rnd(2.5, 5); call.show("BUMP!", "#ff9f1c"); }
      glass.bump = lerp(glass.bump, glass.bumpTo, Math.min(1, dt * 7));
      glass.bumpTo = lerp(glass.bumpTo, 0, Math.min(1, dt * 0.6));
      glass.x = clamp(glassAt(t), 40 * S, W - 40 * S);
      if (!dead) {
        stateT -= dt;
        if (state === "ready" && stateT <= 0) state = "pour";
        if (state === "pour") {
          let n = Math.min(round.left, Math.floor(RATE * dt + Math.random()));
          const lx = hand.x + 4 * S, ly = lipY() + 12 * S; // the tilted tumbler's lower lip
          while (n-- > 0) { round.left--; drops.push({ x: lx + rnd(-1.5, 1.5) * S, y: ly, vx: hand.vx * 0.85 + rnd(-6, 6) * S, vy: 40 * S, m: mult(), born: t }); }
          if (round.left <= 0 && drops.length === 0) {
            state = "served"; stateT = 1.4;
            const perfect = round.spilled === 0;
            const gain = roundPts() + (perfect ? 50 * round.n : 0);
            banked += gain; round.pts = 0;
            if (perfect) spill = Math.max(0, spill - 15);
            call.show(perfect ? `PERFECT POUR +${gain}` : `SERVED +${gain}`, perfect ? "#7cf5c8" : "#ffd60a");
            api.sfx?.(perfect ? "fanfare" : "level");
            parts.confetti(glass.x, mouthY, 60 * S, 24);
          }
        }
        if (state === "served" && stateT <= 0) newRound(round.n + 1);
      }
      // tea in flight: caught if it falls through the glass mouth, spilled if it reaches the counter
      const mh = mouthHalf();
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i], py = d.y;
        d.vy += G * dt; d.x += d.vx * dt; d.y += d.vy * dt;
        if (py < mouthY && d.y >= mouthY && Math.abs(d.x - glass.x) < mh) {
          drops.splice(i, 1);
          round.caught++; round.pts += d.m; round.mSum += d.m;
          if (Math.random() < 0.08) parts.burst(d.x, mouthY, "#f3e2c4", 2, 1.2 * S, 0.02);
          continue;
        }
        if (d.y >= counterY) {
          drops.splice(i, 1);
          round.spilled++;
          if (!demo) spill += 1;
          const p = puddles.find((q) => Math.abs(q.x - d.x) < q.r);
          if (p) p.r = Math.min(70 * S, p.r + 0.4 * S); else puddles.push({ x: d.x, r: 6 * S });
          if (Math.random() < 0.3) parts.burst(d.x, counterY, "#b0703a", 2, 1.6 * S);
          if (Math.random() < 0.15) api.sfx?.("miss");
        }
      }
      if (puddles.length > 14) puddles.shift();
      if (!dead && spill >= 100) { dead = true; call.show("TOO MUCH SPILL!", "#ff5d8f"); api.sfx?.("crash"); api.over(points()); }
      if (demo && spill >= 100) spill = 0;
      if (!dead) report();
    },
    draw() {
      // chaya kada: plank wall, tube light, shelf of jars
      const wall = g.createLinearGradient(0, 0, 0, counterY);
      wall.addColorStop(0, "#3e2716"); wall.addColorStop(1, "#5a3a24");
      g.fillStyle = wall; g.fillRect(0, 0, W, counterY);
      g.strokeStyle = "rgba(0,0,0,.22)"; g.lineWidth = 2 * S;
      for (let x = 0; x < W; x += 46 * S) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, counterY); g.stroke(); }
      const tl = g.createRadialGradient(W / 2, 20 * S, 0, W / 2, 20 * S, W * 0.6);
      tl.addColorStop(0, "rgba(220,255,240,.22)"); tl.addColorStop(1, "rgba(220,255,240,0)");
      g.fillStyle = tl; g.fillRect(0, 0, W, counterY);
      g.fillStyle = "#eafff6"; g.fillRect(W / 2 - 80 * S, 14 * S, 160 * S, 6 * S);
      const shelfY = H * 0.34;
      g.fillStyle = "#2c1a0d"; g.fillRect(0, shelfY, W, 8 * S);
      const jarCols = ["#ff9f1c", "#e63946", "#ffd60a", "#2dc653", "#c77dff"];
      for (let i = 0, x = 26 * S; x < W - 20 * S; i++, x += 64 * S) {
        g.fillStyle = "rgba(255,255,255,.16)"; g.beginPath(); g.roundRect(x, shelfY - 46 * S, 34 * S, 46 * S, 6 * S); g.fill();
        g.fillStyle = jarCols[i % jarCols.length]; g.globalAlpha = 0.75;
        for (let j = 0; j < 6; j++) { g.beginPath(); g.arc(x + 8 * S + (j % 3) * 9 * S, shelfY - 8 * S - Math.floor(j / 3) * 9 * S, 4 * S, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
        g.fillStyle = "#c0c6cc"; g.fillRect(x - 2 * S, shelfY - 50 * S, 38 * S, 6 * S);
      }
      // brass tea urn on the counter
      const ux = Math.max(46 * S, W * 0.1);
      g.fillStyle = "#c9932e"; g.beginPath(); g.roundRect(ux - 28 * S, counterY - 96 * S, 56 * S, 96 * S, 14 * S); g.fill();
      g.fillStyle = "#e9b949"; g.fillRect(ux - 22 * S, counterY - 90 * S, 8 * S, 80 * S);
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3 * S;
      for (let i = 0; i < 2; i++) { const sx = ux - 6 * S + i * 12 * S; g.beginPath(); g.moveTo(sx, counterY - 100 * S); g.quadraticCurveTo(sx + Math.sin(t * 2 + i) * 10 * S, counterY - 125 * S, sx, counterY - 150 * S); g.stroke(); }
      // counter
      g.fillStyle = "#7a4a2a"; g.fillRect(0, counterY, W, H - counterY);
      g.fillStyle = "#9a6238"; g.fillRect(0, counterY, W, 8 * S);
      for (const p of puddles) { g.fillStyle = "rgba(150,85,35,.55)"; g.beginPath(); g.ellipse(p.x, counterY + 4 * S, p.r, p.r * 0.18, 0, 0, TAU); g.fill(); }
      // spill gauge painted on the counter front
      const bw = Math.min(W * 0.5, 260 * S), bx = W / 2 - bw / 2, by = counterY + (H - counterY) * 0.5;
      g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(bx, by, bw, 12 * S, 6 * S); g.fill();
      g.fillStyle = spill > 70 ? "#ff5d8f" : spill > 40 ? "#ff9f1c" : "#7cf5c8";
      g.beginPath(); g.roundRect(bx, by, Math.max(1, (bw * Math.min(100, spill)) / 100), 12 * S, 6 * S); g.fill();
      g.fillStyle = "#ffffff"; g.font = `700 ${11 * S}px 'Inter', sans-serif`; g.textAlign = "center"; g.fillText("SPILL", W / 2, by - 5 * S); g.textAlign = "left";
      // height ruler: higher pours score more
      const rx = W - 26 * S, rTop = mouthY - maxDrop, rBot = mouthY - minDrop;
      g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(rx - 3 * S, rTop, 6 * S, rBot - rTop);
      g.font = `800 ${11 * S}px 'Barlow Condensed', sans-serif`; g.textAlign = "right";
      for (let m = 1; m <= 5; m++) { const yy = lerp(rBot, rTop, (m - 1) / 4); g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(rx - 7 * S, yy - 1 * S, 14 * S, 2 * S); g.fillText(`${m}×`, rx - 10 * S, yy + 4 * S); }
      g.textAlign = "left";
      g.fillStyle = "#ffd60a"; g.beginPath(); g.moveTo(rx + 5 * S, lipY()); g.lineTo(rx + 14 * S, lipY() - 6 * S); g.lineTo(rx + 14 * S, lipY() + 6 * S); g.closePath(); g.fill();
      // customer's glass, held from below
      const gx = glass.x, mh = mouthHalf(), bh = mh * 0.8;
      g.strokeStyle = "#c68642"; g.lineWidth = 16 * S; g.lineCap = "round";
      g.beginPath(); g.moveTo(gx - 70 * S, H + 20 * S); g.quadraticCurveTo(gx - 60 * S, counterY - 10 * S, gx - mh - 2 * S, mouthY + GH * 0.55); g.stroke();
      g.strokeStyle = "#f5f5f5"; g.lineWidth = 22 * S; g.beginPath(); g.moveTo(gx - 74 * S, H + 30 * S); g.lineTo(gx - 70 * S, H - 10 * S); g.stroke(); // shirt cuff
      g.lineCap = "butt";
      const fill = round.caught / TOTAL, level = fill * GH * 0.86;
      const tea = g.createLinearGradient(0, mouthY + GH - level, 0, mouthY + GH);
      tea.addColorStop(0, "#c98d55"); tea.addColorStop(1, "#8a5226");
      g.save(); g.beginPath(); g.moveTo(gx - mh, mouthY); g.lineTo(gx + mh, mouthY); g.lineTo(gx + bh, mouthY + GH); g.lineTo(gx - bh, mouthY + GH); g.closePath(); g.clip();
      g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(gx - mh, mouthY, mh * 2, GH);
      g.fillStyle = tea; g.fillRect(gx - mh, mouthY + GH - level, mh * 2, level);
      if (round.caught) { const froth = clamp(round.mSum / round.caught, 1, 5) * 2.6 * S; g.fillStyle = "#f3e2c4"; g.fillRect(gx - mh, mouthY + GH - level - froth, mh * 2, froth); }
      g.restore();
      g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2 * S;
      g.beginPath(); g.moveTo(gx - mh, mouthY); g.lineTo(gx - bh, mouthY + GH); g.lineTo(gx + bh, mouthY + GH); g.lineTo(gx + mh, mouthY); g.stroke();
      g.fillStyle = "#c68642"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(gx - mh + 2 * S, mouthY + GH * (0.4 + i * 0.16), 4.5 * S, 0, TAU); g.fill(); }
      // the stream: drops joined in pour order, broken where it splits apart
      g.lineCap = "round"; g.lineJoin = "round";
      for (const [col, w] of [["#9a5a26", 5], ["#e0a868", 1.6]]) {
        g.strokeStyle = col; g.lineWidth = w * S; g.beginPath();
        let prev = null;
        for (const d of drops) {
          if (prev && Math.hypot(d.x - prev.x, d.y - prev.y) < 28 * S) g.lineTo(d.x, d.y); else g.moveTo(d.x, d.y);
          prev = d;
        }
        g.stroke();
      }
      g.lineCap = "butt"; g.lineJoin = "miter";
      // pouring hand + steel tumbler (tilted while tea flows)
      const ly = lipY(), pouring = state === "pour" && round.left > 0;
      g.save(); g.translate(hand.x, ly); g.rotate(pouring ? -1.9 : -0.4);
      const steel = g.createLinearGradient(-12 * S, 0, 12 * S, 0);
      steel.addColorStop(0, "#8d969e"); steel.addColorStop(0.5, "#eef2f5"); steel.addColorStop(1, "#7a838b");
      g.fillStyle = steel; g.beginPath(); g.moveTo(-14 * S, 0); g.lineTo(14 * S, 0); g.lineTo(11 * S, 44 * S); g.lineTo(-11 * S, 44 * S); g.closePath(); g.fill();
      g.strokeStyle = "#5d666e"; g.lineWidth = 2 * S; g.beginPath(); g.ellipse(0, 0, 14 * S, 3 * S, 0, 0, TAU); g.stroke();
      g.restore();
      g.strokeStyle = "#c68642"; g.lineWidth = 16 * S; g.lineCap = "round";
      g.beginPath(); g.moveTo(hand.x + 100 * S, -30 * S); g.quadraticCurveTo(hand.x + 80 * S, ly - 60 * S, hand.x + 36 * S, ly - 10 * S); g.stroke();
      g.lineCap = "butt";
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && round.n === 1 && t < 7) hint(g, W, H * 0.22, dpr, "Move to keep the tea in the glass. Hold to pour from higher: more points, but it lands later.");
    },
  };
}
