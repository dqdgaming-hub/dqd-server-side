/**
 * The things that fall, hang and glow in the festival effects, painted once into a texture with the 2D canvas.
 *
 * Each painter gets a context already centred on its cell and scaled so the cell runs from -1 to 1 across its width
 * (and -h/w to h/w down). They work the way the real thing is lit: a base colour, veins or ribs, shade where it turns
 * away from the light, a rim where the light catches it. Runs in the effects worker and, for the small emblem on the
 * greeting card, on the page. Colours here are artwork, like the rest of the seasonal layer.
 */
export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const makeCanvas = (w, h) => (typeof OffscreenCanvas !== "undefined"
  ? new OffscreenCanvas(w, h)
  : Object.assign(document.createElement("canvas"), { width: w, height: h }));

const stops = (gr, list) => { list.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
const lin = (g, x0, y0, x1, y1, list) => stops(g.createLinearGradient(x0, y0, x1, y1), list);
const rad = (g, x, y, r, list, fx = x, fy = y) => stops(g.createRadialGradient(fx, fy, 0, x, y, r), list);
const ell = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); };

/** Fine speckle on whatever is already painted, so flat areas don't look computer-smooth. */
function grain(g, r, n, a, h = 1) {
  g.save();
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a * r()})` : `rgba(0,0,0,${a * r()})`;
    const s = 0.012 + r() * 0.03;
    g.fillRect(r() * 2 - 1, (r() * 2 - 1) * h, s, s);
  }
  g.restore();
}

/* ───────── petals and leaves: base at the bottom (0, 1), tip at the top ───────── */
const SHAPE = {
  rose: "M0 1C-.42 .82 -1 .2 -.86 -.42C-.74 -.94 -.26 -1 0 -.82C.26 -1 .74 -.94 .86 -.42C1 .2 .42 .82 0 1Z",
  sakura: "M0 1C-.3 .78 -.74 .2 -.64 -.35C-.56 -.78 -.26 -.98 -.11 -1L0 -.74L.11 -1C.26 -.98 .56 -.78 .64 -.35C.74 .2 .3 .78 0 1Z",
  marigold: "M0 1C-.2 .7 -.56 0 -.6 -.5C-.62 -.86 -.42 -1 -.28 -.86C-.2 -1.02 -.02 -1.02 .04 -.88C.16 -1.04 .36 -1 .42 -.84C.6 -.86 .64 -.66 .58 -.44C.5 .1 .2 .7 0 1Z",
  round: "M0 1C-.12 .82 -.74 .42 -.76 -.2C-.76 -.76 -.36 -1 0 -1C.36 -1 .76 -.76 .76 -.2C.74 .42 .12 .82 0 1Z",
  slim: "M0 1C-.16 .5 -.34 -.1 -.3 -.6C-.26 -.92 -.1 -1 0 -1C.1 -1 .26 -.92 .3 -.6C.34 -.1 .16 .5 0 1Z",
  leaf: "M0 1C-.3 .6 -.55 .1 -.42 -.4C-.34 -.7 -.14 -.9 0 -1C.14 -.9 .34 -.7 .42 -.4C.55 .1 .3 .6 0 1Z",
};

/** ramp: [base, middle, tip, vein, rim] */
const petal = (shape, ramp, { veins = 11, fan = 1.5, vein = 0.16, fold = 0.22 } = {}) => (g, r) => {
  const p = new Path2D(SHAPE[shape]);
  g.save();
  g.clip(p);
  g.fillStyle = lin(g, 0, 1, 0, -1, [[0, ramp[0]], [0.24, ramp[1]], [0.72, ramp[1]], [1, ramp[2]]]);
  g.fillRect(-1, -1, 2, 2);
  // the petal is a shallow cup: shade down the middle, light where the sides turn up
  g.fillStyle = lin(g, -0.8, 0, 0.8, 0, [[0, "rgba(255,255,255,.2)"], [0.3, "rgba(255,255,255,0)"], [0.5, `rgba(0,0,0,${fold})`], [0.7, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,.13)"]]);
  g.fillRect(-1, -1, 2, 2);
  g.lineCap = "round";
  for (let i = 0; i < veins; i++) {
    const k = (i / (veins - 1) - 0.5) * 2;
    g.strokeStyle = ramp[3];
    g.globalAlpha = vein * (0.6 + r() * 0.7);
    g.lineWidth = 0.014 + (1 - Math.abs(k)) * 0.014;
    g.beginPath();
    g.moveTo(k * 0.06, 0.96);
    g.bezierCurveTo(k * 0.35 * fan * 0.5, 0.45, k * fan * 0.62, 0, k * fan * 0.6 + (r() - 0.5) * 0.08, -0.96 + Math.abs(k) * 0.34);
    g.stroke();
  }
  g.globalAlpha = 1;
  // uneven tone, then light falling across the tip
  for (let i = 0; i < 9; i++) {
    const x = r() * 1.6 - 0.8, y = r() * 1.7 - 0.9, s = 0.2 + r() * 0.4;
    g.fillStyle = rad(g, x, y, s, [[0, r() > 0.5 ? "rgba(255,255,255,.1)" : "rgba(60,0,0,.08)"], [1, "rgba(0,0,0,0)"]]);
    g.fillRect(-1, -1, 2, 2);
  }
  g.fillStyle = rad(g, -0.25, -0.62, 0.9, [[0, "rgba(255,255,255,.26)"], [1, "rgba(255,255,255,0)"]]);
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  g.lineWidth = 0.03;
  g.strokeStyle = ramp[4];
  g.stroke(p);
  grain(g, r, 160, 0.09);
};

/** Maple leaf: five toothed lobes, veins, blotches where the green has gone. */
const maple = (tones) => (g, r) => {
  const lobes = [[-90, 1], [-38, 0.88], [-142, 0.88], [14, 0.62], [-194, 0.62]];
  const pts = [];
  const order = [3, 1, 0, 2, 4];
  const at = (deg, len) => [Math.cos((deg * Math.PI) / 180) * len, 0.18 + Math.sin((deg * Math.PI) / 180) * len];
  pts.push([0.05, 0.42]);
  order.forEach((li, i) => {
    const [a, l] = lobes[li];
    [[9, 0.5], [16, 0.66], [7, 0.72], [10, 0.86], [0, 1], [-10, 0.86], [-7, 0.72], [-16, 0.66], [-9, 0.5]].forEach(([d, k]) => pts.push(at(a + d * (l < 0.8 ? 1.15 : 1), l * k * (0.97 + r() * 0.06))));
    if (i < 4) { const b = lobes[order[i + 1]][0]; pts.push(at((a + b) / 2, 0.3)); }
  });
  pts.push([-0.05, 0.42]);
  const p = new Path2D(`M${pts.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L")}Z`);
  g.save();
  g.clip(p);
  g.fillStyle = rad(g, 0, 0.15, 1.15, [[0, tones[0]], [0.5, tones[1]], [1, tones[2]]]);
  g.fillRect(-1, -1, 2, 2);
  for (let i = 0; i < 26; i++) {
    const x = r() * 2 - 1, y = r() * 2 - 1, s = 0.08 + r() * 0.26;
    g.fillStyle = rad(g, x, y, s, [[0, r() > 0.45 ? `${tones[3]}66` : "rgba(70,20,0,.28)"], [1, "rgba(0,0,0,0)"]]);
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  g.lineCap = "round";
  lobes.forEach(([a, l]) => {
    const [x, y] = at(a, l * 0.94);
    g.strokeStyle = "rgba(255,226,170,.55)"; g.lineWidth = 0.024;
    g.beginPath(); g.moveTo(0, 0.3); g.quadraticCurveTo(x * 0.5 + 0.02, 0.2 + (y - 0.2) * 0.5, x, y); g.stroke();
    g.strokeStyle = "rgba(255,226,170,.3)"; g.lineWidth = 0.012;
    for (let k = 0.3; k < 0.9; k += 0.16) for (const s of [-28, 28]) {
      const [x0, y0] = at(a, l * k), [x1, y1] = at(a + s * 0.6, l * (k + 0.2));
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
  });
  g.restore();
  g.strokeStyle = "rgba(70,20,0,.45)"; g.lineWidth = 0.018; g.stroke(p);
  g.strokeStyle = tones[2]; g.lineWidth = 0.045; g.lineCap = "round";
  g.beginPath(); g.moveTo(0, 0.36); g.quadraticCurveTo(0.03, 0.7, 0.1, 0.96); g.stroke();
  grain(g, r, 260, 0.12);
};

/** A marigold head seen from the front: ring on ring of ruffled petals, each ring shading the one below. */
const marigold = (deep, mid, light) => (g, r) => {
  const rings = [0.98, 0.86, 0.74, 0.61, 0.48, 0.34, 0.2];
  rings.forEach((R, ri) => {
    g.fillStyle = rad(g, 0, 0, R, [[0, "rgba(60,14,0,.0)"], [0.72, "rgba(70,16,0,.36)"], [1, "rgba(60,14,0,0)"]]);
    ell(g, 0, 0, R, R); g.fill();
    const n = Math.round(9 + R * 13), off = r() * TAU;
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate(off + (i / n) * TAU + (r() - 0.5) * 0.16);
      const L = 0.34 * (0.62 + R * 0.5), W = (TAU * R) / n * 0.72;
      g.translate(0, -R + L * 0.5);
      const up = 0.5 + r() * 0.5;
      g.fillStyle = lin(g, 0, L * 0.6, 0, -L * 0.5, [[0, deep], [0.45, mid], [1, up > 0.72 ? light : mid]]);
      g.beginPath();
      g.moveTo(0, L * 0.6);
      g.bezierCurveTo(-W * 0.9, L * 0.2, -W * 0.85, -L * 0.4, -W * 0.42, -L * 0.46);
      g.quadraticCurveTo(-W * 0.2, -L * 0.62, 0, -L * 0.42);
      g.quadraticCurveTo(W * 0.25, -L * 0.64, W * 0.46, -L * 0.42);
      g.bezierCurveTo(W * 0.9, -L * 0.36, W * 0.85, L * 0.2, 0, L * 0.6);
      g.fill();
      g.strokeStyle = "rgba(120,40,0,.28)"; g.lineWidth = 0.012; g.stroke();
      g.strokeStyle = "rgba(255,240,190,.3)"; g.lineWidth = 0.014;
      g.beginPath(); g.moveTo(0, L * 0.2); g.lineTo(W * 0.1, -L * 0.36); g.stroke();
      g.restore();
    }
    if (ri > 3) { g.fillStyle = "rgba(110,36,0,.14)"; ell(g, 0.03, 0.05, R * 0.8, R * 0.8); g.fill(); }
  });
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = rad(g, -0.35, -0.42, 1.5, [[0, "rgba(255,250,220,.3)"], [0.45, "rgba(255,255,255,0)"], [1, "rgba(50,8,0,.5)"]]);
  g.fillRect(-1, -1, 2, 2);
  g.globalCompositeOperation = "source-over";
};

/** Jasmine: five narrow white petals over a green cup. */
function jasmine(g, r) {
  for (let i = 0; i < 6; i++) {
    g.save(); g.rotate((i / 6) * TAU + (r() - 0.5) * 0.2); g.translate(0, -0.5); g.scale(0.62, 0.52);
    petal("slim", ["#cfe3b4", "#fbfcf4", "#ffffff", "#a9b98c", "rgba(150,170,130,.6)"], { veins: 5, fan: 0.7, vein: 0.2, fold: 0.12 })(g, r);
    g.restore();
  }
  g.fillStyle = rad(g, 0, 0, 0.17, [[0, "#f2d44a"], [1, "#b9a02c"]]); ell(g, 0, 0, 0.13, 0.13); g.fill();
}

/** Konna (golden shower): five round yellow petals, three long curved stamens. */
function konna(g, r) {
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i / 5) * TAU + (r() - 0.5) * 0.22); g.translate(0, -0.5); g.scale(0.5, 0.5);
    petal("round", ["#d79a00", "#ffd21f", "#ffe968", "#b67400", "rgba(190,120,0,.55)"], { veins: 9, fan: 1.2, vein: 0.24, fold: 0.16 })(g, r);
    g.restore();
  }
  g.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const long = i < 3, a = 0.9 + i * 0.32 + r() * 0.2, L = long ? 0.62 : 0.26;
    const x = Math.cos(a) * L, y = Math.sin(a) * L;
    g.strokeStyle = "#c9a516"; g.lineWidth = 0.035;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(x * 0.4 + 0.14, y * 0.9, x, y); g.stroke();
    g.fillStyle = "#7a4b12"; ell(g, x, y, 0.05, 0.034, a); g.fill();
  }
  g.fillStyle = "#93a63a"; ell(g, 0, 0, 0.08, 0.08); g.fill();
}

