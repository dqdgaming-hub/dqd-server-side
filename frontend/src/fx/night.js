/**
 * New Year's Eve over the Kochi waterfront, for the full-screen countdown (components/NewYear.jsx).
 * The city, the fishing net and the crowd are painted once; the sky, the water and the fireworks are worked out every
 * frame. The water mirrors whatever is above it, broken up by ripples, and every burst lights the clouds and the crowd.
 * Shells come more often as midnight gets close; at twelve there are 25 seconds of finale.
 */
import { createRenderer, program } from "./gl";
import { fireworks } from "./layers";
import { makeCanvas, rng, TAU } from "./paint";

const mix = (a, b, t) => a + (b - a) * t;
const WARM = ["255,206,142", "255,221,176", "255,186,104", "255,236,208"], COOL = ["214,232,255", "188,214,255"];

/* ───────── painted once ───────── */
function palm(g, x, y, h, lean, r) {
  const tx = x + lean * h, ty = y - h;
  g.strokeStyle = g.fillStyle; g.lineCap = "round";
  for (let i = 0; i < 12; i++) { const t = i / 12, u = (i + 1) / 12, q = (k) => [x + lean * h * k * k, y - h * k]; g.lineWidth = Math.max(0.8, h * mix(0.05, 0.026, t)); g.beginPath(); g.moveTo(...q(t)); g.lineTo(...q(u)); g.stroke(); }
  const n = 11 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = mix(-2.9, -0.24, (i + r() * 0.6) / n), L = h * mix(0.36, 0.5, r()), dx = Math.cos(a) * L, dy = Math.sin(a) * L * 0.62, drop = L * mix(0.5, 0.95, r());
    const at = (t) => [tx + dx * t, ty + dy * t + drop * t * t * 0.62];
    g.lineWidth = Math.max(0.6, h * 0.009);
    g.beginPath(); g.moveTo(tx, ty); for (let k = 1; k <= 8; k++) g.lineTo(...at(k / 8)); g.stroke();
    g.lineWidth = Math.max(0.45, h * 0.0062);
    for (let k = 2; k < 26; k++) { const t = k / 26, [px, py] = at(t), l = h * 0.125 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08)) + 1; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.sign(dx || 1) * l * 0.34 - l * 0.14, py + l); g.moveTo(px, py); g.lineTo(px + Math.sign(dx || 1) * l * 0.62, py + l * 0.5); g.stroke(); }
  }
}

/** Fort Kochi fishing net: a leaning teak frame, four bent poles spreading the net, stones on ropes behind as counterweights. */
function fishingNet(g, x, y, s) {
  const T = [x + s * 0.6, y - s * 0.98], P = (a, b) => [x + s * a, y - s * b];
  g.lineCap = "round"; g.lineJoin = "round";
  const line = (w, ...p) => { g.lineWidth = Math.max(0.6, s * w); g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); };
  g.strokeStyle = g.fillStyle = "#04060b";
  for (const a of [-0.3, -0.18, -0.02, 0.13, 0.24]) line(0.013, P(a, 0.08), P(a + 0.01, -0.12)); // platform on stilts
  line(0.016, P(-0.36, 0.08), P(0.3, 0.075)); line(0.008, P(-0.36, 0.13), P(-0.02, 0.13)); for (const a of [-0.34, -0.2, -0.04]) line(0.008, P(a, 0.08), P(a, 0.15));
  line(0.021, P(-0.03, 0.06), T); line(0.021, P(0.16, 0.06), T); // the two legs, tied together on the way up
  for (const t of [0.22, 0.42, 0.62, 0.8]) line(0.009, [mix(x - s * 0.03, T[0], t), mix(y - s * 0.06, T[1], t)], [mix(x + s * 0.16, T[0], t), mix(y - s * 0.06, T[1], t)]);
  line(0.013, P(0.05, 0.08), P(-0.34, 0.62)); // the back lever with its ropes and stones
  for (let i = 0; i < 5; i++) { const a = -0.34 + i * 0.045, b = 0.62 - i * 0.062, L = 0.2 + (i % 2) * 0.08; line(0.004, P(a, b), P(a - 0.01, b - L)); g.beginPath(); g.ellipse(...P(a - 0.01, b - L - 0.02), s * 0.017, s * 0.022, 0, 0, TAU); g.fill(); }
  line(0.005, P(-0.34, 0.62), T);
  const K = [P(0.12, 0.44), P(0.5, 0.36), P(1.12, 0.42), P(0.84, 0.5)], sag = P(0.64, 0.13);
  K.forEach(([kx, ky], i) => { g.lineWidth = Math.max(0.7, s * 0.0095); g.beginPath(); g.moveTo(...T); const mx = (T[0] + kx) / 2, my = (T[1] + ky) / 2; g.quadraticCurveTo(mx + (kx - T[0]) * 0.36, my - s * [0.14, 0.05, 0.15, 0.07][i], kx, ky); g.stroke(); });
  // the net: a shallow bowl between the four tips
  const at = (u, v) => { const px = mix(mix(K[0][0], K[1][0], u), mix(K[3][0], K[2][0], u), v), py = mix(mix(K[0][1], K[1][1], u), mix(K[3][1], K[2][1], u), v), d = 16 * u * (1 - u) * v * (1 - v), e = 0.32 * (4 * u * (1 - u) + 4 * v * (1 - v)) * 0.5; return [mix(px, sag[0], d * 0.55), py + (sag[1] - py) * Math.min(1, d * 0.8 + e * 0.6)]; };
  g.strokeStyle = "rgba(4,6,11,.62)"; g.lineWidth = Math.max(0.35, s * 0.0022);
  for (let i = 0; i <= 18; i++) for (const dir of [0, 1]) { g.beginPath(); for (let k = 0; k <= 14; k++) { const q = dir ? at(i / 18, k / 14) : at(k / 14, i / 18); if (k) g.lineTo(...q); else g.moveTo(...q); } g.stroke(); }
}

