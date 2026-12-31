/**
 * Things the visitor holds or sees up close: the controller, a drink, water and foam at the basin, the line that helps
 * to aim, and the dots over everything that can be used.
 */
import * as THREE from "three";
import { padShape } from "../people/handShape.js";
import { soft } from "../people/hands.js";
import { FIXTURES } from "../layout.js";
import { work } from "../work.js";
import { SHELF } from "./building.js";
import { Builder } from "./builder.js";
import { canvasTexture } from "./materials.js";

const PI = Math.PI, FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";

/** Something small put together with the builder, lit like everything that moves. */
function small(mats, fn) {
  const b = new Builder(2), g = new THREE.Group();
  b.tag = "#air"; b.step = 9; fn(b); b.meshes(mats.get, g);
  return g;
}

/** The controller: x right, y out of its buttons, −z away from the player.  `press` moves the sticks and triggers. */
export async function makePad(mats, fine) {
  const shell = new THREE.Mesh(soft(await work("pad", fine)), mats.air({ vertexColors: true, roughness: 0.42 })), group = new THREE.Group();
  const top = (x, z) => { let lo = 0, hi = 0.04; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (padShape(x, m, z) < 0) lo = m; else hi = m; } return lo; };
  const ink = ["satin", "#14171a"], shine = ["gloss", "#101214"], light = ["satin", "#dfe4e9"], key = ["gloss", "#c3ccd4"];
  group.add(shell, small(mats, (b) => {
    const touch = top(0, -0.022); b.soft(light, 0.052, 0.004, 0.027, 0.0016, 0, touch, -0.022, 0.04); for (const s of [-1, 1]) b.box(["glow", "#4aa8ff"], 0.0016, 0.002, 0.026, s * 0.0275, touch + 0.0012, -0.022, 0.04);
    for (const s of [-1, 1]) b.cyl(shine, 0.0128, 0.0136, 0.003, 26, s * 0.028, top(s * 0.028, 0.018) + 0.0002, 0.018);
    b.cyl(shine, 0.0045, 0.0045, 0.003, 18, 0, top(0, 0.012), 0.012); for (const s of [-1, 1]) b.soft(ink, 0.0028, 0.002, 0.0075, 0.0009, s * 0.0335, top(s * 0.0335, -0.024) + 0.0002, -0.024, 0, s * 0.12);
    for (const [x, z] of [[0, -0.0085], [0, 0.0085], [-0.0085, 0], [0.0085, 0]]) { // direction keys left, buttons right
      b.soft(key, x ? 0.0098 : 0.0072, 0.0044, x ? 0.0072 : 0.0098, 0.0016, -0.0535 + x, top(-0.0535 + x, -0.007 + z) + 0.0006, -0.007 + z);
      const y = top(0.0535 + x * 1.32, -0.007 + z * 1.32); b.cyl(key, 0.0043, 0.0047, 0.0042, 18, 0.0535 + x * 1.32, y + 0.0011, -0.007 + z * 1.32); b.cyl(["matte", x < 0 ? "#c76fae" : x > 0 ? "#d2564f" : z < 0 ? "#3fa98a" : "#5a86d8"], 0.0016, 0.0016, 0.0003, 12, 0.0535 + x * 1.32, y + 0.00335, -0.007 + z * 1.32);
    }
    for (const s of [-1, 1]) b.soft(ink, 0.03, 0.0085, 0.013, 0.0035, s * 0.051, 0.0085, -0.0385, 0.25, s * 0.16);
  }));
  const sticks = [-1, 1].map((s) => { const g = small(mats, (b) => { b.cyl(ink, 0.0042, 0.0062, 0.0085, 14, 0, 0.0036, 0); b.turn(ink, [[0, 0.0068], [0.0088, 0.0072], [0.0099, 0.0088, 1], [0.0093, 0.0103, 1], [0.0062, 0.0094], [0, 0.009]], 26); }); g.position.set(s * 0.028, top(s * 0.028, 0.018), 0.018); group.add(g); return g; });
  const triggers = [-1, 1].map((s) => { const g = small(mats, (b) => b.soft(ink, 0.027, 0.019, 0.02, 0.007, 0, -0.008, -0.006, -0.35)); g.position.set(s * 0.051, 0.001, -0.0375); g.rotation.y = s * 0.16; group.add(g); return g; });
  return { group, shell, press(x, y, k = 0) { sticks[0].rotation.set(-y * 0.3, 0, -x * 0.3); triggers[1].rotation.x = k * 0.3; }, dispose() { shell.material.dispose(); } };
}

