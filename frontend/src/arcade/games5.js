/**
 * KAKKA SNIPER — golden-hour paddy field in Kerala. Pick off the crows raiding the paddy before they get away;
 * leave the parrots and kingfishers alone. Six shots, then a quick reload; back-to-back hits build a combo.
 * Hit birds tumble into the paddy in a puff of feathers (cartoon style, no gore). Everything is drawn on canvas.
 * api.demo = true runs a self-playing attract mode (used for the live covers on the arcade menu).
 */
import { clamp, hint, lerp, makeCallout, rnd } from "./kit";

const MAG = 6, RELOAD = 0.9, LIVES = 5;

const KINDS = {
  crow: { pts: 10, size: 1, speed: 1, hp: 1, target: true },
  chief: { pts: 40, size: 1.4, speed: 0.78, hp: 2, target: true }, // "Gulf Kakka": big crow flashing a gold crown, takes two hits
  parrot: { pts: 0, size: 0.95, speed: 1.15, hp: 1, target: false },
  kingfisher: { pts: 0, size: 0.85, speed: 1.3, hp: 1, target: false },
};

/** Side-view bird, facing right, centred on its body. flap: -1..1 wing position. */
export function drawBird(g, kind, r, flap, stunned) {
  const wingY = -r * 0.15 - flap * r * 1.15;
  const wing = (col, dy = 0) => {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(r * 0.25, -r * 0.2 + dy);
    g.quadraticCurveTo(-r * 0.05, wingY * 1.05 + dy, -r * 0.55, wingY + dy);
    g.quadraticCurveTo(-r * 0.45, -r * 0.05 + dy, -r * 0.5, -r * 0.05 + dy); g.closePath(); g.fill();
  };
  const pal = {
    crow: { body: "#1d1d26", head: "#1d1d26", wing: "#14141b", far: "#0e0e14", tail: "#14141b", beak: "#0b0b0f" },
    chief: { body: "#141a33", head: "#141a33", wing: "#0d1226", far: "#090c1a", tail: "#0d1226", beak: "#0b0b0f" },
    parrot: { body: "#3cb54a", head: "#4fcd5d", wing: "#2c9a3a", far: "#227a2e", tail: "#2e9a3c", beak: "#e63946" },
    kingfisher: { body: "#8a3b12", head: "#8a3b12", wing: "#1f9bf0", far: "#1476c0", tail: "#1f8ef1", beak: "#e0312a" },
  }[kind];
  wing(pal.far, -r * 0.12); // far wing, a little higher
  // tail
  g.fillStyle = pal.tail;
  const tl = kind === "parrot" ? 1.7 : kind === "kingfisher" ? 0.7 : 1.05;
  g.beginPath(); g.moveTo(-r * 0.7, -r * 0.12); g.lineTo(-r * (0.7 + tl), r * 0.02); g.lineTo(-r * (0.62 + tl * 0.9), r * 0.22); g.lineTo(-r * 0.62, r * 0.18); g.closePath(); g.fill();
  // body
  const bg = g.createLinearGradient(0, -r * 0.6, 0, r * 0.6);
  bg.addColorStop(0, pal.body); bg.addColorStop(1, kind === "kingfisher" ? "#c0601f" : pal.body);
  g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, r, r * 0.56, -0.08, 0, 7); g.fill();
  if (kind === "kingfisher") { g.fillStyle = "#1f8ef1"; g.beginPath(); g.ellipse(-r * 0.15, -r * 0.18, r * 0.75, r * 0.32, -0.1, 0, 7); g.fill(); }
  // head
  const hx = r * 0.88, hy = -r * 0.3, hr = r * (kind === "kingfisher" ? 0.5 : 0.42);
  if (kind === "crow" || kind === "chief") { g.fillStyle = kind === "crow" ? "#5f6270" : "#2b3256"; g.beginPath(); g.ellipse(r * 0.6, -r * 0.12, r * 0.3, r * 0.34, 0.3, 0, 7); g.fill(); } // grey collar (house crow)
  g.fillStyle = pal.head; g.beginPath(); g.arc(hx, hy, hr, 0, 7); g.fill();
  if (kind === "kingfisher") { g.fillStyle = "#f6f1e6"; g.beginPath(); g.ellipse(hx + hr * 0.1, hy + hr * 0.6, hr * 0.55, hr * 0.42, 0, 0, 7); g.fill(); }
  if (kind === "parrot") { g.strokeStyle = "#111"; g.lineWidth = r * 0.07; g.beginPath(); g.arc(hx - hr * 0.1, hy + hr * 0.1, hr * 0.95, 0.9, 2.2); g.stroke(); g.strokeStyle = "#ff8fab"; g.lineWidth = r * 0.05; g.beginPath(); g.arc(hx - hr * 0.1, hy + hr * 0.1, hr * 1.05, 0.9, 2.2); g.stroke(); }
  // beak
  g.fillStyle = pal.beak;
  if (kind === "parrot") { g.beginPath(); g.moveTo(hx + hr * 0.75, hy - hr * 0.25); g.quadraticCurveTo(hx + hr * 1.7, hy - hr * 0.1, hx + hr * 1.05, hy + hr * 0.75); g.lineTo(hx + hr * 0.75, hy + hr * 0.3); g.closePath(); g.fill(); }
  else { const bl = kind === "kingfisher" ? 1.9 : 1.25; g.beginPath(); g.moveTo(hx + hr * 0.7, hy - hr * 0.3); g.lineTo(hx + hr * (0.7 + bl), hy + hr * 0.1); g.lineTo(hx + hr * 0.7, hy + hr * 0.32); g.closePath(); g.fill(); }
  // eye: X X when stunned
  const ex = hx + hr * 0.25, ey = hy - hr * 0.2, er = Math.max(1.2, hr * 0.22);
  if (stunned) {
    g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, r * 0.07);
    g.beginPath(); g.moveTo(ex - er, ey - er); g.lineTo(ex + er, ey + er); g.moveTo(ex + er, ey - er); g.lineTo(ex - er, ey + er); g.stroke();
  } else {
    g.fillStyle = kind === "chief" ? "#ffcf3f" : "#f2f2f2"; g.beginPath(); g.arc(ex, ey, er, 0, 7); g.fill();
    g.fillStyle = "#111"; g.beginPath(); g.arc(ex + er * 0.3, ey, er * 0.55, 0, 7); g.fill();
  }
  if (kind === "chief") { // little gold crown
    g.fillStyle = "#ffd60a";
    g.beginPath(); g.moveTo(hx - hr * 0.6, hy - hr * 0.75); g.lineTo(hx - hr * 0.55, hy - hr * 1.45); g.lineTo(hx - hr * 0.2, hy - hr * 1.05); g.lineTo(hx + hr * 0.1, hy - hr * 1.6); g.lineTo(hx + hr * 0.35, hy - hr * 1.05); g.lineTo(hx + hr * 0.65, hy - hr * 1.4); g.lineTo(hx + hr * 0.6, hy - hr * 0.7); g.closePath(); g.fill();
    g.fillStyle = "#e63946"; g.beginPath(); g.arc(hx + hr * 0.05, hy - hr * 0.95, hr * 0.13, 0, 7); g.fill();
  }
  wing(pal.wing); // near wing
  if (kind === "parrot") { g.fillStyle = "#2a7bd4"; g.beginPath(); g.ellipse(-r * 0.45, wingY * 0.85, r * 0.16, r * 0.1, 0, 0, 7); g.fill(); }
}