function city(W, H, hz, k) {
  const c = makeCanvas(W * k, H * k), g = c.getContext("2d"), r = rng(77), S = Math.min(1.35, Math.max(0.78, H / 860));
  const lit = makeCanvas(W * k, H * k), l = lit.getContext("2d");
  g.scale(k, k); l.scale(k, k);
  const light = (x, y, w, h, rgb, a) => { l.fillStyle = `rgba(${rgb},${a})`; l.fillRect(x, y, w, h); };
  const towers = (far, wMin, wMax, hMin, hMax, body, chance, win) => {
    let x = -20;
    while (x < W + 20) {
      const w = mix(wMin, wMax, r()) * S, tall = r() > 0.8 ? 1.28 : 1, h = mix(hMin, hMax, r() ** 1.5) * S * tall, top = hz - h;
      const b = g.createLinearGradient(0, top, 0, hz); b.addColorStop(0, body[0]); b.addColorStop(1, body[1]);
      g.fillStyle = b; g.fillRect(x, top, w, h + 1);
      if (!far) { // roof: parapet, water tanks, a mast
        g.fillRect(x - 0.8, top, w + 1.6, 1.6);
        if (r() > 0.35) g.fillRect(x + w * mix(0.1, 0.5, r()), top - 5 * S, w * 0.3, 5 * S);
        if (r() > 0.5) { const tx = x + w * mix(0.15, 0.8, r()); g.beginPath(); g.ellipse(tx, top - 2.4 * S, 2.2 * S, 2.8 * S, 0, 0, TAU); g.fill(); }
        if (tall > 1) { g.fillRect(x + w * 0.5, top - 15 * S, 0.9, 15 * S); light(x + w * 0.5 - 0.7, top - 16 * S, 2.2, 2.2, "255,64,48", 0.95); }
      }
      const cw = win * 2.3, ch = win * 3, cols = Math.floor((w - 4) / cw), rows = Math.floor((h - 5) / ch), warm = r() > 0.3, stair = r() > 0.55 ? Math.floor(r() * cols) : -1;
      for (let j = 0; j < rows; j++) {
        const floor = chance * mix(0.45, 1.5, r());
        for (let i = 0; i < cols; i++) {
          const st = i === stair;
          if (r() > (st ? 0.9 : floor)) continue;
          const q = warm || st ? WARM[Math.floor(r() * 4)] : COOL[Math.floor(r() * 2)], a = (far ? 0.5 : 0.9) * mix(0.22, 1, r() ** 1.6);
          light(x + 3 + i * cw, top + 4 + j * ch, win * (r() > 0.75 ? 1.7 : 1.05), win * (st ? 0.8 : 1.3), q, a);
        }
      }
      x += w + (far ? -2 : mix(-1, 9, r() ** 2) * S);
    }
  };
  towers(true, 14, 34, 18, 104, ["#131a2a", "#262536"], 0.26, 1.15 * S);
  // haze between the far and the near city
  let q = g.createLinearGradient(0, hz - 120 * S, 0, hz); q.addColorStop(0, "rgba(58,50,66,0)"); q.addColorStop(1, "rgba(98,74,72,.4)"); g.fillStyle = q; g.fillRect(0, hz - 120 * S, W, 120 * S);
  // container cranes of the port, far right
  g.strokeStyle = "#141826"; for (let i = 0; i < 3; i++) { const x = W * 0.8 + i * 34 * S, y = hz; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y - 62 * S); g.moveTo(x + 15 * S, y); g.lineTo(x + 13 * S, y - 62 * S); g.moveTo(x - 30 * S, y - 48 * S); g.lineTo(x + 30 * S, y - 48 * S); g.moveTo(x + 8 * S, y - 82 * S); g.lineTo(x - 28 * S, y - 48 * S); g.moveTo(x + 8 * S, y - 82 * S); g.lineTo(x + 28 * S, y - 48 * S); g.moveTo(x + 3, y - 62 * S); g.lineTo(x + 8 * S, y - 82 * S); g.lineTo(x + 13 * S, y - 62 * S); g.stroke(); light(x + 7 * S, y - 84 * S, 2.2, 2.2, "255,70,50", 0.95); light(x - 30 * S, y - 49 * S, 1.8, 1.8, "255,226,180", 0.8); }
  towers(false, 24, 58, 30, 150, ["#070a12", "#141420"], 0.32, 1.75 * S);
  // the sign on our own roof
  const sx = W * (W < 700 ? 0.7 : 0.62), sy = hz - 128 * S, sw = 58 * S, sh = 17 * S;
  g.fillStyle = "#080b13"; g.fillRect(sx - 7 * S, sy + sh + 7 * S, sw + 14 * S, hz - sy); g.fillRect(sx + 4 * S, sy + sh, 1.4, 8 * S); g.fillRect(sx + sw - 5 * S, sy + sh, 1.4, 8 * S);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) if (r() < 0.34) light(sx - 3 * S + i * 6.6 * S, sy + sh + 13 * S + j * 8 * S, 2.6 * S, 3.2 * S, WARM[Math.floor(r() * 4)], mix(0.3, 0.9, r()));
  l.strokeStyle = "rgba(150,222,255,.98)"; l.lineWidth = 2.5 * S; l.lineJoin = "round";
  for (let i = 0; i < 3; i++) { const x = sx + 3 * S + i * 19 * S, w = 13 * S; l.beginPath(); if (i === 1) { l.roundRect(x, sy, w, sh, 5 * S); l.moveTo(x + w * 0.66, sy + sh * 0.74); l.lineTo(x + w * 1.12, sy + sh * 1.22); } else { l.moveTo(x, sy); l.lineTo(x + w * 0.5, sy); l.quadraticCurveTo(x + w, sy, x + w, sy + sh * 0.5); l.quadraticCurveTo(x + w, sy + sh, x + w * 0.5, sy + sh); l.lineTo(x, sy + sh); l.closePath(); } l.stroke(); }
  // Marine Drive: trees, palms, the lit walkway and the bow bridge
  g.fillStyle = "#06080e";
  for (let x = -10; x < W + 20; x += mix(9, 24, r()) * S) { const h = mix(6, 17, r()) * S; g.beginPath(); g.ellipse(x, hz - h * 0.5, h * 0.95, h * 0.7, 0, 0, TAU); g.fill(); }
  const palms = Math.max(4, Math.round(W / 120)); for (let i = 0; i < palms; i++) palm(g, ((i + mix(0.15, 0.85, r())) / palms) * W, hz + 1, mix(26, 50, r()) * S, mix(-0.16, 0.16, r()), r);
  const bx = W * (W < 700 ? 0.34 : 0.3), bw = 124 * S, bh = 33 * S;
  g.strokeStyle = "#0a0d15"; g.lineWidth = 3 * S; g.beginPath(); g.moveTo(bx, hz - 4 * S); g.quadraticCurveTo(bx + bw / 2, hz - bh * 2, bx + bw, hz - 4 * S); g.stroke(); g.fillStyle = "#0a0d15"; g.fillRect(bx - 12 * S, hz - 9 * S, bw + 24 * S, 5 * S);
  for (let i = 1; i < 30; i++) { const t = i / 30, y = hz - 4 * S - 4 * (bh - 4 * S) * t * (1 - t); light(bx + bw * t - 1, y - 1, 2, 2, "255,232,190", 0.95); if (i % 3 === 0) { g.lineWidth = 0.7; g.beginPath(); g.moveTo(bx + bw * t, y); g.lineTo(bx + bw * t, hz - 6 * S); g.stroke(); } }
  for (let x = 14 * S; x < W; x += mix(30, 44, r()) * S) { g.fillStyle = "#0a0c12"; g.fillRect(x - 0.5, hz - 17 * S, 1.1, 17 * S); light(x - 2, hz - 18.5 * S, 4, 2.6, "255,214,150", 1); }
  g.fillStyle = "#0b0c12"; g.fillRect(0, hz - 3 * S, W, 4 * S);
  // light spreads: the windows and lamps over softer and softer copies of themselves
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "lighter"; g.imageSmoothingQuality = "high";
  let from = lit; for (const [f, a] of [[3, 0.55], [9, 0.75], [26, 0.95]]) { const s = makeCanvas(Math.max(1, (W * k) / f), Math.max(1, (H * k) / f)), d = s.getContext("2d"); d.imageSmoothingQuality = "high"; d.drawImage(from, 0, 0, s.width, s.height); g.globalAlpha = a; g.drawImage(s, 0, 0, W * k, H * k); from = s; }
  g.globalAlpha = 1; g.drawImage(lit, 0, 0);
  return c;
}

