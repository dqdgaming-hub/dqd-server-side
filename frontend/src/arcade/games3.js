/**
 * Scenic mini games (all drawn on canvas, no images).
 *  ROOFTOP RUSH     — night run across Kochi rooftops under the metro line. Tap to jump, tap again for a double jump.
 *  NET HAUL         — Fort Kochi Chinese fishing net at sunset. Dip the net when fish swim over it; skip the jellyfish.
 * api.demo = true runs a self-playing attract mode (used for the live covers on the arcade menu).
 */
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit";

const pick = (a) => a[(Math.random() * a.length) | 0];
const ease = (p) => 1 - (1 - p) * (1 - p);

/** A parallax strip of buildings with lit windows, generated once and scrolled with wrap-around. */
export function skyline(span, S, { minH, maxH, minW, maxW, lit }) {
  const out = [];
  for (let x = 0; x < span;) {
    const w = rnd(minW, maxW) * S, h = rnd(minH, maxH) * S;
    const wins = [];
    for (let wy = 10 * S; wy < h - 8 * S; wy += 13 * S) for (let wx = 6 * S; wx < w - 8 * S; wx += 11 * S) if (Math.random() < lit) wins.push([wx, wy, Math.random() < 0.15]);
    out.push({ x, w, h, wins, spire: Math.random() < 0.18 });
    x += w + rnd(2, 14) * S;
  }
  return out;
}