/* ── drinks ── */
export const DRINKS = [{ key: "cola", name: "Cola", tone: "#b3231d", ink: "#fff4e4", mark: "#f3c25b" }, { key: "lime", name: "Lime soda", tone: "#2f8a3c", ink: "#f6ffe9", mark: "#d7e84a" }, { key: "mango", name: "Mango", tone: "#e07a14", ink: "#fffbe8", mark: "#ffd84d" }];
const label = ({ name, tone, ink, mark }) => canvasTexture(1024, 512, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, tone); g.addColorStop(0.5, tone); g.addColorStop(1, "#00000055"); c.fillStyle = tone; c.fillRect(0, 0, w, h); c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (const x of [0, w / 2]) {
    c.save(); c.translate(x, 0); c.beginPath(); c.rect(0, 0, w / 2, h); c.clip();
    c.fillStyle = mark; c.beginPath(); c.moveTo(0, h * 0.72); c.bezierCurveTo(w * 0.14, h * 0.5, w * 0.32, h * 0.98, w / 2, h * 0.7); c.lineTo(w / 2, h * 0.78); c.bezierCurveTo(w * 0.32, h * 1.05, w * 0.14, h * 0.6, 0, h * 0.8); c.fill();
    c.translate(w / 4, h * 0.42); c.rotate(-0.12); c.fillStyle = ink; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 italic 150px ${FONT}`; c.fillText(name.toUpperCase(), 0, 0, w * 0.42); c.font = `600 40px ${FONT}`; c.fillText("COLD & FIZZY", 0, 92); c.restore();
  }
  c.fillStyle = "#cdd4da"; c.fillRect(0, 0, w, h * 0.036); c.fillRect(0, h * 0.964, w, h * 0.04); // steel rims
  for (let i = 0; i < 420; i++) { const x = (i * 397) % w, y = (i * 211 + i * i * 7) % h, r = 1.4 + ((i * 7) % 10) * 0.45; const d = c.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r); d.addColorStop(0, "rgba(255,255,255,.75)"); d.addColorStop(0.55, "rgba(255,255,255,.16)"); d.addColorStop(1, "rgba(0,0,0,.22)"); c.fillStyle = d; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } // cold drops
});
/** The can itself, 12 cm high around the origin, its name towards +z. @param lamp light painted on, for the lit shelves */
function canShape(round, lamp) {
  const out = [[0.0235, -0.0605, 0], [0.0325, -0.05, 0.034], [0.033, -0.047, 0.045], [0.033, 0.047, 0.955], [0.0325, 0.05, 0.966], [0.0275, 0.0578, 0.98], [0.0275, 0.0605, 0.985], [0.0262, 0.0605, 0.99], [0.0255, 0.0585, 0.995], [0, 0.0585, 1]], g = new THREE.LatheGeometry(out.map(([r, y]) => new THREE.Vector2(r, y)), round), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) uv.setY(i, out[i % out.length][2]);
  g.rotateY(-PI / 2);
  if (lamp) { const c = new Float32Array(uv.count * 3); for (let i = 0; i < uv.count; i++) c.fill(i % out.length > 5 ? 0.62 : 0.34 + 0.66 * Math.max(0, n.getZ(i) * 0.97 + n.getX(i) * 0.24), i * 3, i * 3 + 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  return g;
}
/** The can the visitor takes, and the printed ones on the shelves of the fridge. */
export function makeCan(mats, fine) {
  const group = new THREE.Group(), shelf = new THREE.Group(), looks = DRINKS.map(label), skin = mats.air({ map: looks[0], roughness: 0.3, metalness: 0.2 }), body = new THREE.Mesh(canShape(36), skin), row = canShape(fine ? 24 : 16, true), bin = [body.geometry, row, skin, ...looks], M = new THREE.Matrix4(), tone = new THREE.Color();
  group.add(body, small(mats, (b) => { b.ball(["matte", "#07090a"], 0.0085, 0, 0.0585, 0.0125, 16, 1, 0.07, 0.86); for (const z of [-0.0035, -0.0165]) b.cyl(["metal", "#dfe5ea"], 0.0068, 0.0068, 0.0012, 18, 0, 0.0599, z); b.box(["metal", "#dfe5ea"], 0.0136, 0.0012, 0.013, 0, 0.0599, -0.01); b.ball(["matte", "#4c545b"], 0.0044, 0, 0.0604, -0.0148, 14, 1, 0.08, 0.8); b.ball(["metal", "#eef2f5"], 0.0026, 0, 0.0604, -0.0022, 10, 1, 0.5, 1); })); group.visible = false;
  const v = FIXTURES.fridge, rows = SHELF.rows(fine);
  looks.forEach((map, r) => {
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, toneMapped: false }), q = new THREE.InstancedMesh(row, m, rows.length * 6); bin.push(m, q); shelf.add(q); let i = 0;
    for (const [back, k] of rows) for (let c = 0; c < 6; c++) { M.makeRotationY(PI / 2).scale(new THREE.Vector3(1.045, 1.01, 1.045)).setPosition(v.x + SHELF.z - back, SHELF.y + r * SHELF.step + 0.061, v.z - SHELF.x[0] - c * SHELF.x[1]); q.setMatrixAt(i, M); q.setColorAt(i++, tone.setScalar(k)); }
  });
  return { group, shelf, show(kind) { skin.map = looks[DRINKS.findIndex((d) => d.key === kind)]; }, dispose() { for (const x of bin) x.dispose(); } };
}

/* ── the wash basin ── */
/** @param at [x, y, z] of the tap's mouth @param drop how far the water falls */
export function makeWater(at, drop) {
  const group = new THREE.Group(), u = { time: { value: 0 }, k: { value: 0 }, size: { value: 600 } }, look = { transparent: true, depthWrite: false, toneMapped: false };
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0046, drop, 12, 8, true).translate(0, -drop / 2, 0), new THREE.ShaderMaterial({ ...look, uniforms: u,
    vertexShader: "uniform float time; varying vec2 vUv; varying float vN; void main() { vUv = uv; vec3 p = position; p.xz *= 1.0 + 0.14 * sin( uv.y * 40.0 + time * 40.0 ); vec4 v = modelViewMatrix * vec4( p, 1.0 ); vN = abs( normalize( normalMatrix * normal ).z ); gl_Position = projectionMatrix * v; }",
    fragmentShader: "uniform float time, k; varying vec2 vUv; varying float vN; void main() { float s = 0.5 + 0.5 * sin( vUv.x * 25.0 + sin( vUv.y * 9.0 + time * 22.0 ) * 2.0 ); float a = ( 0.2 + 0.5 * pow( 1.0 - vN, 1.6 ) + 0.28 * s * s ) * smoothstep( 1.0 - k, 1.04 - k, vUv.y ); gl_FragColor = vec4( vec3( 0.8, 0.92, 1.0 ), a ); }" }));
  const n = 46, a = new Float32Array(n * 3), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) a.set([(i * 0.618) % 1, (i * 0.381) % 1, (i * 0.271) % 1], i * 3); g.setAttribute("position", new THREE.BufferAttribute(a, 3));
  const drops = new THREE.Points(g, new THREE.ShaderMaterial({ ...look, uniforms: { ...u, low: { value: -drop }, wide: { value: 0.07 } },
    vertexShader: "uniform float time, size, low, wide, k; varying float vA; void main() { float l = fract( position.x + time * ( 1.6 + position.z ) ), a = position.y * 6.2832; vec3 p = vec3( cos( a ) * l * wide, low + l * 0.11 * ( 0.5 + position.z ) - l * l * 0.13, sin( a ) * l * wide ); vA = ( 1.0 - l ) * k; vec4 v = modelViewMatrix * vec4( p, 1.0 ); gl_PointSize = size / max( 0.1, -v.z ) * 0.0032; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying float vA; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; gl_FragColor = vec4( 0.88, 0.96, 1.0, smoothstep( 1.0, 0.4, d ) * vA * 0.8 ); }" }));
  drops.frustumCulled = false; group.add(stream, drops); group.position.set(...at); group.visible = false;
  return { group, /** @param k 0 = off … 1 = running @param low where it hits something (metres below the tap) */ tick(t, k, low, wide, size) { group.visible = k > 0.01; u.time.value = t; u.k.value = k; u.size.value = size; stream.scale.y = -low / drop; drops.material.uniforms.low.value = low; drops.material.uniforms.wide.value = wide; }, dispose() { stream.geometry.dispose(); stream.material.dispose(); g.dispose(); drops.material.dispose(); } };
}
/** Soap bubbles on the hands. */
export function makeFoam(mats, max = 90) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), mats.air({ color: "#f7fbff", roughness: 0.25 }), max), M = new THREE.Matrix4(); mesh.frustumCulled = false; mesh.visible = false;
  return { mesh, shown: false, /** @param k how much @param spots [{ x, y, z }] middle of each hand */ tick(t, k, spots) { this.shown = mesh.visible = k > 0.02; if (!mesh.visible) return; for (let i = 0; i < max; i++) { const s = spots[i % spots.length], a = i * 2.4, b = i * 0.71 + 0.3 * Math.sin(t * 2 + i), r = 0.026 + (((i * 37) % 11) / 11) * 0.02, q = 0.0035 + (((i * 13) % 7) / 7) * 0.0085; M.makeScale(q * k, q * k * 0.85, q * k); M.setPosition(s.x + Math.cos(a) * r * 1.25, s.y + 0.012 + Math.abs(Math.sin(b)) * 0.024, s.z + Math.sin(a) * r * 1.7); mesh.setMatrixAt(i, M); } mesh.instanceMatrix.needsUpdate = true; }, dispose() { mesh.geometry.dispose(); mesh.material.dispose(); } };
}

/* ── aiming ── */
/** Line from the ball to where it will touch, a ring there, and the way of the ball that is hit. */
export function makeLine(width) {
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0, 0, -0.5), made = [];
  const strip = (tone, a) => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { tone: { value: new THREE.Color(tone) }, a: { value: a }, len: { value: 1 }, time: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }", fragmentShader: "uniform vec3 tone; uniform float a, len, time; varying vec2 vUv; void main() { float d = fract( vUv.y * len / 0.05 - time * 0.7 ); gl_FragColor = vec4( tone, a * smoothstep( 0.5, 0.32, abs( vUv.x - 0.5 ) ) * ( 0.45 + 0.55 * smoothstep( 0.62, 0.5, d ) ) ); }" }), q = new THREE.Mesh(geo, m); made.push(m); group.add(q); return q; };
  const way = strip("#ffffff", 0.85), hit = strip("#ffd166", 0.95), ringMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36).rotateX(-PI / 2), ringMat); group.add(ring); group.visible = false;
  const lay = (m, x, z, dx, dz, l) => { m.visible = l > 0.01; m.position.set(x, 0, z); m.rotation.y = Math.atan2(-dx, -dz); m.scale.set(width, 1, l); m.material.uniforms.len.value = l; };
  return {
    group,
    /** @param from { x, z, r } the ball @param g guide(…) from play/guide.js */
    set(from, g, t) { const dx = g.x - from.x, dz = g.z - from.z, l = Math.hypot(dx, dz) || 1, a = from.r * 1.15; lay(way, from.x + (dx / l) * a, from.z + (dz / l) * a, dx / l, dz / l, l - a - from.r); ring.position.set(g.x, 0, g.z); ring.scale.setScalar(from.r); if (g.body) lay(hit, g.body.x + g.to[0] * g.body.r, g.body.z + g.to[1] * g.body.r, g.to[0], g.to[1], Math.min(0.42, Math.max(0.03, g.to[2]))); else hit.visible = false; for (const m of made) m.uniforms.time.value = t; },
    dispose() { geo.dispose(); ring.geometry.dispose(); ringMat.dispose(); made.forEach((m) => m.dispose()); },
  };
}

/* ── what can be used ── */
/** Small white dots that float over everything you can use nearby. */
export function makeDots(max = 48) {
  const g = new THREE.BufferGeometry(), at = new Float32Array(max * 3), k = new Float32Array(max * 2);
  g.setAttribute("position", new THREE.BufferAttribute(at, 3)); g.setAttribute("k", new THREE.BufferAttribute(k, 2)); g.setDrawRange(0, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { px: { value: 1 }, time: { value: 0 } },
    vertexShader: "attribute vec2 k; uniform float px, time; varying vec2 vK; void main() { vK = k; vec4 v = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * v; gl_Position.z -= 0.06 * gl_Position.w / max( 0.5, -v.z ) * 0.12; gl_PointSize = px * mix( 20.0, 34.0 + 3.0 * sin( time * 4.0 ), k.y ); }",
    fragmentShader: "varying vec2 vK; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0, e = fwidth( d ), core = smoothstep( 0.36 + e, 0.36, d ), ring = smoothstep( 0.1 + e, 0.08, abs( d - 0.76 ) ), dark = smoothstep( 1.0, 0.7, d ) * 0.3; float a = max( max( core, ring * ( 0.55 + 0.45 * vK.y ) ), dark ); gl_FragColor = vec4( mix( vec3( 0.0 ), mix( vec3( 1.0 ), vec3( 0.56, 0.89, 1.0 ), vK.y ), max( core, ring ) ), a * vK.x ); }" });
  const points = new THREE.Points(g, m); points.frustumCulled = false; points.renderOrder = 5;
  const now = new Map();
  return {
    points, shown: [],
    /** @param list things @param me { x, z } @param near the one the button offers */
    tick(list, me, near, t, dt, px, off) {
      const want = new Map(); let i = 0; this.shown = [];
      if (!off) for (const q of list) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 4.6) want.set(q.id, q === near ? 1 : Math.min(0.85, Math.max(0, (4.6 - d) / 1.2))); }
      for (const q of list) { const e = now.get(q.id) || [0, 0], a = want.get(q.id) || 0; e[0] += (a - e[0]) * Math.min(1, dt * 8); e[1] += ((q === near && !off ? 1 : 0) - e[1]) * Math.min(1, dt * 10); if (e[0] < 0.02 && !a) { now.delete(q.id); continue; } now.set(q.id, e); if (i >= max) continue; at.set([q.x, q.y, q.z], i * 3); k.set(e, i * 2); this.shown.push(q); i++; }
      g.setDrawRange(0, i); points.visible = i > 0; g.attributes.position.needsUpdate = g.attributes.k.needsUpdate = true; m.uniforms.px.value = px; m.uniforms.time.value = t;
    },
    dispose() { g.dispose(); m.dispose(); },
  };
}
