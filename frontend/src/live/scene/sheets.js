/**
 * Two sheets of pictures drawn on canvases, so every sign, label and poster in the café is one texture each:
 *   signs — things that shine by themselves (the DQD sign, neon, menu light box)
 *   prints — things that need light (posters, carrom board, stickers)
 */
import * as THREE from "three";
import { canvasTexture, LOGO_ICE } from "./materials.js";

const DISPLAY = "'Barlow Condensed', 'Arial Narrow', sans-serif", LOGO = "Orbitron, 'Barlow Condensed', sans-serif";

/** name: [x, y, w, h] on a 1024 × 1024 sheet */
const SIGNS = {
  logo: [0, 0, 1024, 200], neon: [0, 204, 512, 200], open: [516, 204, 250, 96], closed: [770, 204, 250, 96], hours: [516, 304, 504, 100],
  menu: [0, 408, 512, 300], boxA: [516, 408, 250, 340], boxB: [770, 408, 250, 340], boxC: [0, 712, 250, 308], arrow: [254, 712, 258, 80], theatre: [516, 752, 504, 84], pool: [516, 840, 250, 80], staff: [770, 840, 250, 80], fridge: [254, 796, 258, 70], exit: [516, 924, 250, 96], pay: [770, 924, 96, 96],
};
const PRINTS = {
  carrom: [0, 0, 400, 400], p1: [404, 0, 300, 400], p2: [708, 0, 300, 400], p3: [0, 404, 300, 400], p4: [304, 404, 300, 400], p5: [608, 404, 400, 270], p6: [608, 678, 400, 270],
  mat: [0, 808, 300, 160], clock: [304, 808, 200, 200], fire: [508, 808, 96, 96], sticker: [608, 952, 400, 60], plain: [510, 910, 8, 8],
};

function sheet(rects, draw, size) {
  const texture = canvasTexture(size, size), c = texture.image.getContext("2d"), k = size / 1024;
  const paint = (name, extra) => {
    const [x, y, w, h] = rects[name];
    c.save(); c.scale(k, k); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.clearRect(x, y, w, h); c.translate(x, y);
    draw[name](c, w, h, extra);
    c.restore();
    texture.needsUpdate = true;
  };
  const uv = Object.fromEntries(Object.entries(rects).map(([n, [x, y, w, h]]) => [n, [(x + 1) / 1024, 1 - (y + h - 1) / 1024, (x + w - 1) / 1024, 1 - (y + 1) / 1024]]));
  return { texture, paint, uv };
}
/** The biggest font up to `size` in which the text is at most `max` wide. */
const fit = (c, text, max, size, font, weight = 900) => { c.font = `${weight} ${size}px ${font}`; const w = c.measureText(text).width, s = w > max ? Math.max(10, Math.floor((size * max) / w)) : size; c.font = `${weight} ${s}px ${font}`; return s; };
const spaced = (c, text, x, y, gap) => { let w = 0; for (const t of text) w += c.measureText(t).width + gap; let p = x - (w - gap) / 2; const a = c.textAlign; c.textAlign = "left"; for (const t of text) { c.fillText(t, p, y); p += c.measureText(t).width + gap; } c.textAlign = a; };

/** Glowing glass tubes bent into letters: a halo on the wall, the colour of the gas, a near-white core. */
const TUBE = "Inter, 'Helvetica Neue', Arial, sans-serif";
function neon(c, text, x, y, size, color) {
  c.font = `400 ${size}px ${TUBE}`; c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.shadowColor = color; c.fillStyle = color;
  for (const [blur, a] of [[size * 0.42, 0.55], [size * 0.2, 0.7], [size * 0.07, 1]]) { c.shadowBlur = blur; c.globalAlpha = a; c.fillText(text, x, y); }
  c.shadowBlur = 0; c.globalAlpha = 1; c.fillStyle = "#fffaf6"; c.fillText(text, x, y); c.strokeStyle = color; c.lineWidth = Math.max(1.1, size * 0.03); c.strokeText(text, x, y);
}
function box(c, w, h, title, lines, tone) {
  const g = c.createLinearGradient(0, 0, w * 0.4, h); g.addColorStop(0, tone[0]); g.addColorStop(1, tone[1]);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = "rgba(255,255,255,.07)"; for (let i = -3; i < 9; i++) { c.beginPath(); c.moveTo(i * 44, h); c.lineTo(i * 44 + 150, 0); c.lineTo(i * 44 + 168, 0); c.lineTo(i * 44 + 18, h); c.fill(); }
  c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillStyle = "#fff";
  let y = h - 24 - lines.length * 24;
  title.split("\n").reverse().forEach((t, i) => { fit(c, t, w - 36, 74, DISPLAY); c.fillText(t, 18, y - i * 62); });
  c.font = `600 21px ${DISPLAY}`; c.fillStyle = "rgba(255,255,255,.86)"; lines.forEach((t, i) => c.fillText(t, 19, y + 30 + i * 24));
}
const plate = (c, w, h, text, bg, fg, size = 46) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.textAlign = "center"; c.textBaseline = "middle"; fit(c, text, w - 28, size, DISPLAY, 800); c.fillText(text, w / 2, h / 2 + 3); };