/* ───────────────────────── ROOFTOP RUSH ───────────────────────── */
export function rooftopRush(g, api) {
  const { W, H, dpr, demo } = api;
  const S = H / 620;
  const GRAV = 2600 * S, JUMP = 900 * S, DJUMP = 780 * S;
  const PX = W * 0.24, PW = 22 * S, PH = 46 * S;
  const parts = makeParticles(), call = makeCallout();
  const span = W + 700 * S;
  const far = skyline(span, S, { minH: 90, maxH: 230, minW: 40, maxW: 90, lit: 0.18 });
  const mid = skyline(span, S, { minH: 60, maxH: 170, minW: 60, maxW: 130, lit: 0.12 });
  const stars = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H * 0.45), s: rnd(0.6, 1.8), p: rnd(0, 6) }));
  const rain = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), l: rnd(10, 22) }));
  let roofs, coinList, pl, speed, dist, coins, t, dead, deadT, airT, train, shown;

  const reachTime = (dy) => { const d = JUMP * JUMP - 2 * GRAV * Math.max(0, dy); return d > 0 ? (JUMP + Math.sqrt(d)) / GRAV : 0.3; };
  const addRoof = () => {
    const prev = roofs[roofs.length - 1];
    const first = !prev;
    const y = first ? H * 0.72 : clamp(prev.y + rnd(-75, 85) * S, H * 0.5, H * 0.86);
    const gap = first ? 0 : rnd(0.32, 0.74) * speed * reachTime(prev.y - y) + 30 * S;
    const x = first ? -60 * S : prev.x + prev.w + gap;
    const w = first ? Math.max(W * 1.1, 1300 * S) : rnd(240, 560) * S; // ~3 s of runway to read the hint
    const wins = [];
    for (let wy = 22 * S; wy < H; wy += 26 * S) for (let wx = 14 * S; wx < w - 20 * S; wx += 24 * S) if (Math.random() < 0.3) wins.push([wx, wy, Math.random() < 0.12]);
    const r = { x, w, y, obs: [], wins, neon: Math.random() < 0.3 ? pick(["DQD", "GAME ON", "CHAI", "PS5", "KOCHI"]) : null, hue: pick(["#29AAE4", "#ff5d8f", "#7cf5c8", "#ffd60a"]) };
    if (!first && w > 300 * S && Math.random() < clamp(0.25 + dist / 9000 / S, 0.25, 0.8)) {
      const kind = Math.random() < 0.5 ? "ac" : "tank";
      r.obs.push({ x: rnd(120, w / S - 120) * S, w: (kind === "tank" ? 34 : 38) * S, h: (kind === "tank" ? 40 : 28) * S, kind });
    }
    if (!first && gap > 120 * S) for (let i = 1; i <= 3; i++) { const k = i / 4; coinList.push({ x: x - gap + gap * k, y: Math.min(prev.y, y) - 60 * S - Math.sin(k * Math.PI) * 70 * S }); }
    else if (!first && Math.random() < 0.6) for (let i = 0; i < 4; i++) coinList.push({ x: x + w * 0.25 + i * 34 * S, y: y - 40 * S });
    roofs.push(r);
  };
  const reset = () => {
    roofs = []; coinList = [];
    pl = { y: H * 0.72, vy: 0, ground: true, jumps: 0, spin: 0, phase: 0 };
    speed = 380 * S; dist = 0; coins = 0; t = 0; dead = false; deadT = 0; airT = 0; shown = 0;
    train = { x: W * 1.5, dir: -1, wait: 2 };
    while (!roofs.length || roofs[roofs.length - 1].x < W * 2.2) addRoof();
  };
  const points = () => Math.floor(dist / (40 * S)) + coins * 10;
  const report = () => api.score(points(), `${coins} coins`);
  const die = (why) => {
    if (dead) return;
    dead = true; deadT = 0;
    pl.vy = -300 * S;
    call.show(why, "#ff5d8f"); api.sfx?.("crash");
    parts.burst(PX, pl.y - PH / 2, "#29AAE4", 26, 5 * S);
    if (!demo) api.over(points());
  };
  const jump = () => {
    if (dead) return;
    if (pl.ground || airT < 0.09) { pl.vy = -JUMP; pl.ground = false; pl.jumps = 1; airT = 1; parts.burst(PX, pl.y, "rgba(255,255,255,.6)", 8, 2 * S); api.sfx?.("jump"); }
    else if (pl.jumps < 2) { pl.vy = -DJUMP; pl.jumps = 2; pl.spin = 1; parts.burst(PX, pl.y - PH / 2, "#7cf5c8", 16, 3.5 * S, 0.02); api.sfx?.("jump2"); }
  };
  reset();
  report();

  const roofUnder = () => roofs.find((r) => PX + PW / 2 > r.x && PX - PW / 2 < r.x + r.w);

  return {
    input(e) { if (e.type === "tap" || (e.type === "key" && (e.key === " " || e.key === "ArrowUp"))) jump(); },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      for (const d of rain) { d.y += 900 * S * dt; d.x -= 200 * S * dt; if (d.y > H) { d.y = -20; d.x = rnd(0, W * 1.2); } }
      train.wait -= dt;
      if (train.wait <= 0) { train.x += train.dir * 260 * S * dt; if (train.x < -900 * S || train.x > W + 900 * S) { train.dir *= -1; train.wait = rnd(5, 9); } }
      if (dead) { deadT += dt; pl.vy += GRAV * dt; pl.y += pl.vy * dt; if (demo && deadT > 1.2) reset(); return; }

      speed = Math.min(speed + 8 * S * dt, 780 * S);
      const dx = speed * dt;
      dist += dx;
      for (const r of roofs) r.x -= dx;
      for (const c of coinList) c.x -= dx;
      while (roofs.length && roofs[0].x + roofs[0].w < -120 * S) roofs.shift();
      while (roofs[roofs.length - 1].x < W * 1.8) addRoof();
      coinList = coinList.filter((c) => c.x > -40 * S && !c.got);

      if (demo) {
        const r = roofUnder();
        const edge = r ? r.x + r.w - PX : 0;
        const obs = r?.obs.find((o) => r.x + o.x - PX > 0 && r.x + o.x - PX < speed * 0.16);
        if (pl.ground && r && (edge < speed * 0.05 || obs)) jump();
        else if (!pl.ground && pl.jumps === 1 && pl.vy > -40 * S && !roofUnder()) {
          // double jump if, on this arc, we'd drop below the next roof before reaching it
          const next = roofs.find((q) => q.x > PX);
          const tt = next ? (next.x - PX - PW / 2) / speed : 1;
          if (!next || pl.y + pl.vy * tt + 0.5 * GRAV * tt * tt > next.y - 6 * S) jump();
        }
      }

      const prevY = pl.y;
      pl.vy += GRAV * dt;
      pl.y += pl.vy * dt;
      pl.spin = Math.max(0, pl.spin - dt * 2.4);
      pl.phase += dt * speed / (26 * S);
      const wasGround = pl.ground;
      pl.ground = false;
      const front = PX + PW / 2, back = PX - PW / 2;
      const land = (top) => {
        if (!wasGround && pl.vy > 700 * S) parts.burst(PX, top, "rgba(200,210,255,.7)", 10, 2.5 * S);
        pl.y = top; pl.vy = 0; pl.ground = true; pl.jumps = 0; airT = 0;
      };
      for (const r of roofs) {
        if (front <= r.x || back >= r.x + r.w) continue;
        // tanks and AC units are solid: land on top of them, crash into their sides
        for (const o of r.obs) {
          const ox = r.x + o.x, top = r.y - o.h;
          if (front - 4 * S <= ox || back + 4 * S >= ox + o.w) continue;
          if (pl.vy >= 0 && prevY <= top + 4 * S && pl.y >= top) land(top);
          else if (pl.y > top + 6 * S) die("WIPEOUT!");
        }
        if (pl.ground) continue;
        if (pl.vy >= 0 && prevY <= r.y + 3 * S && pl.y >= r.y) land(r.y);
        else if (pl.y > r.y + 10 * S && front - dx <= r.x + 2 * S) die("SPLAT!");
      }
      if (!pl.ground) airT += dt;
      for (const c of coinList) {
        if (Math.hypot(c.x - PX, c.y - (pl.y - PH / 2)) < 30 * S) { c.got = true; coins++; parts.burst(c.x, c.y, "#ffd60a", 10, 3 * S, 0.02); api.sfx?.(coins % 10 === 0 ? "level" : "coin"); if (coins % 10 === 0) call.show(`${coins} COINS!`, "#ffd60a"); }
      }
      if (pl.y > H + 60 * S) die("TOO FAR!");
      if (Math.floor(dist / (40 * S)) >= shown + 250) { shown += 250; call.show(`${shown} m`, "#7cf5c8"); api.sfx?.("level"); }
      report();
    },
    draw() {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#090d24"); sky.addColorStop(0.55, "#2a1b4a"); sky.addColorStop(1, "#5b2a5e");
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      for (const s of stars) { g.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + s.p); g.fillStyle = "#fff"; g.fillRect(s.x, s.y, s.s * dpr, s.s * dpr); }
      g.globalAlpha = 1;
      const mx = W * 0.8, my = H * 0.17, mr = 34 * S;
      const mg = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4); mg.addColorStop(0, "rgba(255,240,210,.35)"); mg.addColorStop(1, "transparent");
      g.fillStyle = mg; g.fillRect(0, 0, W, H * 0.6);
      g.fillStyle = "#fff4dc"; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
      g.fillStyle = "rgba(200,190,170,.35)"; g.beginPath(); g.arc(mx - 9 * S, my - 6 * S, 7 * S, 0, 7); g.arc(mx + 10 * S, my + 8 * S, 5 * S, 0, 7); g.fill();

      const layer = (list, factor, base, body, winCol) => {
        const off = (dist * factor) % span;
        for (const k of [0, span]) for (const b of list) {
          const x = b.x - off + k;
          if (x > W || x + b.w < 0) continue;
          g.fillStyle = body; g.fillRect(x, base - b.h, b.w, b.h + 2);
          if (b.spire) g.fillRect(x + b.w / 2 - 1.5 * S, base - b.h - 22 * S, 3 * S, 22 * S);
          for (const [wx, wy, warm] of b.wins) { g.fillStyle = warm ? "rgba(124,245,200,.55)" : winCol; g.fillRect(x + wx, base - b.h + wy, 5 * S, 6 * S); }
        }
      };
      layer(far, 0.12, H * 0.62, "#1e2148", "rgba(255,214,140,.45)");
      // metro viaduct + train
      const vy = H * 0.55, voff = (dist * 0.3) % (180 * S);
      g.fillStyle = "#252a52";
      for (let x = -voff; x < W + 180 * S; x += 180 * S) g.fillRect(x, vy, 16 * S, H);
      g.fillRect(0, vy - 10 * S, W, 14 * S);
      if (train.wait <= 0) {
        const tw = 520 * S;
        g.fillStyle = "#1fb5a8"; g.beginPath(); g.roundRect(train.x - tw / 2, vy - 36 * S, tw, 26 * S, 8 * S); g.fill();
        g.fillStyle = "#e9fffb"; for (let i = 0; i < 14; i++) g.fillRect(train.x - tw / 2 + 14 * S + i * 36 * S, vy - 31 * S, 22 * S, 9 * S);
        g.fillStyle = "#ffe9a8"; g.beginPath(); g.arc(train.x + (train.dir < 0 ? -tw / 2 : tw / 2), vy - 22 * S, 4 * S, 0, 7); g.fill();
      }
      layer(mid, 0.35, H * 0.8, "#171a3a", "rgba(255,200,120,.35)");

      // rooftops
      for (const r of roofs) {
        if (r.x > W || r.x + r.w < 0) continue;
        const body = g.createLinearGradient(0, r.y, 0, H); body.addColorStop(0, "#30355f"); body.addColorStop(1, "#12142a");
        g.fillStyle = body; g.fillRect(r.x, r.y, r.w, H - r.y);
        for (const [wx, wy, warm] of r.wins) { if (r.y + wy > H) continue; g.fillStyle = warm ? "rgba(255,214,140,.75)" : "rgba(120,140,220,.18)"; g.fillRect(r.x + wx, r.y + wy, 12 * S, 14 * S); }
        g.fillStyle = "#7b83d6"; g.fillRect(r.x, r.y, r.w, 3 * S);
        g.fillStyle = "#3b4175"; g.fillRect(r.x, r.y + 3 * S, r.w, 6 * S);
        if (r.neon) {
          g.save(); g.font = `800 ${18 * S}px 'Barlow Condensed', sans-serif`; g.shadowColor = r.hue; g.shadowBlur = 16 * S;
          g.fillStyle = r.hue; g.globalAlpha = 0.75 + 0.25 * Math.sin(t * 9 + r.w); g.fillText(r.neon, r.x + 18 * S, r.y + 38 * S); g.restore();
        }
        for (const o of r.obs) {
          const ox = r.x + o.x, oy = r.y - o.h;
          if (o.kind === "tank") {
            g.fillStyle = "#16161c"; g.beginPath(); g.roundRect(ox, oy, o.w, o.h, 6 * S); g.fill();
            g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 1.5 * S;
            for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(ox + 2 * S, oy + (o.h * k) / 4); g.lineTo(ox + o.w - 2 * S, oy + (o.h * k) / 4); g.stroke(); }
            g.fillStyle = "#2a2a33"; g.fillRect(ox + o.w * 0.3, oy - 5 * S, o.w * 0.4, 6 * S);
          } else {
            g.fillStyle = "#9aa3b8"; g.beginPath(); g.roundRect(ox, oy, o.w, o.h, 4 * S); g.fill();
            g.fillStyle = "#5d6479"; g.beginPath(); g.arc(ox + o.w * 0.62, oy + o.h / 2, o.h * 0.34, 0, 7); g.fill();
            g.strokeStyle = "#c9d0e0"; g.lineWidth = 2 * S;
            const a = t * 14; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(ox + o.w * 0.62, oy + o.h / 2); g.lineTo(ox + o.w * 0.62 + Math.cos(a + k * 2.1) * o.h * 0.3, oy + o.h / 2 + Math.sin(a + k * 2.1) * o.h * 0.3); g.stroke(); }
          }
        }
      }
      // coins
      for (const c of coinList) {
        const w = Math.abs(Math.cos(t * 4 + c.x * 0.01)) * 9 * S + 2 * S;
        g.save(); g.shadowColor = "#ffd60a"; g.shadowBlur = 12 * S;
        g.fillStyle = "#ffd60a"; g.beginPath(); g.ellipse(c.x, c.y, w, 10 * S, 0, 0, 7); g.fill(); g.restore();
        g.fillStyle = "#c79100"; g.beginPath(); g.ellipse(c.x, c.y, w * 0.55, 6 * S, 0, 0, 7); g.fill();
      }
      drawRunner(g, PX, pl.y, S, pl.phase, !pl.ground, pl.spin, dead);
      g.strokeStyle = "rgba(190,200,255,.16)"; g.lineWidth = 1.2 * S;
      for (const d of rain) { g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x - d.l * 0.25 * S, d.y + d.l * S); g.stroke(); }
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && t < 3.5) hint(g, W, H * 0.3, dpr, "Tap / Space to jump · tap again in the air to double jump");
    },
  };
}

