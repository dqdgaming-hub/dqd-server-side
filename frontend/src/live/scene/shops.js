/**
 * Shop fronts across the street, drawn on one canvas: eight everyday shops, each once open (upper half) and once with
 * the shutter down (lower half).  No real business: just what every Kochi side street has.
 */
import { canvasTexture } from "./materials.js";

const FONT = "'Barlow Condensed', 'Arial Narrow', 'Noto Sans Malayalam', 'Nirmala UI', sans-serif";
/** Sign (words, Malayalam line, background, letters), light inside, shutter. */
const SHOPS = {
  tea: ["TEA SHOP", "ചായക്കട", "#f3c22b", "#a3161c", "#ffcf7a", "#5d7f8c"], bakery: ["BAKERY", "ബേക്കറി", "#b3202a", "#fff6df", "#ffe2a8", "#8d9499"], medicals: ["MEDICALS", "മെഡിക്കൽസ്", "#f6f8f7", "#0d7a45", "#eefaff", "#5b8f78"], mobiles: ["MOBILES", "", "#1646a0", "#ffffff", "#dcecff", "#7d8790"],
  salon: ["SALON", "", "#20202a", "#f2b9cc", "#ffe6ee", "#6a6f86"], books: ["BOOKS & STATIONERY", "", "#0e6b62", "#fff3cf", "#ffeccb", "#97886a"], textiles: ["TEXTILES", "", "#7a1f58", "#ffe39a", "#fff0d6", "#8a8f94"], fruit: ["FRUITS & VEG", "", "#2f7d32", "#fffbe6", "#ffe9b0", "#6f8f76"], tailor: ["TAILOR", "", "#ece4d2", "#3b2a63", "#ffeed0", "#9a7f6a"],
};
/** Place of each shop on the sheet: row by row (townShader.js finds it there). */
export const SHOP = Object.fromEntries(Object.keys(SHOPS).map((k, i) => [k, i]));
const COLS = 5, ROWS = 4; // two rows open, two rows closed

