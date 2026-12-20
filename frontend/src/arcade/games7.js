/**
 * POORAM PANIC — a firework bullet-dodger over Thrissur Pooram night. Steer a little muthukuda (temple parasol) through
 * rings, spirals and fans of sparks; only its glowing core can be hit, and brushing past sparks ("grazing") scores.
 *
 * KADALASS THONI — a paper boat drifting down a flooded monsoon lane. You never touch the boat: tap the water to make
 * ripples that push it away from rocks, slippers, stone steps and drains.
 *
 * Everything is drawn on canvas. api.demo = true runs a self-playing attract mode (used for the arcade menu covers).
 */
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit.js";

const TAU = Math.PI * 2;
const pick = (a) => a[(Math.random() * a.length) | 0];

/* ───────────────────────── POORAM PANIC ───────────────────────── */
const SPARK_COLS = ["#ffd60a", "#ff5d8f", "#7cf5c8", "#5ec8ff", "#ff9f1c", "#c77dff"];
const KUDA_COLS = ["#e63946", "#ffd60a", "#2dc653", "#5ec8ff", "#ff5d8f", "#ff9f1c"];

/** Muthukuda: a tiered festival parasol with tassels. The hitbox is the bright dot at (x, y). */
function parasol(g, x, y, s, t, alpha) {
  g.save(); g.translate(x, y); g.globalAlpha = alpha;
  const gl = g.createRadialGradient(0, 0, 0, 0, 0, 34 * s);
  gl.addColorStop(0, "rgba(255,214,10,.32)"); gl.addColorStop(1, "rgba(255,214,10,0)");
  g.fillStyle = gl; g.fillRect(-34 * s, -34 * s, 68 * s, 68 * s);
  g.strokeStyle = "#8a5a1c"; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(0, -2 * s); g.lineTo(0, 22 * s); g.stroke(); // pole
  const dome = g.createLinearGradient(0, -22 * s, 0, 0);
  dome.addColorStop(0, "#ffe169"); dome.addColorStop(1, "#d62839");
  g.fillStyle = dome; g.beginPath(); g.ellipse(0, 0, 19 * s, 17 * s, 0, Math.PI, TAU); g.closePath(); g.fill();
  g.strokeStyle = "rgba(255,240,180,.85)"; g.lineWidth = 1.6 * s;
  for (const k of [0.45, 0.75]) { g.beginPath(); g.ellipse(0, 0, 19 * s * k, 17 * s * k, 0, Math.PI, TAU); g.stroke(); }
  g.fillStyle = "#ffd60a"; g.beginPath(); g.arc(0, -18 * s, 2.6 * s, 0, TAU); g.fill(); // finial
  for (let i = -4; i <= 4; i++) { // swinging tassels along the rim
    const tx = i * 4.4 * s, sw = Math.sin(t * 6 + i) * 1.4 * s;
    g.strokeStyle = "#ffd60a"; g.lineWidth = 1 * s; g.beginPath(); g.moveTo(tx, 0); g.lineTo(tx + sw, 6 * s); g.stroke();
    g.fillStyle = i % 2 ? "#ff5d8f" : "#ffffff"; g.beginPath(); g.arc(tx + sw, 7 * s, 1.3 * s, 0, TAU); g.fill();
  }
  g.restore(); g.globalAlpha = 1;
}

/** Caparisoned elephant (silhouette) carrying a parasol whose colour changes, like the kudamattam exchange. */
function elephant(g, x, y, s, dir, kuda) {
  g.save(); g.translate(x, y); g.scale(dir, 1);
  g.fillStyle = "#120b22";
  g.beginPath(); g.ellipse(0, -26 * s, 30 * s, 20 * s, 0, 0, TAU); g.fill(); // body
  g.beginPath(); g.arc(28 * s, -34 * s, 14 * s, 0, TAU); g.fill(); // head
  g.lineWidth = 7 * s; g.strokeStyle = "#120b22"; g.lineCap = "round";
  g.beginPath(); g.moveTo(38 * s, -28 * s); g.quadraticCurveTo(46 * s, -6 * s, 40 * s, 2 * s); g.stroke(); // trunk
  for (const lx of [-20, -6, 10, 22]) g.fillRect(lx * s - 4 * s, -14 * s, 8 * s, 16 * s); // legs
  g.fillStyle = "#d4a017"; g.beginPath(); g.moveTo(22 * s, -44 * s); g.lineTo(36 * s, -42 * s); g.lineTo(30 * s, -18 * s); g.closePath(); g.fill(); // nettipattam
  g.strokeStyle = "#8a5a1c"; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(0, -44 * s); g.lineTo(0, -74 * s); g.stroke();
  g.fillStyle = kuda; g.beginPath(); g.ellipse(0, -74 * s, 14 * s, 12 * s, 0, Math.PI, TAU); g.closePath(); g.fill();
  g.lineCap = "butt";
  g.restore();
}

