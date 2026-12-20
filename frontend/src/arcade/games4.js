/**
 * Kerala-scene mini games (all drawn on canvas, no images).
 *  VALLAM KALI    — snake-boat race on the backwaters. Paddle on the drum beat: perfect strokes surge the boat.
 *  COCONUT CLIMB  — climb a coconut palm. Tap the left or right side to climb that side; dodge fronds and crows.
 * api.demo = true runs a self-playing attract mode (used for the live covers on the arcade menu).
 */
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit";

function palm(g, x, base, h, S, sway, trunk = "#6b4f2e", leaf = "#2f7d3a") {
  g.strokeStyle = trunk; g.lineWidth = 6 * S; g.lineCap = "round";
  const tx = x + h * 0.18 + sway, ty = base - h;
  g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + h * 0.02, base - h * 0.6, tx, ty); g.stroke();
  g.strokeStyle = leaf; g.lineWidth = 4 * S;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI + Math.sin(sway * 0.05 + i) * 0.08;
    const l = h * 0.42;
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * l * 0.6, ty + Math.sin(a) * l * 0.6 - 10 * S, tx + Math.cos(a) * l, ty + Math.sin(a) * l * 0.6 + l * 0.35); g.stroke();
  }
  g.fillStyle = "#7a5a2a"; g.beginPath(); g.arc(tx, ty + 4 * S, 4 * S, 0, 7); g.fill();
}

/* ───────────────────────── VALLAM KALI ───────────────────────── */
const BOATS = [
  { flag: "#e63946", name: "Karichal" },
  { flag: "#2a9d8f", name: "Payippad" },
  { flag: "#ffd60a", name: "You" },
  { flag: "#7b2cbf", name: "Champakulam" },
];