/** People on the walkway in front of us, a little out of focus, some of them filming. */
function crowd(W, H, k) {
  const c = makeCanvas(W * k, H * k), g = c.getContext("2d"), r = rng(5), u = Math.min(1.9, Math.max(1, H / 720)) * (W < 700 ? 1.02 : 1.5);
  g.scale(k, k);
  const person = (x, base, s) => {
    g.fillStyle = g.strokeStyle = "#030409"; g.lineCap = "round";
    const hx = x + (r() - 0.5) * s * 0.3, hy = base - s * 1.72, hr = s * 0.37, hair = r();
    g.beginPath(); g.moveTo(x - s * 1.05, H + 4); g.bezierCurveTo(x - s * 1.06, base - s * 0.62, x - s * 0.86, base - s * 0.98, x - s * 0.3, base - s * 1.13); g.lineTo(hx - s * 0.15, hy + hr * 0.7); g.lineTo(hx + s * 0.15, hy + hr * 0.7); g.lineTo(x + s * 0.3, base - s * 1.13); g.bezierCurveTo(x + s * 0.86, base - s * 0.98, x + s * 1.06, base - s * 0.62, x + s * 1.05, H + 4); g.fill();
    g.beginPath(); g.ellipse(hx, hy, hr * 0.86, hr * 1.12, 0, 0, TAU); g.fill();
    if (hair < 0.3) { g.beginPath(); g.moveTo(hx - hr * 0.98, hy - hr * 0.2); g.bezierCurveTo(hx - hr * 1.1, hy - hr * 1.5, hx + hr * 1.1, hy - hr * 1.5, hx + hr * 0.98, hy - hr * 0.2); g.lineTo(hx + hr * 1.05, hy + hr * 2); g.lineTo(hx - hr * 1.05, hy + hr * 2); g.fill(); } else if (hair < 0.42) { g.beginPath(); g.arc(hx + hr * 0.2, hy - hr * 1.25, hr * 0.42, 0, TAU); g.fill(); } else if (hair < 0.56) { g.beginPath(); g.ellipse(hx, hy - hr * 0.62, hr * 1.02, hr * 0.62, 0, Math.PI, TAU); g.fill(); g.fillRect(hx - hr * 1.45, hy - hr * 0.68, hr * 1.5, hr * 0.17); } else for (let i = 0; i < 16; i++) { const a = Math.PI + (i / 15) * Math.PI; g.beginPath(); g.arc(hx + Math.cos(a) * hr * 0.8, hy - hr * 0.28 + Math.sin(a) * hr * 0.86, hr * 0.26, 0, TAU); g.fill(); }
    if (r() < 0.46) { // arm up with a phone
      const d = r() < 0.5 ? -1 : 1, ex = x + d * s * 1.12, ey = base - s * 1.42, px = x + d * s * 0.72, py = base - s * 2.5; g.lineWidth = s * 0.27; g.lineJoin = "round"; g.beginPath(); g.moveTo(x + d * s * 0.72, base - s * 0.86); g.lineTo(ex, ey); g.lineWidth = s * 0.21; g.lineTo(px, py + s * 0.16); g.stroke();
      const pw = s * 0.62, ph = s * 0.33; g.beginPath(); g.roundRect(px - pw / 2, py - ph / 2, pw, ph, s * 0.05); g.fill(); const q = g.createLinearGradient(0, py - ph / 2, 0, py + ph / 2); q.addColorStop(0, "#2a3350"); q.addColorStop(0.55, "#46507a"); q.addColorStop(1, "#8d7f86"); g.fillStyle = q; g.beginPath(); g.roundRect(px - pw / 2 + s * 0.035, py - ph / 2 + s * 0.03, pw - s * 0.07, ph - s * 0.06, s * 0.03); g.fill();
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; g.fillStyle = "rgba(255,226,170,.95)"; g.fillRect(px + Math.cos(a) * ph * 0.26 - s * 0.012, py - ph * 0.08 + Math.sin(a) * ph * 0.24, s * 0.03, s * 0.03); }
    }
  };
  for (const [gap, s, y] of [[37, 16, 0.985], [64, 25, 1.02]]) for (let x = -10; x < W + 30; x += gap * u * mix(0.72, 1.5, r())) if (r() > 0.1) person(x, H * y + mix(-4, 7, r()) * u, s * u * mix(0.86, 1.12, r()));
  const soft = makeCanvas(Math.ceil((W * k) / 2), Math.ceil((H * k) / 2)), d = soft.getContext("2d"); d.imageSmoothingQuality = "high"; d.drawImage(c, 0, 0, soft.width, soft.height);
  return soft;
}