function konnaBud(g, r) {
  g.fillStyle = rad(g, -0.2, -0.2, 1, [[0, "#fff0a0"], [0.5, "#f5c81a"], [1, "#a8a42e"]]);
  ell(g, 0, 0, 0.7, 0.92); g.fill();
  g.strokeStyle = "rgba(130,120,20,.5)"; g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(-0.1, -0.88); g.quadraticCurveTo(-0.4, 0, 0, 0.9); g.stroke();
  grain(g, r, 60, 0.1);
}

function mangoLeaf(g, r) {
  g.save(); g.scale(0.62, 1);
  petal("leaf", ["#24501f", "#2f7a35", "#5aa24a", "#b9d88a", "rgba(18,50,18,.7)"], { veins: 3, fan: 0.1, vein: 0.5, fold: 0.3 })(g, r);
  g.restore();
  g.strokeStyle = "rgba(200,226,150,.32)"; g.lineWidth = 0.014;
  for (let y = -0.7; y < 0.75; y += 0.13) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, y + 0.1); g.lineTo(s * 0.24 * (1 - Math.abs(y) * 0.7), y - 0.06); g.stroke(); }
}

/* ───────── Christmas ───────── */
function pine(g, r) {
  g.lineCap = "round";
  g.strokeStyle = "#4a3420"; g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(0, 1); g.quadraticCurveTo(0.04, 0, 0, -0.72); g.stroke();
  const tones = ["#0b2f1c", "#124527", "#1d5f35", "#2f7d47", "#4c9a5c", "#79b77a"];
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < 74; i++) {
      const t = i / 74, y = 0.94 - t * 1.62, side = i % 2 ? 1 : -1;
      const spread = (0.95 - t * 0.45) * (0.75 + r() * 0.35), len = (0.62 - t * 0.2) * (0.72 + r() * 0.38);
      const x1 = side * Math.sin(spread) * len, y1 = y - Math.cos(spread) * len;
      g.strokeStyle = tones[Math.min(5, pass * 2 + (r() > 0.6 ? 1 : 0))];
      g.lineWidth = 0.036 - pass * 0.008;
      g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(x1 * 0.55, y - (y - y1) * 0.35, x1, y1); g.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 1.3 + (r() - 0.5) * 0.1, len = 0.3 * (0.8 + r() * 0.3);
      g.strokeStyle = tones[Math.min(5, pass * 2 + 1)]; g.lineWidth = 0.032 - pass * 0.007;
      g.beginPath(); g.moveTo(0, -0.6); g.lineTo(Math.sin(a) * len, -0.66 - Math.cos(a) * len); g.stroke();
    }
  }
}

const bauble = (dark, base, light) => (g) => {
  // cap and ring
  g.strokeStyle = "#caa24a"; g.lineWidth = 0.05; ell(g, 0, -0.98, 0.09, 0.1); g.stroke();
  g.fillStyle = lin(g, -0.17, 0, 0.17, 0, [[0, "#6f4f14"], [0.35, "#ffe9ae"], [0.6, "#c69a3c"], [1, "#5e4210"]]);
  g.fillRect(-0.16, -0.92, 0.32, 0.2);
  g.save(); g.translate(0, 0.08);
  g.fillStyle = rad(g, 0, 0, 0.84, [[0, light], [0.34, base], [0.78, dark], [1, dark]], -0.26, -0.3);
  ell(g, 0, 0, 0.82, 0.82); g.fill();
  g.save(); ell(g, 0, 0, 0.82, 0.82); g.clip();
  // the room mirrored in the glass: a dim band, floor bounce, a window
  g.fillStyle = lin(g, 0, 0.1, 0, 0.85, [[0, "rgba(255,255,255,0)"], [0.6, "rgba(255,214,150,.22)"], [1, "rgba(255,230,190,.5)"]]);
  ell(g, 0.12, 0.5, 0.62, 0.3, -0.25); g.fill();
  g.fillStyle = "rgba(255,255,255,.85)";
  g.beginPath(); g.moveTo(-0.52, -0.32); g.quadraticCurveTo(-0.42, -0.58, -0.18, -0.62); g.lineTo(-0.14, -0.38); g.quadraticCurveTo(-0.3, -0.34, -0.36, -0.16); g.closePath(); g.fill();
  g.strokeStyle = base; g.lineWidth = 0.03; g.beginPath(); g.moveTo(-0.45, -0.3); g.lineTo(-0.16, -0.5); g.moveTo(-0.34, -0.56); g.lineTo(-0.28, -0.26); g.stroke();
  g.fillStyle = rad(g, 0, 0, 0.84, [[0, "rgba(0,0,0,0)"], [0.8, "rgba(0,0,0,0)"], [1, "rgba(255,255,255,.35)"]]);
  g.fillRect(-1, -1, 2, 2);
  g.restore(); g.restore();
};