export function drawRunner(g, x, y, S, phase, air, spin, dead) {
  g.save();
  g.translate(x, y - 24 * S);
  if (spin > 0) g.rotate(-(1 - spin) * Math.PI * 2);
  if (dead) g.rotate(0.9);
  const sw = air ? 0 : Math.sin(phase);
  const limb = (x0, y0, a, l, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x0, y0); const kx = x0 + Math.sin(a) * l * 0.5, ky = y0 + Math.cos(a) * l * 0.5; g.lineTo(kx, ky); g.lineTo(kx + Math.sin(a * 0.4 - 0.4) * l * 0.5, ky + Math.cos(a * 0.4 - 0.4) * l * 0.5); g.stroke(); };
  // scarf
  g.strokeStyle = "#ff5d8f"; g.lineWidth = 4 * S; g.lineCap = "round";
  g.beginPath(); g.moveTo(1 * S, -17 * S); g.quadraticCurveTo(-12 * S, -18 * S + Math.sin(phase * 2) * 4 * S, -22 * S, -14 * S + Math.sin(phase * 2 + 1) * 5 * S); g.stroke();
  const legA = air ? 0.9 : sw * 0.9;
  limb(0, 0, legA, 24 * S, "#1b2a4a", 6 * S);
  limb(0, 0, air ? -0.3 : -sw * 0.9, 24 * S, "#22365f", 6 * S);
  limb(2 * S, -15 * S, air ? -2.4 : -sw * 0.8 + 0.3, 18 * S, "#1f8fc4", 4.5 * S);
  g.strokeStyle = "#29AAE4"; g.lineWidth = 9 * S; g.beginPath(); g.moveTo(0, 0); g.lineTo(3 * S, -17 * S); g.stroke();
  limb(3 * S, -15 * S, air ? 2.4 : sw * 0.8 + 0.3, 18 * S, "#29AAE4", 4.5 * S);
  g.fillStyle = "#e0ac69"; g.beginPath(); g.arc(5 * S, -25 * S, 6.5 * S, 0, 7); g.fill();
  g.fillStyle = "#1b2a4a"; g.beginPath(); g.arc(4 * S, -27 * S, 6.8 * S, Math.PI * 0.95, Math.PI * 2.05); g.fill();
  g.restore();
}