const drawSigns = {
  logo(c, w, h) {
    c.fillStyle = "#07090b"; c.fillRect(0, 0, w, h);
    c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = LOGO_ICE;
    c.fillStyle = LOGO_ICE; c.shadowBlur = 34; c.font = `900 112px ${LOGO}`; c.fillText("DQD", 212, h / 2 + 4); c.shadowBlur = 8; c.fillStyle = "#d8fff0"; c.fillText("DQD", 212, h / 2 + 4);
    c.shadowBlur = 20; c.fillStyle = "#e6fbf4"; fit(c, "GAMING HUB", 560, 74, LOGO, 700); c.fillText("GAMING HUB", 690, h / 2 + 4);
    c.shadowBlur = 0; c.fillStyle = "rgba(136,223,194,.65)"; c.fillRect(396, h * 0.27, 3, h * 0.46);
  },
  neon(c, w, h) { neon(c, "game on", w / 2, h / 2 - 6, fit(c, "game on", w - 90, 118, TUBE, 400), "#ff4f7b"); },
  open(c, w, h) { neon(c, "OPEN", w / 2, h / 2 + 2, fit(c, "OPEN", w - 56, 60, TUBE, 400), "#3cf08a"); },
  closed(c, w, h) { neon(c, "CLOSED", w / 2, h / 2 + 2, fit(c, "CLOSED", w - 44, 56, TUBE, 400), "#ff6a5c"); },
  hours(c, w, h) { c.fillStyle = "#e9fbf5"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `600 40px ${DISPLAY}`; spaced(c, "PS5 · RACING SIM · POOL", w / 2, h * 0.32, 2); c.fillStyle = LOGO_ICE; spaced(c, "MINI THEATRE · CAFÉ", w / 2, h * 0.74, 2); },
  menu(c, w, h, items) {
    c.fillStyle = "#101417"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffd28a"; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.font = `800 54px ${DISPLAY}`; c.fillText("KITCHEN & DRINKS", 24, 62);
    c.fillStyle = "rgba(255,210,138,.4)"; c.fillRect(24, 78, w - 48, 2);
    const list = items?.length ? items.slice(0, 8) : null;
    if (list) list.forEach((m, i) => {
      const x = 24 + (i % 2) * (w / 2), y = 122 + (i >> 1) * 46, room = w / 2 - 48;
      c.fillStyle = "#f3efe6"; c.textAlign = "left"; fit(c, m.name, room - 58, 28, DISPLAY, 600); c.fillText(m.name, x, y);
      c.fillStyle = "#ffd28a"; c.textAlign = "right"; c.font = `700 27px ${DISPLAY}`; c.fillText(`₹${m.price}`, x + room, y);
    }); else ["Snacks", "Cold drinks", "Tea & coffee"].forEach((t, i) => { c.fillStyle = "#f3efe6"; c.font = `600 44px ${DISPLAY}`; c.fillText(t, 24, 136 + i * 52); });
    c.textAlign = "left"; c.fillStyle = "rgba(243,239,230,.6)"; c.font = `500 24px ${DISPLAY}`; c.fillText("Order at the counter — we bring it to your seat", 24, h - 16);
  },
  boxA(c, w, h) { box(c, w, h, "PS5\nLOUNGE", ["Big screens, soft sofas,", "up to 10 friends"], ["#0f7fb8", "#0b2440"]); },
  boxB(c, w, h) { box(c, w, h, "RACING\nSIM", ["Wheel, pedals,", "bucket seat"], ["#c2322d", "#2a0d12"]); },
  boxC(c, w, h) { box(c, w, h, "MINI\nTHEATRE", ["Private screen", "for your group"], ["#7a4bb8", "#1b1030"]); },
  arrow(c, w, h) { neon(c, "MINI THEATRE", w / 2 - 14, h / 2 + 2, fit(c, "MINI THEATRE", w - 72, 38, TUBE, 400), "#ffb454"); c.strokeStyle = c.shadowColor = "#ffb454"; c.shadowBlur = 8; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(w - 27, h / 2 - 11); c.lineTo(w - 16, h / 2); c.lineTo(w - 27, h / 2 + 11); c.stroke(); c.shadowBlur = 0; }, // on the wall beside the entrance
  theatre(c, w, h) { neon(c, "MINI THEATRE", w / 2, h / 2 + 2, fit(c, "MINI THEATRE", w - 40, 56, TUBE, 400), "#ffb454"); },
  pool(c, w, h) { neon(c, "POOL", w / 2, h / 2 + 2, fit(c, "POOL", w - 40, 52, TUBE, 400), "#3cf08a"); },
  staff(c, w, h) { plate(c, w, h, "STAFF ONLY", "#e9e5da", "#23272b"); },
  exit(c, w, h) { plate(c, w, h, "EXIT", "#0f8a4a", "#eafff3", 62); },
  fridge(c, w, h) { // the lit sign on top of the drinks fridge
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#2f9fd0"); g.addColorStop(1, "#13597f"); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = "#f3fbff"; c.textAlign = "center"; c.textBaseline = "middle"; fit(c, "COLD DRINKS", w - 40, 50, DISPLAY); c.fillText("COLD DRINKS", w / 2, h / 2 + 3); c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(0, h - 4, w, 4);
  },
  pay(c, w) {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, w);
    const n = 21, s = (w - 10) / n; let x = 1234567; c.fillStyle = "#111";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x = (x * 1103515245 + 12345) & 0x7fffffff; const f = (i < 7 && j < 7) || (i < 7 && j >= n - 7) || (i >= n - 7 && j < 7); if (f) { const a = i < 7 ? i : i - (n - 7), b = j < 7 ? j : j - (n - 7); if (Math.max(Math.abs(a - 3), Math.abs(b - 3)) !== 2) c.fillRect(5 + j * s, 5 + i * s, s + 0.4, s + 0.4); } else if (x % 3 === 0) c.fillRect(5 + j * s, 5 + i * s, s + 0.4, s + 0.4); }
  },
};