/** Small filament bulb, tip down, lit. */
function bulb(g) {
  g.fillStyle = lin(g, -0.3, 0, 0.3, 0, [[0, "#0f1a14"], [0.4, "#3b5a48"], [1, "#0b130f"]]);
  g.fillRect(-0.3, -1.5, 0.6, 0.62);
  g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(-0.3, -1.22, 0.6, 0.05); g.fillRect(-0.3, -1.04, 0.6, 0.05);
  const p = new Path2D("M-.3 -.9C-.62 -.5 -.66 .1 -.5 .6C-.36 1.06 -.12 1.36 0 1.46C.12 1.36 .36 1.06 .5 .6C.66 .1 .62 -.5 .3 -.9Z");
  g.fillStyle = rad(g, 0, 0.1, 1.5, [[0, "#ffffff"], [0.24, "#fff6d8"], [0.55, "#ffd58a"], [0.85, "#f0a03c"], [1, "#b8651a"]]);
  g.fill(p);
  g.strokeStyle = "rgba(255,250,230,.8)"; g.lineWidth = 0.05; g.stroke(p);
  g.fillStyle = "rgba(255,255,255,.75)"; ell(g, -0.24, 0, 0.07, 0.4, 0.12); g.fill();
}

/* ───────── snow and light ───────── */
const flake = (g, r) => {
  // Falling snow is mostly clumps of broken crystals, not perfect stars.
  const n = 9 + Math.floor(r() * 7);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.44, s = 0.2 + r() * 0.3;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    g.fillStyle = rad(g, x, y, s, [[0, "rgba(255,255,255,.9)"], [0.45, "rgba(250,253,255,.55)"], [1, "rgba(235,244,255,0)"]]);
    g.fillRect(-1, -1, 2, 2);
  }
  g.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU, L = 0.4 + r() * 0.36;
    g.strokeStyle = `rgba(255,255,255,${0.2 + r() * 0.3})`; g.lineWidth = 0.05;
    g.beginPath(); g.moveTo(Math.cos(a) * 0.15, Math.sin(a) * 0.15); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke();
  }
};
const bokeh = (g) => {
  g.fillStyle = rad(g, 0, 0, 0.96, [[0, "rgba(255,255,255,.42)"], [0.7, "rgba(255,255,255,.5)"], [0.88, "rgba(255,255,255,.72)"], [0.95, "rgba(255,255,255,.35)"], [1, "rgba(255,255,255,0)"]]);
  g.fillRect(-1, -1, 2, 2);
};
const glow = (g) => {
  const list = [];
  for (let i = 0; i <= 10; i++) { const x = i / 10; list.push([x, `rgba(255,255,255,${(Math.exp(-5.2 * x * x) - Math.exp(-5.2)) / (1 - Math.exp(-5.2))})`]); }
  g.fillStyle = rad(g, 0, 0, 1, list);
  g.fillRect(-1, -1, 2, 2);
};
const twinkle = (g) => {
  g.fillStyle = rad(g, 0, 0, 0.4, [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,.75)"], [1, "rgba(255,255,255,0)"]]);
  g.fillRect(-1, -1, 2, 2);
  for (const [a, L, w] of [[0.06, 0.98, 0.035], [0.06 + Math.PI / 2, 0.98, 0.035], [0.06 + Math.PI / 4, 0.5, 0.022], [0.06 - Math.PI / 4, 0.5, 0.022]]) {
    g.save(); g.rotate(a);
    g.fillStyle = lin(g, -L, 0, L, 0, [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,.85)"], [1, "rgba(255,255,255,0)"]]);
    g.beginPath(); g.moveTo(-L, 0); g.lineTo(0, -w); g.lineTo(L, 0); g.lineTo(0, w); g.fill();
    g.restore();
  }
};
const bar = (g) => { g.fillStyle = lin(g, 0, -1, 0, 1, [[0, "rgba(255,255,255,0)"], [0.3, "rgba(255,255,255,1)"], [0.7, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]]); g.fillRect(-1, -1, 2, 2); };
const paper = (g) => { g.fillStyle = "#fff"; g.fillRect(-0.9, -0.9, 1.8, 1.8); };
const puff = (g, r) => {
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.5, s = 0.2 + r() * 0.3, x = Math.cos(a) * d, y = Math.sin(a) * d;
    g.fillStyle = rad(g, x, y, s, [[0, `rgba(255,255,255,${0.1 + r() * 0.12})`], [1, "rgba(255,255,255,0)"]]);
    g.fillRect(-1, -1, 2, 2);
  }
};

/* ───────── lanterns, lamps ───────── */
const BRASS = [[0, "#2c1a05"], [0.14, "#8d6420"], [0.3, "#f6dc93"], [0.42, "#c0903a"], [0.62, "#76501a"], [0.8, "#e0b75f"], [1, "#2e1c06"]];

/** Pierced brass lantern (fanous) with a candle burning inside. Cell is twice as tall as wide. */
const fanous = (glass) => (g, r) => {
  const metal = (w) => lin(g, -w, 0, w, 0, BRASS);
  g.strokeStyle = metal(0.2); g.lineWidth = 0.07; ell(g, 0, -1.84, 0.12, 0.12); g.stroke();
  g.fillStyle = metal(0.5);
  g.fill(new Path2D("M-.54 -1.08C-.52 -1.46 -.14 -1.5 -.08 -1.74L.08 -1.74C.14 -1.5 .52 -1.46 .54 -1.08Z"));
  g.strokeStyle = "rgba(40,20,0,.45)"; g.lineWidth = 0.022;
  for (const x of [-0.3, -0.1, 0.1, 0.3]) { g.beginPath(); g.moveTo(x, -1.1); g.quadraticCurveTo(x * 0.9, -1.4, x * 0.2, -1.66); g.stroke(); }
  // light escaping through holes in the dome
  g.fillStyle = "#ffdf8e";
  for (let i = -3; i <= 3; i++) { ell(g, i * 0.13, -1.19 - (3 - Math.abs(i)) * 0.012, 0.022, 0.03); g.fill(); }
  const body = new Path2D("M-.6 -1L.6 -1L.84 -.12L.6 .98L-.6 .98L-.84 -.12Z");
  g.save(); g.clip(body);
  g.fillStyle = rad(g, 0, 0.12, 1.15, [[0, "#fffbe6"], [0.16, "#ffeaa8"], [0.42, "#ffb648"], [0.75, "#c9581a"], [1, "#5e1e08"]]);
  g.fillRect(-1, -1.1, 2, 2.2);
  // side panes: coloured glass turned away from us
  for (const s of [-1, 1]) {
    const pane = new Path2D(`M${s * 0.34} -1L${s * 0.6} -1L${s * 0.84} -.12L${s * 0.6} .98L${s * 0.34} .98L${s * 0.46} -.12Z`);
    g.fillStyle = lin(g, s * 0.34, 0, s * 0.84, 0, [[0, `${glass}cc`], [1, `${glass}ff`]]); g.fill(pane);
    g.fillStyle = rad(g, s * 0.44, 0.1, 0.5, [[0, "rgba(255,240,190,.55)"], [1, "rgba(255,240,190,0)"]]); g.fill(pane);
  }
  // pierced star screen in front of the candle
  g.strokeStyle = "rgba(66,34,4,.86)"; g.lineWidth = 0.032;
  for (const cy of [-0.62, -0.1, 0.42]) {
    for (let k = 0; k < 2; k++) { g.save(); g.translate(0, cy); g.rotate((k * Math.PI) / 4); g.strokeRect(-0.17, -0.17, 0.34, 0.34); g.restore(); }
    ell(g, 0, cy, 0.075, 0.075); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.24, cy); g.lineTo(s * 0.42, cy); g.stroke(); }
  }
  g.beginPath(); g.moveTo(-0.42, 0.78); g.lineTo(0.42, 0.78); g.moveTo(-0.38, -0.9); g.lineTo(0.38, -0.9); g.stroke();
  for (const s of [-1, 1]) for (let y = -0.8; y < 0.9; y += 0.22) { g.beginPath(); g.moveTo(s * 0.38, y); g.lineTo(s * 0.8, y + 0.11); g.moveTo(s * 0.38, y + 0.22); g.lineTo(s * 0.8, y + 0.11); g.stroke(); }
  g.restore();
  g.strokeStyle = metal(0.84); g.lineWidth = 0.075; g.lineJoin = "round"; g.stroke(body);
  g.lineWidth = 0.055;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.34, -1); g.lineTo(s * 0.46, -0.12); g.lineTo(s * 0.34, 0.98); g.stroke(); }
  g.fillStyle = metal(0.68); g.fillRect(-0.68, -1.12, 1.36, 0.14); g.fillRect(-0.68, 0.94, 1.36, 0.13);
  g.fillStyle = metal(0.5); g.fill(new Path2D("M-.56 1.07L.56 1.07L.34 1.34L.12 1.42L.07 1.66L0 1.8L-.07 1.66L-.12 1.42L-.34 1.34Z"));
  grain(g, r, 260, 0.1, 2);
};