/* ───────────────────────── NET HAUL ───────────────────────── */
const FISH = {
  sardine: { pts: 1, size: 13, speed: 1, body: "#c9d6df", fin: "#8ea3b3" },
  karimeen: { pts: 3, size: 19, speed: 0.8, body: "#4f6f5e", fin: "#2f4a3d" },
  gold: { pts: 10, size: 15, speed: 1.9, body: "#ffd60a", fin: "#ff9f1c" },
  jelly: { pts: 0, size: 17, speed: 0.55, bad: true },
};

export function netHaul(g, api) {
  const { W, H, dpr, demo } = api;
  const S = H / 620;
  const sea = H * 0.52;
  const netX = W * 0.6, netW = Math.min(W * 0.46, 340 * S);
  const upY = sea - 70 * S, lowY = sea + 165 * S;
  const pivot = { x: Math.max(W * 0.13, 60 * S), y: sea - 18 * S };
  const parts = makeParticles(), call = makeCallout();
  const birds = Array.from({ length: 5 }, () => ({ x: rnd(0, W), y: rnd(H * 0.08, H * 0.3), s: rnd(0.7, 1.2), p: rnd(0, 6), v: rnd(20, 45) }));
  const boats = Array.from({ length: 3 }, () => ({ x: rnd(0, W), s: rnd(0.6, 1), v: rnd(4, 10) }));
  let fish = [], score = 0, lives = 3, combo = 0, t = 0, spawnT = 0, dead = false, hauls = 0;
  const net = { phase: "up", p: 0, y: upY, catch: [] };

  const report = () => api.score(score, `${lives} ${lives === 1 ? "net" : "nets"} left${combo > 1 ? ` · x${Math.min(combo, 5)}` : ""}`);
  const inZone = (f) => Math.abs(f.x - netX) < netW / 2 - 12 * S;
  const spawn = () => {
    const r = Math.random();
    const kind = r < 0.07 ? "gold" : r < 0.22 + Math.min(0.12, hauls * 0.01) ? "jelly" : r < 0.5 ? "karimeen" : "sardine";
    const dir = Math.random() < 0.5 ? 1 : -1;
    const k = FISH[kind];
    fish.push({ kind, dir, x: dir > 0 ? -40 * S : W + 40 * S, y: rnd(sea + 35 * S, lowY - 18 * S), v: rnd(70, 120) * S * k.speed * (1 + Math.min(1.2, hauls * 0.04)), p: rnd(0, 6) });
  };
  const dip = () => { if (!dead && net.phase === "up") { net.phase = "down"; net.p = 0; api.sfx?.("whoosh"); } };
  const resolve = () => {
    const got = net.catch;
    const good = got.filter((f) => !FISH[f.kind].bad);
    const bad = got.some((f) => FISH[f.kind].bad);
    hauls++;
    if (bad) { if (!demo) lives--; combo = 0; call.show("JELLYFISH!", "#ff5d8f"); api.sfx?.("hurt"); }
    else if (!good.length) { if (!demo) lives--; combo = 0; call.show("EMPTY NET", "rgba(255,255,255,.85)"); api.sfx?.("miss"); }
    if (good.length) {
      combo = bad ? 0 : combo + 1;
      const mult = Math.max(1, Math.min(combo, 5));
      const pts = good.reduce((a, f) => a + FISH[f.kind].pts, 0) * mult;
      score += pts;
      if (!bad) {
        if (good.some((f) => f.kind === "gold")) { call.show(`GOLDEN! +${pts}`, "#ffd60a"); parts.confetti(netX, upY - 40 * S, netW, 40); }
        else if (good.length >= 3) call.show(`BIG HAUL +${pts}`, "#7cf5c8");
        else call.show(`+${pts}`, "#ffffff");
      }
      for (const f of good) parts.burst(f.x, f.y, f.kind === "gold" ? "#ffd60a" : "#bfefff", 12, 3 * S);
      if (!bad) api.sfx?.(good.some((f) => f.kind === "gold") ? "fanfare" : good.length >= 3 ? "level" : "coin");
    }
    net.catch = [];
    report();
    if (lives <= 0) { dead = true; api.over(score); }
  };
  report();

  return {
    input(e) { if (e.type === "tap" || (e.type === "key" && (e.key === " " || e.key === "ArrowDown"))) dip(); },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      for (const b of birds) { b.x += b.v * S * dt; b.p += dt * 7; if (b.x > W + 30 * S) { b.x = -30 * S; b.y = rnd(H * 0.08, H * 0.3); } }
      for (const b of boats) { b.x += b.v * S * dt; if (b.x > W + 60 * S) b.x = -60 * S; }
      spawnT -= dt;
      if (spawnT <= 0 && fish.length < 9) { spawn(); spawnT = rnd(0.45, 1.0) / (1 + Math.min(1, hauls * 0.03)); }
      for (const f of fish) { if (!f.caught) { f.x += f.dir * f.v * dt; f.p += dt * 8; } }
      fish = fish.filter((f) => f.caught || (f.x > -80 * S && f.x < W + 80 * S));
      if (demo && net.phase === "up") {
        const zone = fish.filter((f) => inZone(f) && f.y < lowY);
        if (zone.some((f) => !FISH[f.kind].bad) && !zone.some((f) => FISH[f.kind].bad)) dip();
      }
      if (net.phase === "down") {
        net.p += dt / 0.36;
        net.y = lerp(upY, lowY, ease(Math.min(1, net.p)));
        if (net.p >= 1) {
          net.catch = fish.filter((f) => !f.caught && inZone(f) && f.y < lowY + 4 * S);
          for (const f of net.catch) { f.caught = true; f.ox = f.x - netX; f.oy = rnd(-6, 10) * S; }
          parts.burst(netX, sea, "rgba(220,245,255,.8)", 14, 3 * S); api.sfx?.("splash");
          net.phase = "lift"; net.p = 0;
        }
      } else if (net.phase === "lift") {
        net.p += dt / 0.75;
        net.y = lerp(lowY, upY, ease(Math.min(1, net.p)));
        for (const f of net.catch) { f.x = netX + f.ox * 0.7; f.y = net.y + 18 * S + f.oy; f.p += dt * 20; }
        if (net.p >= 1) {
          fish = fish.filter((f) => !f.caught);
          resolve();
          net.phase = "up";
        }
      }
    },
    draw() {
      // sunset sky
      const sky = g.createLinearGradient(0, 0, 0, sea);
      sky.addColorStop(0, "#3d2463"); sky.addColorStop(0.45, "#c24b7a"); sky.addColorStop(0.85, "#ff8f5a"); sky.addColorStop(1, "#ffc27a");
      g.fillStyle = sky; g.fillRect(0, 0, W, sea);
      const sx = W * 0.74, sr = 48 * S;
      const sg = g.createRadialGradient(sx, sea, sr * 0.6, sx, sea, sr * 5); sg.addColorStop(0, "rgba(255,220,140,.7)"); sg.addColorStop(1, "transparent");
      g.fillStyle = sg; g.fillRect(0, 0, W, sea);
      g.save(); g.beginPath(); g.rect(0, 0, W, sea); g.clip();
      g.fillStyle = "#ffe3a3"; g.beginPath(); g.arc(sx, sea + 8 * S, sr, 0, 7); g.fill(); g.restore();
      g.fillStyle = "rgba(255,200,190,.35)";
      for (const [cx, cy, cw] of [[0.2, 0.16, 120], [0.55, 0.1, 160], [0.9, 0.22, 110]]) { g.beginPath(); g.ellipse(W * cx, sea * cy * 1.6, cw * S, 12 * S, 0, 0, 7); g.fill(); }
      g.strokeStyle = "#2a1530"; g.lineWidth = 2 * S;
      for (const b of birds) { const f = Math.sin(b.p) * 6 * S * b.s; g.beginPath(); g.moveTo(b.x - 9 * S * b.s, b.y - f); g.quadraticCurveTo(b.x - 3 * S, b.y - 4 * S, b.x, b.y); g.quadraticCurveTo(b.x + 3 * S, b.y - 4 * S, b.x + 9 * S * b.s, b.y - f); g.stroke(); }
      g.fillStyle = "#4a2440";
      for (const b of boats) { g.beginPath(); g.moveTo(b.x - 26 * S * b.s, sea - 4 * S); g.lineTo(b.x + 26 * S * b.s, sea - 4 * S); g.lineTo(b.x + 18 * S * b.s, sea); g.lineTo(b.x - 18 * S * b.s, sea); g.fill(); g.fillRect(b.x - 1, sea - 26 * S * b.s, 2 * S, 22 * S * b.s); }

      // water
      const wg = g.createLinearGradient(0, sea, 0, H); wg.addColorStop(0, "#2b7a8c"); wg.addColorStop(0.4, "#145566"); wg.addColorStop(1, "#08283a");
      g.fillStyle = wg; g.fillRect(0, sea, W, H - sea);
      g.fillStyle = "rgba(255,214,150,.35)";
      for (let i = 0; i < 9; i++) { const yy = sea + 6 * S + i * 9 * S; const w = (60 - i * 5) * S * (1 + 0.2 * Math.sin(t * 2 + i)); g.fillRect(sx - w / 2 + Math.sin(t * 1.5 + i) * 6 * S, yy, w, 2.5 * S); }
      g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1.5 * S;
      for (let i = 0; i < 6; i++) { const yy = sea + 30 * S + i * 34 * S; g.beginPath(); for (let x = 0; x <= W; x += 20 * S) g.lineTo(x, yy + Math.sin(x * 0.02 / S + t * 1.6 + i) * 3 * S); g.stroke(); }

      // fish
      for (const f of fish) drawFish(g, f, S, t);

      // the Chinese net: boom from the jetty pivot, spars to the net corners, counterweight stones behind
      const tip = { x: netX, y: net.y - 120 * S };
      const back = { x: pivot.x - (tip.x - pivot.x) * 0.22, y: pivot.y - (tip.y - pivot.y) * 0.22 };
      g.strokeStyle = "#3b2414"; g.lineCap = "round";
      g.lineWidth = 8 * S; g.beginPath(); g.moveTo(back.x, back.y); g.lineTo(tip.x, tip.y); g.stroke();
      g.lineWidth = 5 * S; g.beginPath(); g.moveTo(pivot.x - 30 * S, pivot.y + 30 * S); g.lineTo(pivot.x, pivot.y); g.lineTo(pivot.x + 30 * S, pivot.y + 30 * S); g.stroke();
      g.strokeStyle = "rgba(40,25,20,.8)"; g.lineWidth = 1.5 * S;
      for (let i = 0; i < 4; i++) { const sx2 = back.x - 6 * S + i * 5 * S, ly = back.y + 34 * S + i * 6 * S; g.beginPath(); g.moveTo(back.x, back.y); g.lineTo(sx2, ly); g.stroke(); g.fillStyle = "#6b5b52"; g.beginPath(); g.arc(sx2, ly + 5 * S, 6 * S, 0, 7); g.fill(); }
      const L = { x: netX - netW / 2, y: net.y }, R = { x: netX + netW / 2, y: net.y };
      g.strokeStyle = "#4a2f1a"; g.lineWidth = 3.5 * S;
      for (const c of [L, R]) { g.beginPath(); g.moveTo(tip.x, tip.y); g.quadraticCurveTo((tip.x + c.x) / 2, tip.y + 10 * S, c.x, c.y); g.stroke(); }
      g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(netX, net.y); g.stroke();
      // net mesh (sags in the middle)
      const sag = 42 * S;
      g.save();
      g.beginPath(); g.moveTo(L.x, L.y); g.quadraticCurveTo(netX, net.y + sag * 2, R.x, R.y); g.closePath(); g.clip();
      g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(L.x, L.y, netW, sag * 2);
      g.strokeStyle = "rgba(235,225,210,.55)"; g.lineWidth = 1 * S;
      for (let x = L.x - sag; x < R.x + sag; x += 12 * S) { g.beginPath(); g.moveTo(x, L.y); g.lineTo(x + sag, L.y + sag * 2); g.moveTo(x, L.y); g.lineTo(x - sag, L.y + sag * 2); g.stroke(); }
      g.restore();
      g.strokeStyle = "rgba(235,225,210,.8)"; g.lineWidth = 1.6 * S; g.beginPath(); g.moveTo(L.x, L.y); g.quadraticCurveTo(netX, net.y + sag * 2, R.x, R.y); g.stroke();
      if (net.phase === "lift") for (const f of net.catch) drawFish(g, f, S, t);
      // jetty
      g.fillStyle = "#3a2618"; g.fillRect(0, pivot.y + 26 * S, pivot.x + 50 * S, 10 * S);
      for (let x = 8 * S; x < pivot.x + 50 * S; x += 26 * S) g.fillRect(x, pivot.y + 30 * S, 5 * S, H);
      // fisherman silhouette
      g.fillStyle = "#24131c"; const fx = pivot.x + 24 * S, fy = pivot.y + 26 * S;
      g.fillRect(fx - 4 * S, fy - 28 * S, 8 * S, 28 * S); g.beginPath(); g.arc(fx, fy - 33 * S, 5.5 * S, 0, 7); g.fill();
      g.fillRect(fx - 9 * S, fy - 38 * S - 2 * S, 18 * S, 3 * S);

      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && t < 4) hint(g, W, H * 0.92, dpr, "Tap / Space to dip the net when fish are over it");
    },
  };
}

