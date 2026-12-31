/**
 * Everything in the café that moves or changes: doors, screens, status signs, pool balls and carrom coins, steering
 * wheels, the stove, the wall clock.  People are in ../people, the traffic outside in town.js.
 */
import * as THREE from "three";
import { FIXTURES, FLOOR, STATIONS } from "../layout.js";
import { isService } from "../logic.js";
import { makeTableSim, makeTurns } from "../tableSim.js";
import { CARROM, CINEMA, PS5_BAY, THEATRE } from "../walk/plan.js";
import { black, gunmetal, oak, steel, walnutDark } from "./building.js";
import { Builder } from "./builder.js";
import { canvasTexture } from "./materials.js";
import { makeScreen } from "./screens.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, PI = Math.PI, PS5 = ["PS5-01", "PS5-02", "PS5-03"];
const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const TONE = { available: "#3cf08a", occupied: "#ff6a5c", reserved: "#5db4ff", maintenance: "#ffb454", closed: "#a9b4bd" };
export const SEATED_COINS = 0.7735; // height of the coins on the carrom board
/** The pool table and the carrom board between their cushions: half sizes and pockets. */
export const TABLE = { hw: 0.62, hd: 1.24, pockets: [[-0.63, -1.25], [0.63, -1.25], [-0.63, 1.25], [0.63, 1.25], [-0.66, 0], [0.66, 0]] };
export const BOARD = { hw: 0.4, hd: 0.4, pockets: [[-0.385, -0.385], [0.385, -0.385], [-0.385, 0.385], [0.385, 0.385]] };

const time = (iso) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).toUpperCase();
/** What the small sign at a place says: short words, never only a colour. */
export function signText(s, now) {
  if (s.frozen || s.status === "maintenance") return ["BACK SOON", "maintenance"];
  if (s.status === "available") return [isService(s) ? "OPEN" : "FREE NOW", "available"];
  if (s.status === "reserved") return [s.starts_at ? `BOOKED ${time(s.starts_at)}` : "BOOKED", "reserved"];
  if (s.status === "occupied") {
    if (isService(s)) return ["BUSY", "occupied"];
    const left = s.expected_free_at ? Math.round((Date.parse(s.expected_free_at) - now) / 60000) : 0;
    return [left > 0 && left < 600 ? (left >= 60 ? `IN USE · ${Math.floor(left / 60)}H ${left % 60}M LEFT` : `IN USE · ${left} MIN LEFT`) : "IN USE", "occupied"];
  }
  return ["CLOSED", "closed"];
}
/** Which picture suits the game that is being played. */
function showFor(s) {
  const t = `${s.game?.title || ""} ${s.game?.category || ""} ${s.activity || ""}`.toLowerCase();
  if (s.mode === "simulator" || /rac|f1|formula|gran turismo|forza|need for speed|drive|car /.test(t)) return "race";
  if (/fifa|fc ?2\d|football|soccer|pes\b|efootball/.test(t)) return "football";
  return s.game?.image ? "art" : "race";
}

const BALLS = ["#e9b824", "#1f4fa8", "#c5282f", "#5a2d86", "#e2701f", "#1c7a45", "#7b1f2b", "#141414", "#e9b824", "#1f4fa8", "#c5282f", "#5a2d86", "#e2701f", "#1c7a45", "#7b1f2b"];
const R = 0.028;
function ballRack() {
  const out = [], order = [1, 9, 10, 2, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12];
  let i = 0;
  for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++) out.push({ x: (k - row / 2) * R * 2.02, z: -0.65 - row * R * 1.76, r: R, n: order[i++] });
  out.push({ x: 0, z: 0.75, r: R, cue: true, n: 0 });
  return out;
}
const COIN = 0.016;
function coinRack() {
  const out = [{ x: 0, z: 0, r: COIN, tone: "queen" }];
  for (let i = 0; i < 6; i++) out.push({ x: Math.cos((i * PI) / 3) * COIN * 2.03, z: Math.sin((i * PI) / 3) * COIN * 2.03, r: COIN, tone: i % 2 ? "dark" : "light" });
  for (let i = 0; i < 12; i++) { const a = (i * PI) / 6, d = COIN * (i % 2 ? 3.52 : 4.06); out.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: COIN, tone: i % 2 ? "light" : "dark" }); }
  out.push({ x: 0, z: 0.3, r: 0.0205, cue: true, tone: "striker" });
  return out;
}