/** Paper sky lantern, lit from below by its own flame. */
function skyLantern(g, r) {
  const p = new Path2D("M-.58 -.92C-.3 -1.2 .3 -1.2 .58 -.92C.94 -.55 .88 .2 .54 1.02C.3 1.1 -.3 1.1 -.54 1.02C-.88 .2 -.94 -.55 -.58 -.92Z");
  g.save(); g.clip(p);
  g.fillStyle = lin(g, 0, -1.15, 0, 1.1, [[0, "#8f3410"], [0.3, "#d9651d"], [0.62, "#ff9d3a"], [0.85, "#ffcf74"], [1, "#fff0c0"]]);
  g.fillRect(-1, -1.3, 2, 2.6);
  g.fillStyle = rad(g, 0, 0.72, 1.1, [[0, "rgba(255,252,228,.95)"], [0.35, "rgba(255,222,140,.6)"], [1, "rgba(255,190,90,0)"]]);
  g.fillRect(-1, -1.3, 2, 2.6);
  for (const x of [-0.62, -0.32, 0, 0.32, 0.62]) {
    g.strokeStyle = "rgba(120,40,0,.22)"; g.lineWidth = 0.03;
    g.beginPath(); g.moveTo(x * 0.72, -1.12); g.quadraticCurveTo(x * 1.36, -0.2, x * 0.84, 1.06); g.stroke();
    g.strokeStyle = "rgba(255,240,200,.2)"; g.beginPath(); g.moveTo(x * 0.72 + 0.03, -1.12); g.quadraticCurveTo(x * 1.36 + 0.03, -0.2, x * 0.84 + 0.03, 1.06); g.stroke();
  }
  for (let i = 0; i < 16; i++) {
    g.strokeStyle = r() > 0.5 ? "rgba(255,236,190,.14)" : "rgba(110,34,0,.12)"; g.lineWidth = 0.02 + r() * 0.03;
    const x = r() * 1.5 - 0.75, y = r() * 1.9 - 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 0.3, y + r() * 0.4); g.stroke();
  }
  g.fillStyle = lin(g, -0.95, 0, 0.95, 0, [[0, "rgba(90,24,0,.5)"], [0.25, "rgba(90,24,0,0)"], [0.8, "rgba(90,24,0,0)"], [1, "rgba(90,24,0,.42)"]]);
  g.fillRect(-1, -1.3, 2, 2.6);
  g.restore();
  g.fillStyle = "#fffbe0"; ell(g, 0, 1.03, 0.5, 0.07); g.fill();
  g.strokeStyle = "#5a2608"; g.lineWidth = 0.035; ell(g, 0, 1.03, 0.54, 0.09); g.stroke();
}

/** Clay lamp with oil and a cotton wick on the lip. Flame sits at (0.62, -0.3). */
function diya(g, r) {
  g.fillStyle = "rgba(0,0,0,.34)"; ell(g, 0, 0.52, 0.72, 0.09); g.fill();
  const body = new Path2D("M-.94 -.16C-.92 .28 -.5 .5 -.06 .52C.42 .5 .8 .24 .98 -.24C.9 -.12 .4 .02 0 .02C-.5 .02 -.86 -.06 -.94 -.16Z");
  g.fillStyle = lin(g, -0.9, -0.2, 0.7, 0.55, [[0, "#6b2c12"], [0.28, "#b4562b"], [0.5, "#d57a45"], [0.72, "#a04a22"], [1, "#4f1d0b"]]);
  g.fill(body);
  g.save(); g.clip(body);
  // hand-painted dots and a line, as they come from the potter
  g.strokeStyle = "rgba(255,236,196,.85)"; g.lineWidth = 0.03; g.beginPath(); g.moveTo(-0.92, 0.04); g.quadraticCurveTo(0, 0.32, 0.86, -0.02); g.stroke();
  for (let i = 0; i < 12; i++) { const t = i / 11, x = -0.78 + t * 1.5, y = 0.14 + Math.sin(t * Math.PI) * 0.17; g.fillStyle = i % 3 ? "#ffe9bd" : "#f0b323"; ell(g, x, y, 0.036, 0.03); g.fill(); }
  g.fillStyle = lin(g, 0, 0.1, 0, 0.55, [[0, "rgba(0,0,0,0)"], [1, "rgba(30,6,0,.55)"]]); g.fillRect(-1, -0.4, 2, 1);
  g.restore();
  const rim = new Path2D("M-.94 -.17C-.9 -.34 -.42 -.4 0 -.4C.42 -.4 .74 -.38 1 -.27C.86 -.12 .42 .03 0 .03C-.46 .03 -.88 -.04 -.94 -.17Z");
  g.fillStyle = lin(g, -0.9, 0, 1, 0, [[0, "#8a3d1b"], [0.4, "#c96d3a"], [0.75, "#ffb877"], [1, "#e88a4c"]]); g.fill(rim);
  const oil = new Path2D("M-.8 -.18C-.76 -.29 -.38 -.33 0 -.33C.36 -.33 .62 -.31 .8 -.26C.7 -.14 .36 -.04 0 -.04C-.4 -.04 -.74 -.09 -.8 -.18Z");
  g.fillStyle = lin(g, -0.8, 0, 0.8, 0, [[0, "#2e1206"], [0.55, "#7a3a10"], [0.85, "#f2a63a"], [1, "#ffdf8a"]]); g.fill(oil);
  g.strokeStyle = "rgba(255,226,160,.7)"; g.lineWidth = 0.02; g.beginPath(); g.moveTo(0.1, -0.12); g.quadraticCurveTo(0.42, -0.12, 0.62, -0.2); g.stroke();
  g.strokeStyle = "#efe4cf"; g.lineWidth = 0.075; g.lineCap = "round"; g.beginPath(); g.moveTo(0.2, -0.18); g.quadraticCurveTo(0.46, -0.18, 0.62, -0.27); g.stroke();
  g.strokeStyle = "#2b1608"; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0.59, -0.26); g.lineTo(0.63, -0.3); g.stroke();
  grain(g, r, 240, 0.12, 0.62);
}