const pick = (r, list) => list[Math.floor(r() * list.length)];
/** What is inside, on a field w × h below the sign. */
const INSIDE = {
  tea(c, w, h, r) {
    shelf(c, w * 0.04, h * 0.16, w * 0.5, 3, h * 0.12, (x, y, s) => { c.fillStyle = pick(r, ["#c98a3a", "#e8d6a8", "#a34a2a", "#d9b25a"]); c.fillRect(x, y - s, s * 0.72, s); c.fillStyle = "#7a1f1c"; c.fillRect(x, y - s * 1.12, s * 0.72, s * 0.16); });
    for (let i = 0; i < 5; i++) { c.fillStyle = "#e9c32e"; for (let k = 0; k < 7; k++) { c.beginPath(); c.ellipse(w * (0.6 + i * 0.08) + (k % 2 ? 3 : -3), h * 0.1 + k * 6, 4, 7, k % 2 ? 0.5 : -0.5, 0, 7); c.fill(); } } // bananas on a string
    c.fillStyle = "#c9cdd0"; c.beginPath(); c.roundRect(w * 0.66, h * 0.42, w * 0.16, h * 0.26, 6); c.fill(); c.fillStyle = "#8b9195"; c.fillRect(w * 0.7, h * 0.36, w * 0.08, h * 0.07);
    person(c, w * 0.52, h * 0.68, h * 0.36, "#d9d3c4");
    counter(c, w, h, "#6b3a22"); for (let i = 0; i < 9; i++) { c.fillStyle = i % 3 ? "#b9713a" : "#efe6d2"; c.fillRect(w * 0.08 + i * w * 0.05, h * 0.63, w * 0.028, h * 0.05); }
  },
  bakery(c, w, h, r) {
    shelf(c, w * 0.04, h * 0.12, w * 0.92, 3, h * 0.13, (x, y, s) => { c.fillStyle = pick(r, ["#c58a45", "#e0b06a", "#a9622c", "#f0d7a0"]); c.beginPath(); c.ellipse(x + s * 0.4, y - s * 0.32, s * 0.42, s * 0.32, 0, 0, 7); c.fill(); });
    person(c, w * 0.3, h * 0.66, h * 0.34, "#e8e6e0"); c.fillStyle = "rgba(220,240,250,.35)"; c.fillRect(w * 0.06, h * 0.56, w * 0.88, h * 0.34); c.strokeStyle = "#e9e3d6"; c.lineWidth = 2; c.strokeRect(w * 0.06, h * 0.56, w * 0.88, h * 0.34);
    for (let k = 0; k < 2; k++) for (let i = 0; i < 10; i++) { c.fillStyle = pick(r, ["#f6d5dd", "#5a2c1c", "#fff2c9", "#d2475a", "#f0a63c"]); c.fillRect(w * (0.09 + i * 0.085), h * (0.62 + k * 0.15), w * 0.055, h * 0.07); }
  },
  medicals(c, w, h, r) {
    shelf(c, w * 0.03, h * 0.1, w * 0.94, 5, h * 0.1, (x, y, s) => { c.fillStyle = pick(r, ["#f4f6f5", "#7fb7d6", "#e78a8a", "#9ad0a4", "#f0d27a", "#c7b6e0"]); c.fillRect(x, y - s * 0.86, s * 0.6, s * 0.86); });
    person(c, w * 0.62, h * 0.68, h * 0.34, "#ffffff"); counter(c, w, h, "#e7edee"); c.fillStyle = "#0d9a55"; c.fillRect(w * 0.44, h * 0.77, w * 0.12, h * 0.035); c.fillRect(w * 0.483, h * 0.735, w * 0.035, h * 0.105);
  },
  mobiles(c, w, h, r) {
    for (let y = 0; y < 5; y++) for (let x = 0; x < 13; x++) { c.fillStyle = pick(r, ["#2f3640", "#d6455a", "#3f8fd8", "#ead9b8", "#7ac3a4", "#8a63c8", "#1c2026"]); c.beginPath(); c.roundRect(w * (0.05 + x * 0.07), h * (0.09 + y * 0.1), w * 0.044, h * 0.078, 3); c.fill(); }
    person(c, w * 0.42, h * 0.68, h * 0.34, "#4f86c6"); counter(c, w, h, "#cfd8e2"); for (let i = 0; i < 11; i++) { c.fillStyle = "#14181d"; c.fillRect(w * (0.08 + i * 0.077), h * 0.72, w * 0.045, h * 0.075); }
  },
  salon(c, w, h) {
    for (let i = 0; i < 3; i++) { const x = w * (0.08 + i * 0.31); c.fillStyle = "#fff4e0"; c.fillRect(x - 3, h * 0.12, w * 0.24 + 6, h * 0.42); c.fillStyle = "#a9bcc8"; c.fillRect(x, h * 0.135, w * 0.24, h * 0.39); c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.moveTo(x, h * 0.4); c.lineTo(x + w * 0.16, h * 0.135); c.lineTo(x + w * 0.22, h * 0.135); c.lineTo(x, h * 0.5); c.fill(); c.fillStyle = "#7c1f33"; c.beginPath(); c.roundRect(x + w * 0.06, h * 0.52, w * 0.12, h * 0.26, 8); c.fill(); c.fillStyle = "#aab0b5"; c.fillRect(x + w * 0.11, h * 0.78, w * 0.02, h * 0.14); }
    person(c, w * 0.36, h * 0.9, h * 0.56, "#26262c");
  },
  books(c, w, h, r) {
    shelf(c, w * 0.03, h * 0.1, w * 0.94, 5, h * 0.12, (x, y, s) => { c.fillStyle = pick(r, ["#b33a3a", "#2f6f9f", "#e0b13e", "#3f8a5a", "#7a4f8f", "#e9e0cc", "#c96a2c"]); const t = s * (0.7 + r() * 0.3); c.fillRect(x, y - t, s * 0.3, t); }, 0.34);
    person(c, w * 0.24, h * 0.7, h * 0.34, "#8a5a7a"); counter(c, w, h, "#8a5f3a"); for (let i = 0; i < 6; i++) { c.fillStyle = pick(r, ["#e4d9b8", "#c55", "#48a"]); c.fillRect(w * (0.45 + i * 0.08), h * 0.655, w * 0.06, h * 0.03); }
  },
  textiles(c, w, h, r) {
    for (let i = 0; i < 15; i++) { const x = w * (0.04 + i * 0.062), t = pick(r, ["#c2255c", "#e8590c", "#f2b705", "#1c7ed6", "#2b8a3e", "#862e9c", "#0b7285", "#e9d8b4"]); const g = c.createLinearGradient(x, 0, x + w * 0.056, 0); g.addColorStop(0, t); g.addColorStop(0.5, "#ffffff55"); g.addColorStop(1, t); c.fillStyle = t; c.fillRect(x, h * 0.08, w * 0.056, h * 0.46); c.fillStyle = g; c.globalAlpha = 0.5; c.fillRect(x, h * 0.08, w * 0.056, h * 0.46); c.globalAlpha = 1; c.fillStyle = "#e5c15a"; c.fillRect(x, h * 0.5, w * 0.056, h * 0.012); }
    for (const [x, t] of [[0.2, "#b5173f"], [0.76, "#1864ab"]]) { c.fillStyle = "#d8b18a"; c.beginPath(); c.arc(w * x, h * 0.5, h * 0.045, 0, 7); c.fill(); c.fillStyle = t; c.beginPath(); c.moveTo(w * x - h * 0.08, h * 0.56); c.lineTo(w * x + h * 0.08, h * 0.56); c.lineTo(w * x + h * 0.12, h * 0.93); c.lineTo(w * x - h * 0.12, h * 0.93); c.fill(); c.strokeStyle = "#e5c15a"; c.lineWidth = 3; c.beginPath(); c.moveTo(w * x - h * 0.07, h * 0.58); c.lineTo(w * x + h * 0.1, h * 0.9); c.stroke(); }
    person(c, w * 0.48, h * 0.86, h * 0.5, "#4a6a5a");
  },
  fruit(c, w, h, r) {
    person(c, w * 0.7, h * 0.6, h * 0.36, "#caa24a");
    const kinds = ["#e8761c", "#c92a2a", "#7cb342", "#f2c12e", "#5f3a78", "#d9480f", "#2f9e44", "#ffd43b"];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) { const X = w * (0.05 + x * 0.185), Y = h * (0.44 + y * 0.125), k = kinds[(x * 3 + y) % 8]; c.fillStyle = "#8a6238"; c.fillRect(X, Y, w * 0.17, h * 0.115); for (let i = 0; i < 16; i++) { c.fillStyle = k; c.beginPath(); c.arc(X + 6 + (i % 6) * w * 0.026 + r() * 2, Y + h * 0.024 + Math.floor(i / 6) * h * 0.032, h * 0.02, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,255,.28)"; c.beginPath(); c.arc(X + 4 + (i % 6) * w * 0.026, Y + h * 0.017 + Math.floor(i / 6) * h * 0.032, h * 0.006, 0, 7); c.fill(); } }
    for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? "#7a9a3a" : "#e7c23a"; for (let k = 0; k < 6; k++) { c.beginPath(); c.ellipse(w * (0.08 + i * 0.1) + (k % 2 ? 4 : -4), h * 0.1 + k * 7, 4, 8, k % 2 ? 0.5 : -0.5, 0, 7); c.fill(); } }
  },
  tailor(c, w, h, r) {
    for (let i = 0; i < 9; i++) { const x = w * (0.08 + i * 0.1); c.strokeStyle = "#555"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, h * 0.09); c.lineTo(x, h * 0.13); c.stroke(); c.fillStyle = pick(r, ["#e9ecef", "#4263eb", "#a61e4d", "#5c940d", "#495057", "#fab005"]); c.beginPath(); c.moveTo(x - w * 0.035, h * 0.15); c.lineTo(x, h * 0.12); c.lineTo(x + w * 0.035, h * 0.15); c.lineTo(x + w * 0.03, h * 0.44); c.lineTo(x - w * 0.03, h * 0.44); c.fill(); }
    person(c, w * 0.4, h * 0.72, h * 0.34, "#e9e4d6"); c.fillStyle = "#6b4a2e"; c.fillRect(w * 0.2, h * 0.68, w * 0.6, h * 0.05); c.fillRect(w * 0.24, h * 0.73, w * 0.03, h * 0.2); c.fillRect(w * 0.73, h * 0.73, w * 0.03, h * 0.2); c.fillStyle = "#16181b"; c.fillRect(w * 0.55, h * 0.6, w * 0.13, h * 0.03); c.fillRect(w * 0.55, h * 0.6, w * 0.03, h * 0.08); c.fillRect(w * 0.65, h * 0.6, w * 0.03, h * 0.08);
  },
};
function shelf(c, x, y, w, rows, step, thing, pitch = 0.92) { for (let k = 0; k < rows; k++) { const Y = y + (k + 1) * step; for (let q = x + 2; q < x + w - step * 0.5; q += step * pitch * 0.82) thing(q, Y, step * 0.82); c.fillStyle = "#7b5a38"; c.fillRect(x, Y, w, 3); } }
function counter(c, w, h, tone) { c.fillStyle = tone; c.fillRect(w * 0.05, h * 0.68, w * 0.9, h * 0.25); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(w * 0.05, h * 0.68, w * 0.9, h * 0.018); c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(w * 0.05, h * 0.85, w * 0.9, h * 0.08); }
/** Somebody behind the counter: head and shoulders, `y` = where they disappear behind it. */
function person(c, x, y, h, shirt) { c.fillStyle = "#7a4f36"; c.fillRect(x - h * 0.06, y - h * 0.74, h * 0.12, h * 0.16); c.beginPath(); c.ellipse(x, y - h * 0.84, h * 0.115, h * 0.145, 0, 0, 7); c.fill(); c.fillStyle = "#15100d"; c.beginPath(); c.ellipse(x, y - h * 0.9, h * 0.12, h * 0.1, 0, Math.PI, 0); c.fill(); c.fillStyle = shirt; c.beginPath(); c.moveTo(x - h * 0.27, y); c.quadraticCurveTo(x - h * 0.29, y - h * 0.58, x - h * 0.07, y - h * 0.64); c.lineTo(x + h * 0.07, y - h * 0.64); c.quadraticCurveTo(x + h * 0.29, y - h * 0.58, x + h * 0.27, y); c.fill(); }