function drawFish(g, f, S, t) {
  const k = FISH[f.kind];
  const s = k.size * 1.3 * S, d = f.dir;
  g.save();
  g.translate(f.x, f.y);
  if (k.bad) {
    g.globalAlpha = 0.85;
    const pulse = 1 + Math.sin(f.p * 0.7) * 0.12;
    const jg = g.createRadialGradient(0, -s * 0.2, 1, 0, 0, s * 1.2); jg.addColorStop(0, "rgba(255,190,240,.95)"); jg.addColorStop(1, "rgba(220,90,200,.35)");
    g.fillStyle = jg; g.beginPath(); g.ellipse(0, 0, s * pulse, s * 0.75, 0, Math.PI, 0); g.closePath(); g.fill();
    g.strokeStyle = "rgba(255,170,230,.7)"; g.lineWidth = 1.6 * S;
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * s * 0.35, 0); for (let y = 0; y < s * 1.3; y += 4 * S) g.lineTo(i * s * 0.35 + Math.sin(y * 0.3 / S + f.p) * 3 * S, y); g.stroke(); }
    g.restore();
    return;
  }
  g.scale(d, 1);
  if (f.caught) g.rotate(Math.sin(f.p) * 0.5);
  if (f.kind === "gold") { g.shadowColor = "#ffd60a"; g.shadowBlur = 14 * S; }
  const wag = Math.sin(f.p) * 0.35;
  g.fillStyle = k.fin;
  g.beginPath(); g.moveTo(-s * 0.8, 0); g.lineTo(-s * 1.45, -s * 0.5 + wag * s); g.lineTo(-s * 1.45, s * 0.5 + wag * s); g.closePath(); g.fill();
  g.fillStyle = k.body; g.beginPath(); g.ellipse(0, 0, s, s * (f.kind === "karimeen" ? 0.62 : 0.42), 0, 0, 7); g.fill();
  g.shadowBlur = 0;
  if (f.kind === "karimeen") {
    g.strokeStyle = "rgba(20,35,28,.55)"; g.lineWidth = 2 * S;
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * s * 0.28, -s * 0.5); g.lineTo(i * s * 0.28, s * 0.5); g.stroke(); }
    g.fillStyle = "rgba(230,255,240,.8)"; for (const [px, py] of [[-0.3, -0.2], [0.1, 0.15], [0.35, -0.25], [-0.05, -0.32]]) { g.beginPath(); g.arc(px * s, py * s, 1.4 * S, 0, 7); g.fill(); }
  } else {
    g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(0, -s * 0.12, s * 0.7, s * 0.12, 0, 0, 7); g.fill();
  }
  g.fillStyle = "#0b1320"; g.beginPath(); g.arc(s * 0.55, -s * 0.1, Math.max(1.5 * S, s * 0.1), 0, 7); g.fill();
  g.restore();
}