/* ───────── Halloween ───────── */
const FACE = "M-.5 -.16L-.27 -.34L-.17 -.05ZM.5 -.16L.27 -.34L.17 -.05ZM-.07 .12L0 -.03L.07 .12ZM-.6 .2C-.4 .3 -.34 .26 -.3 .3L-.24 .2L-.14 .34L.02 .34L.08 .25L.18 .33C.32 .28 .44 .28 .6 .18C.54 .46 .36 .58 .2 .6L.14 .5L.02 .53L-.04 .64C-.32 .62 -.52 .46 -.6 .2Z";
function pumpkin(g, r) {
  g.scale(0.94, 0.94);
  g.fillStyle = "rgba(0,0,0,.4)"; ell(g, 0, 0.8, 0.86, 0.09); g.fill();
  for (const i of [-3, 3, -2, 2, -1, 1, 0]) {
    const x = i * 0.25, k = Math.abs(i);
    g.fillStyle = rad(g, x, 0.1, 0.78, [[0, "#ffb14e"], [0.35, "#f3851f"], [0.75, "#c9560a"], [1, "#6e2703"]], x - 0.08, -0.3);
    ell(g, x, 0.1 + k * 0.012, 0.3 - k * 0.012, 0.7 - k * 0.055); g.fill();
    g.strokeStyle = "rgba(96,32,0,.5)"; g.lineWidth = 0.022; g.stroke();
    g.strokeStyle = "rgba(255,214,150,.16)"; g.lineWidth = 0.05; g.beginPath(); g.ellipse(x - 0.05, 0.05, 0.17, 0.52, 0, Math.PI * 1.05, Math.PI * 1.55); g.stroke();
  }
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = rad(g, -0.25, -0.2, 1.35, [[0, "rgba(255,236,200,.14)"], [0.4, "rgba(0,0,0,0)"], [1, "rgba(30,6,0,.72)"]]); g.fillRect(-1, -1, 2, 2);
  g.globalCompositeOperation = "source-over";
  g.fillStyle = lin(g, -0.12, 0, 0.16, 0, [[0, "#3f4a1c"], [0.45, "#8c9a4c"], [1, "#2c3413"]]);
  g.fill(new Path2D("M-.13 -.54C-.08 -.68 -.1 -.8 -.02 -.9L.14 -.84C.08 -.74 .1 -.64 .17 -.53C.08 -.58 -.04 -.59 -.13 -.54Z"));
  // carved face: the cut wall of the flesh, then the candle-lit inside
  const f = new Path2D(FACE);
  g.save(); g.translate(0, 0.02); g.lineJoin = "round"; g.strokeStyle = "#5b2002"; g.lineWidth = 0.05; g.stroke(f);
  g.fillStyle = "#b5540c"; g.fill(f);
  g.save(); g.clip(f); g.translate(0.012, 0.035);
  g.fillStyle = rad(g, 0, 0.5, 0.95, [[0, "#fffbd8"], [0.28, "#ffe07a"], [0.62, "#ffa52a"], [1, "#d9620c"]]); g.fill(f);
  g.restore(); g.restore();
  grain(g, r, 380, 0.12);
}
function pumpkinGlow(g) {
  g.scale(0.94, 0.94);
  const f = new Path2D(FACE);
  g.fillStyle = "rgba(255,190,80,.5)";
  for (let i = 0; i < 18; i++) { g.save(); const a = (i / 18) * TAU; g.translate(Math.cos(a) * 0.045, 0.02 + Math.sin(a) * 0.045); g.globalAlpha = 0.16; g.fill(f); g.restore(); }
  g.fillStyle = "rgba(255,226,150,.9)"; g.translate(0, 0.03); g.fill(f);
}

/** One frame of a bat's wing beat, a in [-1, 1]. Cell is twice as wide as tall. */
const bat = (a) => (g) => {
  g.fillStyle = "#0d0b12";
  const wing = (s) => {
    const wx = 0.36, wy = -0.2 * a - 0.02, tx = 0.98 - Math.abs(a) * 0.12, ty = -0.34 * a + 0.05 + (a < 0 ? 0.06 : 0);
    g.save(); g.scale(s, 1); g.beginPath();
    g.moveTo(0.02, -0.08); g.quadraticCurveTo(0.2, wy - 0.05, wx, wy);
    g.quadraticCurveTo(0.7, wy - 0.1 - 0.06 * a, tx, ty);
    g.quadraticCurveTo(0.8, ty + 0.05, 0.74, ty + 0.17); g.quadraticCurveTo(0.6, ty * 0.6 + 0.08, 0.52, ty * 0.5 + 0.24);
    g.quadraticCurveTo(0.36, 0.1 - 0.05 * a, 0.27, 0.23 - 0.05 * a); g.quadraticCurveTo(0.16, 0.08, 0.03, 0.17); g.closePath(); g.fill();
    g.strokeStyle = "rgba(120,110,140,.35)"; g.lineWidth = 0.012;
    g.beginPath(); g.moveTo(wx, wy); g.lineTo(0.74, ty + 0.16); g.moveTo(wx, wy); g.lineTo(0.52, ty * 0.5 + 0.23); g.moveTo(wx, wy); g.lineTo(0.27, 0.22 - 0.05 * a); g.stroke();
    g.restore();
  };
  wing(1); wing(-1);
  ell(g, 0, 0.04, 0.07, 0.17); g.fill(); ell(g, 0, -0.13, 0.062, 0.062); g.fill();
  g.beginPath(); g.moveTo(-0.055, -0.15); g.lineTo(-0.05, -0.27); g.lineTo(-0.005, -0.18); g.lineTo(0.05, -0.27); g.lineTo(0.055, -0.15); g.fill();
};

/* ───────── butterflies: right-hand wings, hinge on the left edge (x = -1) ───────── */
const wings = (kind) => (g, r) => {
  const fore = new Path2D("M-1 .1C-.7 -.5 -.1 -1.1 .62 -1.12C1 -1.1 .98 -.78 .84 -.46C.7 -.14 .2 .16 -1 .2Z");
  const hind = new Path2D("M-1 .12C-.4 .02 .26 .02 .5 .36C.66 .62 .5 .9 .24 1.02C.12 1.24 .02 1.24 -.02 1.04C-.42 .98 -.86 .62 -1 .24Z");
  const set = {
    peacock: { a: "#0b1512", b: "#12352f", band: "#35e0c2", band2: "#2a7fe0", dot: "#dff6ff", edge: "#050908" },
    monarch: { a: "#e8730c", b: "#ffb03a", band: "#1a0f08", band2: "#1a0f08", dot: "#fff6e4", edge: "#140b06" },
    white: { a: "#f7f4e6", b: "#fffef6", band: "#d9cfa6", band2: "#5c5a48", dot: "#6d6a58", edge: "#6a665a" },
  }[kind];
  [hind, fore].forEach((p, i) => {
    g.save(); g.clip(p);
    g.fillStyle = rad(g, -1, 0.1, 2, [[0, set.a], [0.45, set.b], [1, set.a]]); g.fillRect(-1, -1.3, 2, 2.6);
    if (kind === "peacock") {
      g.strokeStyle = set.band; g.lineWidth = 0.2; g.globalAlpha = 0.92;
      g.beginPath(); if (i) { g.moveTo(0.52, -1.1); g.quadraticCurveTo(0.3, -0.3, 0.02, 0.2); } else { g.moveTo(0.1, 0); g.quadraticCurveTo(-0.02, 0.5, -0.36, 0.86); } g.stroke();
      g.strokeStyle = set.band2; g.lineWidth = 0.07; g.stroke();
      for (let k = 0; k < 260; k++) { g.fillStyle = r() > 0.5 ? "rgba(70,240,200,.4)" : "rgba(60,150,255,.35)"; g.globalAlpha = 0.5; g.fillRect(-1 + r() * 1.7, -1.1 + r() * 2.2, 0.018, 0.018); }
      g.globalAlpha = 1;
    }
    g.strokeStyle = set.edge; g.globalAlpha = kind === "white" ? 0.35 : 0.8; g.lineWidth = kind === "monarch" ? 0.05 : 0.022;
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(-1, 0.14); const ang = i ? -0.95 + k * 0.17 : 0.08 + k * 0.2; g.quadraticCurveTo(-0.3, 0.1 + Math.sin(ang) * 0.4, -1 + Math.cos(ang) * 2.1, 0.14 + Math.sin(ang) * 1.6); g.stroke(); }
    g.globalAlpha = 1;
    g.lineWidth = kind === "white" ? 0.1 : 0.26; g.strokeStyle = set.edge; g.stroke(p);
    g.restore();
  });
  const dots = [[0.74, -0.86], [0.8, -0.66], [0.74, -0.48], [0.6, -0.3], [0.44, 0.5], [0.44, 0.7], [0.3, 0.88]];
  g.fillStyle = set.dot; if (kind !== "white") dots.forEach(([x, y]) => { ell(g, x, y, 0.045, 0.04); g.fill(); });
};
const butterflyBody = (g) => {
  g.fillStyle = lin(g, -0.3, 0, 0.3, 0, [[0, "#120d0a"], [0.45, "#5b4a3c"], [1, "#0d0907"]]);
  ell(g, 0, 0.12, 0.2, 0.62); g.fill(); ell(g, 0, -0.52, 0.17, 0.17); g.fill();
  g.strokeStyle = "#1a120d"; g.lineWidth = 0.05; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.06, -0.62); g.quadraticCurveTo(s * 0.2, -0.86, s * 0.42, -0.98); g.stroke(); }
};

