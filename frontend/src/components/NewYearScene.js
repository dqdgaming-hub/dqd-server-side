/**
 * New Year's Eve night street (canvas, no images). Same palette and skyline as the Rooftop Rush arcade game:
 * purple night sky, moon, lit tower blocks, the metro viaduct with its teal train, then a Kochi street with
 * lamps, string lights, cars and autos, people with sparklers and the Rooftop Rush runner on a rooftop.
 * Fireworks get busier as midnight nears; at 12 the sky fills and the new year is written in sparks.
 *
 * createNightScene(canvas, { reduced }) → { update({ msLeft, celebrating }), destroy() }
 */
import { drawRunner, skyline } from "../arcade/games3";
import { rnd } from "../arcade/kit";

const pick = (a) => a[(Math.random() * a.length) | 0];
const NEON = ["#29AAE4", "#ff5d8f", "#7cf5c8", "#ffd60a"];
const SPARK = ["#ffd60a", "#ff5d8f", "#7cf5c8", "#29AAE4", "#ffffff", "#c79bff", "#ff9f1c"];
const SIGNS = ["DQD", "GAME ON", "CHAI", "PS5", "KOCHI", "2027"];
const CARS = ["#e5484d", "#f2f2f2", "#29AAE4", "#3b4175", "#9aa3b8", "#1fb5a8"];