function poster(c, w, h, img, title, tone) {
  c.fillStyle = "#14181c"; c.fillRect(0, 0, w, h);
  if (img) { const r = Math.max(w / img.width, h / img.height); c.drawImage(img, (w - img.width * r) / 2, (h - img.height * r) / 2, img.width * r, img.height * r); }
  const g = c.createLinearGradient(0, h * 0.45, 0, h); g.addColorStop(0, "rgba(8,10,12,0)"); g.addColorStop(1, "rgba(8,10,12,.92)"); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = tone; c.fillRect(18, h - 30, 46, 5);
  c.fillStyle = "#fff"; c.textAlign = "left"; c.textBaseline = "alphabetic"; fit(c, title, w - 36, 64, DISPLAY); c.fillText(title, 17, h - 44);
}
const drawPrints = {
  carrom(c, s) {
    c.fillStyle = "#efd39b"; c.fillRect(0, 0, s, s);
    c.strokeStyle = "rgba(120,80,40,.15)"; c.lineWidth = 2;
    for (let k = 0; k < 40; k++) { c.beginPath(); c.moveTo(0, k * 11 + 4); c.bezierCurveTo(s * 0.3, k * 11 - 6, s * 0.7, k * 11 + 12, s, k * 11 + 2); c.stroke(); }
    const ink = "#2b1a10", red = "#b3121f", m = s * 0.16, L = s - 2 * m;
    c.lineWidth = 2.4; c.strokeStyle = ink;
    for (let side = 0; side < 4; side++) {
      c.save(); c.translate(s / 2, s / 2); c.rotate((side * Math.PI) / 2); c.translate(-s / 2, -s / 2); c.strokeRect(m + s * 0.04, s - m - s * 0.05, L - s * 0.08, s * 0.05); c.fillStyle = red;
      for (const x of [m + s * 0.04, s - m - s * 0.04]) { c.beginPath(); c.arc(x, s - m - s * 0.025, s * 0.026, 0, 7); c.fill(); c.stroke(); }
      c.restore();
    }
    c.lineWidth = 1.8;
    for (const [x, y, dx, dy] of [[m, m, -1, -1], [s - m, m, 1, -1], [m, s - m, -1, 1], [s - m, s - m, 1, 1]]) { c.beginPath(); c.moveTo(x - dx * s * 0.12, y - dy * s * 0.12); c.lineTo(x + dx * s * 0.03, y + dy * s * 0.03); c.stroke(); }
    c.beginPath(); c.arc(s / 2, s / 2, s * 0.15, 0, 7); c.stroke(); c.strokeStyle = red; c.lineWidth = 2.6; c.beginPath(); c.arc(s / 2, s / 2, s * 0.13, 0, 7); c.stroke(); c.fillStyle = red; c.beginPath(); c.arc(s / 2, s / 2, s * 0.03, 0, 7); c.fill();
    c.fillStyle = "#111"; for (const [x, y] of [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]]) { c.beginPath(); c.arc(x * s, y * s, s * 0.045, 0, 7); c.fill(); }
  },
  p1: (c, w, h, i) => poster(c, w, h, i, "PLAYSTATION 5", "#29AAE4"), p2: (c, w, h, i) => poster(c, w, h, i, "RACING SIM", "#e5484d"), p3: (c, w, h, i) => poster(c, w, h, i, "MINI THEATRE", "#ffb454"), p4: (c, w, h, i) => poster(c, w, h, i, "OLD SCHOOL", "#88DFC2"),
  p5: (c, w, h, i) => poster(c, w, h, i, "PLAY TOGETHER", "#88DFC2"), p6: (c, w, h, i) => poster(c, w, h, i, "HUNGRY?", "#ffb454"),
  mat(c, w, h) { c.fillStyle = "#1d2023"; c.fillRect(0, 0, w, h); c.strokeStyle = "rgba(255,255,255,.05)"; for (let i = 0; i < w; i += 5) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); } c.fillStyle = "#7fcdb4"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `900 66px ${LOGO}`; c.fillText("DQD", w / 2, h / 2 + 3); },
  clock(c, w) {
    c.fillStyle = "#1c2024"; c.fillRect(0, 0, w, w); c.fillStyle = "#f3f1ea"; c.beginPath(); c.arc(w / 2, w / 2, w * 0.45, 0, 7); c.fill();
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, big = i % 5 === 0; c.strokeStyle = big ? "#23272b" : "#8d9298"; c.lineWidth = big ? 4 : 1.4; c.beginPath(); c.moveTo(w / 2 + Math.sin(a) * w * 0.42, w / 2 - Math.cos(a) * w * 0.42); c.lineTo(w / 2 + Math.sin(a) * w * (big ? 0.36 : 0.395), w / 2 - Math.cos(a) * w * (big ? 0.36 : 0.395)); c.stroke(); }
    c.fillStyle = "#23272b"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `600 17px ${LOGO}`; c.fillText("DQD", w / 2, w * 0.66);
  },
  fire(c, w) { c.fillStyle = "#c8202b"; c.fillRect(0, 0, w, w); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 26px ${DISPLAY}`; c.fillText("FIRE", w / 2, w * 0.38); c.fillText("EXT.", w / 2, w * 0.66); },
  sticker(c, w, h) { c.clearRect(0, 0, w, h); c.fillStyle = "#dfe9ee"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `600 44px ${DISPLAY}`; spaced(c, "PLAY · RACE · WATCH · EAT", w / 2, h / 2 + 2, 3); },
  plain(c, w, h) { c.fillStyle = "#fff"; c.fillRect(0, 0, w, h); },
};
/** Photos from the site itself (credited in public/images/CREDITS.md) used as posters. */
const PHOTOS = { p1: "/images/cat/ps5.webp", p2: "/images/cat/sim.webp", p3: "/images/space.webp", p4: "/images/cat/retro.webp", p5: "/images/event.webp", p6: "/images/food.webp" };

const FONTS = ["400 60px Inter", "900 60px Orbitron", "700 60px Orbitron", "500 60px 'Barlow Condensed'", "600 60px 'Barlow Condensed'", "800 60px 'Barlow Condensed'", "900 60px 'Barlow Condensed'"];

export function makeSheets(hq, redraw) {
  const signs = sheet(SIGNS, drawSigns, 1024), prints = sheet(PRINTS, drawPrints, hq ? 1024 : 768), photos = {};
  let stopped = false, menu = null;
  /** @param rest called after each picture, so the page can do something else in between */
  const paint = async (rest) => {
    for (const n of Object.keys(SIGNS)) { signs.paint(n, n === "menu" ? menu : undefined); await rest?.(); if (stopped) return; }
    for (const n of Object.keys(PRINTS)) { prints.paint(n, photos[n]); await rest?.(); if (stopped) return; }
    redraw();
  };
  const ready = !document.fonts || FONTS.every((f) => document.fonts.check(f));
  for (const [name, src] of Object.entries(PHOTOS)) { const i = new Image(); i.onload = () => { photos[name] = i; if (!stopped) { prints.paint(name, i); redraw(); } }; i.src = src; }
  return {
    signs, prints, paint,
    /** If the site's fonts were not there yet: once more when they are. */
    fonts: (rest) => (ready ? null : Promise.all(FONTS.map((f) => document.fonts.load(f))).then(() => paint(rest)).catch(() => {})),
    menu: (items) => { menu = items; signs.paint("menu", items); redraw(); }, stop: () => { stopped = true; signs.texture.dispose(); prints.texture.dispose(); },
  };
}
export const lightTexture = () => { const t = new THREE.DataTexture(new Uint8Array([90, 94, 100, 255]), 1, 1, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.channel = 1; t.needsUpdate = true; return t; };