/* ───────── sky ───────── */
/** Two-day-old moon: cratered limb, soft terminator, faint earthshine on the dark side. */
function moon(g, r) {
  const R = 0.8;
  g.save(); ell(g, 0, 0, R, R); g.clip();
  g.fillStyle = rad(g, 0, 0, R, [[0, "#f6ecd2"], [0.75, "#efe0bb"], [1, "#cdb98d"]]); g.fillRect(-1, -1, 2, 2);
  for (let i = 0; i < 60; i++) {
    const x = r() * 1.6 - 0.8, y = r() * 1.6 - 0.8, s = 0.02 + r() * r() * 0.22;
    g.fillStyle = rad(g, x, y, s, [[0, "rgba(120,100,70,.28)"], [0.8, "rgba(120,100,70,.16)"], [1, "rgba(120,100,70,0)"]]); g.fillRect(x - s, y - s, s * 2, s * 2);
    if (s < 0.09) { g.strokeStyle = "rgba(255,250,232,.4)"; g.lineWidth = 0.012; g.beginPath(); g.arc(x, y, s * 0.7, 2.4, 4.8); g.stroke(); }
  }
  g.restore();
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = stops(g.createRadialGradient(0.27, -0.12, 0, 0.27, -0.12, 0.8), [[0, "#000"], [0.86, "#000"], [1, "rgba(0,0,0,0)"]]); g.fillRect(-1, -1, 2, 2);
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = rad(g, 0, 0, R, [[0, "rgba(170,190,215,.13)"], [0.92, "rgba(170,190,215,.12)"], [1, "rgba(170,190,215,0)"]]); g.fillRect(-1, -1, 2, 2);
  g.globalCompositeOperation = "source-over";
}

/** Light combat aircraft from below, nose to the right. Cell is twice as wide as tall. */
function jet(g) {
  const p = new Path2D("M1 0C.8 -.05 .58 -.07 .4 -.08L-.34 -.44L-.52 -.44L-.44 -.1L-.74 -.1L-.94 -.24L-1 -.23L-.94 0L-1 .23L-.94 .24L-.74 .1L-.44 .1L-.52 .44L-.34 .44L.4 .08C.58 .07 .8 .05 1 0Z");
  g.fillStyle = lin(g, 0, -0.45, 0, 0.45, [[0, "#7f8a94"], [0.45, "#3e464e"], [0.55, "#2c333a"], [1, "#59636d"]]); g.fill(p);
  g.strokeStyle = "rgba(12,15,18,.7)"; g.lineWidth = 0.014; g.stroke(p);
  g.fillStyle = "#161a1e"; ell(g, 0.56, 0, 0.13, 0.03); g.fill();
}

/** Paper fighter kite on two bamboo sticks, tricolour. */
function kite(g) {
  const p = new Path2D("M0 -.92L.86 -.06Q.46 .4 0 .84Q-.46 .4 -.86 -.06Z");
  g.save(); g.clip(p);
  g.fillStyle = "#ff9933"; g.fillRect(-1, -1, 2, 0.72); g.fillStyle = "#fbf8f0"; g.fillRect(-1, -0.28, 2, 0.52); g.fillStyle = "#138808"; g.fillRect(-1, 0.24, 2, 0.8);
  g.fillStyle = lin(g, -0.9, -0.6, 0.9, 0.6, [[0, "rgba(255,255,255,.34)"], [0.45, "rgba(255,255,255,0)"], [1, "rgba(0,0,0,.26)"]]); g.fillRect(-1, -1, 2, 2);
  g.strokeStyle = "rgba(0,0,0,.08)"; g.lineWidth = 0.02; for (let i = -4; i < 5; i++) { g.beginPath(); g.moveTo(i * 0.2, -1); g.lineTo(i * 0.2 + 0.16, 1); g.stroke(); }
  g.restore();
  g.strokeStyle = "#8a6a3a"; g.lineWidth = 0.03; g.beginPath(); g.moveTo(0, -0.92); g.lineTo(0, 0.84); g.moveTo(-0.86, -0.06); g.quadraticCurveTo(0, -0.62, 0.86, -0.06); g.stroke();
  g.fillStyle = "#ff9933"; g.beginPath(); g.moveTo(0, 0.78); g.lineTo(0.16, 1); g.lineTo(-0.16, 1); g.fill();
}

const balloon = (dark, base, light) => (g) => {
  const p = new Path2D("M0 .96C-.42 .72 -.82 .16 -.8 -.34C-.78 -.86 -.4 -1.16 0 -1.16C.4 -1.16 .78 -.86 .8 -.34C.82 .16 .42 .72 0 .96Z");
  g.globalAlpha = 0.95;
  g.fillStyle = rad(g, 0, -0.2, 1.3, [[0, light], [0.3, base], [0.75, dark], [1, dark]], -0.28, -0.62); g.fill(p);
  g.globalAlpha = 1;
  g.save(); g.clip(p);
  g.fillStyle = rad(g, 0.34, 0.5, 0.7, [[0, "rgba(255,255,255,.26)"], [1, "rgba(255,255,255,0)"]]); g.fillRect(-1, -1.3, 2, 2.6);
  g.fillStyle = "rgba(255,255,255,.72)"; ell(g, -0.36, -0.68, 0.1, 0.24, 0.5); g.fill();
  g.restore();
  g.fillStyle = dark; g.beginPath(); g.moveTo(0, 0.93); g.lineTo(0.12, 1.12); g.lineTo(-0.12, 1.12); g.fill();
};

/** Coconut palm frond, stalk at the left edge, drooping to the right. Cell is twice as wide as tall. */
function frond(g, r) {
  const at = (t) => [-1 + t * 1.92, 0.12 - Math.sin(t * 2.1) * 0.5 + t * t * 0.62];
  g.lineCap = "round";
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 58; i++) {
    const t = 0.1 + (i / 58) * 0.89, [x, y] = at(t), [x2, y2] = at(Math.min(1, t + 0.02));
    const dir = Math.atan2(y2 - y, x2 - x), L = (0.16 + 0.42 * Math.sin(Math.min(1, t * 1.02) * 2.7)) * (0.86 + r() * 0.26);
    for (const s of [-1, 1]) {
      const a = dir + s * (1.05 - t * 0.55 + (r() - 0.5) * 0.14);
      const mx = x + Math.cos(a) * L * 0.55, my = y + Math.sin(a) * L * 0.55, ex = x + Math.cos(a) * L + 0.02, ey = y + Math.sin(a) * L + L * 0.36;
      const w = 0.016 + 0.012 * (1 - t);
      g.fillStyle = pass ? (s < 0 ? `rgba(128,176,84,${0.35 + r() * 0.35})` : `rgba(56,112,52,${0.4 + r() * 0.3})`) : (s < 0 ? "#2f6a33" : "#173f22");
      g.beginPath(); g.moveTo(x, y - w); g.quadraticCurveTo(mx, my - w * (pass ? 0.3 : 1), ex, ey); g.quadraticCurveTo(mx, my + w * (pass ? 0.2 : 1.2), x, y + w); g.fill();
    }
  }
  g.strokeStyle = "#8a9a4a"; g.lineWidth = 0.02;
  g.beginPath(); for (let t = 0; t <= 1; t += 0.05) { const [x, y] = at(t); t ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
}