/** Coconut palm silhouette rooted at (x, base). */
function palm(g, x, base, h, lean, col) {
  const tx = x + lean * h, ty = base - h;
  g.strokeStyle = col; g.lineWidth = Math.max(2, h * 0.045); g.lineCap = "round";
  g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + lean * h * 0.2, base - h * 0.55, tx, ty); g.stroke();
  g.fillStyle = col;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2, len = h * rnd(0.32, 0.42);
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + len * 0.25;
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * len * 0.55, ty + Math.sin(a) * len * 0.4 - len * 0.2, ex, ey);
    g.quadraticCurveTo(tx + Math.cos(a) * len * 0.5, ty + Math.sin(a) * len * 0.3 - len * 0.05, tx, ty); g.fill();
  }
  g.lineCap = "butt";
}

/**
 * The shooter, seen from behind, standing in the paddy: checked shirt, white mundu with a gold kasavu border,
 * a red thorthu tied round the head. (x, y) = between the feet, h = full height, ang = rifle angle (radians,
 * pointing up into the sky), kick 0..1 = recoil right after a shot.
 */
function drawGunman(g, x, y, h, ang, kick) {
  const skin = "#a8714a", shirt = "#2f6fb0";
  const lean = clamp((ang + Math.PI / 2) * 0.18, -0.2, 0.2); // upper body leans into the aim
  g.save(); g.translate(x, y);
  // shadow on the field
  g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(0, 0, h * 0.2, h * 0.035, 0, 0, 7); g.fill();
  // feet + mundu (wider at the hem, gold border)
  g.fillStyle = skin;
  g.beginPath(); g.ellipse(-h * 0.06, -h * 0.015, h * 0.04, h * 0.02, 0, 0, 7); g.ellipse(h * 0.06, -h * 0.015, h * 0.04, h * 0.02, 0, 0, 7); g.fill();
  g.fillStyle = "#f3efe4";
  g.beginPath(); g.moveTo(-h * 0.11, -h * 0.5); g.lineTo(h * 0.11, -h * 0.5); g.lineTo(h * 0.14, -h * 0.04); g.lineTo(-h * 0.14, -h * 0.04); g.closePath(); g.fill();
  g.fillStyle = "#d4a72c"; g.fillRect(-h * 0.14, -h * 0.075, h * 0.28, h * 0.03);
  g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = h * 0.008;
  g.beginPath(); g.moveTo(h * 0.02, -h * 0.48); g.lineTo(h * 0.05, -h * 0.06); g.stroke(); // fold of the mundu
  // upper body (rotates a little at the waist)
  g.translate(0, -h * 0.5); g.rotate(lean);
  g.fillStyle = shirt; g.beginPath(); g.roundRect(-h * 0.13, -h * 0.32, h * 0.26, h * 0.34, h * 0.06); g.fill();
  g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = h * 0.01; // checks
  g.beginPath();
  for (let i = -2; i <= 2; i++) { g.moveTo(i * h * 0.05, -h * 0.31); g.lineTo(i * h * 0.05, h * 0.01); }
  for (let i = 0; i < 5; i++) { g.moveTo(-h * 0.13, -h * 0.28 + i * h * 0.065); g.lineTo(h * 0.13, -h * 0.28 + i * h * 0.065); }
  g.stroke();
  // neck + head from behind: black hair, red-and-white thorthu tied round it, knot at the back
  g.fillStyle = skin; g.fillRect(-h * 0.035, -h * 0.37, h * 0.07, h * 0.06);
  g.fillStyle = "#1b1b1b"; g.beginPath(); g.arc(0, -h * 0.43, h * 0.08, 0, 7); g.fill();
  g.fillStyle = skin; g.beginPath(); g.ellipse(-h * 0.08, -h * 0.425, h * 0.014, h * 0.022, 0, 0, 7); g.ellipse(h * 0.08, -h * 0.425, h * 0.014, h * 0.022, 0, 0, 7); g.fill(); // ears
  g.fillStyle = "#c0392b"; g.beginPath(); g.roundRect(-h * 0.085, -h * 0.475, h * 0.17, h * 0.04, h * 0.015); g.fill();
  g.fillStyle = "#f3efe4"; g.fillRect(-h * 0.085, -h * 0.46, h * 0.17, h * 0.008);
  g.fillStyle = "#c0392b"; g.beginPath(); g.moveTo(0, -h * 0.455); g.lineTo(-h * 0.03, -h * 0.39); g.lineTo(h * 0.02, -h * 0.4); g.closePath(); g.fill();
  // rifle on the right shoulder, swung toward the aim (angle relative to the leaning body)
  const sx = h * 0.09, sy = -h * 0.27, a = ang - lean, back = kick * h * 0.035;
  const along = (d) => [sx + Math.cos(a) * (d - back), sy + Math.sin(a) * (d - back)];
  const grip = along(h * 0.2), trig = along(h * 0.04);
  // far (left) arm reaches across to the fore-grip, drawn behind the rifle
  g.strokeStyle = shirt; g.lineWidth = h * 0.055; g.lineCap = "round";
  g.beginPath(); g.moveTo(-h * 0.1, -h * 0.27); g.lineTo((-h * 0.1 + grip[0]) / 2, (-h * 0.27 + grip[1]) / 2 + h * 0.02); g.stroke();
  g.strokeStyle = skin; g.lineWidth = h * 0.042;
  g.beginPath(); g.moveTo((-h * 0.1 + grip[0]) / 2, (-h * 0.27 + grip[1]) / 2 + h * 0.02); g.lineTo(grip[0], grip[1]); g.stroke();
  g.save(); g.translate(sx, sy); g.rotate(a); g.translate(-back, 0);
  g.fillStyle = "#7a4a24"; // wooden stock + fore-end
  g.beginPath(); g.moveTo(-h * 0.1, -h * 0.022); g.lineTo(h * 0.02, -h * 0.016); g.lineTo(h * 0.02, h * 0.018); g.lineTo(-h * 0.1, h * 0.03); g.closePath(); g.fill();
  g.fillRect(h * 0.1, -h * 0.012, h * 0.16, h * 0.022);
  g.fillStyle = "#2b2b30"; // receiver, barrel, scope
  g.fillRect(h * 0.02, -h * 0.016, h * 0.1, h * 0.03);
  g.fillRect(h * 0.1, -h * 0.01, h * 0.42, h * 0.018);
  g.beginPath(); g.roundRect(h * 0.04, -h * 0.045, h * 0.12, h * 0.022, h * 0.01); g.fill();
  g.fillStyle = "rgba(160,220,255,.7)"; g.beginPath(); g.arc(h * 0.16, -h * 0.034, h * 0.009, 0, 7); g.fill();
  if (kick > 0.55) { // muzzle flash
    const f = (kick - 0.55) / 0.45, L = h * (0.08 + 0.06 * f);
    g.fillStyle = "rgba(255,214,10,.95)";
    g.beginPath(); g.moveTo(h * 0.52, 0);
    for (let i = 0; i < 10; i++) { const r = i % 2 ? L * 0.35 : L, q = (i / 10) * Math.PI * 2; g.lineTo(h * 0.52 + L * 0.4 + Math.cos(q) * r * (i % 2 ? 1 : 0.8), Math.sin(q) * r * 0.55); }
    g.closePath(); g.fill();
    g.fillStyle = "#fff6d0"; g.beginPath(); g.arc(h * 0.55, 0, L * 0.22, 0, 7); g.fill();
  }
  g.restore();
  // near (right) arm on the trigger, in front of the rifle
  g.strokeStyle = shirt; g.lineWidth = h * 0.06;
  g.beginPath(); g.moveTo(h * 0.12, -h * 0.28); g.lineTo(h * 0.15, -h * 0.2); g.stroke();
  g.strokeStyle = skin; g.lineWidth = h * 0.045;
  g.beginPath(); g.moveTo(h * 0.15, -h * 0.2); g.lineTo(trig[0], trig[1]); g.stroke();
  g.lineCap = "butt";
  g.restore();
  // muzzle tip in canvas coordinates (body frame -> leaned at the waist -> world)
  const [mx, my] = along(h * 0.53);
  return { x: x + Math.cos(lean) * mx - Math.sin(lean) * my, y: y - h * 0.5 + Math.sin(lean) * mx + Math.cos(lean) * my };
}