/**
 * @param size pixels per shop
 * @returns { texture, paint(rest) }: grey at first; paint draws it, calling rest() between two shops
 */
export function shopSheet(size = 256) {
  const W = size, H = Math.round(size * 0.86), texture = canvasTexture(W * COLS, H * ROWS, (c, w, h) => { c.fillStyle = "#4a4d50"; c.fillRect(0, 0, w, h); }), c = texture.image.getContext("2d"), k = W / 256, w = 256, h = H / k, SIGN_H = 50, ih = h - SIGN_H - 4;
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  function shop(name, [en, ml, bg, fg, light, steel], i, open) {
    c.save(); c.translate((i % COLS) * W, (Math.floor(i / COLS) + (open ? 0 : ROWS / 2)) * H); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.scale(k, k); c.textAlign = "center"; c.textBaseline = "middle";
    // the sign: lit from the front while the shop is open
    c.fillStyle = bg; c.fillRect(0, 0, w, SIGN_H); const g = c.createLinearGradient(0, 0, 0, SIGN_H); g.addColorStop(0, open ? "rgba(255,255,255,.28)" : "rgba(0,0,0,.3)"); g.addColorStop(1, open ? "rgba(0,0,0,.12)" : "rgba(0,0,0,.4)"); c.fillStyle = g; c.fillRect(0, 0, w, SIGN_H);
    c.fillStyle = fg; c.globalAlpha = open ? 1 : 0.7; let f = 38; do { c.font = `800 ${f}px ${FONT}`; f -= 1; } while (c.measureText(en).width > (ml ? 124 : 210) && f > 14);
    if (ml) { c.fillText(en, 86, SIGN_H / 2 + 2); c.font = `700 25px ${FONT}`; c.fillText(ml, 196, SIGN_H / 2 + 2, 82); } else c.fillText(en, w / 2, SIGN_H / 2 + 2);
    c.globalAlpha = 1; c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(0, SIGN_H - 2, w, 6);
    c.translate(0, SIGN_H + 4);
    if (open) {
      const q = c.createLinearGradient(0, 0, 0, ih); q.addColorStop(0, light); q.addColorStop(0.7, mix(light, "#7d6a55", 0.55)); q.addColorStop(1, mix(light, "#3c3028", 0.72)); c.fillStyle = q; c.fillRect(0, 0, w, ih);
      c.fillStyle = "#ffffff"; c.fillRect(w * 0.2, ih * 0.035, w * 0.24, 4); c.fillRect(w * 0.58, ih * 0.035, w * 0.24, 4); // tube lights
      INSIDE[name](c, w, ih, r);
      const e = c.createLinearGradient(0, 0, w, 0); e.addColorStop(0, "rgba(20,12,6,.55)"); e.addColorStop(0.12, "rgba(20,12,6,0)"); e.addColorStop(0.88, "rgba(20,12,6,0)"); e.addColorStop(1, "rgba(20,12,6,.55)"); c.fillStyle = e; c.fillRect(0, 0, w, ih);
      c.fillStyle = "rgba(30,20,12,.5)"; c.fillRect(0, ih * 0.93, w, ih * 0.07);
    } else {
      c.fillStyle = steel; c.fillRect(0, 0, w, ih); for (let y = 0; y < ih; y += 7) { c.fillStyle = "rgba(0,0,0,.26)"; c.fillRect(0, y, w, 2); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(0, y + 3, w, 1.5); }
      c.fillStyle = "rgba(20,24,28,.7)"; c.fillRect(0, ih - 9, w, 9); c.fillStyle = "#c7ccd0"; c.fillRect(w * 0.47, ih - 15, w * 0.06, 10); c.fillStyle = "rgba(0,0,0,.16)"; for (let q = 0; q < 6; q++) c.fillRect(r() * w, ih * (0.5 + r() * 0.4), 20 + r() * 40, 3);
      c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, 0, w, ih); // nobody left a light on
    }
    c.fillStyle = "#1d1f22"; c.fillRect(0, 0, 4, ih); c.fillRect(w - 4, 0, 4, ih); c.restore();
  }
  return { texture, async paint(rest) { let i = 0; for (const [name, look] of Object.entries(SHOPS)) { shop(name, look, i, true); shop(name, look, i, false); i++; await rest?.(); } texture.needsUpdate = true; } };
}
function mix(a, b, k) { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join()})`; }
