/**
 * WebGL side of the festival effects: one texture with every painted sprite, and five small programs.
 *   sprites    flat pieces (flakes, bulbs, lanterns, smoke), all drawn in one call
 *   petals     curved, two-sided pieces lit in 3D, so they flash and darken as they turn over
 *   fireworks  whole shells worked out on the GPU from the time since they burst (drag, gravity, burning trails)
 *   flames     lamp flames shaped by moving noise
 *   fog        low mist drifting over the bottom edge
 * Colours are premultiplied; "add" 1 means the piece only adds light (glow, sparks).
 */
import { makeCanvas, paintSprite, rng, SPRITES } from "./paint";

const HEAD = "#version 300 es\nprecision highp float;\n";
const CLIP = "vec4 clip(vec2 p){ return vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.); }\n";

export function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, HEAD + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`fx shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`fx link: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

/** Pack the named sprites into one mipmapped texture. */
export function buildAtlas(gl, names) {
  const pad = 8, W = 1024;
  const list = [...new Set(names)].filter((n) => SPRITES[n]).sort((a, b) => SPRITES[b].h - SPRITES[a].h);
  const at = {};
  let x = pad, y = pad, row = 0;
  for (const n of list) {
    const { w, h } = SPRITES[n];
    if (x + w + pad > W) { x = pad; y += row + pad; row = 0; }
    at[n] = [x, y, w, h];
    x += w + pad; row = Math.max(row, h);
  }
  const H = Math.max(64, y + row + pad);
  const c = makeCanvas(W, H), g = c.getContext("2d");
  for (const n of list) paintSprite(g, n, ...at[n]);
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
  const uv = {};
  for (const n of list) { const [sx, sy, w, h] = at[n]; uv[n] = [sx / W, sy / H, (sx + w) / W, (sy + h) / H]; }
  return { tex, uv };
}

/** Seamless noise used by flames and fog. */
function noiseTexture(gl) {
  const N = 128, d = new Uint8Array(N * N), r = rng(91);
  const grids = [4, 8, 16, 32].map((n) => ({ n, v: Float32Array.from({ length: n * n }, r) }));
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, a = 0.5;
    for (const { n, v: g } of grids) {
      const fx = (x / N) * n, fy = (y / N) * n, ix = Math.floor(fx), iy = Math.floor(fy), tx = smooth(fx - ix), ty = smooth(fy - iy);
      const at = (i, j) => g[((iy + j) % n) * n + ((ix + i) % n)];
      v += a * ((at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty);
      a *= 0.5;
    }
    d[y * N + x] = Math.max(0, Math.min(255, (v / 0.9375) * 255));
  }
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.activeTexture(gl.TEXTURE0);
  return tex;
}

/** Instanced quads (or a small grid) fed from one growing Float32Array. attrs = sizes of the per-instance vectors. */
function instances(gl, attrs, grid = 1) {
  const stride = attrs.reduce((a, b) => a + b, 0);
  const vao = gl.createVertexArray(), quad = gl.createBuffer(), idx = gl.createBuffer(), buf = gl.createBuffer();
  const verts = [], tri = [], n = grid + 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) verts.push(x / grid, y / grid);
  for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) { const a = y * n + x; tri.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tri), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  let off = 0;
  attrs.forEach((size, i) => {
    gl.enableVertexAttribArray(i + 1);
    gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, stride * 4, off * 4);
    gl.vertexAttribDivisor(i + 1, 1);
    off += size;
  });
  gl.bindVertexArray(null);
  const self = {
    data: new Float32Array(stride * 256), n: 0, stride,
    /** Offset of a fresh instance in `data`. */
    next() {
      const o = self.n * stride;
      if (o + stride > self.data.length) { const bigger = new Float32Array(self.data.length * 2); bigger.set(self.data); self.data = bigger; }
      self.n++;
      return o;
    },
    draw() {
      if (!self.n) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, self.data.subarray(0, self.n * stride), gl.DYNAMIC_DRAW);
      gl.drawElementsInstanced(gl.TRIANGLES, tri.length, gl.UNSIGNED_SHORT, 0, self.n);
      self.n = 0;
    },
    bare(count) { gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, tri.length, gl.UNSIGNED_SHORT, 0, count); },
    free() { gl.deleteVertexArray(vao); [quad, idx, buf].forEach((b) => gl.deleteBuffer(b)); },
  };
  return self;
}

