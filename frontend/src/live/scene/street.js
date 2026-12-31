/**
 * The café's own pavement with its plants, and the sky over Kochi at the real time of day.  Everything further away —
 * roads, houses, trees — is in town.js.
 */
import * as THREE from "three";
import { SURFACES } from "../light/job.js";
import { sunAt } from "../light/rig.js";
import { OUTSIDE } from "../walk/plan.js";
import { leaf, leafBlade, leafDark } from "./building.js";
import { canvasTexture } from "./materials.js";

const PI = Math.PI, PAVE = SURFACES.find((s) => s.name === "pavement");

/** The pavement in front of the door: always there. */
export function pavement(b, atlas) {
  b.wall(["pavers", "#ffffff"], PAVE, atlas);
  b.flat(["plaster", "#c79a2e"], PAVE, atlas, 0, Math.hypot(...PAVE.u), 3.72, 4.02, 0.004); // yellow guiding strip
}
/** The big name on the pavement: only for the view from above, nobody could read it on foot. */
export function floorSign(b, sheets) { b.decal("signs", 4.6, 0.9, sheets.signs.uv.logo, 0, 0.012, OUTSIDE.z1 - 0.72, 0, -PI / 2); }
/** Plants along the front, seen in both views. */
export function planters(b) {
  for (const p of OUTSIDE.planters) b.at(p.x, 0, p.z, 0, () => {
    b.soft(["matte", "#6f655a"], p.w, 0.42, p.d, 0.02, 0, 0.21, 0); b.box(["matte", "#36281d"], p.w - 0.08, 0.01, p.d - 0.08, 0, 0.415, 0, 0, 0, 0, "dlrfb");
    const n = Math.round(p.w * 9); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (p.w - 0.16); b.at(x, 0, Math.sin(i * 7) * 0.08, 0, () => { for (let k = 0; k < 4; k++) leafBlade(b, (i + k) % 3 ? leaf : leafDark, i * 1.7 + k * 1.57, 0.3 + ((i * 3 + k) % 5) * 0.12, 0.34 + ((i + k * 2) % 4) * 0.07, 0.03, 0.4); }); }
  });
}

/** Painted leaves: a palm frond on the left, leaves and flowers for bushes on the right. */
export function leafSheet() {
  return canvasTexture(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512); c.lineCap = "round";
    for (let i = 0; i < 62; i++) { const x = 6 + i * 4, l = 236 * Math.sin(Math.min(1, (i / 62) * 0.88 + 0.12) * PI) ** 0.42; for (const s of [-1, 1]) { const g = 62 + ((i * 37) % 40); c.strokeStyle = `rgb(${g * 0.8 | 0},${g + 19},${g * 0.4 | 0})`; c.lineWidth = 4.2; c.beginPath(); c.moveTo(x, 256); c.quadraticCurveTo(x + 14, 256 + s * l * 0.5, x + 34 - (i % 3) * 5, 256 + s * l); c.stroke(); } }
    c.strokeStyle = "#8f9a55"; c.lineWidth = 6; c.beginPath(); c.moveTo(0, 256); c.lineTo(250, 256); c.stroke();
    let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (const [oy, flowers] of [[0, false], [256, true]]) {
      c.save(); c.beginPath(); c.rect(256, oy, 256, 256); c.clip();
      for (let i = 0; i < 190; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 104, x = 384 + Math.cos(a) * d, y = oy + 128 + Math.sin(a) * d, k = 7 + r() * 9, g = 60 + r() * 60; c.save(); c.translate(x, y); c.rotate(r() * 6.28); c.fillStyle = flowers && i % 3 ? `rgb(${190 + r() * 50 | 0},${40 + r() * 50 | 0},${110 + r() * 60 | 0})` : `rgb(${g * 0.74 | 0},${g + 10 | 0},${g * 0.4 | 0})`; c.beginPath(); c.ellipse(0, 0, k, k * 0.45, 0, 0, 7); c.fill(); c.restore(); }
      c.restore();
    }
  });
}