/* ───────────────────────── KAKKA SNIPER ───────────────────────── */
export function kakkaSniper(g, api) {
  const { W, H, dpr, demo } = api;
  const S = H / 620;
  const horizon = H * 0.6, fieldTop = H * 0.66;
  const call = makeCallout();
  let birds = [], feathers = [], pops = [], shots = [];
  let score = 0, lives = LIVES, t = 0, spawnT = 1.2, dead = false, kills = 0;
  let ammo = MAG, reload = 0, combo = 0, flash = 0;
  const aim = { x: W / 2, y: H * 0.35, tx: W / 2, ty: H * 0.35, kick: 0 };
  let demoT = 0.8;
  const sun = { x: W * 0.68, y: horizon - H * 0.02, r: Math.min(W, H) * 0.09 };

  // ── static background, drawn once ──
  const bg = (() => {
    let c;
    try { c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : document.createElement("canvas"); } catch { return null; }
    c.width = W; c.height = H;
    const b = c.getContext("2d");
    if (!b) return null;
    const sky = b.createLinearGradient(0, 0, 0, fieldTop);
    sky.addColorStop(0, "#24164a"); sky.addColorStop(0.38, "#8a3a7c"); sky.addColorStop(0.68, "#f0705a"); sky.addColorStop(0.9, "#ffb15c"); sky.addColorStop(1, "#ffd98a");
    b.fillStyle = sky; b.fillRect(0, 0, W, fieldTop);
    for (let i = 0; i < 40; i++) { b.globalAlpha = rnd(0.2, 0.6); b.fillStyle = "#fff"; b.fillRect(rnd(0, W), rnd(0, H * 0.18), rnd(0.6, 1.4) * dpr, rnd(0.6, 1.4) * dpr); }
    b.globalAlpha = 1;
    // sun glow + disc
    const glowR = sun.r * 5;
    const sg = b.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, glowR); sg.addColorStop(0, "rgba(255,236,170,.75)"); sg.addColorStop(0.25, "rgba(255,190,110,.35)"); sg.addColorStop(1, "rgba(255,150,90,0)");
    b.fillStyle = sg; b.fillRect(sun.x - glowR, sun.y - glowR, glowR * 2, glowR * 2);
    b.fillStyle = "#fff1c4"; b.beginPath(); b.arc(sun.x, sun.y, sun.r, 0, 7); b.fill();
    // soft clouds lit from below
    for (let i = 0; i < 6; i++) {
      const cx = rnd(0, W), cy = rnd(H * 0.12, H * 0.42), cw = rnd(0.12, 0.26) * W, ch = rnd(8, 16) * S;
      const cg = b.createLinearGradient(0, cy - ch, 0, cy + ch); cg.addColorStop(0, "rgba(120,60,130,.35)"); cg.addColorStop(1, "rgba(255,150,120,.4)");
      b.fillStyle = cg;
      for (let k = 0; k < 4; k++) { b.beginPath(); b.ellipse(cx + (k - 1.5) * cw * 0.28, cy + rnd(-0.3, 0.3) * ch, cw * 0.32, ch, 0, 0, 7); b.fill(); }
    }
    // Western Ghats: two layers of hills
    const hills = (base, amp, col, seed) => {
      b.fillStyle = col; b.beginPath(); b.moveTo(0, fieldTop);
      for (let x = 0; x <= W; x += 6 * dpr) b.lineTo(x, base - amp * (0.55 + 0.25 * Math.sin(x / W * 5 + seed) + 0.2 * Math.sin(x / W * 13 + seed * 2)));
      b.lineTo(W, fieldTop); b.closePath(); b.fill();
    };
    hills(horizon, H * 0.16, "rgba(110,60,120,.75)", 1.3);
    hills(horizon + H * 0.01, H * 0.09, "#4a2c5e", 4.1);
    // backwater strip with the sun's reflection
    const wg = b.createLinearGradient(0, horizon, 0, fieldTop); wg.addColorStop(0, "#f2a46b"); wg.addColorStop(1, "#a65a6e");
    b.fillStyle = wg; b.fillRect(0, horizon, W, fieldTop - horizon);
    // palm line on the far bund
    for (let x = rnd(-20, 10) * S; x < W + 30 * S; x += rnd(26, 60) * S) palm(b, x, fieldTop + 2 * S, rnd(55, 105) * S, rnd(-0.18, 0.18), "#2a1630");
    b.fillStyle = "#2a1630"; b.fillRect(0, fieldTop - 3 * S, W, 6 * S);
    // thatched hut on the bund
    const hx = W * 0.16, hb = fieldTop + 2 * S;
    b.fillStyle = "#2a1630"; b.fillRect(hx - 22 * S, hb - 24 * S, 44 * S, 24 * S);
    b.beginPath(); b.moveTo(hx - 34 * S, hb - 22 * S); b.lineTo(hx, hb - 50 * S); b.lineTo(hx + 34 * S, hb - 22 * S); b.closePath(); b.fill();
    b.fillStyle = "rgba(255,190,100,.85)"; b.fillRect(hx - 6 * S, hb - 16 * S, 10 * S, 10 * S);
    // paddy field: perspective rows converging on the horizon
    const fg = b.createLinearGradient(0, fieldTop, 0, H); fg.addColorStop(0, "#8fb34a"); fg.addColorStop(0.35, "#6a9f36"); fg.addColorStop(1, "#2f6a24");
    b.fillStyle = fg; b.fillRect(0, fieldTop, W, H - fieldTop);
    const vx = W * 0.5;
    for (let i = -24; i <= 24; i++) {
      const xb = vx + i * W * 0.09;
      b.strokeStyle = i % 2 ? "rgba(30,70,20,.22)" : "rgba(220,240,140,.12)"; b.lineWidth = 2 * dpr;
      b.beginPath(); b.moveTo(vx + i * W * 0.012, fieldTop); b.lineTo(xb, H); b.stroke();
    }
    // a bund (varambu) path crossing the field
    b.fillStyle = "rgba(120,90,50,.55)";
    b.beginPath(); b.moveTo(0, H * 0.8); b.quadraticCurveTo(W * 0.5, H * 0.74, W, H * 0.79); b.lineTo(W, H * 0.81); b.quadraticCurveTo(W * 0.5, H * 0.765, 0, H * 0.825); b.closePath(); b.fill();
    // warm light wash from the sun
    const wash = b.createRadialGradient(sun.x, horizon, 0, sun.x, horizon, W * 0.8); wash.addColorStop(0, "rgba(255,190,110,.22)"); wash.addColorStop(1, "rgba(255,190,110,0)");
    b.fillStyle = wash; b.fillRect(0, 0, W, H);
    return c;
  })();
  const tufts = Array.from({ length: Math.ceil(W / (7 * S)) }, (_, i) => ({ x: i * 7 * S + rnd(-2, 2) * S, h: rnd(26, 46) * S, p: rnd(0, 6), c: Math.random() < 0.5 ? "#2c6a20" : "#3f8a2a" }));

  const report = () => api.score(score, `${lives} lives · x${mult()}`);
  const mult = () => Math.min(5, 1 + Math.floor(combo / 3));

  const spawn = () => {
    const r = Math.random();
    const kind = r < 0.1 ? "chief" : r < 0.22 ? "parrot" : r < 0.3 ? "kingfisher" : "crow";
    const K = KINDS[kind];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const size = 22 * S * K.size;
    const diff = 1 + Math.min(1, kills / 60);
    const sp = clamp(W * 0.17, 90 * S, 170 * S) * rnd(0.85, 1.25) * K.speed * diff;
    const baseY = rnd(H * 0.12, horizon - 40 * S);
    birds.push({ kind, K, x: dir > 0 ? -size * 3 : W + size * 3, y: baseY, baseY, dir, vx: dir * sp, amp: rnd(8, 30) * S, freq: rnd(1.2, 2.4), ph: rnd(0, 6), r: size, hp: K.hp, fl: rnd(0, 6), state: "fly", vy: 0, rot: 0, hurt: 0 });
  };

  const fire = (x, y) => {
    if (dead) return;
    aim.tx = x; aim.ty = y;
    if (reload > 0) { api.sfx?.("tap"); return; } // dry click while reloading
    if (ammo <= 0) { reload = RELOAD; return; }
    ammo--; aim.kick = 1; api.sfx?.("shot");
    if (ammo === 0) reload = RELOAD;
    shots.push({ x, y, t: 0 });
    // every bird under the crosshair is hit (two crows at once = DOUBLE)
    const hit = birds.filter((b) => b.state === "fly" && Math.hypot(b.x - x, b.y - y) < b.r * 1.25);
    if (!hit.length) { if (combo >= 3 && !demo) pops.push({ x, y, text: "combo lost", col: "#ffd0d0", t: 0 }); combo = 0; report(); return; }
    let downed = 0;
    for (const b of hit) {
      if (!b.K.target) {
        // protected bird: startled, flies off fast — costs a life
        b.state = "flee"; b.vx = b.dir * Math.abs(b.vx) * 2.6; b.vy = -260 * S;
        burstFeathers(b.x, b.y, b.kind === "parrot" ? "#3cb54a" : "#1f8ef1", 6);
        combo = 0; flash = 0.35;
        if (!demo) {
          lives--; call.show(b.kind === "parrot" ? "NOT THE PARROT!" : "SAVE THE KINGFISHER!", "#ff8fab"); api.sfx?.("hurt");
          if (lives <= 0) { dead = true; api.over(score); }
        }
        continue;
      }
      b.hp--; b.hurt = 0.2;
      if (b.hp > 0) { burstFeathers(b.x, b.y, "#20243a", 5); pops.push({ x: b.x, y: b.y - b.r * 1.5, text: "one more!", col: "#ffd60a", t: 0 }); continue; }
      b.state = "fall"; b.vy = -120 * S; b.vx *= 0.25;
      downed++; kills++; combo++; api.sfx?.("hit");
      const pts = b.K.pts * mult();
      score += pts;
      pops.push({ x: b.x, y: b.y - b.r * 1.4, text: `+${pts}`, col: b.kind === "chief" ? "#ffd60a" : "#ffffff", t: 0 });
      burstFeathers(b.x, b.y, b.kind === "chief" ? "#1a2040" : "#22222c", b.kind === "chief" ? 16 : 10);
      if (b.kind === "chief") { call.show("GULF KAKKA DOWN!", "#ffd60a"); api.sfx?.("fanfare"); }
      if (combo > 0 && combo % 3 === 0 && combo / 3 + 1 <= 5) { call.show(`COMBO x${mult()}!`, "#7cf5c8"); api.sfx?.("level"); }
    }
    if (downed >= 2) { call.show(downed >= 3 ? "TRIPLE!" : "DOUBLE!", "#ffd60a"); score += 15 * downed; }
    report();
  };
  const burstFeathers = (x, y, col, n) => {
    for (let i = 0; i < n; i++) feathers.push({ x, y, vx: rnd(-90, 90) * S, vy: rnd(-120, 20) * S, rot: rnd(0, 6), vr: rnd(-4, 4), life: rnd(1.2, 2), col: Math.random() < 0.25 ? "#d9d9e0" : col, s: rnd(4, 7) * S });
  };
  report();

  return {
    input(e) {
      if (e.type === "tap") fire(e.x, e.y);
      if (e.type === "move") { aim.tx = e.x; aim.ty = e.y; }
      if (e.type === "key") {
        const step = 34 * S;
        if (e.key === "ArrowLeft" || e.key === "a") aim.tx = clamp(aim.tx - step, 0, W);
        if (e.key === "ArrowRight" || e.key === "d") aim.tx = clamp(aim.tx + step, 0, W);
        if (e.key === "ArrowUp") aim.ty = clamp(aim.ty - step, 0, H);
        if (e.key === "ArrowDown") aim.ty = clamp(aim.ty + step, 0, H);
        if (e.key === " ") fire(aim.tx, aim.ty);
      }
    },
    step(dt) {
      t += dt;
      call.step(dt);
      flash = Math.max(0, flash - dt);
      aim.kick = Math.max(0, aim.kick - dt * 6);
      aim.x = lerp(aim.x, aim.tx, Math.min(1, dt * (demo ? 8 : 30)));
      aim.y = lerp(aim.y, aim.ty, Math.min(1, dt * (demo ? 8 : 30)));
      if (reload > 0) { reload -= dt; if (reload <= 0) { reload = 0; ammo = MAG; } }
      if (!dead) {
        spawnT -= dt;
        if (spawnT <= 0) { spawn(); if (Math.random() < 0.15 + Math.min(0.35, kills / 120)) spawn(); spawnT = Math.max(0.5, 1.7 - kills / 50) * rnd(0.75, 1.25); } // gentle start, ramps up with kills
      }
      for (const b of birds) {
        b.fl += dt * (b.state === "flee" ? 22 : 11);
        b.hurt = Math.max(0, b.hurt - dt);
        if (b.state === "fly") { b.x += b.vx * dt; b.y = b.baseY + Math.sin(b.ph + t * b.freq) * b.amp; }
        else if (b.state === "flee") { b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 60 * S * dt; }
        else { b.x += b.vx * dt; b.vy += 900 * S * dt; b.y += b.vy * dt; b.rot += dt * 9 * b.dir; }
        const off = b.x < -b.r * 4 || b.x > W + b.r * 4 || b.y < -b.r * 4;
        if (b.state === "fall" && b.y > fieldTop + (H - fieldTop) * 0.35) { b.gone = true; burstFeathers(b.x, b.y, "#5e8f2f", 4); }
        else if (off && ((b.dir > 0 && b.x > W) || (b.dir < 0 && b.x < 0) || b.y < 0)) {
          b.gone = true;
          if (b.state === "fly" && b.K.target && !dead && !demo) {
            lives--; combo = 0; call.show("GOT AWAY!", "#ff8fab"); api.sfx?.("hurt"); report();
            if (lives <= 0) { dead = true; api.over(score); }
          }
        }
      }
      birds = birds.filter((b) => !b.gone);
      for (const f of feathers) { f.x += f.vx * dt + Math.sin(t * 3 + f.rot) * 12 * S * dt; f.y += f.vy * dt; f.vx *= Math.exp(-2 * dt); f.vy = f.vy * Math.exp(-2 * dt) + 50 * S * dt; f.rot += f.vr * dt; f.life -= dt * 0.7; }
      feathers = feathers.filter((f) => f.life > 0);
      for (const p of pops) { p.t += dt; p.y -= 40 * S * dt; }
      pops = pops.filter((p) => p.t < 0.9);
      for (const s of shots) s.t += dt;
      shots = shots.filter((s) => s.t < 0.35);
      if (demo) { // attract mode: lead a crow and fire
        demoT -= dt;
        const tgt = birds.filter((b) => b.state === "fly" && b.K.target && b.x > W * 0.12 && b.x < W * 0.88).sort((a, c) => Math.abs(a.x - W / 2) - Math.abs(c.x - W / 2))[0];
        if (tgt) { aim.tx = tgt.x + tgt.vx * 0.12; aim.ty = tgt.baseY + Math.sin(tgt.ph + (t + 0.12) * tgt.freq) * tgt.amp; }
        if (demoT <= 0 && tgt && Math.hypot(aim.x - tgt.x, aim.y - tgt.y) < tgt.r) { fire(aim.x, aim.y); demoT = rnd(0.5, 0.9); }
      }
    },
    draw() {
      if (bg) g.drawImage(bg, 0, 0);
      else { g.fillStyle = "#f0705a"; g.fillRect(0, 0, W, H); }
      // shimmer on the backwater under the sun
      g.save(); g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 9; i++) {
        const yy = horizon + (fieldTop - horizon) * (i + 0.5) / 9 - 3 * S, w = sun.r * (1.6 - i * 0.12) * (0.75 + 0.25 * Math.sin(t * 2 + i * 1.7));
        g.fillStyle = `rgba(255,230,170,${0.28 - i * 0.02})`; g.fillRect(sun.x - w / 2, yy, w, 2 * S);
      }
      g.restore();
      // scarecrow (nokkukutti) in the field, swaying a little
      const sx = W * 0.8, sb = fieldTop + (H - fieldTop) * 0.22;
      g.save(); g.translate(sx, sb); g.rotate(Math.sin(t * 0.9) * 0.03);
      g.strokeStyle = "#5a3a1e"; g.lineWidth = 4 * S; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -62 * S); g.moveTo(-26 * S, -44 * S); g.lineTo(26 * S, -44 * S); g.stroke();
      g.fillStyle = "#c0392b"; g.beginPath(); g.moveTo(-20 * S, -48 * S); g.lineTo(20 * S, -48 * S); g.lineTo(14 * S, -18 * S); g.lineTo(-14 * S, -18 * S); g.closePath(); g.fill();
      g.fillStyle = "#e9e1cf"; g.beginPath(); g.arc(0, -64 * S, 11 * S, 0, 7); g.fill(); // clay-pot head
      g.fillStyle = "#1b1b1b"; g.beginPath(); g.arc(-4 * S, -66 * S, 1.8 * S, 0, 7); g.arc(4 * S, -66 * S, 1.8 * S, 0, 7); g.fill();
      g.strokeStyle = "#c0392b"; g.lineWidth = 1.6 * S; g.beginPath(); g.arc(0, -61 * S, 4.5 * S, 0.2, Math.PI - 0.2); g.stroke();
      g.fillStyle = "#d9a441"; g.beginPath(); g.ellipse(0, -74 * S, 16 * S, 4 * S, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, -77 * S, 8 * S, 5 * S, 0, Math.PI, 0); g.fill();
      g.restore();
      // birds (falling ones spin; flying ones get a soft shadow on the field far below)
      for (const b of birds) {
        g.save(); g.translate(b.x, b.y);
        if (b.state === "fall") g.rotate(b.rot);
        if (b.hurt > 0) g.translate(rnd(-2, 2) * S, rnd(-2, 2) * S);
        g.scale(b.dir, 1);
        drawBird(g, b.kind, b.r, Math.sin(b.fl), b.state === "fall");
        g.restore();
      }
      // the shooter in the paddy, rifle swung toward the crosshair (always pointing up into the sky)
      const manH = 150 * S, manX = W / 2, manY = H - 4 * S;
      let ang = Math.atan2(aim.y - (manY - manH * 0.77), aim.x - (manX + manH * 0.09));
      if (ang > 0) ang = ang > Math.PI / 2 ? -Math.PI : 0;
      ang = clamp(ang, -Math.PI + 0.15, -0.15);
      const muzzle = drawGunman(g, manX, manY, manH, ang, aim.kick);
      // foreground paddy tufts (birds drop behind them, and they cover the shooter's feet)
      for (const tf of tufts) {
        const sw = Math.sin(t * 1.6 + tf.p) * 5 * S;
        g.strokeStyle = tf.c; g.lineWidth = 2.2 * S;
        g.beginPath();
        for (const k of [-1, 0, 1]) { g.moveTo(tf.x + k * 2 * S, H); g.quadraticCurveTo(tf.x + k * 5 * S, H - tf.h * 0.6, tf.x + k * 8 * S + sw, H - tf.h); }
        g.stroke();
      }
      // feathers drifting
      for (const f of feathers) {
        g.save(); g.translate(f.x, f.y); g.rotate(f.rot); g.globalAlpha = Math.min(1, f.life);
        g.fillStyle = f.col; g.beginPath(); g.ellipse(0, 0, f.s, f.s * 0.32, 0, 0, 7); g.fill();
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 0.8 * S; g.beginPath(); g.moveTo(-f.s, 0); g.lineTo(f.s, 0); g.stroke();
        g.restore();
      }
      g.globalAlpha = 1;
      // tracer from the muzzle for the first moment of each shot
      for (const s of shots) {
        if (s.t > 0.1) continue;
        g.strokeStyle = `rgba(255,236,170,${0.9 * (1 - s.t / 0.1)})`; g.lineWidth = 2.5 * S; g.lineCap = "round";
        g.beginPath(); g.moveTo(muzzle.x, muzzle.y); g.lineTo(s.x, s.y); g.stroke(); g.lineCap = "butt";
      }
      // shot impact rings
      for (const s of shots) {
        const k = s.t / 0.35;
        g.strokeStyle = `rgba(255,240,200,${1 - k})`; g.lineWidth = 3 * S * (1 - k) + 1;
        g.beginPath(); g.arc(s.x, s.y, (6 + k * 26) * S, 0, 7); g.stroke();
      }
      // score pop-ups
      g.textAlign = "center"; g.textBaseline = "middle";
      for (const p of pops) {
        g.globalAlpha = 1 - p.t / 0.9;
        g.font = `800 ${(p.text.startsWith("+") ? 24 : 16) * S}px 'Barlow Condensed', sans-serif`;
        g.lineWidth = 4 * S; g.strokeStyle = "rgba(0,0,0,.45)"; g.strokeText(p.text, p.x, p.y);
        g.fillStyle = p.col; g.fillText(p.text, p.x, p.y);
      }
      g.globalAlpha = 1; g.textAlign = "left"; g.textBaseline = "alphabetic";
      // crosshair: gold over a crow, pink over a protected bird
      const over = birds.find((b) => b.state === "fly" && Math.hypot(b.x - aim.x, b.y - aim.y) < b.r * 1.25);
      const col = !over ? "#ffffff" : over.K.target ? "#ffd60a" : "#ff8fab";
      const R = (20 + aim.kick * 8) * S;
      g.save(); g.translate(aim.x, aim.y);
      for (const [c, w] of [["rgba(0,0,0,.45)", 4.5], [col, 2.2]]) {
        g.strokeStyle = c; g.lineWidth = w * S;
        g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
        g.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(dx * R * 0.45, dy * R * 0.45); g.lineTo(dx * R * 1.35, dy * R * 1.35); }
        g.stroke();
      }
      g.fillStyle = col; g.beginPath(); g.arc(0, 0, 2.2 * S, 0, 7); g.fill();
      g.restore();
      // ammo: shells bottom-left, reload bar while reloading
      if (!demo) {
        const bx = 18 * dpr, by = H - 22 * dpr - 30 * S;
        g.fillStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.roundRect(bx - 8 * dpr, by - 8 * dpr, MAG * 15 * S + 16 * dpr, 30 * S + 16 * dpr, 12 * dpr); g.fill();
        for (let i = 0; i < MAG; i++) {
          const x = bx + i * 15 * S;
          g.fillStyle = i < ammo && reload <= 0 ? "#ffd60a" : "rgba(255,255,255,.18)";
          g.beginPath(); g.roundRect(x, by, 9 * S, 30 * S, [4.5 * S, 4.5 * S, 1.5 * S, 1.5 * S]); g.fill();
          if (i < ammo && reload <= 0) { g.fillStyle = "#c0392b"; g.fillRect(x, by + 20 * S, 9 * S, 10 * S); }
        }
        if (reload > 0) {
          const k = 1 - reload / RELOAD;
          g.fillStyle = "#fff"; g.font = `800 ${13 * S}px 'Barlow Condensed', sans-serif`; g.fillText("RELOADING", bx, by - 14 * dpr);
          g.fillStyle = "#ffd60a"; g.fillRect(bx, by + 30 * S + 3 * dpr, MAG * 15 * S * k, 3 * dpr);
        }
      }
      if (flash > 0) { g.fillStyle = `rgba(255,120,150,${flash * 0.5})`; g.fillRect(0, 0, W, H); }
      call.draw(g, W, H, dpr);
      if (!demo && t < 4.5) hint(g, W, H * 0.5, dpr, "Tap the crows before they get away · don't hit the parrots or kingfishers");
    },
  };
}
