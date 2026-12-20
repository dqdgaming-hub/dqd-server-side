/**
 * Hand-drawn canvas sprites for the arcade: real-looking top-down vehicles (cars, Kochi auto-rickshaws, KSRTC buses),
 * cricketers, a goalkeeper, a football. Everything is vector-drawn at any size — no image downloads.
 */

export function shade(hex, amt) {
  // lighten (amt > 0) or darken (amt < 0) a #rrggbb colour
  const n = parseInt(hex.replace("#", ""), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + amt * 255)));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

/** Top-down car, nose pointing up, centred on (x, y). */
export function drawCar(g, x, y, w, h, color, { lights = true, brake = false } = {}) {
  g.save();
  g.translate(x, y);
  // soft shadow
  g.fillStyle = "rgba(0,0,0,.35)";
  rr(g, -w / 2 + w * 0.06, -h / 2 + h * 0.06, w, h, w * 0.32); g.fill();
  // wheels
  g.fillStyle = "#111";
  for (const sy of [-0.3, 0.3]) for (const sx of [-1, 1]) { rr(g, sx * w * 0.5 - (sx > 0 ? w * 0.1 : 0), sy * h - h * 0.09, w * 0.1, h * 0.18, w * 0.03); g.fill(); }
  // body with a light streak down the middle
  const body = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  body.addColorStop(0, shade(color, -0.18)); body.addColorStop(0.5, shade(color, 0.12)); body.addColorStop(1, shade(color, -0.18));
  g.fillStyle = body;
  rr(g, -w / 2, -h / 2, w, h, w * 0.32); g.fill();
  // bonnet crease + boot line
  g.strokeStyle = shade(color, -0.25); g.lineWidth = Math.max(1, w * 0.03);
  g.beginPath(); g.moveTo(0, -h * 0.46); g.lineTo(0, -h * 0.24); g.stroke();
  // windscreen, roof, rear window
  g.fillStyle = "rgba(20,32,44,.92)";
  g.beginPath(); g.moveTo(-w * 0.36, -h * 0.16); g.lineTo(w * 0.36, -h * 0.16); g.lineTo(w * 0.3, -h * 0.02); g.lineTo(-w * 0.3, -h * 0.02); g.closePath(); g.fill();
  g.fillStyle = shade(color, -0.06); rr(g, -w * 0.3, -h * 0.02, w * 0.6, h * 0.26, w * 0.08); g.fill();
  g.fillStyle = "rgba(20,32,44,.92)";
  g.beginPath(); g.moveTo(-w * 0.3, h * 0.24); g.lineTo(w * 0.3, h * 0.24); g.lineTo(w * 0.34, h * 0.34); g.lineTo(-w * 0.34, h * 0.34); g.closePath(); g.fill();
  // glass shine
  g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.moveTo(-w * 0.3, -h * 0.15); g.lineTo(-w * 0.05, -h * 0.15); g.lineTo(-w * 0.16, -h * 0.03); g.lineTo(-w * 0.27, -h * 0.03); g.closePath(); g.fill();
  // mirrors
  g.fillStyle = shade(color, -0.2); rr(g, -w * 0.6, -h * 0.12, w * 0.12, h * 0.05, 2); g.fill(); rr(g, w * 0.48, -h * 0.12, w * 0.12, h * 0.05, 2); g.fill();
  // lights
  if (lights) {
    g.fillStyle = "#fff8d6"; rr(g, -w * 0.42, -h * 0.5, w * 0.22, h * 0.05, 3); g.fill(); rr(g, w * 0.2, -h * 0.5, w * 0.22, h * 0.05, 3); g.fill();
  }
  g.fillStyle = brake ? "#ff2a2a" : "#b3121f"; rr(g, -w * 0.42, h * 0.45, w * 0.2, h * 0.045, 3); g.fill(); rr(g, w * 0.22, h * 0.45, w * 0.2, h * 0.045, 3); g.fill();
  g.restore();
}

/** Kochi auto-rickshaw from above: black hood, yellow body, single front wheel. */
export function drawAuto(g, x, y, w, h) {
  g.save();
  g.translate(x, y);
  g.fillStyle = "rgba(0,0,0,.35)"; rr(g, -w / 2 + w * 0.08, -h / 2 + h * 0.08, w, h, w * 0.3); g.fill();
  g.fillStyle = "#111"; rr(g, -w * 0.08, -h * 0.52, w * 0.16, h * 0.14, 3); g.fill(); // front wheel
  rr(g, -w * 0.56, h * 0.18, w * 0.12, h * 0.2, 3); g.fill(); rr(g, w * 0.44, h * 0.18, w * 0.12, h * 0.2, 3); g.fill();
  g.fillStyle = "#f6c90e"; // yellow nose
  g.beginPath(); g.moveTo(-w * 0.22, -h * 0.46); g.quadraticCurveTo(0, -h * 0.56, w * 0.22, -h * 0.46); g.lineTo(w * 0.45, -h * 0.05); g.lineTo(-w * 0.45, -h * 0.05); g.closePath(); g.fill();
  g.fillStyle = "#1c1c1c"; rr(g, -w * 0.5, -h * 0.12, w, h * 0.6, w * 0.22); g.fill(); // black canvas hood
  g.strokeStyle = "#3a3a3a"; g.lineWidth = Math.max(1, w * 0.04);
  for (const k of [0.05, 0.22, 0.38]) { g.beginPath(); g.moveTo(-w * 0.46, h * k); g.lineTo(w * 0.46, h * k); g.stroke(); }
  g.fillStyle = "#2a8f4a"; rr(g, -w * 0.5, h * 0.42, w, h * 0.08, 3); g.fill(); // green trim
  g.fillStyle = "#fff4b8"; g.beginPath(); g.arc(0, -h * 0.44, w * 0.07, 0, 7); g.fill(); // headlamp
  g.restore();
}