export function vallamKali(g, api) {
  const { W, H, dpr, demo } = api;
  const S = H / 620;
  const ME = 2;
  const FINISH = 3600 * S;
  const lanesY = [0.52, 0.64, 0.76, 0.89].map((k) => H * k);
  const boatL = Math.min(330 * S, W * 0.62);
  const parts = makeParticles(), call = makeCallout();
  const palms = Array.from({ length: 14 }, (_, i) => ({ x: i * 150 * S + rnd(-30, 30) * S, h: rnd(70, 110) * S, s: rnd(0, 6) }));
  const crowd = Array.from({ length: 70 }, (_, i) => ({ x: i * 28 * S, c: ["#e63946", "#ffd60a", "#2a9d8f", "#ffffff", "#ff9f1c", "#7b2cbf"][i % 6], umb: Math.random() < 0.25, p: rnd(0, 6) }));
  let race = 0, phase, phaseT, t = 0, boats, beatI, beatT, beatN, judged, boost, score = 0, perfects = 0, streak = 0, label = "", labelT = 0, dead = false, result = 0;

  const startRace = () => {
    race++;
    phase = "ready"; phaseT = 3;
    beatI = Math.max(0.36, 0.6 - 0.04 * (race - 1));
    beatT = 0; beatN = 0; judged = -1; boost = 0; streak = 0;
    boats = BOATS.map((b, i) => ({ ...b, x: 0, v: 0, base: i === ME ? 0 : (205 + 16 * race) * S * rnd(0.93, 1.07), wob: rnd(0, 6), done: false, stroke: 0 }));
    call.show(`RACE ${race}`, "#ffd60a");
  };
  const report = () => api.score(score, `Race ${race}${streak > 2 ? ` · ${streak} in a row` : ""}`);
  const tap = () => {
    if (dead || phase !== "race") return;
    const sinceLast = beatT, toNext = beatI - beatT;
    const near = sinceLast < toNext ? beatN : beatN + 1;
    const e = Math.min(sinceLast, toNext);
    const me = boats[ME];
    me.stroke = 1;
    if (near === judged) { boost -= 30 * S; streak = 0; label = "TOO FAST"; labelT = 0.6; api.sfx?.("miss"); return; }
    judged = near;
    if (e < 0.075) { boost += 95 * S; perfects++; streak++; score += 2; label = "PERFECT"; api.sfx?.("coin"); parts.burst(Math.min(W * 0.9, boatL + 30 * S) - boatL * 0.4, lanesY[ME], "#ffffff", 10, 3 * S); }
    else if (e < 0.16) { boost += 52 * S; streak++; label = "GOOD"; api.sfx?.("tap"); }
    else { boost -= 35 * S; streak = 0; label = "OFF BEAT"; api.sfx?.("miss"); }
    labelT = 0.6;
    if (streak && streak % 10 === 0) { call.show(`${streak} STROKES!`, "#7cf5c8"); api.sfx?.("level"); }
    report();
  };
  startRace();
  report();

  return {
    input(e) { if (e.type === "tap" || (e.type === "key" && [" ", "ArrowUp", "ArrowLeft", "ArrowRight", "a", "d"].includes(e.key))) tap(); },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      labelT = Math.max(0, labelT - dt);
      phaseT -= dt;
      beatT += dt;
      if (beatT >= beatI) { beatT -= beatI; beatN++; if (phase === "race") api.sfx?.("drum"); } // the chenda beat to paddle on
      if (demo && phase === "race") {
        const b = boats[ME];
        if (judged < beatN && beatT > rnd(0, 0.05) && beatT < 0.1) tap();
        if (b.x > FINISH * 1.2) startRace();
      }
      if (phase === "ready") { if (phaseT <= 0) { phase = "race"; call.show("GO!", "#7cf5c8"); api.sfx?.("level"); } return; }
      for (const [i, b] of boats.entries()) {
        b.stroke = Math.max(0, b.stroke - dt * 3);
        if (i === ME) {
          boost = Math.max(-60 * S, boost * Math.exp(-0.8 * dt));
          b.v = Math.max(40 * S, 120 * S + boost);
        } else {
          b.v = b.base * (1 + 0.06 * Math.sin(t * 0.7 + b.wob));
          if ((t + b.wob) % 0.55 < dt) b.stroke = 1;
        }
        if (phase !== "done" || i !== ME) b.x += b.v * dt;
      }
      if (phase === "race" && boats[ME].x >= FINISH) {
        const pos = 1 + boats.filter((b, i) => i !== ME && b.x >= FINISH).length;
        result = pos;
        phase = "done"; phaseT = 2.8;
        if (pos < 4) {
          const pts = [100, 60, 30][pos - 1];
          score += pts;
          call.show(pos === 1 ? "1ST PLACE!" : pos === 2 ? "2ND PLACE" : "3RD PLACE", pos === 1 ? "#ffd60a" : "#ffffff");
          if (pos === 1) parts.confetti(W / 2, H * 0.1, W * 0.8, 60);
          api.sfx?.(pos === 1 ? "fanfare" : "level");
        } else {
          call.show("LAST PLACE", "#ff5d8f"); api.sfx?.("hurt");
          if (!demo) { dead = true; api.over(score); }
        }
        report();
      }
      if (phase === "done" && phaseT <= 0 && !dead) startRace();
    },
    draw() {
      const me = boats[ME];
      const cam = me.x - Math.min(W * 0.9, boatL + 30 * S); // whole boat on screen, room ahead to see rivals
      // sky + far bank
      const sky = g.createLinearGradient(0, 0, 0, H * 0.4); sky.addColorStop(0, "#69b7e6"); sky.addColorStop(1, "#d9f1ff");
      g.fillStyle = sky; g.fillRect(0, 0, W, H * 0.4);
      g.fillStyle = "rgba(255,255,255,.8)";
      for (const [cx, cy, w] of [[0.15, 0.08, 70], [0.5, 0.14, 100], [0.85, 0.06, 80]]) { const x = ((W * cx - cam * 0.03) % (W + 200 * S) + W + 200 * S) % (W + 200 * S) - 100 * S; g.beginPath(); g.ellipse(x, H * cy, w * S, 14 * S, 0, 0, 7); g.ellipse(x + 30 * S, H * cy - 8 * S, w * 0.5 * S, 12 * S, 0, 0, 7); g.fill(); }
      const bank = H * 0.4;
      const span = 14 * 150 * S;
      for (const p of palms) { const x = ((p.x - cam * 0.35) % span + span) % span - 60 * S; palm(g, x, bank, p.h, S, Math.sin(t + p.s) * 3 * S); }
      g.fillStyle = "#3f8f4a"; g.fillRect(0, bank - 4 * S, W, 18 * S);
      const cspan = 70 * 28 * S;
      for (const c of crowd) {
        const x = ((c.x - cam * 0.5) % cspan + cspan) % cspan - 20 * S, bob = Math.max(0, Math.sin(t * 6 + c.p)) * 3 * S;
        g.fillStyle = c.c; g.fillRect(x - 4 * S, bank + 2 * S - bob, 8 * S, 9 * S);
        g.fillStyle = "#3a2618"; g.beginPath(); g.arc(x, bank - 1 * S - bob, 3.4 * S, 0, 7); g.fill();
        if (c.umb) { g.fillStyle = c.c; g.beginPath(); g.arc(x, bank - 8 * S - bob, 9 * S, Math.PI, 0); g.fill(); }
      }
      // water
      const wg = g.createLinearGradient(0, bank + 14 * S, 0, H); wg.addColorStop(0, "#3d8fb0"); wg.addColorStop(1, "#164e6b");
      g.fillStyle = wg; g.fillRect(0, bank + 14 * S, W, H);
      g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 2 * S;
      for (let i = 0; i < 9; i++) { const y = bank + 30 * S + i * 30 * S; const off = (cam * (0.6 + i * 0.06)) % (90 * S); for (let x = -off; x < W; x += 90 * S) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 15 * S, y - 3 * S, x + 30 * S, y); g.stroke(); } }
      // buoys between lanes + finish line
      for (let k = 0; k < 3; k++) { const y = (lanesY[k] + lanesY[k + 1]) / 2 + 8 * S; const off = cam % (160 * S); for (let x = -off; x < W; x += 160 * S) { g.fillStyle = "#ff6b35"; g.beginPath(); g.arc(x, y, 3.5 * S, 0, 7); g.fill(); } }
      const fx = FINISH - cam;
      if (fx > -40 && fx < W + 40) {
        g.fillStyle = "#ffffff"; g.fillRect(fx - 3 * S, bank + 10 * S, 6 * S, H);
        for (let y = bank + 14 * S; y < H; y += 16 * S) { g.fillStyle = (Math.round(y / (16 * S)) % 2) ? "#111" : "#fff"; g.fillRect(fx - 3 * S, y, 6 * S, 8 * S); }
        g.fillStyle = "#e63946"; g.fillRect(fx - 60 * S, bank - 34 * S, 120 * S, 24 * S);
        g.fillStyle = "#fff"; g.font = `800 ${16 * S}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.fillText("FINISH", fx, bank - 16 * S); g.textAlign = "left";
      }
      // boats, far lanes first
      boats.forEach((b, i) => {
        const sc = 0.82 + i * 0.07;
        const bow = b.x - cam;
        drawSnakeBoat(g, bow, lanesY[i], boatL * sc, S * sc, b, i === ME ? (beatT / beatI) : (t * 1.8 + b.wob) % 1, i === ME, t);
      });
      parts.draw(g, dpr);
      // race progress + beat drum
      const px = W * 0.2, pw = W * 0.6;
      g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(px, H * 0.03, pw, 8 * S, 4 * S); g.fill();
      boats.forEach((b) => { g.fillStyle = b.flag; g.beginPath(); g.arc(px + pw * clamp(b.x / FINISH, 0, 1), H * 0.03 + 4 * S, (b === me ? 7 : 5) * S, 0, 7); g.fill(); });
      const dx = W / 2, dy = H * 0.14, dr = 24 * S;
      if (phase === "race") {
        const k = 1 - beatT / beatI;
        g.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * (1 - k)})`; g.lineWidth = 3 * S;
        g.beginPath(); g.arc(dx, dy, dr * (1 + k * 1.4), 0, 7); g.stroke();
      }
      g.fillStyle = "#8b2e16"; g.beginPath(); g.ellipse(dx, dy, dr, dr * 0.92, 0, 0, 7); g.fill();
      g.fillStyle = "#f2e2c0"; g.beginPath(); g.ellipse(dx, dy, dr * 0.78, dr * 0.72, 0, 0, 7); g.fill();
      g.strokeStyle = "#d4a017"; g.lineWidth = 2 * S; g.beginPath(); g.ellipse(dx, dy, dr, dr * 0.92, 0, 0, 7); g.stroke();
      if (labelT > 0) {
        g.save(); g.globalAlpha = Math.min(1, labelT * 3);
        g.font = `800 ${22 * S}px 'Barlow Condensed', sans-serif`; g.textAlign = "center";
        g.fillStyle = label === "PERFECT" ? "#ffd60a" : label === "GOOD" ? "#7cf5c8" : "#ff8fab";
        g.fillText(label, dx, dy + dr + 28 * S); g.restore();
      }
      if (phase === "ready") {
        g.save(); g.font = `900 ${56 * S}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.fillStyle = "#fff"; g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 6 * S;
        const n = String(Math.ceil(phaseT)); g.strokeText(n, W / 2, H * 0.36); g.fillText(n, W / 2, H * 0.36); g.restore();
      }
      if (phase === "done" && result) {
        g.save(); g.font = `700 ${15 * S}px 'Inter', sans-serif`; g.textAlign = "center"; g.fillStyle = "#fff";
        g.fillText(result < 4 ? `Next race: faster drum, tougher rivals` : "", W / 2, H * 0.44); g.restore();
      }
      call.draw(g, W, H, dpr);
      if (!demo && race === 1 && phase !== "done" && t < 6) hint(g, W, H * 0.3, dpr, "Tap / Space on the drum beat. Perfect strokes surge your boat.");
    },
  };
}

/** Chundan vallam: long low hull, stern rising high at the back, a row of oarsmen paddling in time. */
function drawSnakeBoat(g, bow, y, L, S, b, stroke, mine, t) {
  const stern = bow - L;
  g.save();
  // wake
  g.fillStyle = "rgba(255,255,255,.18)";
  g.beginPath(); g.ellipse(bow - L * 0.5, y + 6 * S, L * 0.55, 6 * S, 0, 0, 7); g.fill();
  // rowers + paddles
  const n = Math.max(8, Math.floor(L / (15 * S)));
  const a = Math.sin(stroke * Math.PI * 2);
  for (let i = 1; i < n - 1; i++) {
    const x = stern + L * 0.18 + (i / n) * L * 0.74;
    g.strokeStyle = "#5a3b22"; g.lineWidth = 2 * S;
    g.beginPath(); g.moveTo(x, y - 8 * S); g.lineTo(x - 10 * S - a * 6 * S, y + 10 * S + Math.max(0, a) * 4 * S); g.stroke();
    g.fillStyle = "#ffffff"; g.fillRect(x - 3 * S, y - 15 * S + a * 1.5 * S, 6 * S, 8 * S);
    g.fillStyle = "#3a2618"; g.beginPath(); g.arc(x, y - 18 * S + a * 1.5 * S, 3 * S, 0, 7); g.fill();
  }
  // hull
  g.fillStyle = "#1b1410";
  g.beginPath();
  g.moveTo(bow, y - 4 * S);
  g.lineTo(stern + L * 0.12, y - 6 * S);
  g.quadraticCurveTo(stern + 6 * S, y - 10 * S, stern - 4 * S, y - 46 * S);
  g.lineTo(stern + 2 * S, y - 46 * S);
  g.quadraticCurveTo(stern + 14 * S, y + 2 * S, stern + L * 0.15, y + 4 * S);
  g.lineTo(bow - 6 * S, y + 3 * S);
  g.closePath(); g.fill();
  g.strokeStyle = mine ? "#ffd60a" : "#c9a35a"; g.lineWidth = 1.6 * S;
  g.beginPath(); g.moveTo(bow, y - 3 * S); g.lineTo(stern + L * 0.14, y - 4 * S); g.stroke();
  // stern brass tip + flag
  g.fillStyle = "#d4a017"; g.beginPath(); g.arc(stern - 1 * S, y - 48 * S, 3.5 * S, 0, 7); g.fill();
  g.fillStyle = b.flag;
  const wv = Math.sin(t * 6) * 3 * S;
  g.beginPath(); g.moveTo(stern + 2 * S, y - 46 * S); g.lineTo(stern + 24 * S, y - 42 * S + wv); g.lineTo(stern + 2 * S, y - 36 * S); g.fill();
  // drummer/leader at the stern
  g.fillStyle = "#f5f0e1"; g.fillRect(stern + L * 0.1, y - 20 * S, 6 * S, 12 * S);
  g.fillStyle = "#3a2618"; g.beginPath(); g.arc(stern + L * 0.1 + 3 * S, y - 23 * S, 3.4 * S, 0, 7); g.fill();
  if (mine) {
    g.fillStyle = "#ffd60a"; g.font = `800 ${12 * S}px 'Inter', sans-serif`; g.textAlign = "center";
    g.fillText("YOU", bow - L * 0.45, y - 28 * S); g.textAlign = "left";
  }
  g.restore();
}

/* ───────────────────────── COCONUT CLIMB ───────────────────────── */
export function coconutClimb(g, api) {
  const { W, H, dpr, demo } = api;
  const S = H / 620;
  const CX = W / 2, TW = 56 * S, SEG = 78 * S, CY = H * 0.7;
  const parts = makeParticles(), call = makeCallout();
  const bgPalms = Array.from({ length: 6 }, (_, i) => ({ x: (i + 0.5) * (W / 6) + rnd(-20, 20) * S, h: rnd(160, 260) * S, s: rnd(0, 6) }));
  const clouds = Array.from({ length: 6 }, () => ({ x: rnd(0, W), y: rnd(-H, H * 0.5), w: rnd(50, 110) * S }));
  let segs, step, side, anim, energy, nuts, t, dead, deadT, started, demoT, fallY;

  const gen = (i) => {
    if (i < 4) return { haz: null, nut: null };
    const haz = Math.random() < Math.min(0.62, 0.32 + i / 260) ? (Math.random() < 0.5 ? "L" : "R") : null;
    const kind = Math.random() < 0.7 ? "frond" : "crow";
    const nut = Math.random() < 0.16 ? (haz === "L" ? "R" : haz === "R" ? "L" : Math.random() < 0.5 ? "L" : "R") : null;
    return { haz, kind, nut };
  };
  const seg = (i) => { while (segs.length <= i) segs.push(gen(segs.length)); return segs[i]; };
  const reset = () => { segs = []; step = 0; side = "L"; anim = 0; energy = 1; nuts = 0; t = 0; dead = false; deadT = 0; started = false; demoT = 0.5; fallY = 0; };
  const points = () => step + nuts * 5;
  const report = () => api.score(points(), `${step} m · ${nuts} coconuts`);
  const die = (why) => {
    if (dead) return;
    dead = true; deadT = 0;
    call.show(why, "#ff5d8f"); api.sfx?.("crash");
    parts.burst(CX + (side === "L" ? -1 : 1) * TW, CY - 20 * S, "#ffffff", 18, 4 * S);
    if (!demo) api.over(points());
  };
  const climb = (s) => {
    if (dead) return;
    started = true;
    side = s;
    step++;
    anim = 1;
    energy = Math.min(1, energy + 0.055);
    api.sfx?.("step");
    const sg = seg(step);
    if (sg.nut === side && sg.haz !== side) { sg.nut = null; nuts++; parts.burst(CX + (side === "L" ? -1 : 1) * TW * 0.9, CY - 20 * S, "#8bc34a", 12, 3 * S); api.sfx?.("coin"); }
    report();
    if (sg.haz === side) { die(sg.kind === "crow" ? "PECKED!" : "WHACKED!"); return; }
    if (step % 50 === 0) { call.show(`${step} m!`, "#ffd60a"); api.sfx?.("level"); }
  };
  reset();
  report();

  return {
    input(e) {
      if (e.type === "tap") climb(e.x < CX ? "L" : "R");
      if (e.type === "key") { if (e.key === "ArrowLeft" || e.key === "a") climb("L"); if (e.key === "ArrowRight" || e.key === "d") climb("R"); if (e.key === " " || e.key === "ArrowUp") climb(side); }
    },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      anim = Math.max(0, anim - dt * 9);
      if (dead) { deadT += dt; fallY += (300 + deadT * 900) * S * dt; if (demo && deadT > 1.3) reset(); return; }
      if (demo) {
        demoT -= dt;
        if (demoT <= 0) { const nx = seg(step + 1); climb(nx.haz === side ? (side === "L" ? "R" : "L") : nx.nut && nx.haz !== nx.nut ? nx.nut : side); demoT = rnd(0.18, 0.32); }
      }
      if (started) {
        energy -= dt * Math.min(0.75, 0.26 + step * 0.0018);
        if (energy <= 0 && !demo) { energy = 0; die("TOO TIRED!"); }
        if (demo) energy = Math.max(energy, 0.3);
      }
    },
    draw() {
      const climbY = (step - anim) * SEG;
      const hk = clamp(step / 400, 0, 1);
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, lerpColor("#5ab4e8", "#2c4f9e", hk)); sky.addColorStop(1, lerpColor("#dff3ff", "#9fc6ee", hk));
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff6c8"; g.beginPath(); g.arc(W * 0.82, H * 0.14, 30 * S, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,.85)";
      for (const c of clouds) { const y = ((c.y + climbY * 0.35) % (H * 1.6) + H * 1.6) % (H * 1.6) - H * 0.3; g.beginPath(); g.ellipse(c.x, y, c.w, c.w * 0.28, 0, 0, 7); g.ellipse(c.x + c.w * 0.4, y - c.w * 0.15, c.w * 0.5, c.w * 0.3, 0, 0, 7); g.fill(); }
      // ground: backwaters, a houseboat and distant palms slide away as you climb
      const gy = CY + 60 * S + climbY * 0.5;
      if (gy < H + 300 * S) {
        for (const p of bgPalms) palm(g, p.x, gy - 4 * S, p.h * 0.7, S, Math.sin(t + p.s) * 3 * S, "#7a6040", "#3c8a48");
        g.fillStyle = "#4caf50"; g.fillRect(0, gy - 6 * S, W, 20 * S);
        const wg = g.createLinearGradient(0, gy + 14 * S, 0, gy + 200 * S); wg.addColorStop(0, "#3d8fb0"); wg.addColorStop(1, "#1f6383");
        g.fillStyle = wg; g.fillRect(0, gy + 14 * S, W, H);
        const hx = ((t * 14 * S) % (W + 220 * S)) - 110 * S, hy = gy + 44 * S;
        g.fillStyle = "#6b3f1f"; g.beginPath(); g.moveTo(hx - 70 * S, hy); g.quadraticCurveTo(hx, hy + 18 * S, hx + 70 * S, hy); g.fill();
        g.fillStyle = "#d9b26a"; g.beginPath(); g.ellipse(hx, hy - 4 * S, 50 * S, 18 * S, 0, Math.PI, 0); g.fill();
        g.strokeStyle = "rgba(90,60,30,.5)"; g.lineWidth = 1.5 * S; for (let k = -40; k <= 40; k += 10) { g.beginPath(); g.moveTo(hx + k * S, hy - 4 * S); g.lineTo(hx + k * 0.8 * S, hy - 20 * S); g.stroke(); }
      }
      // trunk
      const tg = g.createLinearGradient(CX - TW / 2, 0, CX + TW / 2, 0); tg.addColorStop(0, "#5e4327"); tg.addColorStop(0.45, "#9a774b"); tg.addColorStop(1, "#5e4327");
      g.fillStyle = tg; g.fillRect(CX - TW / 2, 0, TW, Math.min(H, gy));
      g.strokeStyle = "rgba(60,40,20,.55)"; g.lineWidth = 2.5 * S;
      const ringOff = (climbY % (SEG / 3));
      for (let y = CY + ringOff - SEG * 12; y < H; y += SEG / 3) { if (y > gy) break; g.beginPath(); g.moveTo(CX - TW / 2, y); g.quadraticCurveTo(CX, y + 5 * S, CX + TW / 2, y); g.stroke(); }
      // hazards + coconuts on the segments around the climber
      for (let i = Math.max(1, step - 3); i < step + 10; i++) {
        const sg = seg(i);
        const y = CY - (i - step + anim) * SEG;
        if (y < -SEG || y > H + SEG) continue;
        if (sg.haz) {
          const dir = sg.haz === "L" ? -1 : 1, x0 = CX + dir * TW * 0.45;
          if (sg.kind === "frond") {
            g.strokeStyle = "#2f7d3a"; g.lineWidth = 5 * S; g.lineCap = "round";
            g.beginPath(); g.moveTo(x0, y - 20 * S); g.quadraticCurveTo(x0 + dir * 60 * S, y - 46 * S, x0 + dir * 130 * S, y - 10 * S); g.stroke();
            g.strokeStyle = "#3fa04c"; g.lineWidth = 3 * S;
            for (let k = 0.15; k < 1; k += 0.1) { const px = x0 + dir * 130 * S * k, py = y - 20 * S - Math.sin(k * Math.PI) * 26 * S + k * 10 * S; g.beginPath(); g.moveTo(px, py); g.lineTo(px + dir * 10 * S, py + 20 * S); g.moveTo(px, py); g.lineTo(px + dir * 14 * S, py - 12 * S); g.stroke(); }
          } else {
            const bx = x0 + dir * 26 * S, by = y - 22 * S;
            g.strokeStyle = "#5e4327"; g.lineWidth = 4 * S; g.beginPath(); g.moveTo(x0, by + 10 * S); g.lineTo(bx + dir * 18 * S, by + 10 * S); g.stroke();
            g.fillStyle = "#15151c"; g.beginPath(); g.ellipse(bx, by, 16 * S, 11 * S, 0, 0, 7); g.fill();
            g.beginPath(); g.arc(bx + dir * 13 * S, by - 9 * S, 8 * S, 0, 7); g.fill();
            g.beginPath(); g.moveTo(bx - dir * 12 * S, by); g.lineTo(bx - dir * 26 * S, by + 6 * S + Math.sin(t * 8) * 2 * S); g.lineTo(bx - dir * 12 * S, by + 6 * S); g.fill();
            g.fillStyle = "#e9a03b"; g.beginPath(); g.moveTo(bx + dir * 20 * S, by - 10 * S); g.lineTo(bx + dir * 30 * S, by - 7 * S); g.lineTo(bx + dir * 20 * S, by - 5 * S); g.fill();
            g.fillStyle = "#fff"; g.beginPath(); g.arc(bx + dir * 15 * S, by - 11 * S, 2.2 * S, 0, 7); g.fill();
          }
        }
        if (sg.nut) {
          const dir = sg.nut === "L" ? -1 : 1;
          for (const [ox, oy] of [[0, 0], [10, 6], [-6, 9]]) { g.fillStyle = "#6a8f2a"; g.beginPath(); g.arc(CX + dir * (TW * 0.62 + ox * S), y - 26 * S + oy * S, 8 * S, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.arc(CX + dir * (TW * 0.62 + ox * S) - 2 * S, y - 29 * S + oy * S, 2.5 * S, 0, 7); g.fill(); }
        }
      }
      drawClimber(g, CX + (side === "L" ? -1 : 1) * (TW / 2 + 6 * S), CY - 18 * S + fallY - anim * 10 * S, S, side === "L" ? 1 : -1, anim, dead);
      // energy bar
      const bw = Math.min(W * 0.5, 240 * S), bx = W / 2 - bw / 2, by = H * 0.05;
      g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.roundRect(bx, by, bw, 12 * S, 6 * S); g.fill();
      g.fillStyle = energy > 0.5 ? "#7cf5c8" : energy > 0.25 ? "#ffd60a" : "#ff5d8f";
      g.beginPath(); g.roundRect(bx, by, Math.max(0, bw * energy), 12 * S, 6 * S); g.fill();
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && !started) hint(g, W, H * 0.3, dpr, "Tap the left / right side (or ← →) to climb that side. Dodge fronds and crows.");
    },
  };
}

function drawClimber(g, x, y, S, face, hop, dead) {
  g.save(); g.translate(x, y); g.scale(face, 1);
  if (dead) g.rotate(-0.8);
  // legs gripping the trunk
  g.strokeStyle = "#8d5a34"; g.lineWidth = 5 * S; g.lineCap = "round";
  g.beginPath(); g.moveTo(-2 * S, 12 * S); g.lineTo(8 * S, 22 * S - hop * 6 * S); g.lineTo(14 * S, 26 * S - hop * 6 * S); g.stroke();
  // lungi
  g.fillStyle = "#f5f0e1"; g.beginPath(); g.moveTo(-8 * S, 2 * S); g.lineTo(6 * S, 2 * S); g.lineTo(8 * S, 18 * S); g.lineTo(-9 * S, 18 * S); g.closePath(); g.fill();
  g.fillStyle = "#d4a017"; g.fillRect(-9 * S, 15 * S, 17 * S, 3 * S);
  // torso + arms around the trunk
  g.fillStyle = "#8d5a34"; g.beginPath(); g.roundRect(-7 * S, -16 * S, 13 * S, 20 * S, 5 * S); g.fill();
  g.strokeStyle = "#8d5a34"; g.lineWidth = 4.5 * S;
  g.beginPath(); g.moveTo(3 * S, -12 * S); g.lineTo(14 * S, -18 * S + hop * 8 * S); g.stroke();
  g.beginPath(); g.moveTo(1 * S, -6 * S); g.lineTo(13 * S, -4 * S); g.stroke();
  // head + red thorthu headband
  g.fillStyle = "#8d5a34"; g.beginPath(); g.arc(0, -23 * S, 7 * S, 0, 7); g.fill();
  g.fillStyle = "#1b1410"; g.beginPath(); g.arc(-1 * S, -25 * S, 7.2 * S, Math.PI * 1.05, Math.PI * 1.95); g.fill();
  g.fillStyle = "#e63946"; g.fillRect(-7.5 * S, -26 * S, 15 * S, 3 * S);
  g.restore();
}

function lerpColor(a, b, k) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], k))).join(",")})`;
}