/* ───────── every frame ───────── */
const FULL = "layout(location=0) in vec2 aC; out vec2 vUv; void main(){ vUv = aC; gl_Position = vec4(aC.x * 2. - 1., 1. - aC.y * 2., 0., 1.); }";
const LIGHTS = "const int N = 6; uniform vec4 uL[N]; uniform vec3 uLc[N]; uniform vec2 uSize; uniform float uTime; uniform sampler2D uNoise;\n";

export function createNight(canvas, init) {
  const R = createRenderer(canvas, ["glow", "puff0", "puff1"]);
  if (!R) return null;
  const { gl } = R;
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  const sky = program(gl, FULL, `in vec2 vUv; ${LIGHTS} uniform float uHz; out vec4 o;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 px = vUv * uSize; float y = vUv.y / uHz;
  vec3 c = mix(vec3(.012, .018, .042), vec3(.03, .038, .078), smoothstep(0., .6, y));
  c = mix(c, vec3(.115, .085, .098), smoothstep(.5, 1.04, y) * .85);                 // the town's own glow
  vec2 g = floor(px / 3.2), f = fract(px / 3.2) - .5; float s = h2(g);
  c += step(.9965, s) * exp(-dot(f, f) * 14.) * (1. - smoothstep(.25, .8, y)) * vec3(.62, .68, .8) * (.6 + .4 * sin(uTime * 1.7 + s * 900.));
  vec2 q = px * vec2(.00042, .00105) + vec2(uTime * .0011, 0.);
  float n = texture(uNoise, q).r * .55 + texture(uNoise, q * 2.4 + .3).r * .3 + texture(uNoise, q * 5.3 - uTime * .0009).r * .15;
  float cl = smoothstep(.42, .78, n) * smoothstep(1.05, .35, y);
  c += cl * vec3(.028, .026, .036);
  for (int i = 0; i < N; i++) { vec2 d = (px - uL[i].xy) / uL[i].z; float r2 = dot(d, d); c += uLc[i] * uL[i].w * (.045 / (1. + r2 * .6) + cl * .23 / (1. + r2 * .3)); }
  o = vec4(c, 1.);
}`);
  const town = program(gl, FULL, `in vec2 vUv; ${LIGHTS} uniform sampler2D uTex; uniform vec3 uAmb; out vec4 o;
void main(){
  vec4 t = texture(uTex, vUv); vec2 px = vUv * uSize;
  float b = max(t.r, max(t.g, t.b)), tw = texture(uNoise, px * .021 + vec2(uTime * .06, uTime * .043)).r;  // warm air makes distant lights shimmer
  t.rgb *= mix(1., .74 + .56 * tw, smoothstep(.25, .8, b));
  t.rgb += t.a * uAmb * .05;
  o = t;
}`);
  const last = program(gl, FULL, `in vec2 vUv; ${LIGHTS} uniform sampler2D uTex, uFore; uniform float uHz; uniform vec3 uAmb; out vec4 o;
float ns(vec2 p){ return texture(uNoise, p).r - .5; }
vec3 above(float x, float y){ return texture(uTex, vec2(x, 1. - y)).rgb; }
void main(){
  vec3 c; vec2 px = vUv * uSize;
  if (vUv.y < uHz) c = above(vUv.x, vUv.y);
  else {
    float d = (vUv.y - uHz) / (1. - uHz), z = 1. / (d + .045);                         // z: how far out on the water
    vec2 p = vec2((vUv.x - .5) * uSize.x * .0011 * z, z * .16);
    float a = ns(p * vec2(1., 2.6) + vec2(uTime * .011, uTime * .034)), b = ns(p * vec2(2.7, 7.4) + vec2(-uTime * .024, uTime * .062)), e = ns(p * vec2(6.5, 17.) + vec2(uTime * .04, uTime * .12));
    float w = a * .5 + b * .34 + e * .24, amp = mix(.05, 1., smoothstep(0., .75, d));
    c = vec3(0.); float sum = 0.;
    for (int i = 0; i < 7; i++) {                                                      // each ripple shows a different strip of the sky: long broken streaks
      float k = float(i) / 6. - .5, my = d * (1. - uHz) * (1. + .95 * d) * (1. + k * .6 * amp) + (w * .1 + k * .022) * amp;
      float g = 1. - abs(k) * 1.1; c += above(vUv.x + (w * .032 + e * k * .03) * amp, uHz - abs(my) - .0015) * g; sum += g;
    }
    c /= sum;
    float slope = clamp(.5 + w * 1.9, 0., 1.);
    c *= mix(.86, .72, d) * mix(.62, 1.3, slope) * vec3(.88, .95, 1.);
    c += vec3(.008, .012, .022) + pow(max(slope - .62, 0.) * 2.4, 3.) * uAmb * .16 * smoothstep(0., .3, d);
    c = mix(c, vec3(.05, .042, .05), smoothstep(.03, 0., d) * .5);
  }
  vec4 f = texture(uFore, vUv); float up = texture(uFore, vUv - vec2(0., 3. / uSize.y)).a;  // light from above catches heads and shoulders
  c = c * (1. - f.a) + f.rgb + clamp(f.a - up, 0., 1.) * (uAmb * .4 + vec3(.03, .028, .034)) + f.a * uAmb * .012;
  vec2 v = vUv - .5; c *= 1. - dot(v, v) * .42;
  c += (fract(sin(dot(px + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;  // a little grain, and no bands in the dark sky
  o = vec4(max(c, 0.), 1.);
}`);

  let w = 1, h = 1, k = 1, hz = 0.72, fbo = null, tex = {}, show = null, raf = 0, running = false, dead = false, prev = 0, t = 0, finale = -1, msLeft = init.msLeft ?? 36e5;
  const S = { w, h, t: 0, nav: 0, density: 1, energy: 1, fade: 1, dark: true, wind: (x, y) => 11 + 7 * Math.sin(y * 0.01 + t * 0.2) };
  const upload = (src, mip) => { const q = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, q); if (src) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, Math.round(w * k), Math.round(h * k), 0, gl.RGBA, gl.UNSIGNED_BYTE, null); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return q; };

  const pace = () => { // seconds between volleys
    if (finale >= 0) { const a = t - finale; return a < 25 ? 0.42 : 2.6; }
    const s = msLeft / 1000; return s > 3600 ? 3.4 : s > 600 ? 2.7 : s > 60 ? 2.1 : s > 10 ? 1.3 : 0.75;
  };
  function build() {
    Object.values(tex).forEach((q) => gl.deleteTexture(q)); if (fbo) gl.deleteFramebuffer(fbo);
    hz = w < 700 ? 0.735 : 0.75;
    const town1 = city(w, h, h * hz, k);
    const net = town1.getContext("2d"); net.setTransform(k, 0, 0, k, 0, 0); net.globalCompositeOperation = "source-over"; net.globalAlpha = 1;
    const ns = Math.min(h * 0.27, w * 0.5); fishingNet(net, w < 700 ? w * 0.045 : w * 0.08, h * hz + 2, ns); if (w > 900) fishingNet(net, w * 0.08 + ns * 1.45, h * hz + 2, ns * 0.72);
    tex = { town: upload(town1), fore: upload(crowd(w, h, k)), scene: upload(null) };
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.scene, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    Object.assign(S, { w, h });
    show = fireworks(S, R, { gold: 0.24, size: w < 700 ? 1.12 : 1.2, ground: h * hz - 6, band: [h * 0.12, h * (w < 700 ? 0.44 : 0.42)], max: w < 700 ? 9 : 14, pace });
  }

  const L = new Float32Array(24), Lc = new Float32Array(18), amb = [0, 0, 0];
  function lamps() {
    L.fill(0); Lc.fill(0); amb.fill(0);
    show.air.map(({ s, t: a }) => ({ s, i: Math.exp(-a * 4) * 1.1 + 0.62 * Math.exp(-a * 1.25) })).sort((a, b) => b.i - a.i).slice(0, 6).forEach(({ s, i }, n) => {
      L.set([s.x, s.y, s.R * 1.7, i], n * 4); Lc.set(s.a, n * 3); for (let q = 0; q < 3; q++) amb[q] += s.a[q] * i * 0.42;
    });
  }
  const pass = (prog, set) => {
    gl.useProgram(prog.p); const { u } = prog;
    if (u["uL[0]"]) gl.uniform4fv(u["uL[0]"], L); if (u["uLc[0]"]) gl.uniform3fv(u["uLc[0]"], Lc);
    if (u.uSize) gl.uniform2f(u.uSize, w, h); if (u.uTime) gl.uniform1f(u.uTime, t % 600); if (u.uNoise) gl.uniform1i(u.uNoise, 1); if (u.uHz) gl.uniform1f(u.uHz, hz); if (u.uAmb) gl.uniform3fv(u.uAmb, amb);
    set?.(u); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
  };
  const bind = (unit, q) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, q); };
  function step(dt) { t += dt; S.t = t; show.step(dt); }
  function draw() {
    lamps();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    R.begin(w, h, k, 1, t);
    pass(sky);
    show.draw(); R.end();
    bind(2, tex.town); pass(town, (u) => gl.uniform1i(u.uTex, 2));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bind(2, tex.scene); bind(3, tex.fore);
    pass(last, (u) => { gl.uniform1i(u.uTex, 2); gl.uniform1i(u.uFore, 3); });
    gl.activeTexture(gl.TEXTURE0);
  }
  const raise = typeof requestAnimationFrame === "function" ? requestAnimationFrame.bind(globalThis) : (fn) => setTimeout(() => fn(performance.now()), 16);
  const drop = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame.bind(globalThis) : clearTimeout;
  let slow = 0;
  const frame = (ts) => {
    raf = raise(frame);
    const gap = ts - prev; if (gap < 14) return; prev = ts;
    slow = gap < 200 ? Math.max(0, slow + (gap > 26 ? 1 : -0.5)) : slow;
    if (slow > 90 && k > 0.75) { slow = 0; k = Math.max(0.75, k * 0.75); build(); }   // a phone that can't keep up gets a softer picture, not a slower one
    step(Math.min(0.05, gap / 1000)); draw();
  };
  const api = {
    start() { if (running || dead) return; if (init.still) { api.advance(3.1); return; } running = true; prev = performance.now() - 16; raf = raise(frame); },
    stop() { running = false; drop(raf); },
    advance(s, dt = 1 / 60) { for (let q = 0; q < s; q += dt) step(dt); draw(); },
    handle(m) {
      if (m.type === "resize") { if (Math.abs(m.w - w) > 1 || Math.abs(m.h - h) > 90) { w = m.w; h = m.h; k = Math.min(m.dpr || 1, k); build(); if (init.still) api.advance(3.1); } }
      else if (m.type === "update") { msLeft = m.msLeft ?? msLeft; if (m.party && finale < 0) { finale = t; show.volley(w < 700 ? 4 : 7); if (init.still) api.advance(1.7); } }
      else if (m.type === "run") { if (m.on) api.start(); else api.stop(); }
      else if (m.type === "stop") api.destroy();
    },
    destroy() { if (dead) return; api.stop(); dead = true; R.free(); },
  };
  w = init.w; h = init.h; k = Math.min(init.dpr || 1, 1.5);
  build();
  return api;
}