export function pooramPanic(g, api) {
  const { W, H, dpr, demo } = api;
  const S = Math.min(W / 420, H / 640);
  const HIT = 3.4 * S, GRAZE = 24 * S, SR = 4.2 * S; // player hitbox, graze ring, spark radius
  const SPEED = 340 * S;
  const groundY = H * 0.9;
  const parts = makeParticles(), call = makeCallout();
  const stars = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H * 0.75), r: rnd(0.4, 1.4) * S, tw: rnd(0, 6) }));
  const p = { x: W / 2, y: H * 0.76 };
  const keys = new Set();
  let sparks = [], shells = [], emitters = [], smoke = [];
  let t = 0, alive = 0, nextShell = 1.3, nextFinale = 45, finale = 0, finT = 0, lives = 3, inv = 0, dead = false;
  let grazePts = 0, combo = 0, comboT = 0, mult = 1, flash = 0, drag = null, mouse = null, lastReport = "";

  const lvl = () => alive / 20;
  const spd = () => Math.min(1.9, 1 + alive / 160);
  const points = () => Math.floor(alive * 10) + grazePts;
  const report = () => {
    const x = `${lives} ${lives === 1 ? "life" : "lives"} · graze ×${mult}`, pts = points();
    if (`${pts}|${x}` !== lastReport) { lastReport = `${pts}|${x}`; api.score(pts, x); }
  };

  const add = (x, y, a, v, col, o = {}) => sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: o.ay || 0, col, life: o.life || 7, split: o.split || 0, big: !!o.big, gz: false });
  const launch = (type, x = rnd(W * 0.1, W * 0.9)) => shells.push({ x, y: H + 10 * S, ty: rnd(H * 0.12, H * 0.48), vy: -rnd(560, 680) * S, type, col: pick(SPARK_COLS) });
  const pickType = () => {
    const L = lvl(), pool = ["ring", "aimed"];
    if (L >= 0.8) pool.push("double", "rain");
    if (L >= 1.8) pool.push("spiral");
    if (L >= 2.8) pool.push("crossette");
    return pick(pool);
  };

  function burst(sh) {
    const { x, y, col } = sh, v = 150 * S * spd(), L = lvl();
    smoke.push({ x, y, r: 50 * S, a: 0.4 });
    if (smoke.length > 10) smoke.shift();
    parts.burst(x, y, col, 12, 3 * S, 0.02);
    api.sfx?.("boom");
    if (sh.type === "ring") { const n = Math.min(34, 14 + Math.floor(L * 3)), o = rnd(0, TAU); for (let i = 0; i < n; i++) add(x, y, o + (i / n) * TAU, v, col); }
    else if (sh.type === "double") { const n = Math.min(26, 12 + Math.floor(L * 2)), o = rnd(0, TAU); for (let i = 0; i < n; i++) { add(x, y, o + (i / n) * TAU, v * 1.1, col); add(x, y, o + ((i + 0.5) / n) * TAU, v * 0.62, "#ffffff"); } }
    else if (sh.type === "aimed") { const n = 5 + Math.min(6, Math.floor(L)), base = Math.atan2(p.y - y, p.x - x), gap = 0.13 + L * 0.01; for (let i = 0; i < n; i++) add(x, y, base + (i - (n - 1) / 2) * gap, v * 1.35, col); }
    else if (sh.type === "rain") { const n = 16 + Math.min(16, Math.floor(L * 3)); for (let i = 0; i < n; i++) add(x, y, -Math.PI / 2 + rnd(-1.3, 1.3), rnd(0.5, 1.2) * v, col, { ay: 170 * S, life: 9 }); }
    else if (sh.type === "spiral") emitters.push({ x, y, t: 0, dur: 1.4, acc: 0, a: rnd(0, TAU), arms: L > 4 ? 3 : 2, dir: Math.random() < 0.5 ? -1 : 1, col, v: v * 0.95 });
    else { const n = 5 + Math.min(3, Math.floor(L / 2)), o = rnd(0, TAU); for (let i = 0; i < n; i++) add(x, y, o + (i / n) * TAU, v * 0.8, col, { split: 0.75, big: true }); }
  }

  const hurt = () => {
    lives--; inv = 2; combo = 0; mult = 1; flash = 0.35;
    api.sfx?.(lives > 0 ? "hurt" : "crash");
    parts.burst(p.x, p.y, "#ff5d8f", 30, 5 * S);
    // the hit's shockwave clears nearby sparks, so one mistake is never followed by an unavoidable second
    sparks = sparks.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) > 140 * S);
    if (lives <= 0) { dead = true; call.show("PARASOL DOWN!", "#ff5d8f"); api.over(points()); }
    else call.show(lives === 1 ? "LAST PARASOL!" : "OUCH!", "#ff5d8f");
  };
  const graze = (s) => {
    combo++; comboT = 1.6;
    const m = Math.min(5, 1 + Math.floor(combo / 15));
    grazePts += 2 * m;
    if (m > mult) { call.show(`GRAZE ×${m}`, "#7cf5c8"); api.sfx?.("level"); } else api.sfx?.("graze");
    mult = m;
    parts.burst(s.x, s.y, "#ffffff", 3, 1.5 * S, 0);
  };

  const autopilot = (dt) => {
    let fx = (W / 2 - p.x) / W, fy = (H * 0.7 - p.y) / H;
    for (const s of sparks) {
      const dx = p.x - s.x, dy = p.y - s.y, d2 = dx * dx + dy * dy;
      if (d2 < (110 * S) ** 2) { const w = (60 * S) / Math.max(d2, 1); fx += dx * w; fy += dy * w; }
    }
    const m = Math.hypot(fx, fy) || 1, sp = Math.min(1, m * 4) * 300 * S * dt;
    p.x += (fx / m) * sp; p.y += (fy / m) * sp;
  };

  report();
  return {
    input(e) {
      if (dead || demo) return;
      if (e.type === "key") { keys.add(e.key); mouse = null; }
      else if (e.type === "release" && e.key !== undefined) keys.delete(e.key);
      else if (e.pointer === "mouse") { if (e.type === "move" || e.type === "tap") mouse = { x: e.x, y: e.y }; }
      else if (e.type === "tap") drag = { id: e.id, x: e.x, y: e.y }; // touch: relative drag, so the finger never hides the parasol
      else if (e.type === "move" && drag && e.id === drag.id) { p.x += (e.x - drag.x) * 1.2; p.y += (e.y - drag.y) * 1.2; drag.x = e.x; drag.y = e.y; }
      else if (e.type === "release" && drag && e.id === drag.id) drag = null;
    },
    step(dt) {
      t += dt; flash = Math.max(0, flash - dt);
      parts.step(dt); call.step(dt);
      if (!dead) {
        alive += dt; inv = Math.max(0, inv - dt);
        if (demo) autopilot(dt);
        else {
          const kx = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
          const ky = (keys.has("ArrowDown") || keys.has("s") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("w") ? 1 : 0);
          if (kx || ky) { const k = ((keys.has("Shift") || keys.has(" ")) ? 0.45 : 1) * SPEED * dt / Math.hypot(kx, ky); p.x += kx * k; p.y += ky * k; }
          if (mouse) { // follow the mouse, but no faster than a quick dodge (so it can't teleport through a wall of sparks)
            const dx = mouse.x - p.x, dy = mouse.y - p.y, d = Math.hypot(dx, dy), m = 1300 * S * dt;
            if (d > m) { p.x += (dx / d) * m; p.y += (dy / d) * m; } else { p.x = mouse.x; p.y = mouse.y; }
          }
        }
        p.x = clamp(p.x, 12 * S, W - 12 * S); p.y = clamp(p.y, 24 * S, H - 14 * S);
        comboT -= dt; if (comboT <= 0 && combo) { combo = 0; mult = 1; }
        // launches: steady shells, plus a grand-finale barrage every 45 s
        if (finale > 0) {
          finale -= dt; finT -= dt;
          if (finT <= 0) { finT = 0.34; launch(pick(["ring", "ring", "double", "spiral"])); }
          if (finale <= 0 && !demo) { grazePts += 200; call.show("FINALE SURVIVED +200", "#ffd60a"); api.sfx?.("fanfare"); }
        } else {
          nextShell -= dt;
          if (nextShell <= 0) { launch(pickType()); nextShell = Math.max(0.55, 1.6 - lvl() * 0.17) * rnd(0.8, 1.2); }
          if (alive >= nextFinale) { finale = 3.2; finT = 0; nextFinale += 45; call.show("VEDIKETTU!", "#ffd60a"); api.sfx?.("fanfare"); }
        }
      }
      for (let i = shells.length - 1; i >= 0; i--) {
        const sh = shells[i];
        sh.y += sh.vy * dt; sh.vy += 240 * S * dt;
        if (sh.y <= sh.ty || sh.vy > -80 * S) { burst(sh); shells.splice(i, 1); }
      }
      for (let i = emitters.length - 1; i >= 0; i--) {
        const e = emitters[i];
        e.t += dt; e.acc += dt;
        while (e.acc >= 0.05) { e.acc -= 0.05; for (let k = 0; k < e.arms; k++) add(e.x, e.y, e.a + (k / e.arms) * TAU, e.v, e.col); e.a += e.dir * 0.32; }
        if (e.t > e.dur) emitters.splice(i, 1);
      }
      for (const m of smoke) { m.r += 12 * S * dt; m.a -= dt * 0.05; }
      smoke = smoke.filter((m) => m.a > 0);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.vy += s.ay * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        let gone = s.life <= 0 || s.x < -30 * S || s.x > W + 30 * S || s.y > H + 30 * S || (s.y < -60 * S && s.vy < 0);
        if (!gone && s.split > 0) {
          s.split -= dt;
          if (s.split <= 0) { // crossette: each big star cracks into four
            const a0 = Math.atan2(s.vy, s.vx) + Math.PI / 4, v = Math.hypot(s.vx, s.vy) * 1.15;
            for (let k = 0; k < 4; k++) add(s.x, s.y, a0 + (k * Math.PI) / 2, v, s.col);
            parts.burst(s.x, s.y, s.col, 6, 2 * S, 0);
            gone = true;
          }
        }
        if (gone) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; }
        if (dead || demo) continue;
        const dx = s.x - p.x, dy = s.y - p.y, d2 = dx * dx + dy * dy, r = (s.big ? SR * 1.6 : SR) + HIT;
        if (d2 < r * r) { if (inv <= 0) { hurt(); break; } }
        else if (!s.gz && d2 < GRAZE * GRAZE) { s.gz = true; graze(s); }
      }
      if (sparks.length > 900) sparks.splice(0, sparks.length - 900);
      if (!dead) report();
    },
    draw() {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#070a1f"); sky.addColorStop(0.55, "#1b1240"); sky.addColorStop(1, "#43173f");
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.fillStyle = "#ffffff";
      for (const s of stars) { g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + s.tw); g.fillRect(s.x, s.y, s.r * 2, s.r * 2); }
      g.globalAlpha = 1;
      for (const m of smoke) {
        const gr = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
        gr.addColorStop(0, `rgba(210,190,230,${m.a * 0.3})`); gr.addColorStop(1, "rgba(210,190,230,0)");
        g.fillStyle = gr; g.fillRect(m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
      }
      // Vadakkunnathan-style temple roofs, crowd glow and the elephant line-up
      const glowG = g.createLinearGradient(0, groundY - 120 * S, 0, groundY);
      glowG.addColorStop(0, "rgba(255,140,60,0)"); glowG.addColorStop(1, "rgba(255,140,60,.22)");
      g.fillStyle = glowG; g.fillRect(0, groundY - 120 * S, W, 120 * S);
      const cx = W / 2;
      g.fillStyle = "#0d0819";
      const tier = (w, y, h) => { g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx - w * 0.3, y - h); g.lineTo(cx + w * 0.3, y - h); g.lineTo(cx + w / 2, y); g.closePath(); g.fill(); };
      g.fillRect(cx - 110 * S, groundY - 40 * S, 220 * S, 40 * S);
      tier(290 * S, groundY - 36 * S, 32 * S); tier(210 * S, groundY - 66 * S, 28 * S); tier(130 * S, groundY - 92 * S, 24 * S);
      g.fillStyle = "#d4a017"; g.beginPath(); g.arc(cx, groundY - 122 * S, 5 * S, 0, TAU); g.fill();
      g.fillRect(cx - 1.2 * S, groundY - 132 * S, 2.4 * S, 10 * S);
      for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(255,190,90,${0.55 + 0.45 * Math.sin(t * 3 + i)})`; g.beginPath(); g.arc(cx - 99 * S + i * 18 * S, groundY - 20 * S, 2 * S, 0, TAU); g.fill(); }
      const swap = Math.floor(t / 4);
      for (let k = 0; k < 4; k++) for (const side of [-1, 1]) {
        const ex = cx + side * (180 + k * 86) * S;
        if (ex < -60 * S || ex > W + 60 * S) continue;
        elephant(g, ex, groundY + 2 * S, S * 0.9, side, KUDA_COLS[(k * 2 + (side > 0 ? 1 : 0) + swap) % KUDA_COLS.length]);
      }
      g.fillStyle = "#0d0819"; g.fillRect(0, groundY, W, H - groundY);
      // rockets and sparks glow additively, like light
      g.globalCompositeOperation = "lighter";
      for (const sh of shells) {
        const tr = g.createLinearGradient(0, sh.y, 0, sh.y + 40 * S);
        tr.addColorStop(0, "rgba(255,220,160,.9)"); tr.addColorStop(1, "rgba(255,220,160,0)");
        g.strokeStyle = tr; g.lineWidth = 2.4 * S; g.beginPath(); g.moveTo(sh.x, sh.y); g.lineTo(sh.x, sh.y + 40 * S); g.stroke();
        g.fillStyle = "#fff6d5"; g.beginPath(); g.arc(sh.x, sh.y, 2.6 * S, 0, TAU); g.fill();
      }
      for (const s of sparks) {
        const r = s.big ? SR * 1.6 : SR, fade = Math.min(1, s.life * 1.5);
        g.globalAlpha = 0.3 * fade; g.fillStyle = s.col; g.beginPath(); g.arc(s.x, s.y, r * 2.3, 0, TAU); g.fill();
        g.globalAlpha = fade; g.beginPath(); g.arc(s.x, s.y, r, 0, TAU); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(s.x, s.y, r * 0.45, 0, TAU); g.fill();
      }
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      parts.draw(g, dpr);
      if (!dead) {
        const blink = inv > 0 && Math.floor(t * 12) % 2 === 0;
        parasol(g, p.x, p.y, S, t, blink ? 0.35 : 1);
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(p.x, p.y, HIT, 0, TAU); g.fill(); // the only part that can be hit
        g.strokeStyle = "#ff5d8f"; g.lineWidth = 1.5 * S; g.beginPath(); g.arc(p.x, p.y, HIT + 1.5 * S, 0, TAU); g.stroke();
        if (comboT > 0) { g.strokeStyle = `rgba(124,245,200,${0.25 * comboT})`; g.lineWidth = 1.2 * S; g.beginPath(); g.arc(p.x, p.y, GRAZE, 0, TAU); g.stroke(); }
      }
      if (flash > 0) { g.fillStyle = `rgba(255,93,143,${flash * 0.5})`; g.fillRect(0, 0, W, H); }
      call.draw(g, W, H, dpr);
      if (!demo && alive < 5) hint(g, W, H * 0.6, dpr, "Drag to steer the parasol · only its glowing dot can be hit · brush past sparks to score");
    },
  };
}

/* ───────────────────────── KADALASS THONI ───────────────────────── */

function paperBoat(g, x, y, ang, s, soggy) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(3 * s, 5 * s, 12 * s, 20 * s, 0, 0, TAU); g.fill();
  const paper = ["#f6f3ea", "#e9e3d2", "#d8cfb6", "#c6b996"][soggy];
  g.fillStyle = paper;
  g.beginPath(); g.moveTo(0, -22 * s); g.lineTo(11 * s, -8 * s); g.lineTo(11 * s, 10 * s); g.lineTo(0, 22 * s); g.lineTo(-11 * s, 10 * s); g.lineTo(-11 * s, -8 * s); g.closePath(); g.fill();
  g.fillStyle = "rgba(0,0,0,.12)"; // the tall middle fold, shaded on one side
  g.beginPath(); g.moveTo(0, -22 * s); g.lineTo(0, 22 * s); g.lineTo(-11 * s, 10 * s); g.lineTo(-11 * s, -8 * s); g.closePath(); g.fill();
  g.strokeStyle = "rgba(60,60,60,.35)"; g.lineWidth = 0.8 * s; // newsprint lines
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(2.5 * s, i * 4.2 * s); g.lineTo(8.5 * s, i * 4.2 * s); g.moveTo(-8.5 * s, i * 4.2 * s + 2 * s); g.lineTo(-2.5 * s, i * 4.2 * s + 2 * s); g.stroke(); }
  g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.4 * s; g.beginPath(); g.moveTo(0, -22 * s); g.lineTo(0, 22 * s); g.stroke(); // ridge
  if (soggy) { g.fillStyle = `rgba(90,110,120,${0.12 * soggy})`; g.beginPath(); g.ellipse(-3 * s, 8 * s, 7 * s, 9 * s, 0.3, 0, TAU); g.fill(); }
  g.restore();
}

export function kadalassThoni(g, api) {
  const { W, H, dpr, demo } = api;
  const S = Math.min(W / 420, H / 680);
  const cw = Math.min(W - 24 * S, 520 * S), x0 = (W - cw) / 2, x1 = x0 + cw, WT = 12 * S;
  const BR = 13 * S; // boat collision radius
  const homeY = H * 0.68;
  const parts = makeParticles(), call = makeCallout();
  const rain = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), l: rnd(10, 22) * S, v: rnd(700, 1000) * S }));
  const streaks = Array.from({ length: 26 }, () => ({ x: rnd(x0, x1), y: rnd(0, H), l: rnd(30, 70) * S }));
  const leaves = Array.from({ length: 8 }, (_, i) => ({ side: i % 2, y: (i / 8) * H * 1.3, s: rnd(0.8, 1.2) }));
  let boat, ripples, obs, flowers, t, dist, flow, soggy, dead, nextSpawn, cool, rainT, flowerN, aiT, lastDry, flash, lastReport;

  const meters = () => Math.floor(dist / (30 * S));
  const points = () => meters() + flowerN * 5;
  const report = () => {
    const x = `${flowerN} flowers · hull ${3 - soggy}/3`, pts = points();
    if (`${pts}|${x}` !== lastReport) { lastReport = `${pts}|${x}`; api.score(pts, x); }
  };

  const reset = () => {
    boat = { x: W / 2, y: homeY, vx: 0, vy: 0, ang: 0, va: 0 };
    ripples = []; obs = []; flowers = [];
    t = 0; dist = 0; flow = 70 * S; soggy = 0; dead = false; nextSpawn = 120 * S; cool = 0; rainT = 0; flowerN = 0; aiT = 0; lastDry = 0; flash = 0; lastReport = "";
  };

  const ripple = (x, y, str, max, sp) => ripples.push({ x, y, r: 0, str, max, sp, pushed: false });
  const tapWater = (x, y) => {
    if (cool > 0 || dead) return;
    cool = 0.16;
    ripple(clamp(x, x0, x1), y, 1, 230 * S, 300 * S);
    api.sfx?.("tap");
  };

  function spawnRow() {
    const d = Math.min(1, dist / (7000 * S));
    const y = -70 * S, r = Math.random();
    const freeX = () => rnd(x0 + 30 * S, x1 - 30 * S);
    if (r < 0.26) obs.push({ kind: "rock", x: freeX(), y, r: rnd(16, 30) * S, rot: rnd(0, TAU) });
    else if (r < 0.4) obs.push({ kind: "chappal", x: freeX(), y, r: 15 * S, vx: rnd(-40, 40) * S, rot: rnd(-0.6, 0.6) });
    else if (r < 0.56) { const left = Math.random() < 0.5, w = cw * rnd(0.26, 0.42 + d * 0.08); obs.push({ kind: "steps", left, x: left ? x0 : x1 - w, y, w, h: 36 * S }); }
    else if (r < 0.68 && dist > 900 * S) obs.push({ kind: "pool", x: rnd(x0 + cw * 0.25, x1 - cw * 0.25), y, R: (95 + d * 30) * S, core: 15 * S, rot: 0 });
    else if (r < 0.8) { const left = Math.random() < 0.5; obs.push({ kind: "frog", x: left ? x0 + 22 * S : x1 - 22 * S, y, left, jumped: false, jt: 0 }); }
    else { obs.push({ kind: "rock", x: rnd(x0 + 30 * S, W / 2), y, r: rnd(14, 22) * S, rot: rnd(0, TAU) }); obs.push({ kind: "rock", x: rnd(W / 2, x1 - 30 * S), y: y - 60 * S, r: rnd(14, 22) * S, rot: rnd(0, TAU) }); }
    if (Math.random() < 0.6) flowers.push({ x: freeX(), y: y - rnd(60, 110) * S, kind: Math.random() < 0.5 ? "jasmine" : "marigold", rot: rnd(0, TAU) });
    nextSpawn = rnd(150, 230) * S * (1.15 - d * 0.4);
  }

  const damage = (why) => {
    if (demo || dead) return;
    soggy++; flash = 0.3;
    parts.burst(boat.x, boat.y, "#cfe8ff", 14, 3 * S);
    if (soggy >= 3) { dead = true; call.show(why || "SUNK!", "#ff5d8f"); api.sfx?.("splash"); api.over(points()); }
    else { call.show(soggy === 2 ? "ONE MORE AND IT SINKS!" : "SOGGY!", "#ffd60a"); api.sfx?.("hit"); }
  };

  // circle (boat) vs moving obstacle: push the boat out, bounce, and take one hit per obstacle
  const bounceOff = (o, nx, ny) => {
    const vxr = boat.vx, vyr = boat.vy - flow, vn = vxr * nx + vyr * ny;
    if (vn < 0) { boat.vx -= 1.6 * vn * nx; boat.vy -= 1.6 * vn * ny; }
    boat.va += rnd(-3, 3);
    if (!o.hit) { o.hit = true; damage(); }
  };

  function autopilot() {
    let threat = null, best = Infinity;
    for (const o of obs) {
      const cx = o.kind === "steps" ? o.x + o.w / 2 : o.x, cy = o.kind === "steps" ? o.y + o.h / 2 : o.y;
      const reach = o.kind === "steps" ? o.w / 2 : o.kind === "pool" ? o.R * 0.7 : (o.r || 16 * S);
      if (cy < boat.y - 280 * S || cy > boat.y + 20 * S || Math.abs(cx - boat.x) > reach + 40 * S) continue;
      const d = boat.y - cy;
      if (d < best) { best = d; threat = { cx }; }
    }
    if (threat) tapWater(boat.x + (threat.cx > boat.x ? 40 : -40) * S, boat.y + rnd(-6, 6) * S);
    else if (boat.x < x0 + cw * 0.3) tapWater(boat.x - 40 * S, boat.y);
    else if (boat.x > x1 - cw * 0.3) tapWater(boat.x + 40 * S, boat.y);
  }

  reset();
  report();

  return {
    input(e) {
      if (dead || demo) return;
      if (e.type === "tap") tapWater(e.x, e.y);
      if (e.type === "key") {
        const o = 44 * S; // a ripple on the far side pushes the boat the way the arrow points
        if (e.key === "ArrowLeft" || e.key === "a") tapWater(boat.x + o, boat.y);
        if (e.key === "ArrowRight" || e.key === "d") tapWater(boat.x - o, boat.y);
        if (e.key === "ArrowUp" || e.key === "w") tapWater(boat.x, boat.y + o);
        if (e.key === "ArrowDown" || e.key === "s") tapWater(boat.x, boat.y - o);
      }
    },
    step(dt) {
      t += dt; cool -= dt; flash = Math.max(0, flash - dt);
      parts.step(dt); call.step(dt);
      for (const r of rain) { r.y += r.v * dt; r.x -= r.v * dt * 0.18; if (r.y > H) { r.y = -r.l; r.x = rnd(0, W * 1.2); } }
      if (dead) { boat.y += 20 * S * dt; return; }
      flow = Math.min(230 * S, 70 * S + t * 2.3 * S);
      const move = flow * dt;
      dist += move;
      for (const s of streaks) { s.y += move * 1.4; if (s.y > H + s.l) { s.y = -s.l; s.x = rnd(x0, x1); } }
      for (const l of leaves) { l.y += move; if (l.y > H + 80 * S) l.y -= H * 1.3; }
      nextSpawn -= move;
      if (nextSpawn <= 0) spawnRow();
      // rain makes tiny ripples that jostle the boat
      rainT -= dt;
      while (rainT <= 0) { rainT += rnd(0.05, 0.1); if (ripples.length < 70) ripple(rnd(x0, x1), rnd(0, H), 0.1, 24 * S, 55 * S); }
      if (demo) { aiT -= dt; if (aiT <= 0) { aiT = 0.32; autopilot(); } }
      // ripples push the boat once, when their ring passes it; a close tap pushes hardest
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += rp.sp * dt;
        if (rp.r > rp.max) { ripples.splice(i, 1); continue; }
        if (rp.pushed) continue;
        const dx = boat.x - rp.x, dy = boat.y - rp.y, d = Math.hypot(dx, dy);
        if (d < rp.r + BR && d > rp.r - 14 * S - BR) {
          rp.pushed = true;
          const k = rp.str * 380 * S * (1 - rp.r / rp.max) ** 0.7;
          const nx = d > 1 ? dx / d : rnd(-0.3, 0.3), ny = d > 1 ? dy / d : -1;
          boat.vx += nx * k; boat.vy += ny * k; boat.va += rnd(-1.5, 1.5) * rp.str;
        }
      }
      for (const o of obs) {
        o.y += move;
        if (o.kind === "chappal") { o.x += o.vx * dt; if (o.x < x0 + o.r || o.x > x1 - o.r) o.vx *= -1; }
        if (o.kind === "pool") {
          o.rot += dt * 3;
          const dx = boat.x - o.x, dy = boat.y - o.y, d = Math.hypot(dx, dy) || 1;
          if (d < o.R) {
            const f = (1 - d / o.R), pull = f * 260 * S, swirl = f * 160 * S;
            boat.vx += (-dx / d * pull + -dy / d * swirl) * dt; boat.vy += (-dy / d * pull + dx / d * swirl) * dt; boat.va += f * 3 * dt;
            if (d < o.core && !demo) { soggy = 2; o.hit = false; damage("DOWN THE DRAIN!"); }
          }
        }
        if (o.kind === "frog" && !o.jumped && o.y > boat.y - 190 * S) { o.jumped = true; o.jt = 0; o.tx = rnd(x0 + cw * 0.3, x1 - cw * 0.3); o.ty = o.y + rnd(20, 70) * S; o.sx = o.x; o.sy = o.y; }
        if (o.kind === "frog" && o.jumped && o.jt < 1) {
          o.jt = Math.min(1, o.jt + dt * 1.8);
          o.sy += move; o.ty += move;
          if (o.jt >= 1) { ripple(o.tx, o.ty, 0.9, 200 * S, 240 * S); parts.burst(o.tx, o.ty, "#bfe6ff", 12, 3 * S); api.sfx?.("splash"); }
        }
      }
      obs = obs.filter((o) => (o.kind === "steps" ? o.y : o.y - (o.R || o.r || 20 * S)) < H + 40 * S);
      for (const f of flowers) f.y += move;
      // boat motion: water drag, and the current gently brings it back to its usual height
      boat.vx *= Math.exp(-1.1 * dt); boat.vy *= Math.exp(-1.1 * dt);
      boat.vy += (homeY - boat.y) * 0.7 * dt;
      boat.x += boat.vx * dt; boat.y += boat.vy * dt;
      boat.va *= Math.exp(-2 * dt);
      boat.ang += boat.va * dt;
      boat.ang = lerp(boat.ang, clamp(boat.vx / (300 * S), -0.6, 0.6), Math.min(1, dt * 2));
      // canal walls
      if (boat.x < x0 + BR) { const hit = -boat.vx; boat.x = x0 + BR; boat.vx = Math.abs(boat.vx) * 0.5; if (hit > 120 * S) damage(); }
      if (boat.x > x1 - BR) { const hit = boat.vx; boat.x = x1 - BR; boat.vx = -Math.abs(boat.vx) * 0.5; if (hit > 120 * S) damage(); }
      if (boat.y < H * 0.16) { boat.y = H * 0.16; boat.vy = Math.abs(boat.vy) * 0.3; }
      if (boat.y > H * 0.95) { boat.y = H * 0.95; boat.vy = -Math.abs(boat.vy) * 0.3; }
      for (const o of obs) {
        if (o.kind === "rock" || o.kind === "chappal") {
          const dx = boat.x - o.x, dy = boat.y - o.y, d = Math.hypot(dx, dy) || 1, rr = o.r + BR;
          if (d < rr) { boat.x = o.x + (dx / d) * rr; boat.y = o.y + (dy / d) * rr; bounceOff(o, dx / d, dy / d); }
        } else if (o.kind === "steps") {
          const cx = clamp(boat.x, o.x, o.x + o.w), cy = clamp(boat.y, o.y, o.y + o.h);
          const dx = boat.x - cx, dy = boat.y - cy, d = Math.hypot(dx, dy);
          if (d < BR) {
            const nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : 1;
            boat.x = cx + nx * BR; boat.y = cy + ny * BR; bounceOff(o, nx, ny);
          }
        }
        if (dead) return;
      }
      for (let i = flowers.length - 1; i >= 0; i--) {
        const f = flowers[i];
        if (Math.hypot(f.x - boat.x, f.y - boat.y) < BR + 12 * S) {
          flowers.splice(i, 1); flowerN++;
          parts.burst(f.x, f.y, f.kind === "jasmine" ? "#ffffff" : "#ff9f1c", 10, 2.5 * S, 0.01);
          api.sfx?.(flowerN % 10 === 0 ? "level" : "coin");
          if (flowerN % 10 === 0) call.show(`${flowerN} FLOWERS!`, "#ffd60a");
        } else if (f.y > H + 30 * S) flowers.splice(i, 1);
      }
      const m = meters();
      if (m >= lastDry + 400) { // a break in the rain dries the boat a little
        lastDry = m - (m % 400);
        if (soggy > 0 && !demo) { soggy--; call.show("SUN BREAK · BOAT DRIES", "#7cf5c8"); api.sfx?.("level"); }
        else if (!demo) { call.show(`${lastDry} m!`, "#7cf5c8"); api.sfx?.("level"); }
      }
      report();
    },
    draw() {
      // wet banks with banana leaves, laterite walls, monsoon water
      g.fillStyle = "#24391f"; g.fillRect(0, 0, W, H);
      const wg = g.createLinearGradient(x0, 0, x1, 0);
      wg.addColorStop(0, "#173f46"); wg.addColorStop(0.5, "#24626c"); wg.addColorStop(1, "#173f46");
      g.fillStyle = wg; g.fillRect(x0, 0, cw, H);
      g.strokeStyle = "rgba(200,235,240,.1)"; g.lineWidth = 2 * S; g.lineCap = "round";
      for (const s of streaks) { g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y + s.l); g.stroke(); }
      g.lineCap = "butt";
      const off = dist % (26 * S);
      for (const [wx, side] of [[x0 - WT, 0], [x1, 1]]) {
        g.fillStyle = "#8a4b32"; g.fillRect(wx, 0, WT, H);
        g.strokeStyle = "rgba(40,15,8,.45)"; g.lineWidth = 1.2 * S;
        for (let y = off - 26 * S; y < H; y += 26 * S) { g.beginPath(); g.moveTo(wx, y); g.lineTo(wx + WT, y); g.stroke(); }
        g.fillStyle = "rgba(76,122,58,.8)"; g.fillRect(side ? wx : wx + WT - 3 * S, 0, 3 * S, H); // moss line at the waterline
      }
      for (const l of leaves) { // banana leaves hanging over the walls
        const lx = l.side ? x1 + WT : x0 - WT, dir = l.side ? -1 : 1;
        g.save(); g.translate(lx, l.y); g.scale(dir * l.s, l.s);
        g.fillStyle = "#3f8f3a"; g.beginPath(); g.moveTo(-30 * S, 0); g.quadraticCurveTo(30 * S, -24 * S, 70 * S, 6 * S); g.quadraticCurveTo(30 * S, 16 * S, -30 * S, 0); g.fill();
        g.strokeStyle = "#2c6b29"; g.lineWidth = 2 * S; g.beginPath(); g.moveTo(-30 * S, 0); g.quadraticCurveTo(30 * S, -4 * S, 70 * S, 6 * S); g.stroke();
        g.restore();
      }
      for (const o of obs) {
        if (o.kind === "steps") { // kadavu: laterite bathing steps stepping into the canal
          for (let k = 0; k < 3; k++) {
            const inset = k * 9 * S, sx = o.left ? o.x : o.x + inset, sw = o.w - inset;
            g.fillStyle = ["#7d4129", "#94533a", "#a86446"][k]; g.fillRect(sx, o.y + k * 2 * S, sw, o.h - k * 4 * S);
          }
          g.strokeStyle = "rgba(220,240,255,.25)"; g.lineWidth = 2 * S; g.strokeRect(o.x, o.y, o.w, o.h);
        } else if (o.kind === "rock") {
          g.fillStyle = "rgba(220,240,255,.18)"; g.beginPath(); g.arc(o.x, o.y, o.r + 4 * S + Math.sin(t * 4 + o.x) * 1.5 * S, 0, TAU); g.fill();
          const rg = g.createRadialGradient(o.x - o.r * 0.3, o.y - o.r * 0.3, 0, o.x, o.y, o.r);
          rg.addColorStop(0, "#a3a8ad"); rg.addColorStop(1, "#555b61");
          g.fillStyle = rg; g.beginPath(); g.ellipse(o.x, o.y, o.r, o.r * 0.86, o.rot, 0, TAU); g.fill();
        } else if (o.kind === "chappal") { // a lost blue rubber slipper
          g.save(); g.translate(o.x, o.y); g.rotate(o.rot + Math.sin(t * 2 + o.y) * 0.1);
          g.fillStyle = "#2a6fdb"; g.beginPath(); g.ellipse(0, 0, 8 * S, 17 * S, 0, 0, TAU); g.fill();
          g.strokeStyle = "#ffffff"; g.lineWidth = 2.4 * S; g.beginPath(); g.moveTo(-7 * S, 2 * S); g.lineTo(0, -8 * S); g.lineTo(7 * S, 2 * S); g.stroke();
          g.restore();
        } else if (o.kind === "pool") { // drain whirlpool
          const pg = g.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.R);
          pg.addColorStop(0, "rgba(4,14,18,.95)"); pg.addColorStop(0.18, "rgba(8,30,36,.75)"); pg.addColorStop(1, "rgba(8,30,36,0)");
          g.fillStyle = pg; g.beginPath(); g.arc(o.x, o.y, o.R, 0, TAU); g.fill();
          g.strokeStyle = "rgba(190,230,240,.28)"; g.lineWidth = 2 * S;
          for (let k = 0; k < 3; k++) { g.beginPath(); for (let a = 0; a < 5; a += 0.2) { const rr = o.core + a * (o.R - o.core) / 5, ang = -o.rot + a * 1.3 + (k * TAU) / 3; g.lineTo(o.x + Math.cos(ang) * rr, o.y + Math.sin(ang) * rr); } g.stroke(); }
        } else if (o.kind === "frog") {
          const px = o.left ? x0 + 22 * S : x1 - 22 * S, py = o.jumped ? o.sy : o.y;
          g.fillStyle = "#2f7d32"; g.beginPath(); g.arc(px, py, 17 * S, 0.3, TAU - 0.3); g.lineTo(px, py); g.fill(); // lily pad
          let fx = px, fy = py, fs = 1;
          if (o.jumped) { if (o.jt >= 1) continue; fx = lerp(o.sx, o.tx, o.jt); fy = lerp(o.sy, o.ty, o.jt); fs = 1 + Math.sin(o.jt * Math.PI) * 0.6; }
          g.fillStyle = "#7bc043"; g.beginPath(); g.ellipse(fx, fy, 7 * S * fs, 9 * S * fs, 0, 0, TAU); g.fill();
          g.fillStyle = "#ffffff"; for (const ex of [-3.5, 3.5]) { g.beginPath(); g.arc(fx + ex * S * fs, fy - 7 * S * fs, 2.4 * S * fs, 0, TAU); g.fill(); }
          g.fillStyle = "#111"; for (const ex of [-3.5, 3.5]) { g.beginPath(); g.arc(fx + ex * S * fs, fy - 7.4 * S * fs, 1.1 * S * fs, 0, TAU); g.fill(); }
        }
      }
      for (const f of flowers) {
        g.save(); g.translate(f.x, f.y + Math.sin(t * 2 + f.x) * 2 * S); g.rotate(f.rot + t * 0.4);
        const n = f.kind === "jasmine" ? 5 : 10, pr = f.kind === "jasmine" ? 6 * S : 8 * S;
        g.fillStyle = f.kind === "jasmine" ? "#ffffff" : "#ff9f1c";
        for (let k = 0; k < n; k++) { const a = (k / n) * TAU; g.beginPath(); g.ellipse(Math.cos(a) * pr * 0.6, Math.sin(a) * pr * 0.6, pr * 0.55, pr * 0.3, a, 0, TAU); g.fill(); }
        g.fillStyle = f.kind === "jasmine" ? "#ffe08a" : "#d35400"; g.beginPath(); g.arc(0, 0, pr * 0.32, 0, TAU); g.fill();
        g.restore();
      }
      for (const rp of ripples) {
        const a = (1 - rp.r / rp.max) * (rp.str < 0.5 ? 0.35 : 0.7);
        g.strokeStyle = `rgba(225,245,255,${a})`; g.lineWidth = (rp.str < 0.5 ? 1 : 2.2) * S;
        g.beginPath(); g.arc(rp.x, rp.y, rp.r, 0, TAU); g.stroke();
        if (rp.str >= 0.5 && rp.r > 20 * S) { g.globalAlpha = a * 0.5; g.beginPath(); g.arc(rp.x, rp.y, rp.r - 12 * S, 0, TAU); g.stroke(); g.globalAlpha = 1; }
      }
      if (!dead) paperBoat(g, boat.x, boat.y, boat.ang, S, soggy);
      else { g.globalAlpha = 0.5; paperBoat(g, boat.x, boat.y, boat.ang + t, S * 0.8, 3); g.globalAlpha = 1; }
      g.strokeStyle = "rgba(210,230,255,.35)"; g.lineWidth = 1.2 * S;
      g.beginPath();
      for (const r of rain) { g.moveTo(r.x, r.y); g.lineTo(r.x - r.l * 0.18, r.y + r.l); }
      g.stroke();
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, "rgba(10,20,30,0)"); vg.addColorStop(1, "rgba(10,20,30,.45)");
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash * 0.4})`; g.fillRect(0, 0, W, H); }
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && t < 6) hint(g, W, H * 0.3, dpr, "Don't touch the boat: tap the water beside it. Ripples push it away from where you tap.");
    },
  };
}
