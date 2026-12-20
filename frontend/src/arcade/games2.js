/**
 * Sports mini game with drawn characters.
 *  SIX MACHINE   — time your shot as the ball arrives: perfect = SIX, good = FOUR, mistimed = edge or miss… 3 wickets.
 * api.demo = true runs a self-playing attract mode (used for the live covers on the arcade menu).
 */
import { drawBatsman, drawBowler, drawCrowd } from "./art";
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit";

/* ───────────────────────── SIX MACHINE ───────────────────────── */
export function sixMachine(g, api) {
  const { W, H, dpr, demo } = api;
  // Everything is sized from one scene unit so the pitch and the players stay in proportion on phones and wide screens.
  const u = Math.min(W * 1.25, H * 0.75);
  const y0 = H * 0.27, yHit = H * 0.78; // bowler's crease, point where the ball meets the bat
  const wTop = u * 0.09, wBot = u * 0.42;
  const k0 = wTop / wBot; // perspective scale at the bowler's end
  const s = u * 0.19; // batsman size
  const depth = (y) => (y - y0) / (yHit - y0);
  const scaleAt = (y) => lerp(k0, 1, clamp(depth(y), 0, 1.4));
  const halfW = (y) => lerp(wTop, wBot, depth(y)) / 2;
  const yS = H * 0.84, pS = depth(yS); // batting-end stumps (closest to the camera)
  const stumpH = s * 0.55, stumpHalf = s * 0.15;
  const bat = { x: W / 2 - s * 0.55, y: yHit + s * 0.25 }; // stands beside the line, so the ball stays visible
  const hands = { x: bat.x + s * 0.22, y: bat.y - s * 1.12 };
  const bowlerX = W / 2 - s * k0 * 0.25, runFrom = y0 - H * 0.06;
  const BACKLIFT = -2.3, SWING_T = 0.3, RUNUP = 0.7;
  const parts = makeParticles();
  const call = makeCallout();
  let runs = 0, wickets = 0, balls = 0, t = 0, gap = 1, dead = false;
  let swing = -1, aContact = 0; // swing progress 0..1 while swinging, -1 at rest
  let ball = null; // { p, dur, line, bounce, state: "bowl"|"hit"|"edge"|"bowled"|"done", swung, ... }
  let bowlerT = 0, wreck = null, tip = null;
  // presentation: crowd excitement, screen flash, LED "SIX!" mode, ball trail, this over's results, camera-flash twinkles
  let excite = 0, flash = null, ledSix = 0, overLog = [];
  const trail = [], twinkles = [];
  const logBall = (v) => { balls++; overLog.push(v); };

  const newBall = () => {
    const over = Math.floor(balls / 6);
    const dur = clamp(1.05 - over * 0.06, 0.55, 1.05) * rnd(0.92, 1.12);
    const kind = Math.random();
    const bounce = kind < 0.15 ? 0.92 : kind > 0.85 ? 0.45 : rnd(0.6, 0.8);
    ball = { p: 0, dur, line: rnd(-1, 1), bounce, state: "bowl", swung: false, t: 0 };
    bowlerT = 0; wreck = null; trail.length = 0;
    if (overLog.length >= 6) overLog = [];
    // the bat is swung through the point where this ball will arrive
    const c = posOf(ball, 1);
    ball.c = c;
    aContact = Math.atan2(-(c.x - hands.x), c.y - c.h - hands.y);
  };
  /** Ball position at progress p: ground point (x, y), height above it (h, screen px) and radius. */
  const posOf = (b, p = b.p) => {
    const y = lerp(y0, yHit, p);
    const sc = scaleAt(y);
    const x = W / 2 + (0.2 + b.line * 0.45) * s * sc;
    let h; // in batsman-scale units, then scaled for distance; continuous at the bounce and never below the pitch
    if (p < b.bounce) h = s * 1.6 * (1 - (p / b.bounce) ** 1.6);
    else { const q = clamp((p - b.bounce) / (1.5 - b.bounce), 0, 1); h = 4 * s * (0.25 + (1 - b.bounce) * 0.6) * q * (1 - q); }
    return { x, y, h: h * sc, sc, r: s * 0.055 * sc };
  };
  const score = () => api.score(runs, `${wickets}/3 wkts · ${Math.floor(balls / 6)}.${balls % 6} ov`);
  const say = (text) => { tip = { text, t: 1.3 }; };
  const outcome = (e) => {
    const a = Math.abs(e);
    if (a < 0.045) return 6;
    if (a < 0.085) return 4;
    if (a < 0.13) return 2;
    if (a < 0.18) return 1;
    return a < 0.25 ? -1 : 0; // -1 = edge, 0 = miss
  };
  const shoot = () => {
    if (dead || !ball || ball.state !== "bowl" || ball.swung || bowlerT < RUNUP || ball.p < 0.55) return;
    ball.swung = true; swing = 0; api.sfx?.("swing");
    const e = (ball.p - 1) * ball.dur; // seconds early (<0) or late (>0)
    const r = outcome(e);
    if (r === 0) { say(e < 0 ? "Too early" : "Too late"); return; } // ball carries on to the stumps
    const { x, y, h } = posOf(ball);
    ball.hx = x; ball.hy = y - h; ball.t = 0;
    // the ball waits at the bat until the swing gets there (a few frames), then flies
    const f = clamp((aContact - BACKLIFT) / (aContact + 1.4 - BACKLIFT), 0, 1);
    ball.hold = (1 - (1 - f) ** 0.25) * SWING_T;
    if (r === -1) {
      ball.state = "edge"; ball.runs = 0; logBall(0);
      ball.vx = (e < 0 ? -1 : 1) * u * 0.7; ball.vy = H * 0.5;
      call.show("EDGED!", "#ffb4a2"); api.sfx?.("tap"); say(e < 0 ? "Bit early" : "Bit late");
      parts.burst(x, y - h, "#fff3b0", 6, 2);
    } else {
      ball.state = "hit"; ball.runs = r; logBall(r);
      ball.vx = (e < 0 ? -1 : 1) * rnd(0.25, 1) * u * (r >= 4 ? 1.1 : 0.6);
      ball.vy = -(r === 6 ? 1.3 : r === 4 ? 0.8 : 0.45) * H;
      runs += r;
      parts.burst(x, y - h, "#fff3b0", r >= 4 ? 24 : 10, 4);
      api.sfx?.("hit"); if (r >= 4) setTimeout(() => api.sfx?.(r === 6 ? "six" : "four"), 120);
      if (r === 6) {
        call.show("SIX!", "#ffd60a"); parts.confetti(W / 2, H * 0.15, W * 0.8, 50); say("Perfect timing");
        excite = 1; ledSix = 2.6; flash = { c: "255,220,150", a: 0.38, t: 0.45, T: 0.45 };
        for (const col of ["#ffd60a", "#ff5d8f", "#29AAE4"]) parts.burst(rnd(W * 0.15, W * 0.85), rnd(H * 0.02, H * 0.1), col, 34, 5, 0.025);
      } else if (r === 4) { call.show("FOUR!", "#7cf5c8"); say("Great timing"); excite = Math.max(excite, 0.6); }
      else { call.show(r === 1 ? "1 run" : "2 runs", "#ffffff"); say(e < 0 ? "A touch early" : "A touch late"); }
    }
    score();
  };
  newBall();
  score();

  const drawStumps = (cx, base, sc, broken) => {
    const hgt = stumpH * sc, half = stumpHalf * sc, sw = Math.max(1.5 * dpr, s * 0.04 * sc);
    g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(cx, base, half * 1.5, sw * 1.4, 0, 0, 7); g.fill();
    for (const k of [-1, 0, 1]) {
      g.save(); g.translate(cx + k * half, base);
      if (broken) g.rotate(k === broken.stump ? broken.dir * Math.min(0.5, broken.t * 4) : 0);
      const wood = g.createLinearGradient(-sw / 2, 0, sw / 2, 0); wood.addColorStop(0, "#d8c394"); wood.addColorStop(1, "#f6ead0");
      g.fillStyle = wood; g.fillRect(-sw / 2, -hgt, sw, hgt);
      g.restore();
    }
    // bails sit on top; on a wicket they fly off and spin
    const bw = half * 0.95, bh = Math.max(1.2 * dpr, sw * 0.5);
    for (const side of [-1, 1]) {
      g.save();
      let bx = cx + side * half * 0.5, by = base - hgt - bh / 2;
      if (broken) { const tt = broken.t; bx += side * u * 0.25 * tt + broken.dir * u * 0.1 * tt; by += -H * 0.35 * tt + H * 0.6 * tt * tt; g.translate(bx, by); g.rotate(side * tt * 9); }
      else g.translate(bx, by);
      g.fillStyle = "#c9a35a"; g.fillRect(-bw / 2, -bh / 2, bw, bh);
      g.restore();
    }
  };
  const drawBall = (x, y, r) => {
    g.fillStyle = "#b5121b"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = "#f3e7d3"; g.lineWidth = Math.max(1, r * 0.22); g.beginPath(); g.arc(x, y, r * 0.7, -0.6, 0.6); g.stroke();
    g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, 7); g.fill();
  };
  const ballR = () => s * 0.055 * (ball.state === "hit" ? clamp(1 - ball.t * 0.45, 0.3, 1) : 1 + ball.t * 0.6);
  const drawTrail = () => {
    for (let i = 0; i < trail.length - 1; i++) {
      const p = trail[i], k = (i + 1) / trail.length;
      g.fillStyle = `rgba(255,236,210,${0.32 * k})`; g.beginPath(); g.arc(p.x, p.y, p.r * (0.35 + 0.6 * k), 0, 7); g.fill();
    }
  };
  const top = H * 0.198; // grass starts below the advertising boards
  /** Everything that never moves: sky, stadium, floodlights, outfield and pitch. Painted once into a cached layer. */
  const paintStatic = (b) => {
    const sky = b.createLinearGradient(0, 0, 0, H * 0.2);
    sky.addColorStop(0, "#040814"); sky.addColorStop(0.6, "#0c1d3a"); sky.addColorStop(1, "#173462");
    b.fillStyle = sky; b.fillRect(0, 0, W, H * 0.2);
    b.fillStyle = "rgba(255,255,255,.7)";
    for (let i = 0; i < 50; i++) { const r = rnd(0.5, 1.3) * dpr; b.fillRect(rnd(0, W), rnd(0, H * 0.03), r, r); }
    // roof canopy with a row of warm lights underneath
    const roof = b.createLinearGradient(0, H * 0.03, 0, H * 0.062); roof.addColorStop(0, "#0d1526"); roof.addColorStop(1, "#1d2a42");
    b.fillStyle = roof; b.fillRect(0, H * 0.03, W, H * 0.032);
    b.fillStyle = "rgba(255,255,255,.12)"; b.fillRect(0, H * 0.03, W, Math.max(1, 1.5 * dpr));
    const step = Math.max(18 * dpr, W / 40);
    for (let x = step / 2; x < W; x += step) {
      const lg = b.createRadialGradient(x, H * 0.058, 0, x, H * 0.058, 7 * dpr); lg.addColorStop(0, "rgba(255,233,176,.9)"); lg.addColorStop(1, "rgba(255,233,176,0)");
      b.fillStyle = lg; b.fillRect(x - 7 * dpr, H * 0.058 - 7 * dpr, 14 * dpr, 14 * dpr);
    }
    // tiered stands
    const st = b.createLinearGradient(0, H * 0.062, 0, H * 0.172); st.addColorStop(0, "#1a2740"); st.addColorStop(1, "#2a3b58");
    b.fillStyle = st; b.fillRect(0, H * 0.062, W, H * 0.11);
    for (let i = 1; i < 5; i++) {
      const y = H * 0.062 + i * (H * 0.11 / 5);
      b.fillStyle = "rgba(0,0,0,.35)"; b.fillRect(0, y, W, Math.max(1, 2 * dpr));
      b.fillStyle = "rgba(255,255,255,.05)"; b.fillRect(0, y + 2 * dpr, W, Math.max(1, dpr));
    }
    // outfield: lit in the middle, darker towards the edges, with perspective mowing stripes
    const of = b.createRadialGradient(W / 2, H * 0.62, 0, W / 2, H * 0.62, Math.max(W, H) * 0.75);
    of.addColorStop(0, "#3fae4e"); of.addColorStop(0.55, "#2b8a3a"); of.addColorStop(1, "#175a25");
    b.fillStyle = of; b.fillRect(0, top, W, H - top);
    const N = 14;
    for (let i = 0; i < N; i++) {
      const ya = top + (H - top) * (i / N) ** 1.6, yb = top + (H - top) * ((i + 1) / N) ** 1.6;
      b.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.055)"; b.fillRect(0, ya, W, yb - ya);
    }
    // 30-yard circle and the boundary rope
    b.save(); b.setLineDash([8 * dpr, 10 * dpr]); b.strokeStyle = "rgba(255,255,255,.32)"; b.lineWidth = 2 * dpr;
    b.beginPath(); b.ellipse(W / 2, yHit, Math.min(W * 0.46, u * 0.9), (yHit - y0) * 0.62, 0, 0, 7); b.stroke(); b.restore();
    b.lineWidth = 3 * dpr;
    b.strokeStyle = "rgba(0,0,0,.25)"; b.beginPath(); b.ellipse(W / 2, H * 0.97 + 2 * dpr, W * 0.62, H * 0.75, 0, Math.PI * 1.06, Math.PI * 1.94); b.stroke();
    b.strokeStyle = "#f4f4f4"; b.beginPath(); b.ellipse(W / 2, H * 0.97, W * 0.62, H * 0.75, 0, Math.PI * 1.06, Math.PI * 1.94); b.stroke();
    // pitch: lighter down the middle, grass edges, speckles, worn patches, creases
    const pt = y0 - H * 0.03;
    const pg = b.createLinearGradient(W / 2 - halfW(H), 0, W / 2 + halfW(H), 0);
    pg.addColorStop(0, "#b39459"); pg.addColorStop(0.5, "#dcc28a"); pg.addColorStop(1, "#b39459");
    b.fillStyle = pg;
    b.beginPath(); b.moveTo(W / 2 - halfW(pt), pt); b.lineTo(W / 2 + halfW(pt), pt); b.lineTo(W / 2 + halfW(H), H); b.lineTo(W / 2 - halfW(H), H); b.closePath(); b.fill();
    b.strokeStyle = "rgba(0,0,0,.18)"; b.lineWidth = Math.max(1, 1.5 * dpr); b.stroke();
    for (let i = 0; i < 900; i++) {
      const yy = lerp(pt, H, Math.random() ** 1.3), sc = scaleAt(yy);
      b.fillStyle = Math.random() < 0.6 ? "rgba(110,75,35,.22)" : "rgba(255,250,235,.16)";
      const r = rnd(0.6, 1.6) * dpr * sc; b.fillRect(W / 2 + rnd(-1, 1) * halfW(yy) * 0.97, yy, r, r);
    }
    const patch = (cx, cy, rx, ry, a) => {
      const pg2 = b.createRadialGradient(cx, cy, 0, cx, cy, rx); pg2.addColorStop(0, `rgba(130,95,50,${a})`); pg2.addColorStop(1, "rgba(130,95,50,0)");
      b.save(); b.translate(cx, cy); b.scale(1, ry / rx); b.translate(-cx, -cy); b.fillStyle = pg2; b.fillRect(cx - rx, cy - rx, rx * 2, rx * 2); b.restore();
    };
    const yLen = lerp(y0, yHit, 0.7);
    patch(W / 2, yLen, halfW(yLen) * 0.8, halfW(yLen) * 0.35, 0.3); // good-length scuff where the ball pitches
    patch(W / 2, (yHit + yS) / 2, halfW(yHit) * 1.0, halfW(yHit) * 0.4, 0.38); // batting-end footmarks
    patch(W / 2, y0 + H * 0.02, halfW(y0) * 1.1, halfW(y0) * 0.4, 0.3); // bowler's footmarks
    b.strokeStyle = "rgba(255,255,255,.88)";
    const line = (yy, k = 1) => { b.lineWidth = Math.max(1, 2 * dpr * scaleAt(yy)); b.beginPath(); b.moveTo(W / 2 - halfW(yy) * k, yy); b.lineTo(W / 2 + halfW(yy) * k, yy); b.stroke(); };
    line(y0, 0.7); line(y0 + H * 0.03); line(yS, 0.7); line(yS - H * 0.065);
    for (const side of [-1, 1]) {
      b.lineWidth = Math.max(1, 2 * dpr);
      b.beginPath(); b.moveTo(W / 2 + side * halfW(yS) * 0.7, yS - H * 0.065); b.lineTo(W / 2 + side * halfW(H) * 0.7, H); b.stroke();
    }
    // advertising-board frame (the scrolling text is drawn every frame)
    b.fillStyle = "#070b14"; b.fillRect(0, H * 0.172, W, H * 0.026);
    b.fillStyle = "rgba(255,255,255,.16)"; b.fillRect(0, H * 0.172, W, Math.max(1, dpr)); b.fillRect(0, H * 0.198 - Math.max(1, dpr), W, Math.max(1, dpr));
    // floodlight towers: lattice pole, lamp head, glare and soft beams onto the field
    const hw = Math.max(30 * dpr, u * 0.09), hh = hw * 0.55, hy = H * 0.03;
    for (const lx of [W * 0.07, W * 0.93]) {
      b.strokeStyle = "#3a4558"; b.lineWidth = Math.max(1, 1.5 * dpr);
      const pw = hw * 0.18;
      b.beginPath(); b.moveTo(lx - pw, H * 0.172); b.lineTo(lx - pw * 0.4, hy); b.moveTo(lx + pw, H * 0.172); b.lineTo(lx + pw * 0.4, hy); b.stroke();
      for (let y = H * 0.172, k = 0; y > hy + hh; y -= hw * 0.35, k++) { b.beginPath(); b.moveTo(lx - pw, y); b.lineTo(lx + pw, y - hw * 0.35); b.stroke(); }
      b.fillStyle = "#1a2030"; b.beginPath(); b.roundRect(lx - hw / 2, hy - hh / 2, hw, hh, 3 * dpr); b.fill();
      b.fillStyle = "#fffbe8";
      const cw = hw / 4, ch = hh / 3;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { b.beginPath(); b.roundRect(lx - hw / 2 + i * cw + cw * 0.15, hy - hh / 2 + j * ch + ch * 0.15, cw * 0.7, ch * 0.7, 1.5 * dpr); b.fill(); }
      b.save(); b.globalCompositeOperation = "lighter";
      const gl = b.createRadialGradient(lx, hy, 0, lx, hy, u * 0.35); gl.addColorStop(0, "rgba(255,250,225,.55)"); gl.addColorStop(0.25, "rgba(255,245,210,.14)"); gl.addColorStop(1, "rgba(255,245,210,0)");
      b.fillStyle = gl; b.fillRect(lx - u * 0.35, hy - u * 0.35, u * 0.7, u * 0.7);
      const tx = lx < W / 2 ? W * 0.58 : W * 0.42;
      const bm = b.createLinearGradient(0, hy, 0, H); bm.addColorStop(0, "rgba(255,248,220,.07)"); bm.addColorStop(1, "rgba(255,248,220,0)");
      b.fillStyle = bm; b.beginPath(); b.moveTo(lx - hw * 0.3, hy); b.lineTo(lx + hw * 0.3, hy); b.lineTo(tx + W * 0.18, H); b.lineTo(tx - W * 0.18, H); b.closePath(); b.fill();
      b.restore();
    }
    // vignette
    const vg = b.createRadialGradient(W / 2, H * 0.55, Math.max(W, H) * 0.42, W / 2, H * 0.55, Math.max(W, H) * 0.85);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.4)");
    b.fillStyle = vg; b.fillRect(0, 0, W, H);
  };
  const layer = (() => {
    try {
      const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : document.createElement("canvas");
      c.width = W; c.height = H;
      const b = c.getContext("2d");
      if (!b) return null;
      paintStatic(b);
      return c;
    } catch { return null; } // no offscreen canvas: paint it every frame instead
  })();
  const LED_TEXT = "DQD GAMING HUB  •  KADAVANTHRA, KOCHI  •  PS5 · VR · SIMS  •  ";
  const drawBoards = () => {
    const by = H * 0.172 + Math.max(1, dpr), bh = H * 0.026 - 2 * Math.max(1, dpr);
    g.save(); g.beginPath(); g.rect(0, by, W, bh); g.clip();
    const six = ledSix > 0;
    if (six) { g.fillStyle = `rgba(255,214,10,${Math.floor(t * 8) % 2 ? 0.22 : 0.08})`; g.fillRect(0, by, W, bh); }
    const txt = six ? "SIX!   SIX!   SIX!   " : LED_TEXT;
    g.font = `800 ${bh * 0.78}px 'Barlow Condensed', sans-serif`; g.textBaseline = "middle"; g.textAlign = "left";
    const tw = Math.max(1, g.measureText(txt).width);
    g.fillStyle = six ? (Math.floor(t * 8) % 2 ? "#ffd60a" : "#ff9f1c") : ["#29AAE4", "#ffd60a", "#7cf5c8"][Math.floor(t / 3) % 3];
    for (let x = -((t * (six ? 140 : 60) * dpr) % tw); x < W; x += tw) g.fillText(txt, x, by + bh / 2 + dpr);
    g.fillStyle = "rgba(0,0,0,.55)"; // panel joints
    for (let x = W / 6; x < W; x += W / 6) g.fillRect(x, by, Math.max(1, 1.5 * dpr), bh);
    g.restore(); g.textBaseline = "alphabetic";
  };
  const drawOver = () => {
    const x0 = 14 * dpr, y0b = 72 * dpr, cr = 9.5 * dpr, gapX = 24 * dpr;
    g.save();
    g.font = `700 ${10.5 * dpr}px 'Inter', sans-serif`; g.textBaseline = "middle"; g.textAlign = "left";
    const lw = g.measureText("THIS OVER").width;
    const w = 12 * dpr + lw + 10 * dpr + gapX * 6, h = 30 * dpr;
    g.fillStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.roundRect(x0, y0b, w, h, h / 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = Math.max(1, dpr); g.stroke();
    g.fillStyle = "rgba(255,255,255,.75)"; g.fillText("THIS OVER", x0 + 12 * dpr, y0b + h / 2);
    g.textAlign = "center"; g.font = `800 ${12 * dpr}px 'Barlow Condensed', sans-serif`;
    for (let i = 0; i < 6; i++) {
      const cx = x0 + 12 * dpr + lw + 10 * dpr + gapX * i + gapX / 2 - 2 * dpr, cy = y0b + h / 2, v = overLog[i];
      g.beginPath(); g.arc(cx, cy, cr, 0, 7);
      if (v === undefined) { g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = Math.max(1, 1.5 * dpr); g.stroke(); continue; }
      const fill = v === 6 ? "#ffd60a" : v === 4 ? "#7cf5c8" : v === "W" ? "#ff4d4d" : v === 0 ? "rgba(255,255,255,.22)" : "#ffffff";
      g.fillStyle = fill; g.fill();
      g.fillStyle = v === "W" || v === 0 ? "#fff" : "#0b1e28";
      g.fillText(v === 0 ? "•" : String(v), cx, cy + dpr);
    }
    g.restore(); g.textBaseline = "alphabetic"; g.textAlign = "left";
  };
  const drawBowledBall = () => {
    const b = posOf(ball);
    g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(b.x, b.y, b.r * 1.1, b.r * 0.45, 0, 0, 7); g.fill();
    drawBall(b.x, b.y - b.h, b.r);
  };

  return {
    input(e) { if (e.type === "tap" || (e.type === "key" && (e.key === " " || e.key === "ArrowUp"))) shoot(); },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      if (tip) { tip.t -= dt; if (tip.t <= 0) tip = null; }
      if (swing >= 0) { swing += dt / SWING_T; if (swing >= 1) swing = -1; }
      if (wreck) wreck.t += dt;
      excite = Math.max(0, excite - dt * 0.45); ledSix = Math.max(0, ledSix - dt);
      if (flash) { flash.t -= dt; if (flash.t <= 0) flash = null; }
      for (let i = twinkles.length - 1; i >= 0; i--) { twinkles[i].t -= dt; if (twinkles[i].t <= 0) twinkles.splice(i, 1); }
      if (Math.random() < 0.25 + excite * 2) twinkles.push({ x: rnd(0, W), y: rnd(H * 0.07, H * 0.165), t: 0.12 });
      if (ball) { // remember where the ball has been, for the motion trail
        const v = ball.state === "bowl" && bowlerT >= RUNUP ? (() => { const b = posOf(ball); return { x: b.x, y: b.y - b.h, r: b.r }; })()
          : (ball.state === "hit" || ball.state === "edge") && !(ball.hold > 0) ? { x: ball.hx, y: ball.hy, r: ballR() } : null;
        if (v) { trail.push(v); if (trail.length > 8) trail.shift(); }
      }
      if (dead) return; // innings over: no more balls
      if (!ball) { gap -= dt; if (gap <= 0) newBall(); return; }
      bowlerT += dt;
      ball.t += dt;
      if (ball.state === "bowl") {
        if (bowlerT < RUNUP) return; // run-up
        ball.p += dt / ball.dur;
        if (demo && !ball.swung && ball.p > 1 - 0.03 / ball.dur + rnd(-0.02, 0.02)) shoot();
        if (ball.state === "bowl" && ball.p >= pS && !ball.judged) {
          ball.judged = true;
          const b = posOf(ball, pS);
          const hitsStumps = Math.abs(b.x - W / 2) < stumpHalf * b.sc + b.r && b.h < stumpH * b.sc;
          if (hitsStumps && !demo) {
            logBall("W"); wickets++;
            flash = { c: "255,50,50", a: 0.25, t: 0.35, T: 0.35 };
            ball.state = "bowled"; ball.p = pS; ball.t = 0;
            wreck = { t: 0, stump: b.x < W / 2 - stumpHalf * 0.4 ? -1 : b.x > W / 2 + stumpHalf * 0.4 ? 1 : 0, dir: b.x < W / 2 ? 1 : -1 };
            call.show("BOWLED!", "#ff4d4d"); api.sfx?.("crash");
            parts.burst(W / 2, yS - stumpH, "#d9b46a", 26, 5);
            score();
            if (wickets >= 3) { dead = true; api.over(runs); }
            return;
          }
          logBall(0);
          call.show(ball.swung ? "Beaten!" : "dot ball", "rgba(255,255,255,.8)"); if (ball.swung) api.sfx?.("miss");
          score();
        }
        if (ball.p >= 1.5) ball.state = "done"; // rolled past the camera
      } else if (ball.state === "hit" || ball.state === "edge") {
        if (ball.hold > 0) { ball.hold -= dt; return; }
        ball.hx += ball.vx * dt; ball.hy += ball.vy * dt;
        if (ball.state === "hit") ball.vy += (ball.runs === 6 ? 0.5 : ball.runs === 4 ? 1.1 : 0.6) * H * dt;
        if (ball.t > (ball.state === "edge" ? 0.8 : 1.4)) ball.state = "done";
      } else if (ball.state === "bowled" && ball.t > 1) ball.state = "done";
      if (ball.state === "done") { ball = null; gap = 0.9; }
    },
    draw() {
      if (layer) g.drawImage(layer, 0, 0); else paintStatic(g);
      // live stadium: bobbing crowd (jumps after a big hit), aisles, camera flashes, scrolling boards
      drawCrowd(g, 0, H * 0.07, W, H * 0.098, t, 7, 1 + excite * 3);
      g.fillStyle = "rgba(14,22,38,.9)";
      for (let x = W / 5; x < W - 1; x += W / 5) g.fillRect(x - 4 * dpr, H * 0.062, 8 * dpr, H * 0.11);
      for (const tw of twinkles) { g.fillStyle = `rgba(255,255,255,${tw.t / 0.12})`; g.beginPath(); g.arc(tw.x, tw.y, 1.8 * dpr, 0, 7); g.fill(); }
      drawBoards();
      // bowler's-end stumps, then the bowler running in (or standing at the top of the run-up between balls)
      drawStumps(W / 2, y0, k0, null);
      const sb = s * k0 * 1.1;
      const run = ball ? clamp(bowlerT / RUNUP, 0, 1) : 0;
      const after = ball ? Math.max(0, bowlerT - RUNUP) : 0;
      const arm = run < 1 ? 1.6 - run * 3.1 : -1.5 + Math.min(1, after / 0.3) * 3.3;
      drawBowler(g, bowlerX, lerp(runFrom, y0 - H * 0.005, run), sb, run > 0 && run < 1 ? t : 0, arm);
      // ball in flight: shadow on the pitch, ball above it; drawn in depth order with the batsman and stumps
      const inFlight = ball && ball.state === "bowl" && bowlerT >= RUNUP;
      const b = inFlight ? posOf(ball) : null;
      const flight = () => {
        drawTrail();
        g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(b.x, b.y, b.r * 1.1, b.r * 0.45, 0, 0, 7); g.fill();
        drawBall(b.x, b.y - b.h, b.r);
      };
      // timing target on the pitch where the ball will meet the bat; brightens as the ball gets there
      if (b && !ball.swung && ball.p > 0.4 && ball.p < 1.08 && !demo) {
        const c = ball.c, k = clamp((ball.p - 0.4) / 0.6, 0, 1), rx = c.r * 3.4 * (1.7 - 0.7 * k);
        const sweet = Math.abs(ball.p - 1) * ball.dur < 0.045;
        g.fillStyle = `rgba(255,214,10,${sweet ? 0.35 : 0.08 * k})`; g.beginPath(); g.ellipse(c.x, c.y, rx, rx * 0.38, 0, 0, 7); g.fill();
        g.strokeStyle = `rgba(255,214,10,${0.2 + 0.7 * k})`; g.lineWidth = 2 * dpr; g.stroke();
      }
      const dBat = depth(bat.y);
      if (b && ball.p < dBat) flight();
      // batsman: back-lift at rest; when swinging, the bat sweeps through this ball's arrival point (contact comes almost at once)
      const ease = swing < 0 ? 0 : 1 - (1 - swing) ** 4;
      drawBatsman(g, bat.x, bat.y, s, lerp(BACKLIFT, aContact + 1.4, ease));
      if (b && ball.p >= dBat && ball.p < pS) flight();
      if (ball && ball.state === "bowled") drawBowledBall();
      drawStumps(W / 2, yS, 1, wreck);
      if (b && ball.p >= pS) flight();
      // ball after the hit or the edge
      if (ball && (ball.state === "hit" || ball.state === "edge")) {
        drawTrail();
        drawBall(ball.hx, ball.hy, ballR());
      }
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (tip) {
        g.save(); g.globalAlpha = Math.min(1, tip.t * 3);
        g.font = `700 ${18 * dpr}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
        g.lineWidth = 4 * dpr; g.strokeStyle = "rgba(0,0,0,.5)"; g.strokeText(tip.text.toUpperCase(), W / 2, H * 0.42 + 46 * dpr);
        g.fillStyle = "#fff"; g.fillText(tip.text.toUpperCase(), W / 2, H * 0.42 + 46 * dpr);
        g.restore();
      }
      if (!demo && (balls > 0 || ball?.swung)) drawOver(); // the first-ball hint sits in the same area
      if (flash) { g.fillStyle = `rgba(${flash.c},${flash.a * (flash.t / flash.T)})`; g.fillRect(0, 0, W, H); }
      if (balls === 0 && !ball?.swung && !demo) hint(g, W, H * 0.12, dpr, "Hit SWING (or tap anywhere) as the ball reaches the bat");
    },
  };
}