/** Pookalam: a flower carpet laid petal by petal, ring by ring. */
function pookalam(g, r) {
  const rings = [
    [0.96, 0.86, ["#2f6b2f", "#3f8440", "#245626"], 0], [0.85, 0.72, ["#e4361f", "#c81f2a", "#f25a3c"], 0], [0.71, 0.6, ["#ffd23f", "#ffbf1f", "#ffe37a"], 10],
    [0.6, 0.47, ["#8e2bb0", "#a944cc", "#6d1c8c"], 10], [0.47, 0.35, ["#ff8a1c", "#ff7410", "#ffa53f"], 8], [0.35, 0.22, ["#fffdf2", "#f2efdf", "#ffffff"], 8], [0.22, 0, ["#d8202f", "#b0121f", "#f04a4a"], 0],
  ];
  g.fillStyle = "#4a3324"; ell(g, 0, 0, 0.98, 0.98); g.fill();
  rings.forEach(([ro, ri, tones, scallops]) => {
    const n = Math.round((ro * ro - ri * ri) * 1500) + 60;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, wave = scallops ? Math.abs(Math.sin((a * scallops) / 2)) * 0.07 : 0;
      const d = ri + Math.sqrt(r()) * (ro + wave - ri);
      g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(r() * TAU);
      const s = 0.03 + r() * 0.026;
      g.fillStyle = "rgba(20,6,0,.25)"; ell(g, 0.006, 0.012, s, s * 0.52); g.fill();
      g.fillStyle = tones[Math.floor(r() * tones.length)]; ell(g, 0, 0, s, s * 0.5); g.fill();
      g.fillStyle = "rgba(255,255,255,.2)"; ell(g, -s * 0.2, -s * 0.14, s * 0.5, s * 0.14); g.fill();
      g.restore();
    }
  });
}

/** Ashoka Chakra: 24 spokes, navy. */
function chakra(g) {
  g.strokeStyle = "#0a2f8c"; g.fillStyle = "#0a2f8c";
  g.lineWidth = 0.1; ell(g, 0, 0, 0.86, 0.86); g.stroke();
  for (let i = 0; i < 24; i++) {
    g.save(); g.rotate((i / 24) * TAU);
    g.beginPath(); g.moveTo(0, -0.12); g.lineTo(0.035, -0.45); g.lineTo(0, -0.82); g.lineTo(-0.035, -0.45); g.fill();
    g.rotate(TAU / 48); ell(g, 0, -0.79, 0.035, 0.035); g.fill();
    g.restore();
  }
  ell(g, 0, 0, 0.16, 0.16); g.fill();
}

/* ───────── emblems for the greeting card, and hats for the logo ───────── */
function burst(g, r) {
  g.lineCap = "round";
  g.fillStyle = rad(g, 0, 0, 0.9, [[0, "rgba(255,190,90,.34)"], [1, "rgba(255,150,60,0)"]]); g.fillRect(-1, -1, 2, 2);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU + r() * 0.08, L = 0.42 + r() * 0.46, x = Math.cos(a), y = Math.sin(a), ex = x * L, ey = y * L + 0.12 * L * L, c = i % 3 ? "#ffb53d" : "#ff5a4a";
    g.strokeStyle = lin(g, x * 0.06, y * 0.06, ex, ey, [[0, "rgba(255,240,200,.1)"], [0.4, `${c}66`], [1, c]]); g.lineWidth = 0.024;
    g.beginPath(); g.moveTo(x * 0.07, y * 0.07); g.quadraticCurveTo(ex * 0.62, ey * 0.62 - 0.03, ex, ey); g.stroke();
    g.fillStyle = rad(g, ex, ey, 0.055, [[0, "#fff8e4"], [0.45, c], [1, `${c}00`]]); ell(g, ex, ey, 0.055, 0.055); g.fill();
  }
  g.fillStyle = rad(g, 0, 0, 0.2, [[0, "rgba(255,252,236,.95)"], [1, "rgba(255,220,150,0)"]]); ell(g, 0, 0, 0.2, 0.2); g.fill();
}
function blossom(g, r) {
  for (let i = 0; i < 5; i++) { g.save(); g.rotate((i / 5) * TAU + (r() - 0.5) * 0.1); g.translate(0, -0.52); g.scale(0.62, 0.5); petal("sakura", ["#ee7ca4", "#ffd0df", "#fff3f7", "#d9648d", "rgba(255,255,255,.7)"], { vein: 0.14, fold: 0.1 })(g, r); g.restore(); }
  g.lineCap = "round";
  for (let i = 0; i < 14; i++) { const a = r() * TAU, L = 0.2 + r() * 0.2; g.strokeStyle = "#e07a9a"; g.lineWidth = 0.018; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke(); g.fillStyle = "#f2c033"; ell(g, Math.cos(a) * L, Math.sin(a) * L, 0.032, 0.026, a); g.fill(); }
  g.fillStyle = "#d6557c"; ell(g, 0, 0, 0.07, 0.07); g.fill();
}
function diyaLit(g, r) {
  g.fillStyle = rad(g, 0.52, -0.2, 0.8, [[0, "rgba(255,190,90,.5)"], [1, "rgba(255,150,50,0)"]]); g.fillRect(-1, -1, 2, 2);
  g.save(); g.translate(-0.04, 0.36); g.scale(0.94, 0.94); diya(g, r); g.restore();
  g.save(); g.translate(0.545, 0.1);
  const f = new Path2D("M0 0C-.17 -.05 -.19 -.24 -.11 -.42C-.06 -.55 .01 -.66 .03 -.84C.12 -.66 .19 -.46 .17 -.26C.16 -.1 .1 -.01 0 0Z");
  g.fillStyle = rad(g, 0, -0.2, 0.62, [[0, "#fffdf0"], [0.32, "#ffe894"], [0.66, "#ffb133"], [1, "#f0700f"]]); g.fill(f);
  g.restore();
}
const tufts = (g, r, n, place, s0 = 0.045) => { for (let i = 0; i < n; i++) { const [x, y, shade] = place(r); const s = s0 * (0.7 + r() * 0.9), v = Math.round(255 - shade * 74 - r() * 14); g.fillStyle = `rgb(${v - 5},${v - 2},${v})`; ell(g, x, y, s, s * 0.72, r() * 3); g.fill(); } };
function santaHat(g, r) {
  const p = new Path2D("M-.7 .4C-.6 -.22 -.3 -.72 .14 -.78C.54 -.83 .84 -.52 .9 -.02C.74 -.2 .54 -.26 .4 -.18C.56 .04 .64 .22 .64 .42Z");
  g.save(); g.clip(p);
  g.fillStyle = lin(g, -0.7, -0.6, 0.7, 0.5, [[0, "#f0525a"], [0.35, "#cc1c26"], [0.75, "#950f18"], [1, "#5d070d"]]); g.fillRect(-1, -1, 2, 2);
  g.lineCap = "round";
  for (const [d, c, w] of [["M-.36 .4C-.3 0 -.1 -.36 .3 -.5", "rgba(70,0,6,.4)", 0.09], ["M-.28 .4C-.22 .02 0 -.32 .34 -.44", "rgba(255,140,140,.28)", 0.05], ["M.1 .4C.12 .16 .2 -.02 .42 -.16", "rgba(60,0,5,.45)", 0.08], ["M.44 -.46C.62 -.5 .76 -.38 .86 -.12", "rgba(255,150,150,.3)", 0.05]]) { g.strokeStyle = c; g.lineWidth = w; g.stroke(new Path2D(d)); }
  g.restore(); grain(g, r, 500, 0.13);
  tufts(g, r, 420, (q) => { const t = q(), y = (q() - 0.5) * 0.27; return [-0.76 + t * 1.46, 0.5 + y, 0.5 + y * 2.4]; });
  tufts(g, r, 170, (q) => { const a = q() * TAU, d = Math.sqrt(q()) * 0.17; return [0.83 + Math.cos(a) * d, 0.08 + Math.sin(a) * d, 0.4 + Math.sin(a) * d * 2.6]; });
}
function partyHat(g, r) {
  const p = new Path2D("M.02 -.74L.56 .62C.3 .78 -.3 .78 -.56 .62Z");
  g.save(); g.clip(p);
  g.fillStyle = lin(g, -0.55, 0, 0.55, 0, [[0, "#0c4c78"], [0.3, "#38b2ea"], [0.44, "#d2f1ff"], [0.58, "#1f8fd0"], [1, "#07304f"]]); g.fillRect(-1, -1, 2, 2);
  g.fillStyle = lin(g, -0.55, 0, 0.55, 0, [[0, "#7a5207"], [0.32, "#f0bb3c"], [0.45, "#fff4c8"], [0.6, "#d3972a"], [1, "#553804"]]);
  for (let i = 0; i < 4; i++) { const y = -0.5 + i * 0.36; g.beginPath(); g.moveTo(-1, y + 0.34); g.lineTo(1, y - 0.12); g.lineTo(1, y + 0.02); g.lineTo(-1, y + 0.48); g.fill(); }
  g.restore();
  g.lineCap = "round";
  for (let i = 0; i < 70; i++) { const a = r() * TAU, L = 0.1 + r() * 0.15; g.strokeStyle = ["#ffd35c", "#fff1bd", "#ff6b88", "#ffb1c2"][i % 4]; g.lineWidth = 0.022; g.beginPath(); g.moveTo(0.02, -0.74); g.lineTo(0.02 + Math.cos(a) * L, -0.74 + Math.sin(a) * L); g.stroke(); }
}
function witchHat(g, r) {
  g.fillStyle = lin(g, -0.9, 0, 0.9, 0, [[0, "#120c1a"], [0.35, "#3d2d54"], [0.7, "#1c1329"], [1, "#0c0812"]]); ell(g, 0, 0.5, 0.96, 0.2, -0.03); g.fill();
  const p = new Path2D("M-.5 .5C-.34 .1 -.26 -.3 -.1 -.56C.04 -.8 .3 -.86 .44 -.7C.3 -.72 .24 -.62 .26 -.5C.34 -.16 .42 .16 .54 .5C.24 .6 -.24 .6 -.5 .5Z");
  g.save(); g.clip(p);
  g.fillStyle = lin(g, -0.5, 0, 0.5, 0, [[0, "#1a1225"], [0.34, "#4a3766"], [0.62, "#241935"], [1, "#0d0914"]]); g.fillRect(-1, -1, 2, 2);
  g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 0.06; g.stroke(new Path2D("M-.18 -.3C0 -.2 .16 -.24 .32 -.36M-.24 -.08C0 .02 .2 -.02 .36 -.1"));
  g.fillStyle = lin(g, -0.5, 0, 0.5, 0, [[0, "#8a3606"], [0.35, "#ff8a26"], [1, "#6e2a04"]]); g.fill(new Path2D("M-.6 .24C-.2 .4 .24 .4 .7 .22L.7 .44C.24 .62 -.2 .62 -.6 .46Z"));
  g.restore();
  g.strokeStyle = "#f3cf68"; g.lineWidth = 0.05; g.strokeRect(-0.1, 0.34, 0.24, 0.2);
  grain(g, r, 420, 0.12);
}