/** KSRTC bus from above: long red body, white stripe, roof hatches. */
export function drawBus(g, x, y, w, h) {
  g.save();
  g.translate(x, y);
  g.fillStyle = "rgba(0,0,0,.35)"; rr(g, -w / 2 + w * 0.06, -h / 2 + h * 0.04, w, h, w * 0.16); g.fill();
  g.fillStyle = "#111"; for (const sy of [-0.36, 0.3, 0.4]) for (const sx of [-1, 1]) { rr(g, sx * w * 0.5 - (sx > 0 ? w * 0.08 : 0), sy * h - h * 0.04, w * 0.08, h * 0.08, 2); g.fill(); }
  g.fillStyle = "#c81d25"; rr(g, -w / 2, -h / 2, w, h, w * 0.16); g.fill();
  g.fillStyle = "#f4f1e8"; rr(g, -w * 0.5, -h * 0.5, w, h * 0.07, w * 0.14); g.fill(); // windscreen frame
  g.fillStyle = "rgba(20,32,44,.9)"; rr(g, -w * 0.42, -h * 0.47, w * 0.84, h * 0.05, 3); g.fill();
  g.fillStyle = "#f2c14e"; g.fillRect(-w * 0.06, -h * 0.4, w * 0.12, h * 0.82); // yellow roof stripe
  g.fillStyle = "rgba(255,255,255,.22)";
  for (const k of [-0.25, 0.05, 0.3]) { rr(g, -w * 0.3, h * k, w * 0.6, h * 0.08, 4); g.fill(); }
  g.restore();
}

/** Palm tree from above (roadside). */
export function drawPalm(g, x, y, r, t = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(Math.sin(t * 0.8 + x) * 0.05);
  for (let i = 0; i < 7; i++) {
    g.rotate((Math.PI * 2) / 7);
    const grd = g.createLinearGradient(0, 0, r, 0); grd.addColorStop(0, "#1f5e28"); grd.addColorStop(1, "#3f9a3f");
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.5, -r * 0.28, r, 0); g.quadraticCurveTo(r * 0.5, r * 0.12, 0, 0); g.fill();
  }
  g.fillStyle = "#6e4426"; g.beginPath(); g.arc(0, 0, r * 0.14, 0, 7); g.fill();
  g.restore();
}

