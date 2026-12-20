/**
 * Original mini games drawn on <canvas>. Each factory gets (ctx, api) and returns { step(dt), draw(), input(evt) }.
 * api: { W, H, dpr, over(score), score(n), colors() }
 */

import { CloudRain, Coffee, Navigation2, Plane, Sparkles } from "lucide-react";
import { drawAuto, drawBus, drawCar, drawPalm } from "./art";
import { sixMachine } from "./games2";
import { netHaul, rooftopRush } from "./games3";
import { coconutClimb, vallamKali } from "./games4";
import { kakkaSniper } from "./games5";
import { chayaMan } from "./games6";
import { kadalassThoni, pooramPanic } from "./games7";
import { meterChaya, pattamPor } from "./games8";
import { parannuAdikkada } from "./parannu";

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function cssColors() {
  const s = getComputedStyle(document.documentElement);
  const v = (k) => s.getPropertyValue(k).trim();
  return { bg: v("--bg"), surface: v("--surface"), text: v("--text"), muted: v("--muted"), ice: v("--ice"), mint: v("--mint"), lime: v("--lime"), danger: v("--danger") };
}

function glow(g, color, blur) { g.shadowColor = color; g.shadowBlur = blur; }

function makeParticles() {
  const ps = [];
  return {
    burst(x, y, color, n = 18, sp = 4) {
      for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), s = rnd(1, sp); ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color, r: rnd(1.5, 3.5) }); }
    },
    step(dt) {
      for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.vy += 0.06; p.life -= dt * 1.6; if (p.life <= 0) ps.splice(i, 1); }
    },
    draw(g, dpr) {
      for (const p of ps) { g.globalAlpha = Math.max(0, p.life); g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.r * dpr, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    },
  };
}