/* ── sky ── */
const SKY = [ // hour, top, horizon, haze near the ground
  [0, "#050a1a", "#1a2036", "#2a2a38"], [5.2, "#0a1226", "#2a2c46", "#3a3344"], [6.2, "#3b5a8c", "#e9a47c", "#caa08a"], [7.4, "#4a86c6", "#dfe3dd", "#cfd3cc"], [10, "#3f82c9", "#cfe1ea", "#c4d2d6"],
  [15.5, "#4486c8", "#d3e2e6", "#c8d3d2"], [17.4, "#4d79b0", "#f0cf9c", "#d8bd97"], [18.4, "#33406e", "#e3804e", "#a5746a"], [19.1, "#121a38", "#5a4560", "#4a3f52"], [20, "#060b1c", "#1d2238", "#2b2a38"], [24, "#050a1a", "#1a2036", "#2a2a38"],
];
export function skyAt(hour) {
  let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= hour) i++;
  const a = SKY[i], z = SKY[i + 1], k = Math.min(1, Math.max(0, (hour - a[0]) / (z[0] - a[0]))), mix = (j) => new THREE.Color(a[j]).lerp(new THREE.Color(z[j]), k);
  const day = Math.sin(((hour - 6.2) / 12.2) * PI); // height of the sun
  return { top: mix(1), horizon: mix(2), haze: mix(3), day, dark: THREE.MathUtils.clamp(0.5 - day * 3, 0, 1), sun: new THREE.Vector3(...sunAt(hour)) };
}
/** Distant roofs and palms in three channels: far layer, near layer, lit windows. */
function skyline() {
  return canvasTexture(2048, 256, (c, w, h) => {
    let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    c.fillStyle = "#000"; c.fillRect(0, 0, w, h); c.globalCompositeOperation = "lighter";
    for (let x = 0; x < w; x += 0) { const bw = 40 + r() * 90, bh = 46 + r() * r() * 120; c.fillStyle = "#f00"; c.fillRect(x, h - bh, bw, bh); if (r() < 0.4) c.fillRect(x + bw * 0.3, h - bh - 9, bw * 0.2, 9); c.fillStyle = "#00f"; for (let y = h - bh + 7; y < h - 22; y += 9) for (let q = x + 5; q < x + bw - 6; q += 7) if (r() < 0.16) c.fillRect(q, y, 2, 3); x += bw + r() * 40; }
    c.strokeStyle = "#0f0"; c.fillStyle = "#0f0"; c.lineCap = "round";
    for (let i = 0; i < 46; i++) { const x = r() * w, H = 70 + r() * 110, bend = (r() - 0.5) * 34, y = h - H; c.lineWidth = 3; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + bend * 0.2, h - H * 0.5, x + bend, y); c.stroke(); for (let k = 0; k < 11; k++) { const a = -PI * (k / 10) + (r() - 0.5) * 0.2, l = 20 + r() * 10; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x + bend, y); c.quadraticCurveTo(x + bend + Math.cos(a) * l * 0.7, y + Math.sin(a) * l * 0.8, x + bend + Math.cos(a) * l, y + Math.sin(a) * l * 0.35 + 7); c.stroke(); } }
    for (let i = 0; i < 90; i++) { const x = r() * w, k = 14 + r() * 26; c.beginPath(); c.ellipse(x, h - 4, k * 1.5, k, 0, 0, 7); c.fill(); }
  });
}
export function makeSky() {
  const u = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, dark: { value: 1 }, time: { value: 0 }, line: { value: skyline() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: "varying vec3 vDir;\nvoid main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4( position + cameraPosition, 1.0 ); gl_Position = p.xyww; }",
    fragmentShader: `
      uniform vec3 top, horizon, haze, sun; uniform float dark, time; uniform sampler2D line; varying vec3 vDir;
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      void main() {
        vec3 d = normalize( vDir ); float y = d.y;
        vec3 c = mix( horizon, top, pow( clamp( y * 1.25, 0.0, 1.0 ), 0.62 ) );
        c = mix( c, haze, smoothstep( 0.1, -0.02, y ) );
        float s = max( dot( d, normalize( sun ) ), 0.0 );
        c += ( 1.0 - dark ) * ( vec3( 1.0, 0.82, 0.56 ) * ( pow( s, 6.0 ) * 0.16 + pow( s, 60.0 ) * 0.22 + pow( s, 700.0 ) * 0.5 ) + vec3( 1.0, 0.95, 0.85 ) * smoothstep( 0.9995, 0.9999, s ) );
        if ( y > 0.02 ) {
          vec2 q = d.xz / ( y + 0.16 ) * 1.25 + vec2( time * 0.006, 0.0 );
          float n = noise( q ) * 0.5 + noise( q * 2.1 + 3.1 ) * 0.28 + noise( q * 4.3 + 7.7 ) * 0.15 + noise( q * 8.9 ) * 0.07;
          float cl = smoothstep( 0.5, 0.78, n ) * smoothstep( 0.02, 0.22, y );
          c = mix( c, mix( mix( vec3( 1.0 ), horizon, 0.45 ), horizon * 1.25, dark ), cl * mix( 0.7, 0.4, dark ) );
          if ( dark > 0.05 ) {
            vec3 g = d * 90.0; vec3 id = floor( g ); float h = fract( sin( dot( id, vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.55 );
            float st = step( 0.985, h ) * smoothstep( 0.15, 0.03, length( fract( g ) - 0.5 ) ) * ( 0.25 + 0.75 * fract( h * 7919.0 ) ) * ( 0.8 + 0.2 * sin( time * 1.7 + h * 400.0 ) );
            c += dark * ( 1.0 - cl ) * st * 0.8 * smoothstep( 0.05, 0.35, y );
            vec3 m = normalize( vec3( -0.42, 0.56, -0.72 ) ); float a = acos( clamp( dot( d, m ), -1.0, 1.0 ) );
            float disc = smoothstep( 0.0262, 0.0238, a ); vec3 e = d - m; float shade = 0.86 + 0.14 * noise( e.xy * 170.0 + 4.0 ); float crescent = smoothstep( 0.0235, 0.0275, length( d - normalize( m + vec3( 0.012, 0.007, 0.004 ) ) ) );
            c += dark * ( vec3( 0.98, 0.95, 0.86 ) * disc * shade * mix( 0.06, 1.0, crescent ) + vec3( 0.5, 0.56, 0.7 ) * exp( -a * 13.0 ) * 0.2 ) * ( 1.0 - cl * 0.55 );
          }
        }
        float v = ( y + 0.015 ) / 0.17;
        if ( v > 0.0 && v < 1.0 ) {
          vec4 t = texture2D( line, vec2( atan( d.x, d.z ) / 6.2832 + 0.5, v ) );
          vec3 far = mix( haze * 0.86, haze * 0.55, dark ), near = mix( haze * vec3( 0.42, 0.5, 0.4 ), haze * 0.24, dark );
          c = mix( c, far, t.r * 0.85 ); c += t.b * t.r * vec3( 1.0, 0.72, 0.38 ) * dark * 0.6; c = mix( c, near, t.g * 0.95 );
        }
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  u.line.value.colorSpace = THREE.NoColorSpace; u.line.value.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 18), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 1; // after everything solid: only where nothing stands in front of it
  return {
    mesh,
    set(hour) { const s = skyAt(hour); u.top.value.copy(s.top); u.horizon.value.copy(s.horizon); u.haze.value.copy(s.haze); u.sun.value.copy(s.sun); u.dark.value = s.dark; return s; },
    tick(t) { u.time.value = t; },
    dispose() { mesh.geometry.dispose(); u.line.value.dispose(); mat.dispose(); },
  };
}