/** Cricketer seen from behind (batting end). batAngle: bat rotation around the hands, in radians (0 = straight down, -2.3 = back-lift). */
export function drawBatsman(g, x, y, s, batAngle = -2.3, jersey = "#1f6feb") {
  g.save();
  g.translate(x, y);
  const skin = "#c98d63";
  // shadow
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(0, 0, s * 0.55, s * 0.12, 0, 0, 7); g.fill();
  // legs with pads
  for (const sx of [-1, 1]) {
    g.fillStyle = "#f4f4f2"; rr(g, sx * s * 0.16 - s * 0.11, -s * 0.78, s * 0.22, s * 0.74, s * 0.08); g.fill();
    g.strokeStyle = "#d9d9d4"; g.lineWidth = s * 0.02;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(sx * s * 0.16 - s * 0.06 + k * s * 0.04, -s * 0.74); g.lineTo(sx * s * 0.16 - s * 0.06 + k * s * 0.04, -s * 0.1); g.stroke(); }
    g.fillStyle = "#fafafa"; rr(g, sx * s * 0.16 - s * 0.12, -s * 0.08, s * 0.24, s * 0.1, s * 0.05); g.fill(); // shoes
  }
  // body (jersey) and number
  g.fillStyle = jersey; rr(g, -s * 0.3, -s * 1.42, s * 0.6, s * 0.7, s * 0.16); g.fill();
  g.fillStyle = shade(jersey.length === 7 ? jersey : "#1f6feb", -0.2); g.fillRect(-s * 0.3, -s * 0.8, s * 0.6, s * 0.06);
  g.fillStyle = "#fff"; g.font = `800 ${s * 0.3}px 'Barlow Condensed', sans-serif`; g.textAlign = "center"; g.fillText("7", 0, -s * 0.98);
  g.font = `700 ${s * 0.1}px 'Barlow Condensed', sans-serif`; g.fillText("DQD", 0, -s * 1.28); g.textAlign = "left";
  // helmet (navy, grille visible on the side)
  g.fillStyle = skin; g.fillRect(-s * 0.08, -s * 1.5, s * 0.16, s * 0.1);
  g.fillStyle = "#14213d"; g.beginPath(); g.ellipse(0, -s * 1.66, s * 0.2, s * 0.2, 0, 0, 7); g.fill();
  g.fillStyle = "#0f1a30"; g.beginPath(); g.ellipse(0, -s * 1.53, s * 0.23, s * 0.06, 0, 0, 7); g.fill();
  g.strokeStyle = "#9aa4b2"; g.lineWidth = s * 0.02; g.beginPath(); g.moveTo(s * 0.17, -s * 1.62); g.lineTo(s * 0.25, -s * 1.5); g.moveTo(s * 0.19, -s * 1.56); g.lineTo(s * 0.26, -s * 1.46); g.stroke();
  // arms + bat: back-lift → follow-through
  const a = batAngle;
  const hx = s * 0.22, hy = -s * 1.12;
  g.strokeStyle = jersey; g.lineWidth = s * 0.12; g.lineCap = "round";
  g.beginPath(); g.moveTo(-s * 0.22, -s * 1.3); g.lineTo(hx, hy); g.moveTo(s * 0.24, -s * 1.3); g.lineTo(hx, hy); g.stroke();
  g.fillStyle = "#f2f2f2"; g.beginPath(); g.arc(hx, hy, s * 0.08, 0, 7); g.fill(); // gloves
  g.save(); g.translate(hx, hy); g.rotate(a);
  g.fillStyle = "#222"; rr(g, -s * 0.03, -s * 0.05, s * 0.06, s * 0.28, s * 0.02); g.fill(); // grip
  const wood = g.createLinearGradient(-s * 0.07, 0, s * 0.07, 0); wood.addColorStop(0, "#d9b46a"); wood.addColorStop(1, "#f3dca0");
  g.fillStyle = wood; rr(g, -s * 0.07, s * 0.2, s * 0.14, s * 0.62, s * 0.05); g.fill();
  g.restore();
  g.lineCap = "butt";
  g.restore();
}

/** Small bowler figure (front view) — run-up bob and arm whirl. */
export function drawBowler(g, x, y, s, t, armAngle) {
  g.save();
  g.translate(x, y + Math.abs(Math.sin(t * 9)) * -s * 0.08);
  g.fillStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.ellipse(0, s * 0.02, s * 0.35, s * 0.08, 0, 0, 7); g.fill();
  g.fillStyle = "#f4f4f2"; rr(g, -s * 0.18, -s * 0.7, s * 0.14, s * 0.7, s * 0.05); g.fill(); rr(g, s * 0.04, -s * 0.7, s * 0.14, s * 0.7, s * 0.05); g.fill();
  g.fillStyle = "#e85d04"; rr(g, -s * 0.24, -s * 1.3, s * 0.48, s * 0.64, s * 0.12); g.fill();
  g.fillStyle = "#c98d63"; g.beginPath(); g.arc(0, -s * 1.46, s * 0.16, 0, 7); g.fill();
  g.fillStyle = "#1b1b1b"; g.beginPath(); g.arc(0, -s * 1.52, s * 0.15, Math.PI, 0); g.fill();
  g.strokeStyle = "#e85d04"; g.lineWidth = s * 0.1; g.lineCap = "round";
  g.beginPath(); g.moveTo(s * 0.2, -s * 1.2); g.lineTo(s * 0.2 + Math.cos(armAngle) * s * 0.5, -s * 1.2 + Math.sin(armAngle) * s * 0.5); g.stroke();
  g.beginPath(); g.moveTo(-s * 0.2, -s * 1.2); g.lineTo(-s * 0.42, -s * 0.85); g.stroke();
  g.lineCap = "butt";
  g.restore();
}

/** Stadium crowd band: rows of little heads in team colours. amp > 1 makes them jump (after a big hit). */
export function drawCrowd(g, x, y, w, h, t, seed = 1, amp = 1) {
  const cols = ["#e63946", "#f1faee", "#a8dadc", "#457b9d", "#ffd60a", "#2a9d8f", "#f4a261"];
  const step = Math.max(6, h / 5);
  let k = seed;
  for (let yy = y; yy < y + h; yy += step) {
    for (let xx = x + ((yy / step) % 2) * step * 0.5; xx < x + w; xx += step) {
      k = (k * 9301 + 49297) % 233280;
      const bob = Math.sin(t * (6 + amp * 2) + xx * 0.05 + yy) * step * 0.12 * amp;
      g.fillStyle = cols[k % cols.length];
      g.beginPath(); g.arc(xx, yy + bob, step * 0.32, 0, 7); g.fill();
    }
  }
}