/**
 * @param o { mats, sheets, hq, redraw }
 * @returns { group, set, tick, ball, coins, wheels, dispose, … }
 */
export function makeMoving({ mats, sheets, hq, redraw }) {
  const group = new THREE.Group(), round = hq ? 2 : 1, bin = [];
  const part = (fn, x = 0, y = 0, z = 0, ry = 0, parent = group) => {
    const b = new Builder(round), g = new THREE.Group();
    b.tag = "#air"; fn(b); b.meshes(mats.get, g);
    for (const m of g.children) { bin.push(m.geometry); if (/^(halo|glass)/.test(m.name)) m.renderOrder = 2; }
    g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
    return g;
  };
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; bin.push(geo); group.add(m); return m; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0), up = new THREE.Vector3(), col = new THREE.Color();

  /* doors */
  const doors = [-1, 1].map((s) => part((b) => {
    const w = 0.97, x = -s * w / 2;
    b.box(["glass", "#cfe6ef"], w - 0.12, 2.06, 0.012, x, 1.14, 0, 0, 0, 0, "udlr"); b.box(black, w, 0.12, 0.045, x, 0.07, 0); b.box(black, w, 0.08, 0.045, x, 2.2, 0);
    for (const q of [-s * 0.03, -s * (w - 0.03)]) b.box(black, 0.06, 2.1, 0.045, q, 1.14, 0);
    for (const z of [-0.055, 0.055]) { b.rod(steel, [-s * (w - 0.1), 0.88, z], [-s * (w - 0.1), 1.36, z], 0.013, 8); for (const y of [0.92, 1.32]) b.rod(steel, [-s * (w - 0.1), y, 0], [-s * (w - 0.1), y, z], 0.009, 6); }
  }, s * 1.0, 0, D + 0.03));
  let swing = 0;
  /* glass door of the drinks fridge: hinges on the left, handle on the right */
  const fridge = part((b) => {
    const w = 0.735, y = 0.945, h = 1.46;
    b.box(["glass", "#d9eef6"], w - 0.08, h - 0.08, 0.01, w / 2, y, 0.02, 0, 0, 0, "udlr"); for (const x of [0.02, w - 0.02]) b.soft(black, 0.04, h, 0.035, 0.008, x, y, 0.02); for (const q of [-1, 1]) b.box(black, w - 0.08, 0.04, 0.035, w / 2, y + q * (h / 2 - 0.02), 0.02);
    b.rod(steel, [w - 0.045, 0.78, 0.075], [w - 0.045, 1.22, 0.075], 0.011, 8); for (const q of [0.81, 1.19]) b.rod(steel, [w - 0.045, q, 0.035], [w - 0.045, q, 0.075], 0.008, 6);
  }, FIXTURES.fridge.x + 0.343, 0, FIXTURES.fridge.z + 0.3675, PI / 2);

  /* neon beside the door */
  const neon = ["open", "closed"].map((n) => part((b) => { b.decal("signs", 0.86, 0.33, sheets.signs.uv[n], 0, 0, 0.012); b.decal("signs", 0.86, 0.33, sheets.signs.uv[n], 0, 0, -0.012, PI); }, 2.65, 2.15, D + 0.03));

  /* screens and their start pictures */
  const screens = {};
  PS5.forEach((c, i) => { const s = makeScreen(1.22, 0.686, i + 1, redraw); s.mesh.position.set(STATIONS[c].x, 1.44, -D + 0.1295); screens[c] = s; group.add(s.mesh); });
  { const s = makeScreen(CINEMA.w, CINEMA.h, 5, redraw); s.mesh.position.set(CINEMA.x, CINEMA.y, CINEMA.z); s.mesh.rotation.y = -PI / 2; screens["STREAM-01"] = s; group.add(s.mesh); }

  /* status signs: one picture, a row for each place */
  const ROWS = [...PS5, "STREAM-01", "POOL-01"], board = canvasTexture(512, 64 * ROWS.length, null), boardMat = new THREE.MeshBasicMaterial({ map: board, toneMapped: false });
  const signAt = (row, x, y, z, ry, w = 0.68) => { const g = new THREE.PlaneGeometry(w, w / 4), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / ROWS.length); const m = new THREE.Mesh(g, boardMat); m.position.set(x, y, z); m.rotation.y = ry; group.add(m); bin.push(g); };
  PS5.forEach((c, i) => signAt(i, STATIONS[c].x, 2.06, -D + 0.077, 0)); signAt(3, THEATRE.door[1] + 0.6, 1.62, 0.303, PI, 0.72); signAt(4, W - 0.032, 2.3, -0.2, -PI / 2, 0.72);
  let boardText = "";
  const drawBoard = (by, now) => {
    const rows = ROWS.map((c) => (by[c] ? signText(by[c], now) : ["—", "closed"])), key = JSON.stringify(rows);
    if (key === boardText) return;
    boardText = key;
    const c = board.image.getContext("2d");
    c.fillStyle = "#06080a"; c.fillRect(0, 0, 512, 64 * ROWS.length); c.textBaseline = "middle"; c.textAlign = "center";
    rows.forEach(([t, st], i) => { c.shadowColor = c.fillStyle = TONE[st]; c.shadowBlur = 14; let s = 50; do { c.font = `800 ${s}px ${FONT}`; s -= 2; } while (c.measureText(t).width > 430 && s > 20); const w = c.measureText(t).width; c.beginPath(); c.arc(256 - w / 2 - 14, i * 64 + 32, 9, 0, 7); c.fill(); c.fillText(t, 256 + 14, i * 64 + 35); });
    c.shadowBlur = 0; board.needsUpdate = true; redraw();
  };

  /* pool */
  const pool = STATIONS["POOL-01"], sim = makeTableSim(ballRack(), { ...TABLE, pocketR: 0.06, friction: 0.9, roll: 0.06, cushion: 0.78, speed: [1.6, 2.6], seed: 5, breakBoost: 1.8 });
  const ballGeo = new THREE.SphereGeometry(R, hq ? 18 : 12, hq ? 14 : 9), ballMat = mats.air({ roughness: 0.1 }), was = ballMat.onBeforeCompile;
  ballGeo.setAttribute("stripe", new THREE.InstancedBufferAttribute(new Float32Array(sim.bodies.map((b) => (b.n > 8 ? 1 : 0))), 1));
  ballMat.onBeforeCompile = (s, r) => { // white ball with a coloured band, or a coloured one; a white spot for the number
    was(s, r);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float stripe;\nvarying vec4 vBall;").replace("#include <begin_vertex>", `#include <begin_vertex>\nvBall = vec4( position / ${R}, stripe );`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vBall;").replace("#include <color_fragment>", "vec3 own = vColor.rgb; own = mix( vec3( 0.92, 0.9, 0.84 ), own, vBall.w > 0.5 ? smoothstep( 0.56, 0.5, abs( vBall.y ) ) : 1.0 ); diffuseColor.rgb = mix( own, vec3( 0.92, 0.9, 0.84 ), smoothstep( 0.4, 0.34, length( vBall.xy ) ) );");
  };
  ballMat.customProgramCacheKey = () => "dqd-ball";
  const balls = inst(ballGeo, ballMat, sim.bodies.length), spin = sim.bodies.map((_, i) => new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 1.3, i * 2.1, i))), seen = sim.bodies.map((b) => [b.x, b.z]);
  sim.bodies.forEach((b, i) => balls.setColorAt(i, col.set(b.cue ? "#f4efe2" : BALLS[b.n - 1])));
  const placeBalls = () => {
    sim.bodies.forEach((b, i) => {
      const dx = b.x - seen[i][0], dz = b.z - seen[i][1], d = Math.hypot(dx, dz); seen[i][0] = b.x; seen[i][1] = b.z;
      if (d > 1e-6 && d < 0.3) spin[i].premultiply(Q.setFromAxisAngle(up.set(dz / d, 0, -dx / d), d / R));
      balls.setMatrixAt(i, b.on ? M.compose(P.set(pool.x + b.x, 0.802 + R, pool.z + b.z), spin[i], one) : zero);
    });
    balls.instanceMatrix.needsUpdate = true;
  };
  placeBalls();
  const cues = [0, 1].map((i) => part((b) => { b.rod(i ? oak : walnutDark, [0, 0, 1.45], [0, 0, 0.62], 0.0145, 10, 0.0105); b.rod(["satin", "#e2c79b"], [0, 0, 0.62], [0, 0, 0.012], 0.0105, 10, 0.006); b.cyl(["matte", "#4a86c6"], 0.0062, 0.0062, 0.012, 8, 0, 0, 0.006, PI / 2); }));
  cues.forEach((c) => { c.visible = false; });

  /* carrom */
  let turn = 0;
  const SIDE = [[0, 1], [-1, 0], [0, -1]]; // the three seated friends
  const coins = makeTableSim(coinRack(), { ...BOARD, pocketR: 0.034, friction: 2.4, roll: 0.12, cushion: 0.6, speed: [0.8, 1.25], seed: 11, breakBoost: 1.9, beforeShot: (c, rnd) => { const [sx, sz] = SIDE[turn], k = (rnd() - 0.5) * 0.36; c.x = sx * 0.3 + (sx ? 0 : k); c.z = sz * 0.3 + (sz ? 0 : k); } });
  const coinTurns = makeTurns(coins, { aim: 2.2, rerackBelow: 4, rerackPause: 2.5 }), shot = coins.shoot;
  let flicked = -9;
  coins.shoot = (brk, plan) => { if (plan) return shot(brk, plan); turn = (turn + 1) % 3; shot(brk); flicked = clock; }; // with a plan: the visitor's own shot
  const coinMesh = inst(new THREE.CylinderGeometry(1, 1, 0.0085, hq ? 20 : 12), mats.air({ roughness: 0.35 }), coins.bodies.length);
  coins.bodies.forEach((b, i) => coinMesh.setColorAt(i, col.set({ queen: "#c5242e", dark: "#1a1613", light: "#e8d2a0", striker: "#eaf4f7" }[b.tone])));
  const placeCoins = () => { coins.bodies.forEach((b, i) => coinMesh.setMatrixAt(i, b.on ? M.compose(P.set(CARROM.x + b.x, SEATED_COINS, CARROM.z + b.z), Q.identity(), up.set(b.r, 1, b.r)) : zero)); coinMesh.instanceMatrix.needsUpdate = true; };
  placeCoins();

  /* steering wheels */
  const wheels = {};
  const wheelFor = (c) => {
    const tilt = new THREE.Group(), p = STATIONS[c];
    const { dx, dz, ry } = PS5_BAY.rig; tilt.position.set(p.x + dx - Math.sin(ry) * 0.245, 0.785, p.z + dz - Math.cos(ry) * 0.245); tilt.rotation.set(-0.35, ry, 0, "YXZ"); group.add(tilt);
    wheels[c] = part((b) => {
      b.geom(["satin", "#1b1e22"], new THREE.TorusGeometry(0.145, 0.0165, hq ? 10 : 7, hq ? 34 : 20)); b.cyl(gunmetal, 0.05, 0.05, 0.03, 16, 0, 0, -0.005, PI / 2); b.cyl(["satin", "#b5262f"], 0.026, 0.026, 0.034, 14, 0, 0, 0, PI / 2);
      for (const a of [0, PI, -PI / 2]) b.box(gunmetal, 0.12, 0.034, 0.012, Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0, 0, 0, a); for (const x of [-0.06, 0.06]) b.cyl(["glow", x < 0 ? "#35c4ff" : "#ff5a4a"], 0.008, 0.008, 0.016, 8, x, 0.012, 0.004, PI / 2);
    }, 0, 0, 0, 0, tilt);
  };
  const rigs = new Set();

  /* kitchen: pan with food, flames under it, steam above */
  const k = STATIONS["KITCHEN-01"], pan = part((b) => { b.turn(black, [[0, 0], [0.1, 0, 1], [0.135, 0.045, 1], [0.128, 0.045, 1], [0.098, 0.008], [0, 0.008]], 20); b.rod(black, [-0.1, 0.035, 0.09], [-0.24, 0.07, 0.24], 0.012, 8); }, k.x - 1.0, 0.945, k.z - 0.93);
  const bits = inst(new THREE.BoxGeometry(0.026, 0.014, 0.02), mats.air({ roughness: 0.6 }), 11);
  for (let i = 0; i < 11; i++) bits.setColorAt(i, col.set(["#d9482f", "#e0a63a", "#6f9d3c", "#e8d9b0"][i % 4]));
  const steam = (() => {
    const n = 22, g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), s = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const hot = i < 9; a.set([k.x - 1.0 + (hot ? Math.cos(i * 0.7) * 0.07 : 0), hot ? 0.935 : 1.0, k.z - 0.93 + (hot ? Math.sin(i * 0.7) * 0.07 : 0)], i * 3); s.set([hot ? 1 : 0, (i * 0.618) % 1], i * 2); }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3)); g.setAttribute("kind", new THREE.BufferAttribute(s, 2)); bin.push(g);
    const m = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, size: { value: 600 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: "attribute vec2 kind; uniform float time, size; varying vec3 vC;\nvoid main() { float hot = kind.x, l = fract( time * ( hot > 0.5 ? 2.6 : 0.24 ) + kind.y ); vec3 p = position; if ( hot > 0.5 ) { p.y += l * 0.045; vC = mix( vec3( 0.1, 0.3, 0.9 ), vec3( 0.9, 0.42, 0.1 ), l ) * ( 1.0 - l ) * 0.7; } else { p += vec3( 0.07 * sin( time * 0.7 + kind.y * 20.0 ) * l, l * 0.85, 0.05 * cos( time * 0.5 + kind.y * 14.0 ) * l ); vC = vec3( 0.75, 0.8, 0.85 ) * 0.075 * sin( l * 3.14159 ); }\nvec4 v = modelViewMatrix * vec4( p, 1.0 ); gl_PointSize = size / max( 0.2, -v.z ) * ( hot > 0.5 ? 0.045 * ( 1.0 - 0.6 * l ) : 0.1 + 0.32 * l ); gl_Position = projectionMatrix * v; }",
      fragmentShader: "varying vec3 vC;\nvoid main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; gl_FragColor = vec4( vC * smoothstep( 1.0, 0.0, d ), 1.0 ); }",
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; group.add(p);
    return p;
  })();
  const cookNow = (t, on) => { // on fire for 8 of every 12 seconds; a toss every 3 of them
    const c = t % 12, at = c < 8, q = at ? (c % 3) - 2.2 : -1, toss = on && at && q > 0 && q < 0.6 ? q / 0.6 : 0;
    pan.position.y = 0.945 + Math.sin(toss * PI) * 0.05; pan.rotation.x = Math.sin(toss * PI) * -0.25;
    for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.02 + ((i * 7) % 11) * 0.0065, fly = Math.max(0, Math.sin(Math.min(1, toss * (1.05 + (i % 3) * 0.12)) * PI)) * (0.16 + (i % 4) * 0.035); bits.setMatrixAt(i, on ? M.compose(P.set(k.x - 1.0 + Math.cos(a) * d, pan.position.y + 0.018 + fly, k.z - 0.93 + Math.sin(a) * d + fly * 0.12), Q.setFromEuler(new THREE.Euler(fly * 20 + i, a, fly * 14)), one) : zero); }
    bits.instanceMatrix.needsUpdate = true;
  };

  /* wall clock: hour, minute and second hand in Kochi time */
  const hands = [[0.075, 0.011, "#23272b"], [0.115, 0.008, "#23272b"], [0.125, 0.003, "#d63a3a"]].map(([l, w, c], i) => part((b) => b.box(["satin", c], w, l, 0.003, 0, l / 2 - 0.012, 0), -2.2, 1.95, -D + 0.036 + i * 0.004));

  /* laptop of the counter lady */
  const laptop = part((b) => { b.soft(["satin", "#8f979f"], 0.32, 0.016, 0.22, 0.007, 0, 0.008, 0); b.box(["matte", "#22262a"], 0.27, 0.002, 0.1, 0, 0.0172, -0.02); b.at(0, 0.014, 0.112, 0, () => { b.soft(["satin", "#8f979f"], 0.32, 0.21, 0.01, 0.005, 0, 0.105, 0); b.box(["glow", "#9fd0ea"], 0.295, 0.18, 0.002, 0, 0.107, -0.0062, 0, 0, 0, "budlr"); }, 0.24); }, 0.5, 1.062, 1.44);

  /* "back soon" barriers */
  const barriers = {}, AT = { "STREAM-01": [(THEATRE.door[0] + THEATRE.door[1]) / 2, -0.12, 0], "POOL-01": [3.75, 1.9, 0.5], "COUNTER-01": [0.3, 3.15, 0], "KITCHEN-01": [0.9, -2.3, 0] };
  for (const [c, p] of Object.entries(STATIONS)) {
    const [x, z, ry] = AT[c] || [p.x, p.z + 1.5, 0];
    barriers[c] = part((b) => { for (const s of [-1, 1]) { b.turn(["matte", "#e2601f"], [[0.03, 0.62], [0.13, 0.03, 1], [0.13, 0.03]].reverse(), 14, s * 0.42, 0, 0); b.cyl(["matte", "#f2f2ee"], 0.068, 0.088, 0.1, 14, s * 0.42, 0.34, 0); b.box(["matte", "#23272b"], 0.32, 0.03, 0.32, s * 0.42, 0.015, 0); } for (let i = 0; i < 8; i++) b.box(["matte", i % 2 ? "#f2f2ee" : "#d63a2a"], 0.115, 0.09, 0.02, -0.4 + i * 0.115, 0.55, 0); }, x, 0, z, ry);
    barriers[c].visible = false;
  }

  let clock = 0, state = { by: {}, open: true }, isOpen = true, onFoot = false, held = {};
  /** The neon hangs in the window: from above, with the front lowered, it would float in the air. */
  const signs = () => { neon[0].visible = onFoot && isOpen; neon[1].visible = onFoot && !isOpen; };
  return {
    group, screens, sim, coins, cues, wheels, laptop, fridge, balls: placeBalls,
    /**
     * The visitor plays with something: leave it alone.
     * @param what { tv: code } { pool: true } { carrom: true, lean: (k) → 0…1 how far friend k bends over the board } or nothing
     */
    lend(what = {}) { const was = held; held = what; if (was.tv && was.tv !== what.tv) this.set(state.by, state.open); },
    /** @param yes the visitor is on foot (not looking from above) */
    foot(yes) { onFoot = yes; signs(); },
    /** How far carrom friend k bends over the board, 0 … 1: just before their shot and right after it. */
    lean(k) { if (held.lean) return held.lean(k); const s = clock - flicked; return Math.max(!coins.moving() && (turn + 1) % 3 === k ? Math.min(1, Math.max(0, (s - 1.2) / 0.7)) : 0, turn === k ? Math.max(0, 1 - s / 0.6) : 0); },
    /** Friend k takes a shot in the visitor's game. */
    friendShoots(k) { turn = (k + 2) % 3; coins.shoot(false); },
    /** @param by { code: station } @param open is the café open */
    set(by, open, now = Date.now()) {
      state = { by, open }; drawBoard(by, now);
      isOpen = open; signs();
      for (const [c, s] of Object.entries(barriers)) s.visible = !!(by[c]?.frozen || by[c]?.status === "maintenance");
      for (const c of PS5) if ((by[c]?.modes || ["ps5", "simulator"]).includes("simulator") && !rigs.has(c)) { rigs.add(c); wheelFor(c); }
      for (const [c, scr] of Object.entries(screens)) {
        const s = by[c], film = c === "STREAM-01";
        if (held.tv === c) continue;
        if (!s || !open || s.frozen || ["closed", "maintenance"].includes(s.status)) { scr.show("off"); continue; }
        if (s.status === "occupied") { const w = film ? (s.game?.image ? "art" : "film") : showFor(s); if (w === "art") { scr.show(film ? "film" : "race"); scr.picture(s.game.image, () => scr.show("art")); } else scr.show(w); } else { scr.show("idle"); s.status === "reserved" ? scr.say("BOOKED", s.starts_at ? `Starts ${time(s.starts_at)}` : "Reserved", "#8fc9ff") : scr.say("FREE NOW", film ? "Your own private screen" : "Book this screen"); }
      }
    },
    /** @param near [{ x, z }] everyone who might want to go through the door */
    tick(t, dt, { near = [], size = 600 } = {}) {
      clock = t;
      const want = near.some((p) => Math.abs(p.x) < 1.5 && Math.abs(p.z - D) < 1.75) ? 1 : 0;
      if (Math.abs(want - swing) > 0.001) { swing += (want - swing) * (1 - Math.exp(-dt * 5)); doors.forEach((d, i) => { d.rotation.y = (i ? 1 : -1) * swing * 1.25; }); }
      for (const s of Object.values(screens)) s.tick(t);
      if (sim.moving()) { sim.step(dt); placeBalls(); }
      if (held.carrom) { coins.step(dt); placeCoins(); } else if (state.open) { coinTurns.tick(dt, true); if (coins.moving() || clock - flicked < 0.2) placeCoins(); }
      const cooking = state.open && !["closed", "maintenance"].includes(state.by["KITCHEN-01"]?.status) && !state.by["KITCHEN-01"]?.frozen;
      steam.visible = cooking && t % 12 < 8.6; steam.material.uniforms.time.value = t; steam.material.uniforms.size.value = size; cookNow(t, cooking);
      const s = (Date.now() / 1000 + 19800) % 43200; hands[0].rotation.z = (-s / 43200) * 2 * PI; hands[1].rotation.z = (-(s % 3600) / 3600) * 2 * PI; hands[2].rotation.z = (-Math.floor(s % 60) / 60) * 2 * PI;

    },
    dispose() { for (const g of bin) g.dispose(); Object.values(screens).forEach((s) => s.dispose()); board.dispose(); boardMat.dispose(); steam.material.dispose(); },
  };
}