export function createRenderer(canvas, names) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  const { tex, uv } = buildAtlas(gl, names);
  const noise = noiseTexture(gl);
  const view = { w: 1, h: 1, glow: 1, t: 0 };

  const sprite = { ...program(gl, `
layout(location=0) in vec2 aC; layout(location=1) in vec4 aBox; layout(location=2) in vec4 aRot; layout(location=3) in vec4 aUv; layout(location=4) in vec4 aCol; layout(location=5) in vec2 aFx;
uniform vec2 uView; uniform float uGlow; out vec2 vUv; out vec4 vCol; flat out vec2 vFx;
${CLIP}
void main(){
  vec2 q = (aC - .5 - aRot.yz) * aBox.zw; q.x += aFx.y * q.y;
  float s = sin(aRot.x), c = cos(aRot.x);
  gl_Position = clip(aBox.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c));
  vUv = mix(aUv.xy, aUv.zw, aC); vCol = aCol; vFx = vec2(aRot.w * uGlow, aFx.x);
}`, `
in vec2 vUv; in vec4 vCol; flat in vec2 vFx; uniform sampler2D uTex; out vec4 o;
void main(){ vec4 t = texture(uTex, vUv, vFx.y); o = vec4(t.rgb * vCol.rgb, t.a * (1. - vFx.x)) * vCol.a; }`), mesh: instances(gl, [4, 4, 4, 4, 2]) };

  const petal = { ...program(gl, `
layout(location=0) in vec2 aC; layout(location=1) in vec4 aBox; layout(location=2) in vec4 aE1; layout(location=3) in vec4 aE2; layout(location=4) in vec4 aUv; layout(location=5) in vec4 aCol; layout(location=6) in vec3 aForm;
uniform vec2 uView; out vec2 vUv; out vec3 vN; out vec4 vCol; flat out vec3 vM;
${CLIP}
void main(){
  vec2 q = aC - .5;
  float tip = .5 - q.y;
  // cupped across, curled back at the tip
  float z = aForm.x * q.x * q.x * 1.1 + aForm.y * tip * tip * .42;
  vec3 n = normalize(vec3(-aForm.x * q.x * 2.2, aForm.y * tip * .84, 1.));
  vec3 e1 = aE1.xyz, e2 = aE2.xyz, e3 = cross(e1, e2);
  vec3 P = e1 * q.x * aBox.z + e2 * q.y * aBox.w + e3 * z * aBox.z;
  vN = e1 * n.x + e2 * n.y + e3 * n.z;
  gl_Position = clip(aBox.xy + P.xy * (1. + P.z * .0016));
  vUv = mix(aUv.xy, aUv.zw, aC); vCol = vec4(aCol.rgb, aE2.w); vM = vec3(aE1.w, aCol.a, aForm.z);
}`, `
in vec2 vUv; in vec3 vN; in vec4 vCol; flat in vec3 vM; uniform sampler2D uTex; uniform float uGlow; out vec4 o;
const vec3 L = vec3(-.36, -.72, .593);
void main(){
  vec4 t = texture(uTex, vUv, vM.z);
  if (t.a < .01) discard;
  vec3 n = normalize(vN); float side = n.z < 0. ? -1. : 1.; n *= side;
  float d = dot(n, L), lit = max(d, 0.), thru = max(-d, 0.);
  vec3 base = t.rgb * vCol.rgb * (side < 0. ? .86 : 1.);
  vec3 c;
  if (vM.x > .75) {                       // foil: mirrors a bright room as it turns
    vec3 r = reflect(vec3(0., 0., -1.), n);
    float room = smoothstep(.15, .95, sin(r.x * 6. + r.y * 4.) * .5 + .5) + pow(max(dot(r, L), 0.), 18.) * 1.6;
    c = base * (mix(.62, .28, uGlow) + 1.05 * room) + t.a * vec3(1., .98, .92) * pow(max(dot(r, L), 0.), 40.);
  } else {
    c = base * (mix(.86, .5, uGlow) + .62 * lit) + base * base * thru * vM.y;   // light glowing through a thin petal
    c += t.a * pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 26.) * vM.x;
  }
  o = vec4(c, t.a) * vCol.a;
}`), mesh: instances(gl, [4, 4, 4, 4, 4, 3], 4) };

  const shell = { ...program(gl, `
layout(location=0) in vec2 aC;
uniform vec2 uView, uAt; uniform vec4 uMove, uLook, uKind; uniform float uT, uSeed; uniform vec3 uA, uB;
out vec2 vQ; out vec3 vCol; flat out vec3 vS;
float h(float n){ return fract(sin(n * 12.9898 + uSeed * 78.233) * 43758.5453); }
// radius, drag, gravity, wind | trail seconds, sparks per trail, size, stars | life, strobe, ring, droop
vec2 fly(vec3 d, float v, float t){
  float k = uMove.y, e = 1. - exp(-k * t);
  vec2 p = d.xy * v * e;
  p += vec2(uMove.w, uMove.z / k) * (t - e / k);
  return p * (1. + d.z * e * .14);
}
${CLIP}
void main(){
  float id = float(gl_InstanceID), i = floor(id / uLook.y), k = id - i * uLook.y;
  float z = 1. - 2. * (i + .5) / uLook.w, r = sqrt(max(0., 1. - z * z)), a = i * 2.39996 + uSeed * 6.28;
  vec3 d = vec3(r * cos(a), z, r * sin(a));
  if (uKind.z > .5) { float b = i / uLook.w * 6.2832; d = vec3(cos(b), sin(b) * .42, sin(b) * .9); float q = uSeed * 3.; d.xy = mat2(cos(q), sin(q), -sin(q), cos(q)) * d.xy; }
  d = normalize(d + (vec3(h(i), h(i + 9.7), h(i + 23.1)) - .5) * (uKind.z > .5 ? .05 : .5));
  float v = uMove.x * (.88 + .2 * h(i + 41.)), life = uKind.x * (.78 + .4 * h(i + 57.)), step1 = uLook.x / uLook.y;
  float t0 = uT - k * step1, t1 = max(0., t0 - step1), age = k * step1;
  vec2 A = fly(d, v, max(t0, 0.)), B = fly(d, v, t1);
  A.y += uKind.w * age * age; B.y += uKind.w * (age + step1) * (age + step1);
  float on = step(.0001, t0) * step(t1, life), f = 1. - k / uLook.y;
  float b = k < .5 ? smoothstep(life, life * .72, t0) + .25 : f * f * (.4 + .5 * h(i * 7. + floor(t0 * 24.)));
  b *= mix(1., step(.5, fract(h(i + 3.) * 9. + uT * (8. + 5. * h(i + 5.)))) * 1.7, uKind.y * smoothstep(.35, .6, uT / life));
  vec3 c = mix(vec3(1., .94, .8), uA, smoothstep(0., .12, t0));
  c = mix(c, uB, smoothstep(.5, .75, t0 / life));
  c = mix(c, vec3(1., .6, .24), clamp(uLook.x - .3, 0., .6) * (1. - f));
  float rad = uLook.z * (k < .5 ? 1. : .62 * f + .16);
  vec2 D = A - B; float len = length(D); D = len > .01 ? D / len : vec2(0., 1.);
  float R = rad * 3.;
  vec2 q = vec2(mix(-R, len + R, aC.x), (aC.y * 2. - 1.) * R);
  gl_Position = on * b < .004 ? vec4(2., 2., 0., 1.) : clip(uAt + B + D * q.x + vec2(-D.y, D.x) * q.y);
  vQ = q; vCol = c * b; vS = vec3(len, rad, k < .5 ? 1. : .25);
}`, `
in vec2 vQ; in vec3 vCol; flat in vec3 vS; uniform float uGlow, uGain; out vec4 o;
void main(){
  float x = length(vQ - vec2(clamp(vQ.x, 0., vS.x), 0.)) / vS.y;
  float core = exp(-x * x * 2.4), halo = exp(-x * 1.7) * .3;
  float white = pow(core, 5.) * vS.z * .5 * max(vCol.r, max(vCol.g, vCol.b)) * uGlow;
  vec3 c = vCol * (core * 1.05 + halo) + white;
  // partly solid, so the colour of the salt survives on a grey sky instead of washing out
  o = vec4(c, max(c.r, max(c.g, c.b)) * mix(1., .72, uGlow)) * uGain;
}`), mesh: instances(gl, []) };

  const flame = { ...program(gl, `
layout(location=0) in vec2 aC; layout(location=1) in vec4 aBox; layout(location=2) in vec4 aP;
uniform vec2 uView; out vec2 vQ; flat out vec4 vP;
${CLIP}
void main(){ gl_Position = clip(aBox.xy + vec2((aC.x - .5) * aBox.z, (aC.y - 1.) * aBox.w)); vQ = vec2(aC.x * 2. - 1., 1. - aC.y); vP = aP; }`, `
in vec2 vQ; flat in vec4 vP; uniform sampler2D uNoise; uniform float uTime, uGlow; out vec4 o;
void main(){                               // vP: seed, strength, lean, flicker
  float y = vQ.y / vP.w, x = vQ.x;
  float n = texture(uNoise, vec2(vP.x + x * .1, vP.x * 3. + y * .3 - uTime * .62)).r - .5;
  float m = texture(uNoise, vec2(vP.x * 5. + x * .2, y * .7 - uTime * 1.5)).r - .5;
  x += vP.z * y * y + (n * .8 + m * .3) * y * y * .8;
  float w = .5 * pow(max(y, 0.) + .02, .42) * pow(max(1. - y, 0.), .72);
  float d = abs(x) / max(w, .001);
  float a = smoothstep(1., .55, d) * step(y, 1.) * smoothstep(0., .06, y);
  float hot = smoothstep(1., .1, d) * smoothstep(1.05, .2, y);
  vec3 c = mix(vec3(1., .42, .06), vec3(1., .8, .34), smoothstep(.15, .7, hot));
  c = mix(c, vec3(1., .97, .82), smoothstep(.55, 1., hot));
  c = mix(c, vec3(.35, .32, .75), smoothstep(.16, .02, y) * .55);
  a *= mix(.35, 1., smoothstep(.02, .2, y)) * vP.y;
  o = vec4(c * a, a * (1. - .5 * uGlow));
}`), mesh: instances(gl, [4, 4]) };

  const fog = { ...program(gl, `
layout(location=0) in vec2 aC; uniform vec2 uView; uniform vec4 uBox; out vec2 vP; out vec2 vQ;
${CLIP}
void main(){ vQ = aC; vP = uBox.xy + aC * uBox.zw; gl_Position = clip(vP); }`, `
in vec2 vP; in vec2 vQ; uniform sampler2D uNoise; uniform float uTime, uGain; uniform vec3 uCol; out vec4 o;
void main(){
  vec2 p = vP * vec2(.0011, .0026);
  float a = texture(uNoise, p + vec2(uTime * .012, 0.)).r, b = texture(uNoise, p * 2.3 - vec2(uTime * .02, uTime * .004)).r, c = texture(uNoise, p * 5.1 + vec2(uTime * .03, 0.)).r;
  float f = a * .55 + b * .3 + c * .15;
  float h = 1. - vQ.y;                     // thins out with height, with a ragged top
  float d = smoothstep(.36, .82, f + (.42 - h) * .6) * smoothstep(1., .55, h) * smoothstep(0., .2, h);
  o = vec4(uCol, 1.) * d * uGain;
}`), mesh: instances(gl, []) };

  let open = null;
  const use = (prog) => {
    if (open === prog) return;
    flush();
    gl.useProgram(prog.p);
    gl.uniform2f(prog.u.uView, view.w, view.h);
    if (prog.u.uGlow) gl.uniform1f(prog.u.uGlow, view.glow);
    if (prog.u.uTime) gl.uniform1f(prog.u.uTime, view.t);
    if (prog.u.uTex) gl.uniform1i(prog.u.uTex, 0);
    if (prog.u.uNoise) gl.uniform1i(prog.u.uNoise, 1);
    open = prog;
  };
  function flush() { if (open?.mesh.stride) open.mesh.draw(); }

  return {
    gl, uv,
    begin(w, h, dpr, glow, t) {
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.clear(gl.COLOR_BUFFER_BIT);
      Object.assign(view, { w, h, glow, t });
      open = null;
    },
    end() { flush(); open = null; gl.bindVertexArray(null); },
    /** Flat piece. px, py: turning point as a fraction of its size from the middle (0, -0.5 = top edge). */
    sprite(name, x, y, w, h, { rot = 0, px = 0, py = 0, add = 0, r = 1, g = 1, b = 1, a = 1, blur = 0, shear = 0 } = {}) {
      if (a <= 0.003) return;
      use(sprite);
      const m = sprite.mesh, o = m.next(), d = m.data, q = uv[name];
      d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h; d[o + 4] = rot; d[o + 5] = px; d[o + 6] = py; d[o + 7] = add;
      d[o + 8] = q[0]; d[o + 9] = q[1]; d[o + 10] = q[2]; d[o + 11] = q[3]; d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = a; d[o + 16] = blur; d[o + 17] = shear;
    },
    /** Curved piece turned in space: e1, e2 are where its width and height directions point. */
    petal(name, x, y, w, h, e, k, tint, a, blur) {
      use(petal);
      const m = petal.mesh, o = m.next(), d = m.data, q = uv[name];
      d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h; d[o + 4] = e[0]; d[o + 5] = e[1]; d[o + 6] = e[2]; d[o + 7] = k.gloss;
      d[o + 8] = e[3]; d[o + 9] = e[4]; d[o + 10] = e[5]; d[o + 11] = a; d[o + 12] = q[0]; d[o + 13] = q[1]; d[o + 14] = q[2]; d[o + 15] = q[3];
      d[o + 16] = tint[0]; d[o + 17] = tint[1]; d[o + 18] = tint[2]; d[o + 19] = k.back; d[o + 20] = k.cup; d[o + 21] = k.curl; d[o + 22] = blur;
    },
    /** One burst shell, t seconds after it opened. */
    shell(s, t, gain) {
      use(shell);
      const { u } = shell;
      gl.uniform2f(u.uAt, s.x, s.y);
      gl.uniform4f(u.uMove, s.R, s.drag, s.g, s.wind);
      gl.uniform4f(u.uLook, s.trail, s.segs, s.size, s.stars);
      gl.uniform4f(u.uKind, s.life, s.strobe, s.ring, s.droop);
      gl.uniform1f(u.uT, t); gl.uniform1f(u.uSeed, s.seed); gl.uniform1f(u.uGain, gain);
      gl.uniform3fv(u.uA, s.a); gl.uniform3fv(u.uB, s.b);
      shell.mesh.bare(s.stars * s.segs);
    },
    flame(x, y, w, h, seed, strength, lean, tall) {
      use(flame);
      const m = flame.mesh, o = m.next(), d = m.data;
      d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h; d[o + 4] = seed; d[o + 5] = strength; d[o + 6] = lean; d[o + 7] = tall;
    },
    fog(x, y, w, h, col, gain) {
      use(fog);
      gl.uniform4f(fog.u.uBox, x, y, w, h); gl.uniform3fv(fog.u.uCol, col); gl.uniform1f(fog.u.uGain, gain);
      fog.mesh.bare(1);
    },
    free() {
      [sprite, petal, shell, flame, fog].forEach((q) => { q.mesh.free(); gl.deleteProgram(q.p); });
      gl.deleteTexture(tex); gl.deleteTexture(noise);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