export function createNightScene(canvas, { reduced = false } = {}) {
  const g = canvas.getContext("2d");
  let W = 0, H = 0, S = 1, dpr = 1;
  let far, mid, stars, lamps, cars, people, span;
  let t = 0, drift = 0, last = 0, raf = 0, flash = 0, nextLaunch = 0.6;
  let msLeft = Infinity, celebrating = false, finaleAt = -1, wroteYear = false;
  const train = { x: 0, dir: -1, wait: 3 };
  const rockets = [], sparks = [], ground = [];
  const runner = { y: 0, vy: 0, spin: 0, wait: 1.5, air: false };
  let year = new Date().getFullYear() + 1;

  const build = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
    canvas.width = W; canvas.height = H;
    S = Math.min(H / 680, W / 460);
    span = W + 700 * S;
    far = skyline(span, S, { minH: 110, maxH: 260, minW: 40, maxW: 90, lit: 0.22 });
    mid = skyline(span, S, { minH: 70, maxH: 180, minW: 60, maxW: 130, lit: 0.16 });
    mid.forEach((b) => { if (b.w > 85 * S && Math.random() < 0.35) { b.neon = pick(SIGNS); b.hue = pick(NEON); } });
    stars = Array.from({ length: 110 }, () => ({ x: rnd(0, W), y: rnd(0, H * 0.5), s: rnd(0.6, 1.8), p: rnd(0, 6) }));
    const gap = Math.max(170 * S, W / 6);
    lamps = []; for (let x = gap * 0.5; x < W + gap; x += gap) lamps.push(x);
    cars = Array.from({ length: Math.max(3, Math.round(W / (300 * S))) }, (_, i) => newCar(i % 2 ? 1 : -1, rnd(0, W)));
    people = Array.from({ length: Math.max(3, Math.round(W / (200 * S))) }, () => ({ x: rnd(W * 0.3, W * 0.97), h: rnd(34, 44), sway: rnd(0, 6), hue: pick(["#ffd60a", "#ffe9a8", "#ffffff"]) }));
  };
  const newCar = (dir, x) => ({ dir, x: x ?? (dir > 0 ? -160 * S : W + 160 * S), v: rnd(120, 230) * S, auto: Math.random() < 0.35, col: pick(CARS) });

  // ── fireworks ──
  const launch = (big = false) => {
    const x = rnd(W * 0.12, W * 0.88);
    const top = rnd(H * 0.08, H * 0.36);
    rockets.push({ x, y: H * 0.66, vx: rnd(-30, 30) * S, vy: -Math.sqrt(2 * 520 * S * (H * 0.66 - top)), top, col: pick(SPARK), big, kind: pick(big ? ["peony", "ring", "willow", "peony"] : ["peony", "ring", "willow", "peony", "crackle"]) });
  };
  const burst = (x, y, col, kind, big) => {
    const n = (big ? 120 : 70) * (reduced ? 0.5 : 1);
    const sp = (big ? 300 : 220) * S;
    const col2 = pick(SPARK);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05);
      const v = kind === "ring" ? sp : sp * Math.sqrt(Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: kind === "willow" ? rnd(2.2, 3) : rnd(1.1, 1.7), max: 0, col: kind === "willow" ? "#ffcf6b" : i % 3 ? col : col2, size: rnd(1.6, 2.6) * S, drag: kind === "willow" ? 1.6 : 1.1, grav: kind === "willow" ? 90 : 140, trail: kind === "willow", crackle: kind === "crackle" });
    }
    sparks.forEach((p) => { if (!p.max) p.max = p.life; });
    if (!reduced) flash = Math.min(0.35, flash + (big ? 0.22 : 0.12));
  };
  /** The new year written in sparks across the sky. */
  const writeYear = () => {
    const off = document.createElement("canvas");
    const fs = Math.min(W * 0.2, H * 0.13);
    off.width = Math.ceil(fs * 2.6); off.height = Math.ceil(fs * 1.2);
    const o = off.getContext("2d", { willReadFrequently: true }); // CPU-backed: a GPU readback can stall for a second
    o.font = `800 ${fs}px 'Barlow Condensed', sans-serif`; o.textAlign = "center"; o.textBaseline = "middle"; o.fillStyle = "#fff";
    o.fillText(String(year), off.width / 2, off.height / 2);
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const step = Math.max(3, Math.round(fs / (reduced ? 16 : 24)));
    const cx = W / 2, cy = H * 0.16, ox = cx - off.width / 2, oy = cy - off.height / 2;
    for (let y = 0; y < off.height; y += step) for (let x = 0; x < off.width; x += step) {
      if (data[(y * off.width + x) * 4 + 3] < 128) continue;
      sparks.push({ x: cx, y: H * 0.5, tx: ox + x, ty: oy + y, form: 0, life: 4.2, max: 4.2, col: pick(["#ffd60a", "#ffe9a8", "#ffffff", "#7cf5c8"]), size: 2.4 * S, drag: 2, grav: 40 });
    }
    flash = reduced ? 0 : 0.45;
  };

  const sparkler = (x, y, col) => {
    for (let i = 0; i < (reduced ? 1 : 3); i++) { const a = rnd(0, Math.PI * 2), v = rnd(30, 90) * S; ground.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.2, 0.45), col }); }
  };
  const confetti = () => {
    for (let i = 0; i < (reduced ? 40 : 160); i++) ground.push({ x: rnd(0, W), y: rnd(-H * 0.3, 0), vx: rnd(-30, 30) * S, vy: rnd(60, 160) * S, life: rnd(3, 6), col: pick(SPARK), conf: true, r: rnd(0, 6) });
  };

  // ── loop ──
  const step = (dt) => {
    t += dt; drift += 14 * S * dt;
    flash = Math.max(0, flash - dt * 1.2);
    // launch rate rises toward midnight
    const secs = msLeft / 1000;
    const finaleAge = finaleAt < 0 ? -1 : t - finaleAt;
    let rate = secs > 3600 ? 0.45 : secs > 600 ? 0.7 : secs > 60 ? 1 : secs > 10 ? 1.8 : 3;
    if (finaleAge >= 0) rate = finaleAge < 25 ? 6 : 1.4;
    if (reduced) rate *= 0.3;
    nextLaunch -= dt;
    if (nextLaunch <= 0) { launch(finaleAge >= 0 && finaleAge < 25); nextLaunch = rnd(0.5, 1.5) / rate; }
    if (finaleAge > 1.4 && !wroteYear) { wroteYear = true; writeYear(); }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += 520 * S * dt; r.x += r.vx * dt; r.y += r.vy * dt;
      if (!reduced) ground.push({ x: r.x, y: r.y, vx: rnd(-10, 10) * S, vy: rnd(10, 40) * S, life: 0.35, col: "#ffcf6b", sky: true });
      if (r.vy >= 0 || r.y <= r.top) { burst(r.x, r.y, r.col, r.kind, r.big); rockets.splice(i, 1); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      if (p.tx != null && p.form < 1) {
        p.form = Math.min(1, p.form + dt * 1.25);
        const k = 1 - (1 - p.form) ** 3;
        p.x += (p.tx - p.x) * k * 0.35; p.y += (p.ty - p.y) * k * 0.35;
        continue;
      }
      if (p.tx != null && p.life > 1.4) continue; // hold the written year, then let it fall
      const d = Math.exp(-p.drag * dt);
      p.vx = (p.vx || 0) * d; p.vy = (p.vy || 0) * d + p.grav * S * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    if (sparks.length > 2600) sparks.splice(0, sparks.length - 2600);
    for (let i = ground.length - 1; i >= 0; i--) {
      const p = ground[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > H) { ground.splice(i, 1); continue; }
      if (p.conf) { p.vx += Math.sin(t * 3 + p.r) * 20 * S * dt; p.r += dt * 4; } else p.vy += 120 * S * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    train.wait -= dt;
    if (train.wait <= 0) { train.x += train.dir * 240 * S * dt; if (train.x < -900 * S || train.x > W + 900 * S) { train.dir *= -1; train.wait = rnd(6, 11); } }
    for (const c of cars) { c.x += c.dir * c.v * dt; if (c.x < -220 * S || c.x > W + 220 * S) Object.assign(c, newCar(c.dir)); }

    // runner celebrates: a jump every couple of seconds, a spin on most, non-stop after midnight
    const roofY = H * 0.7;
    if (!runner.air) {
      runner.wait -= dt;
      if (runner.wait <= 0) { runner.vy = -(reduced ? 420 : 640) * S; runner.air = true; runner.spin = !reduced && Math.random() < 0.6 ? 1 : 0; }
    } else {
      runner.vy += 1900 * S * dt; runner.y += runner.vy * dt;
      runner.spin = Math.max(0, runner.spin - dt * 1.6);
      if (runner.y >= 0) { runner.y = 0; runner.vy = 0; runner.air = false; runner.wait = finaleAge >= 0 ? rnd(0.1, 0.5) : rnd(1.4, 3.2); }
    }
    runner.roofY = roofY;
    for (const p of people) if (Math.random() < 0.7) sparkler(p.x + 9 * S, H * 0.805 - (p.h + 10) * S + Math.sin(t * 4 + p.sway) * 4 * S, p.hue);
  };

  const draw = () => {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#090d24"); sky.addColorStop(0.55, "#2a1b4a"); sky.addColorStop(1, "#5b2a5e");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const s of stars) { g.globalAlpha = 0.35 + 0.4 * Math.sin(t * 2 + s.p); g.fillStyle = "#fff"; g.fillRect(s.x, s.y, s.s * dpr, s.s * dpr); }
    g.globalAlpha = 1;
    const mx = W * 0.84, my = H * 0.14, mr = 30 * S;
    const mg = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4); mg.addColorStop(0, "rgba(255,240,210,.32)"); mg.addColorStop(1, "transparent");
    g.fillStyle = mg; g.fillRect(0, 0, W, H * 0.6);
    g.fillStyle = "#fff4dc"; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
    g.fillStyle = "rgba(200,190,170,.35)"; g.beginPath(); g.arc(mx - 9 * S, my - 6 * S, 7 * S, 0, 7); g.arc(mx + 10 * S, my + 8 * S, 5 * S, 0, 7); g.fill();
    if (flash > 0) { g.fillStyle = `rgba(255,214,160,${flash * 0.35})`; g.fillRect(0, 0, W, H); }

    // fireworks in the sky, behind the buildings
    g.save(); g.globalCompositeOperation = "lighter";
    for (const r of rockets) { g.fillStyle = "#fff3c4"; g.fillRect(r.x - 1.5 * S, r.y - 1.5 * S, 3 * S, 3 * S); }
    for (const p of ground) if (p.sky) { g.globalAlpha = p.life / 0.35 * 0.6; g.fillStyle = p.col; g.fillRect(p.x, p.y, 2 * S, 2 * S); }
    for (const p of sparks) {
      const k = Math.min(1, p.life / Math.min(p.max, 0.9));
      g.globalAlpha = p.crackle ? k * (Math.sin(t * 40 + p.x) > 0 ? 1 : 0.2) : k;
      g.fillStyle = p.col;
      const sz = p.size * (p.tx != null ? 1 : 0.6 + k * 0.6);
      g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      if (p.trail) { g.globalAlpha = k * 0.35; g.fillRect(p.x - sz / 4, p.y - sz * 3, sz / 2, sz * 3); }
    }
    g.restore(); g.globalAlpha = 1;

    const layer = (list, factor, base, body, winCol) => {
      const off = (drift * factor) % span;
      for (const k of [0, span]) for (const b of list) {
        const x = b.x - off + k;
        if (x > W || x + b.w < 0) continue;
        g.fillStyle = body; g.fillRect(x, base - b.h, b.w, b.h + 2);
        if (b.spire) { g.fillRect(x + b.w / 2 - 1.5 * S, base - b.h - 22 * S, 3 * S, 22 * S); g.fillStyle = Math.sin(t * 3 + b.x) > 0 ? "#ff5d8f" : "#5b2a5e"; g.fillRect(x + b.w / 2 - 2 * S, base - b.h - 24 * S, 4 * S, 4 * S); }
        for (const [wx, wy, warm] of b.wins) { g.fillStyle = warm ? "rgba(124,245,200,.55)" : winCol; g.fillRect(x + wx, base - b.h + wy, 5 * S, 6 * S); }
        if (b.neon) {
          g.save(); g.font = `800 ${15 * S}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.shadowColor = b.hue; g.shadowBlur = 14 * S;
          g.fillStyle = b.hue; g.globalAlpha = 0.75 + 0.25 * Math.sin(t * 9 + b.w); g.fillText(b.neon, x + b.w / 2, base - b.h + 22 * S); g.restore();
        }
      }
    };
    layer(far, 0.5, H * 0.66, "#1e2148", "rgba(255,214,140,.45)");
    // metro viaduct + train
    const vy = H * 0.6, voff = drift % (180 * S);
    g.fillStyle = "#252a52";
    for (let x = -voff; x < W + 180 * S; x += 180 * S) g.fillRect(x, vy, 16 * S, H * 0.25);
    g.fillRect(0, vy - 10 * S, W, 14 * S);
    if (train.wait <= 0) {
      const tw = 520 * S;
      g.fillStyle = "#1fb5a8"; g.beginPath(); g.roundRect(train.x - tw / 2, vy - 36 * S, tw, 26 * S, 8 * S); g.fill();
      g.fillStyle = "#e9fffb"; for (let i = 0; i < 14; i++) g.fillRect(train.x - tw / 2 + 14 * S + i * 36 * S, vy - 31 * S, 22 * S, 9 * S);
      g.fillStyle = "#ffe9a8"; g.beginPath(); g.arc(train.x + (train.dir < 0 ? -tw / 2 : tw / 2), vy - 22 * S, 4 * S, 0, 7); g.fill();
    }
    layer(mid, 1, H * 0.8, "#171a3a", "rgba(255,200,120,.35)");

    // pavement, road
    const walk = H * 0.8, road = H * 0.835;
    g.fillStyle = "#3b4175"; g.fillRect(0, walk, W, road - walk);
    g.fillStyle = "#7b83d6"; g.fillRect(0, road - 2 * S, W, 2 * S);
    const rg = g.createLinearGradient(0, road, 0, H); rg.addColorStop(0, "#1b1d38"); rg.addColorStop(1, "#0d0e1f");
    g.fillStyle = rg; g.fillRect(0, road, W, H - road);
    g.fillStyle = "rgba(255,255,255,.35)";
    const dash = 60 * S, doff = (t * 30 * S) % (dash * 2);
    for (let x = -doff; x < W; x += dash * 2) g.fillRect(x, H * 0.915, dash, 3 * S);

    // lamps + their light pools
    const lampH = 120 * S;
    for (const x of lamps) {
      const pool = g.createRadialGradient(x, walk + 6 * S, 0, x, walk + 6 * S, 90 * S); pool.addColorStop(0, "rgba(255,214,140,.28)"); pool.addColorStop(1, "transparent");
      g.fillStyle = pool; g.fillRect(x - 90 * S, walk - 40 * S, 180 * S, 120 * S);
      g.fillStyle = "#11132a"; g.fillRect(x - 2.5 * S, walk - lampH, 5 * S, lampH);
      g.fillRect(x - 2.5 * S, walk - lampH, 18 * S, 4 * S);
      const halo = g.createRadialGradient(x + 14 * S, walk - lampH + 6 * S, 0, x + 14 * S, walk - lampH + 6 * S, 40 * S); halo.addColorStop(0, "rgba(255,230,170,.55)"); halo.addColorStop(1, "transparent");
      g.fillStyle = halo; g.fillRect(x - 30 * S, walk - lampH - 34 * S, 90 * S, 80 * S);
      g.fillStyle = "#fff1c9"; g.beginPath(); g.ellipse(x + 14 * S, walk - lampH + 6 * S, 7 * S, 3.5 * S, 0, 0, 7); g.fill();
    }
    // string lights hung between the lamps
    for (let i = 0; i < lamps.length - 1; i++) {
      const x0 = lamps[i], x1 = lamps[i + 1], y0 = walk - lampH + 10 * S, sag = 34 * S;
      g.strokeStyle = "rgba(10,10,25,.8)"; g.lineWidth = 1.2 * S;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 + sag * 2, x1, y0); g.stroke();
      const n = Math.max(6, Math.round((x1 - x0) / (16 * S)));
      for (let k = 1; k < n; k++) {
        const u = k / n, bx = x0 + (x1 - x0) * u, by = y0 + 4 * sag * u * (1 - u);
        const on = Math.sin(t * 3 + k * 1.7 + i) > -0.4;
        g.fillStyle = NEON[(k + i) % 4]; g.globalAlpha = on ? 1 : 0.3;
        g.beginPath(); g.arc(bx, by + 2 * S, 2.6 * S, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }
    // people with sparklers
    for (const p of people) {
      const h = p.h * S, x = p.x, by = walk + 2 * S;
      g.fillStyle = "#0b0c1c";
      g.beginPath(); g.roundRect(x - 6 * S, by - h, 12 * S, h * 0.62, 5 * S); g.fill();
      g.fillRect(x - 5 * S, by - h * 0.42, 4 * S, h * 0.42); g.fillRect(x + 1 * S, by - h * 0.42, 4 * S, h * 0.42);
      g.beginPath(); g.arc(x, by - h - 6 * S, 6 * S, 0, 7); g.fill();
      g.strokeStyle = "#0b0c1c"; g.lineWidth = 3 * S; g.lineCap = "round";
      g.beginPath(); g.moveTo(x + 4 * S, by - h + 4 * S); g.lineTo(x + 9 * S, by - h - 10 * S + Math.sin(t * 4 + p.sway) * 4 * S); g.stroke();
    }
    // cars and autos
    for (const c of cars) drawVehicle(c, c.dir > 0 ? H * 0.885 : H * 0.965);

    // foreground rooftop with the Rooftop Rush runner
    const rw = Math.max(W * 0.3, 150 * S), ry = runner.roofY;
    const body = g.createLinearGradient(0, ry, 0, H); body.addColorStop(0, "#30355f"); body.addColorStop(1, "#12142a");
    g.fillStyle = body; g.fillRect(0, ry, rw, H - ry);
    g.fillStyle = "#7b83d6"; g.fillRect(0, ry, rw, 3 * S);
    g.fillStyle = "#3b4175"; g.fillRect(0, ry + 3 * S, rw, 6 * S);
    for (let wy = ry + 60 * S; wy < H; wy += 30 * S) for (let wx = 14 * S; wx < rw - 20 * S; wx += 26 * S) { g.fillStyle = ((wx * 7 + wy * 3) | 0) % 5 === 0 ? "rgba(255,214,140,.75)" : "rgba(120,140,220,.18)"; g.fillRect(wx, wy, 12 * S, 14 * S); }
    g.save(); g.font = `800 ${30 * S}px 'Barlow Condensed', sans-serif`; g.shadowColor = "#29AAE4"; g.shadowBlur = 18 * S;
    g.fillStyle = "#29AAE4"; g.globalAlpha = 0.85 + 0.15 * Math.sin(t * 9); g.fillText("DQD", 16 * S, ry + 44 * S); g.restore();
    drawRunner(g, rw * 0.55, ry + runner.y, S, 0, runner.air, runner.spin, false);

    // sparkler sparks + confetti in front
    for (const p of ground) {
      if (p.sky) continue;
      g.globalAlpha = Math.min(1, p.life * (p.conf ? 1 : 3)); g.fillStyle = p.col;
      if (p.conf) { g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillRect(-3 * S, -1.5 * S, 6 * S, 3 * S); g.restore(); }
      else g.fillRect(p.x, p.y, 1.8 * S, 1.8 * S);
    }
    g.globalAlpha = 1;
  };

  const drawVehicle = (c, y) => {
    const f = c.dir; // +1 drives right
    const w = (c.auto ? 46 : 74) * S, h = (c.auto ? 30 : 22) * S, x = c.x - w / 2;
    // headlight beam
    const hx = c.x + f * w / 2, beam = g.createLinearGradient(hx, 0, hx + f * 120 * S, 0);
    beam.addColorStop(0, "rgba(255,240,190,.35)"); beam.addColorStop(1, "transparent");
    g.fillStyle = beam; g.beginPath(); g.moveTo(hx, y - h * 0.45); g.lineTo(hx + f * 120 * S, y - h * 0.9); g.lineTo(hx + f * 120 * S, y + 4 * S); g.lineTo(hx, y - h * 0.25); g.fill();
    if (c.auto) {
      g.fillStyle = "#ffd60a"; g.beginPath(); g.roundRect(x, y - h * 0.55, w, h * 0.55, 5 * S); g.fill();
      g.fillStyle = "#16161c"; g.beginPath(); g.roundRect(x + w * 0.08, y - h, w * 0.84, h * 0.5, [10 * S, 10 * S, 2 * S, 2 * S]); g.fill();
      g.fillStyle = "#1fb5a8"; g.fillRect(x, y - h * 0.6, w, 3 * S);
    } else {
      g.fillStyle = c.col; g.beginPath(); g.roundRect(x, y - h * 0.6, w, h * 0.6, 6 * S); g.fill();
      g.beginPath(); g.roundRect(x + w * 0.2, y - h, w * 0.58, h * 0.48, 6 * S); g.fill();
      g.fillStyle = "rgba(160,200,255,.45)"; g.fillRect(x + w * 0.26, y - h * 0.92, w * 0.22, h * 0.32); g.fillRect(x + w * 0.52, y - h * 0.92, w * 0.2, h * 0.32);
    }
    g.fillStyle = "#0b0c1c"; for (const k of [0.22, 0.78]) { g.beginPath(); g.arc(x + w * k, y, 6 * S, 0, 7); g.fill(); }
    g.fillStyle = "#fff6d5"; g.beginPath(); g.arc(hx - f * 3 * S, y - h * 0.35, 3 * S, 0, 7); g.fill();
    g.fillStyle = "#ff3b5c"; g.fillRect(c.x - f * w / 2 - (f > 0 ? 0 : 3 * S), y - h * 0.42, 3 * S, 4 * S);
  };

  const frame = (now) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    step(dt); draw();
    raf = requestAnimationFrame(frame);
  };
  const onResize = () => build();
  build();
  window.addEventListener("resize", onResize);
  raf = requestAnimationFrame(frame);

  return {
    update(next) {
      if (next.year) year = next.year;
      if (next.msLeft != null) msLeft = next.msLeft;
      if (next.celebrating && !celebrating) { celebrating = true; finaleAt = t; confetti(); for (let i = 0; i < (reduced ? 2 : 6); i++) launch(true); }
    },
    destroy() { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); },
  };
}