const cell = (paint, w = 128, h = w, seed = 7) => ({ paint, w, h, seed });
const RED = ["#f6c9b8", "#c4122e", "#e2354a", "#6d0514", "rgba(255,120,130,.55)"];

/** name → { paint, w, h } in texture pixels. Only the ones a festival uses are ever painted. */
export const SPRITES = {
  flake0: cell(flake, 64, 64, 3), flake1: cell(flake, 64, 64, 14), flake2: cell(flake, 64, 64, 25), flake3: cell(flake, 64, 64, 36),
  bokeh: cell(bokeh, 128), glow: cell(glow, 128), twinkle: cell(twinkle, 128), bar: cell(bar, 32), paper: cell(paper, 32), puff0: cell(puff, 128, 128, 5), puff1: cell(puff, 128, 128, 9),
  rose0: cell(petal("rose", RED, { vein: 0.2 }), 192), rose1: cell(petal("rose", ["#ffe1d6", "#a30b25", "#c81f38", "#4d020f", "rgba(255,110,120,.5)"], { vein: 0.22 }), 192, 192, 21), rose2: cell(petal("rose", ["#fff2ea", "#f08aa0", "#ffc2cf", "#b84a66", "rgba(255,230,235,.6)"]), 192, 192, 33),
  sakura0: cell(petal("sakura", ["#ee7ca4", "#ffd0df", "#fff3f7", "#d9648d", "rgba(255,255,255,.65)"], { vein: 0.14, fold: 0.1 }), 160), sakura1: cell(petal("sakura", ["#e88bb0", "#ffe6ee", "#ffffff", "#dd86a6", "rgba(255,255,255,.7)"], { vein: 0.12, fold: 0.08 }), 160, 160, 19),
  mari0: cell(petal("marigold", ["#b44a00", "#ff8a12", "#ffc04a", "#a03800", "rgba(255,214,120,.55)"], { veins: 9, vein: 0.3 }), 160), mari1: cell(petal("marigold", ["#d98a00", "#ffc71f", "#ffe884", "#b87400", "rgba(255,244,180,.6)"], { veins: 9, vein: 0.28 }), 160, 160, 23),
  mum0: cell(petal("slim", ["#5d1478", "#a43cc6", "#d488ea", "#4b0c62", "rgba(236,190,250,.5)"], { veins: 5, fan: 0.7 }), 160), white0: cell(petal("round", ["#dfe8c4", "#fbfaf0", "#ffffff", "#b9b89a", "rgba(200,200,180,.6)"], { vein: 0.2, fold: 0.1 }), 160),
  saffron: cell(petal("marigold", ["#c25a00", "#ff9933", "#ffbf73", "#a84a00", "rgba(255,224,180,.55)"], { veins: 9, vein: 0.26 }), 160), green: cell(petal("marigold", ["#0a4a06", "#138808", "#4fb544", "#063c04", "rgba(180,236,170,.45)"], { veins: 9, vein: 0.3 }), 160),
  konnaPetal: cell(petal("round", ["#d89a00", "#ffd31c", "#ffee86", "#b87800", "rgba(255,248,190,.6)"], { veins: 11, vein: 0.28 }), 160), konna: cell(konna, 192), konnaBud: cell(konnaBud, 64),
  leafA: cell(maple(["#f6b73c", "#e2611c", "#a02410", "#7d1a0c"]), 256), leafB: cell(maple(["#ffd65a", "#e89a1e", "#b8560f", "#c23a10"]), 256, 256, 31), leafC: cell(maple(["#c9762c", "#8f4318", "#4f200c", "#e08a2c"]), 256, 256, 47),
  marigold: cell(marigold("#a83a00", "#f27a0a", "#ffb43a"), 192), marigoldY: cell(marigold("#c47700", "#ffbd14", "#ffe873"), 192, 192, 29), jasmine: cell(jasmine, 128), mango: cell(mangoLeaf, 128),
  pine: cell(pine, 192), baubleR: cell(bauble("#5e0410", "#c4142c", "#ff7d86"), 128, 136), baubleG: cell(bauble("#6b4506", "#dda12e", "#fff0bf"), 128, 136), bulb: cell(bulb, 48, 72),
  fanousA: cell(fanous("#b3261e"), 256, 512), fanousB: cell(fanous("#1f6f8f"), 256, 512, 15), skyLantern: cell(skyLantern, 192, 240), diya: cell(diya, 256, 160),
  pumpkin: cell(pumpkin, 288), pumpkinGlow: cell(pumpkinGlow, 288),
  ...Object.fromEntries([1, 0.6, 0.1, -0.45, -0.9, -0.6, -0.1, 0.5].map((a, i) => [`bat${i}`, cell(bat(a), 160, 80)])),
  wingPeacock: cell(wings("peacock"), 128, 160), wingMonarch: cell(wings("monarch"), 128, 160), wingWhite: cell(wings("white"), 128, 160), wingBody: cell(butterflyBody, 32, 64),
  moon: cell(moon, 256), jet: cell(jet, 128, 64), kite: cell(kite, 160), frond: cell(frond, 640, 320), pookalam: cell(pookalam, 384), chakra: cell(chakra, 128),
  burst: cell(burst, 160), blossom: cell(blossom, 160), diyaLit: cell(diyaLit, 192), santaHat: cell(santaHat, 192, 160), partyHat: cell(partyHat, 160, 184), witchHat: cell(witchHat, 192, 160),
  balloonA: cell(balloon("#0f5f86", "#29aae4", "#c8efff"), 128, 160), balloonB: cell(balloon("#8a1030", "#e8436a", "#ffd2dc"), 128, 160), balloonC: cell(balloon("#8a5c06", "#f0b429", "#fff2c4"), 128, 160),
};

/** Paint one sprite, filling a w × h area of g at (x, y). */
export function paintSprite(g, name, x, y, w, h) {
  const s = SPRITES[name];
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.translate(x + w / 2, y + h / 2);
  g.scale(w / 2, w / 2);
  s.paint(g, rng(s.seed));
  g.restore();
}
