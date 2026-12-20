/** Small helpers shared by the arcade games. */
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function cssColors() {
  const s = getComputedStyle(document.documentElement);
  const v = (k) => s.getPropertyValue(k).trim();
  return { bg: v("--bg"), surface: v("--surface"), text: v("--text"), muted: v("--muted"), ice: v("--ice"), mint: v("--mint"), lime: v("--lime"), danger: v("--danger") };
}

export function glow(g, color, blur) { g.shadowColor = color; g.shadowBlur = blur; }

export function makeParticles() {
  const ps = [];
  return {
    burst(x, y, color, n = 18, sp = 4, grav = 0.06) {
      for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), s = rnd(1, sp); ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color, r: rnd(1.5, 3.5), grav }); }
    },
    confetti(x, y, w, n = 40) {
      const cols = ["#ffd60a", "#29AAE4", "#ff5d8f", "#7cf5c8", "#ffffff"];
      for (let i = 0; i < n; i++) ps.push({ x: x + rnd(-w / 2, w / 2), y, vx: rnd(-1.5, 1.5), vy: rnd(-5, -1), life: 1.4, color: cols[i % cols.length], r: rnd(2, 4), grav: 0.12, sq: true });
    },
    step(dt) {
      for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.vy += p.grav; p.life -= dt * 1.2; if (p.life <= 0) ps.splice(i, 1); }
    },
    draw(g, dpr) {
      for (const p of ps) {
        g.globalAlpha = Math.max(0, Math.min(1, p.life)); g.fillStyle = p.color;
        if (p.sq) g.fillRect(p.x, p.y, p.r * dpr * 1.4, p.r * dpr * 0.8);
        else { g.beginPath(); g.arc(p.x, p.y, p.r * dpr, 0, 7); g.fill(); }
      }
      g.globalAlpha = 1;
    },
  };
}

/** Big centred call-out ("SIX!", "GOAL!") that pops and fades. */
export function makeCallout() {
  let text = "", color = "#fff", t = 0;
  return {
    show(s, c = "#fff") { text = s; color = c; t = 1.2; },
    step(dt) { t = Math.max(0, t - dt); },
    draw(g, W, H, dpr) {
      if (t <= 0) return;
      const k = Math.min(1, (1.2 - t) * 6);
      const scale = 0.6 + k * 0.4 + (t < 0.3 ? (0.3 - t) * 0.6 : 0);
      g.save();
      g.globalAlpha = Math.min(1, t * 2.5);
      g.translate(W / 2, H * 0.42);
      g.font = `900 ${64 * dpr}px 'Barlow Condensed', 'Orbitron', sans-serif`;
      const fit = Math.min(1, (W * 0.88) / (g.measureText(text).width * 1.18 || 1)); // long call-outs shrink to fit a phone screen
      g.scale(scale * fit, scale * fit);
      g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 8 * dpr; g.strokeStyle = "rgba(0,0,0,.55)"; g.strokeText(text, 0, 0);
      g.fillStyle = color; g.fillText(text, 0, 0);
      g.restore();
      g.globalAlpha = 1; g.textAlign = "left"; g.textBaseline = "alphabetic";
    },
  };
}

/** Small rounded caption on the canvas (first-seconds instructions). */
export function hint(g, W, y, dpr, text) {
  g.save();
  g.font = `600 ${13 * dpr}px 'Inter', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  // wrap onto as many lines as a phone screen needs
  const maxW = Math.min(W - 32 * dpr, 560 * dpr) - 28 * dpr;
  const lines = [];
  for (const word of text.split(" ")) {
    const cur = lines[lines.length - 1];
    if (cur !== undefined && g.measureText(`${cur} ${word}`).width <= maxW) lines[lines.length - 1] = `${cur} ${word}`;
    else lines.push(word);
  }
  const lh = 18 * dpr, w = Math.max(...lines.map((l) => g.measureText(l).width)) + 28 * dpr, h = lines.length * lh + 12 * dpr;
  g.fillStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.roundRect(W / 2 - w / 2, y - h / 2, w, h, 15 * dpr); g.fill();
  g.fillStyle = "#fff";
  lines.forEach((l, i) => g.fillText(l, W / 2, y - h / 2 + 6 * dpr + lh * (i + 0.5)));
  g.restore();
}