/* ───────────────────────── 1. NEON DRIFT — dodge traffic on a glowing highway ───────────────────────── */
export function neonDrift(g, api) {
  const { W, H, dpr } = api;
  const C = cssColors();
  const lanes = 4;
  const roadW = Math.min(W * 0.92, 520 * dpr);
  const roadX = (W - roadW) / 2;
  const laneW = roadW / lanes;
  const car = { lane: 1.5, x: 1, w: laneW * 0.46, h: laneW * 0.8 };
  let target = 1;
  let speed = 380 * dpr, dist = 0, score = 0, spawnT = 0, dead = false;
  const obs = [], orbs = [];
  const parts = makeParticles();
  const stars = Array.from({ length: 60 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(0.5, 2) }));
  const palms = Array.from({ length: 10 }, (_, i) => ({ side: i % 2, y: (i / 10) * H * 1.2, r: rnd(22, 34) * dpr }));
  let t = 0;
  const laneX = (l) => roadX + laneW * (l + 0.5);
  car.x = laneX(target);

  return {
    input(e) {
      if (dead) return;
      const was = target;
      if (e.type === "key") { if (e.key === "ArrowLeft" || e.key === "a") target = clamp(target - 1, 0, lanes - 1); if (e.key === "ArrowRight" || e.key === "d") target = clamp(target + 1, 0, lanes - 1); }
      if (e.type === "tap") target = clamp(target + (e.x < W / 2 ? -1 : 1), 0, lanes - 1);
      if (target !== was) api.sfx?.("move");
    },
    step(dt) {
      if (dead) { parts.step(dt); return; }
      speed += dt * 9 * dpr;
      dist += speed * dt;
      car.x += (laneX(target) - car.x) * Math.min(1, dt * 14);
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = clamp(1.1 - speed / (2600 * dpr), 0.38, 1.1);
        const l = (Math.random() * lanes) | 0;
        const r = Math.random();
        const kind = r < 0.22 ? "auto" : r < 0.34 ? "bus" : "car";
        obs.push({ lane: l, y: -160 * dpr, kind, hue: ["#d62828", "#f77f00", "#e9ecef", "#3a86ff", "#2b2d42", "#8338ec"][(Math.random() * 6) | 0],
          h: kind === "bus" ? car.h * 2.1 : kind === "auto" ? car.h * 0.82 : car.h, w: kind === "auto" ? car.w * 0.86 : kind === "bus" ? car.w * 1.12 : car.w });
        if (Math.random() < 0.45) orbs.push({ lane: (l + 1 + ((Math.random() * (lanes - 1)) | 0)) % lanes, y: -140 * dpr });
      }
      for (const o of obs) o.y += speed * dt;
      for (const o of orbs) o.y += speed * dt;
      const cy = H - car.h * 1.4;
      for (let i = orbs.length - 1; i >= 0; i--) {
        const o = orbs[i];
        if (Math.abs(laneX(o.lane) - car.x) < laneW * 0.4 && Math.abs(o.y - cy) < car.h * 0.6) { score += 25; parts.burst(laneX(o.lane), o.y, C.lime, 16); orbs.splice(i, 1); api.sfx?.("coin"); }
        else if (o.y > H + 50) orbs.splice(i, 1);
      }
      for (let i = obs.length - 1; i >= 0; i--) {
        const o = obs[i];
        if (Math.abs(laneX(o.lane) - car.x) < (car.w + o.w) * 0.46 && Math.abs(o.y - cy) < (car.h + o.h) * 0.43) {
          dead = true; api.sfx?.("crash"); parts.burst(car.x, cy, C.danger, 50, 7); parts.burst(car.x, cy, C.ice, 30, 5); api.over(score); return;
        }
        if (o.y > H + o.h) { obs.splice(i, 1); score += o.kind === "bus" ? 10 : 5; }
      }
      score += dt * 2;
      t += dt;
      for (const p of palms) { p.y += speed * dt; if (p.y > H + 60 * dpr) { p.y = -60 * dpr; p.r = rnd(22, 34) * dpr; } }
      if (api.demo) { // attract mode: steer away from the nearest car ahead
        const ahead = obs.filter((o) => o.y < H - car.h * 1.4 && o.y > H * 0.25 && o.lane === target);
        if (ahead.length) target = clamp(target + (target < lanes - 1 ? 1 : -1), 0, lanes - 1);
      }
      api.score(Math.floor(score));
      for (const s of stars) { s.y += s.s * speed * dt * 0.05; if (s.y > H) { s.y = 0; s.x = rnd(0, W); } }
      parts.step(dt);
    },
    draw() {
      // verges (grass) with palms, asphalt road, kerbs, lane dashes, street-light pools
      g.fillStyle = "#16301c"; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(255,255,255,.04)"; for (const s of stars) g.fillRect(s.x, s.y, s.s * dpr * 2, s.s * dpr * 2);
      for (const p of palms) drawPalm(g, p.side ? roadX + roadW + (W - roadX - roadW) * 0.5 : roadX * 0.5, p.y, Math.min(p.r, (roadX || 40 * dpr) * 0.9), t);
      const asphalt = g.createLinearGradient(roadX, 0, roadX + roadW, 0);
      asphalt.addColorStop(0, "#26292d"); asphalt.addColorStop(0.5, "#33373c"); asphalt.addColorStop(1, "#26292d");
      g.fillStyle = asphalt; g.fillRect(roadX, 0, roadW, H);
      for (let y = (dist * 0.6) % (90 * dpr) - 90 * dpr; y < H; y += 90 * dpr) { const lg = g.createRadialGradient(roadX + roadW / 2, y, 0, roadX + roadW / 2, y, roadW * 0.6); lg.addColorStop(0, "rgba(255,214,140,.08)"); lg.addColorStop(1, "transparent"); g.fillStyle = lg; g.fillRect(roadX, y - roadW * 0.6, roadW, roadW * 1.2); }
      const kerb = 10 * dpr, seg = 28 * dpr, off = dist % (seg * 2);
      for (let y = -seg * 2 + off; y < H; y += seg) {
        const red = Math.round((y - off) / seg) % 2 === 0;
        g.fillStyle = red ? "#d62828" : "#f1f1f1";
        g.fillRect(roadX - kerb, y, kerb, seg); g.fillRect(roadX + roadW, y, kerb, seg);
      }
      g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3 * dpr; g.setLineDash([26 * dpr, 30 * dpr]); g.lineDashOffset = -dist % (56 * dpr);
      for (let l = 1; l < lanes; l++) { g.beginPath(); g.moveTo(roadX + laneW * l, 0); g.lineTo(roadX + laneW * l, H); g.stroke(); }
      g.setLineDash([]);
      // fuel cans to collect
      for (const o of orbs) {
        const x = laneX(o.lane);
        glow(g, C.lime, 16 * dpr); g.fillStyle = "#2dc653"; g.beginPath(); g.roundRect(x - 9 * dpr, o.y - 11 * dpr, 18 * dpr, 22 * dpr, 4 * dpr); g.fill();
        g.shadowBlur = 0; g.fillStyle = "#fff"; g.font = `800 ${11 * dpr}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.fillText("+25", x, o.y + 4 * dpr); g.textAlign = "left";
      }
      // traffic coming towards you (drawn nose-down)
      for (const o of obs) {
        const x = laneX(o.lane);
        g.save(); g.translate(x, o.y); g.rotate(Math.PI);
        if (o.kind === "auto") drawAuto(g, 0, 0, o.w, o.h);
        else if (o.kind === "bus") drawBus(g, 0, 0, o.w, o.h);
        else drawCar(g, 0, 0, o.w, o.h, o.hue);
        g.restore();
      }
      if (!dead) {
        const cy = H - car.h * 1.4, x = car.x, tilt = (laneX(target) - car.x) / laneW;
        // headlight beams
        const beam = g.createLinearGradient(0, cy - car.h * 2.4, 0, cy - car.h * 0.4); beam.addColorStop(0, "rgba(255,245,200,0)"); beam.addColorStop(1, "rgba(255,245,200,.22)");
        g.fillStyle = beam; g.beginPath(); g.moveTo(x - car.w * 0.35, cy - car.h * 0.45); g.lineTo(x - car.w * 0.9, cy - car.h * 2.4); g.lineTo(x + car.w * 0.9, cy - car.h * 2.4); g.lineTo(x + car.w * 0.35, cy - car.h * 0.45); g.closePath(); g.fill();
        g.save(); g.translate(x, cy); g.rotate(tilt * 0.25);
        drawCar(g, 0, 0, car.w, car.h, "#29AAE4");
        g.restore();
      }
      g.shadowBlur = 0;
      parts.draw(g, dpr);
    },
  };
}

/**
 * The arcade menu, in this order on the page (newest games go last). tone: badge colour (ice / mint / lime / warn /
 * success; each has its own readable ink in app.css). keys: extra keys the game listens to.
 */
export const GAMES = [
  { key: "vallam", name: "Vallam Vibe", tag: "Snake-boat race · rhythm", how: "Tap or Space on the drum beat to paddle. Perfect strokes surge the boat. Finish in the top three to reach the next race; last place ends the run.", make: vallamKali, tone: "lime", icon: "Sailboat" },
  { key: "chayaman", name: "Chaya Man", tag: "Rope swing · Munnar tea hills", how: "Hold (finger, mouse or Space) to fire your rope at the glowing branch, let go to fly. Dodge the bee swarms, grab the chai glasses, and don't drop into the misty valley.", make: chayaMan, tone: "mint", icon: "Wind" },
  { key: "coconut", name: "Thengu Grind", tag: "Climber · quick reflex", how: "Tap the left or right side (or ← →) to climb on that side of the palm. Dodge the fronds and crows, grab coconuts, and keep climbing before your energy runs out.", make: coconutClimb, tone: "ice", icon: "TreePalm" },
  { key: "rooftop", name: "Oodi vaa Kanna, Chaadi vaa Mone!", tag: "Terrace runner · Kochi skyline at night", how: "Tap or Space to jump, tap again in the air to double jump. Clear the gaps, dodge the tanks and AC units, grab the coins.", make: rooftopRush, tone: "mint", icon: "Building2" },
  { key: "nethaul", name: "Cheenavala Chill", tag: "Fishing · Fort Kochi sunset", how: "Tap or Space to dip the Chinese net when fish swim over it. Karimeen 3, golden fish 10, back-to-back hauls multiply. An empty net or a jellyfish costs a net.", make: netHaul, tone: "lime", icon: "Fish" },
  { key: "kakka", name: "Kakka Sniper", tag: "Bird shooter · paddy-field sunset", how: "Tap the crows raiding the paddy before they get away (or aim with the arrow keys and fire with Space). Six shots, then a quick reload; back-to-back hits build a combo. Don't hit the parrots or kingfishers. Lose five lives and it's over.", make: kakkaSniper, tone: "ice", icon: "Crosshair" },
  { key: "drift", name: "Kidilan Drift", tag: "Racer · dodge autos & KSRTC buses", how: "← → or tap the left/right side to switch lanes. Grab the fuel cans, dodge the traffic.", make: neonDrift, tone: "ice", icon: "Car" },
  { key: "cricket", name: "Six Machine", tag: "Cricket · timing", how: "Hit SWING (or tap the screen, or Space) as the ball reaches the bat. Perfect timing = SIX. Three wickets and you're out.", make: sixMachine, tone: "success", icon: "Target", action: { label: "Swing", key: " " } },
  { key: "pooram", name: "Pooram Panic", tag: "Firework dodge · Thrissur Pooram night", how: "Drag anywhere to steer the parasol (or arrow keys; hold Shift for fine moves). Only its glowing dot can be hit. Brush past sparks to build a graze multiplier and survive the finale every 45 seconds. Three hits and you're out.", make: pooramPanic, tone: "warn", icon: Sparkles, keys: ["w", "s", "Shift"] },
  { key: "pattam", name: "Pattam Por", tag: "Kite fight · beach at sunset", how: "Hold (finger, mouse or Space) to pull: your kite darts where its nose points. Let go and it spins, so time each pull. Pull through a rival's string to cut it; don't let their kites cross yours. Watch for crows and gusts.", make: pattamPor, tone: "ice", icon: Navigation2 },
  { key: "thoni", name: "Kadalass Thoni", tag: "Paper boat · monsoon lane", how: "You never touch the boat. Tap the water beside it and the ripple pushes it away (or use the arrow keys). Dodge rocks, slippers, stone steps and drains, and grab the flowers. Three bumps and it sinks.", make: kadalassThoni, tone: "mint", icon: CloudRain, keys: ["w", "s"] },
  { key: "chaya", name: "Meter Chaya", tag: "Tea pull · chaya kada", how: "Move (drag, mouse or ← →) to keep the stream of tea in the swaying glass. Hold (or Space) to pour from higher: up to 5× points, but the tea lands later. A clean round mops up some spill. Spill too much and you're done.", make: meterChaya, tone: "lime", icon: Coffee },
  // up to 6 phones: one hosts and shows a code, friends join with it (online.js rooms); or practise against CPU jets
  { key: "parannu", name: "Parannu Adikkada!", tag: "Jet dogfight · up to 6 phones, join with a code", how: "Drag anywhere to fly: your jet turns toward your thumb (or use the arrow keys). Hold FIRE (or Space) to shoot. Three hits and you're down for two seconds. Hide in clouds, grab x3 for triple shot and + to repair. Most kills in 2 minutes wins.", make: parannuAdikkada, tone: "success", icon: Plane, online: true, action: { label: "Fire", key: " " }, keys: ["w", "s"] },
];
