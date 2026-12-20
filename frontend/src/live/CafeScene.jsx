/**
 * DQD café — interactive 3D digital twin (React Three Fiber + drei). Lazy-loaded only on /live.
 *
 * Rendering is on demand (frameloop="demand"): frames are drawn when the camera moves, data changes or a
 * status indicator is animating — never a constant 60 fps loop. Low-power devices get no shadows, lower DPR
 * and simpler materials.
 */
import { CameraControls, Instance, Instances, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { createContext, memo, useContext, useEffect, useImperativeHandle, useMemo, useRef, forwardRef } from "react";
import * as THREE from "three";
import { FIXTURES, FLOOR, STATIONS, VIEWS, WALK, ZONES } from "./layout";
import { MAX_GROUP, matchesFilter, STATUS } from "./logic";
import { makeTableSim, makeTurns } from "./tableSim";
import { fallbackImage } from "../components/ui";

const W = FLOOR.width / 2;
const D = FLOOR.depth / 2;
const H = FLOOR.wallHeight;
const CYAN = "#29AAE4";
const LOGO_ICE = "#88DFC2"; // logo ice green (docs/DESIGN_SYSTEM.md)
const SHIRTS = ["#29AAE4", "#f97316", "#a855f7", "#22c55e", "#ef4444", "#eab308", "#ec4899", "#14b8a6"];
const SKINS = ["#f1c7a5", "#d9a37c", "#a8714d", "#7a4b2f"];
const HAIR = ["#1f1a17", "#3b2a20", "#5a3b22", "#0d0d0d"];

/* ───────────── procedural textures (no image downloads) ───────────── */
function canvasTexture(size, draw, repeat = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(ctx, size, base, spread, dots = 2400) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < dots; i++) {
    const v = Math.random() * spread;
    ctx.fillStyle = `rgba(255,255,255,${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.4, 1.4);
  }
}
function signTexture() {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = "#0d1114";
    ctx.fillRect(0, 0, s, s);
    ctx.font = "900 132px Orbitron, Barlow Condensed, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = LOGO_ICE;
    ctx.shadowColor = LOGO_ICE;
    ctx.shadowBlur = 28;
    ctx.fillText("DQD", s / 2, s * 0.52);
    ctx.font = "700 46px Orbitron, Barlow Condensed, sans-serif";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#e6fbf4";
    ctx.fillText("GAMING HUB", s / 2, s * 0.74);
  });
}
function movieTexture(kind) {
  return canvasTexture(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    if (kind === "stream") { g.addColorStop(0, "#1b3a6b"); g.addColorStop(0.5, "#29AAE4"); g.addColorStop(1, "#f59e0b"); }
    else { g.addColorStop(0, "#0f2a3a"); g.addColorStop(0.6, "#29AAE4"); g.addColorStop(1, "#7c3aed"); }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "rgba(255,255,255,.18)";
    for (let i = 0; i < 6; i++) ctx.fillRect(0, (i * s) / 6 + 6, s, 3);
  });
}

/** Carrom board face: plywood, border lines, base lines with red circles, centre rings, corner arrows, pockets. */
function carromTexture() {
  const t = canvasTexture(512, (c, s) => {
    c.fillStyle = "#efd39b"; c.fillRect(0, 0, s, s);
    c.strokeStyle = "rgba(120,80,40,.15)"; c.lineWidth = 2;
    for (let k = 0; k < 40; k++) { c.beginPath(); c.moveTo(0, k * 13 + 4); c.bezierCurveTo(s * 0.3, k * 13 - 6, s * 0.7, k * 13 + 12, s, k * 13 + 2); c.stroke(); }
    const ink = "#2b1a10", red = "#b3121f", m = s * 0.16, L = s - 2 * m;
    c.lineWidth = 3; c.strokeStyle = ink;
    for (let side = 0; side < 4; side++) {                 // base lines on each side, with red end circles
      c.save(); c.translate(s / 2, s / 2); c.rotate((side * Math.PI) / 2); c.translate(-s / 2, -s / 2);
      c.strokeRect(m + s * 0.04, s - m - s * 0.05, L - s * 0.08, s * 0.05);
      c.fillStyle = red;
      for (const x of [m + s * 0.04, s - m - s * 0.04]) { c.beginPath(); c.arc(x, s - m - s * 0.025, s * 0.026, 0, 7); c.fill(); c.stroke(); }
      c.restore();
    }
    c.lineWidth = 2;                                       // corner arrows towards the pockets
    for (const [x, y, dx, dy] of [[m, m, -1, -1], [s - m, m, 1, -1], [m, s - m, -1, 1], [s - m, s - m, 1, 1]]) {
      c.beginPath(); c.moveTo(x - dx * s * 0.12, y - dy * s * 0.12); c.lineTo(x + dx * s * 0.03, y + dy * s * 0.03); c.stroke();
    }
    c.beginPath(); c.arc(s / 2, s / 2, s * 0.15, 0, 7); c.stroke();   // centre circles
    c.strokeStyle = red; c.lineWidth = 3; c.beginPath(); c.arc(s / 2, s / 2, s * 0.13, 0, 7); c.stroke();
    c.fillStyle = red; c.beginPath(); c.arc(s / 2, s / 2, s * 0.03, 0, 7); c.fill();
    c.fillStyle = "#111";                                  // pockets
    for (const [x, y] of [[s * 0.06, s * 0.06], [s * 0.94, s * 0.06], [s * 0.06, s * 0.94], [s * 0.94, s * 0.94]]) { c.beginPath(); c.arc(x, y, s * 0.045, 0, 7); c.fill(); }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(1, 1);
  return t;
}

/* ───────────── shared materials (created once per scene, disposed on unmount) ───────────── */
const Mats = createContext(null);
const useMats = () => useContext(Mats);

function useMaterialSet(hq) {
  const set = useMemo(() => {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const concrete = canvasTexture(256, (c, s) => noise(c, s, "#3a3f44", 0.07, 3000), [8, 6]);
    const carpet = canvasTexture(128, (c, s) => noise(c, s, "#1d2433", 0.05, 2600), [10, 10]);
    const tiles = canvasTexture(128, (c, s) => { c.fillStyle = "#cfd5da"; c.fillRect(0, 0, s, s); c.fillStyle = "#9aa3ab"; c.fillRect(0, 0, s / 2, s / 2); c.fillRect(s / 2, s / 2, s / 2, s / 2); }, [8, 6]);
    const rubber = canvasTexture(128, (c, s) => { noise(c, s, "#25292e", 0.05, 1600); c.strokeStyle = "rgba(41,170,228,.18)"; c.lineWidth = 2; c.strokeRect(1, 1, s - 2, s - 2); }, [6, 5]);
    return {
      floor: std({ map: concrete, roughness: 0.55, metalness: 0.15, color: "#ffffff" }),
      carpet: std({ map: carpet, roughness: 1 }),
      tiles: std({ map: tiles, roughness: 0.5 }),
      rubber: std({ map: rubber, roughness: 0.85 }),
      wall: std({ color: "#2b3035", roughness: 0.92 }),
      wallDark: std({ color: "#1c2024", roughness: 0.95 }),
      panel: std({ color: "#353b42", roughness: 0.8 }),
      trim: std({ color: "#15181b", roughness: 0.6, metalness: 0.3 }),
      metal: std({ color: "#a5adb5", roughness: 0.32, metalness: 0.85 }),
      steel: std({ color: "#c6ccd2", roughness: 0.25, metalness: 0.9 }),
      black: std({ color: "#0e1013", roughness: 0.4, metalness: 0.2 }),
      white: std({ color: "#eef1f3", roughness: 0.35 }),
      wood: std({ color: "#4a3426", roughness: 0.6 }),
      woodDark: std({ color: "#2e2018", roughness: 0.55 }),
      quartz: std({ color: "#e4e7ea", roughness: 0.2, metalness: 0.05 }),
      sofa: std({ color: "#3d4656", roughness: 0.95 }),
      cushion: std({ color: "#4b566a", roughness: 1 }),
      leather: std({ color: "#1d2127", roughness: 0.5 }),
      seat: std({ color: "#5a2430", roughness: 0.85 }),
      felt: std({ color: "#1d6b3c", roughness: 0.95 }),
      feltDark: std({ color: "#164f2d", roughness: 0.95 }),
      glass: new THREE.MeshStandardMaterial({ color: "#a8d8ee", transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false }),
      led: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: hq ? 2.2 : 1.6, toneMapped: false }),
      warm: new THREE.MeshStandardMaterial({ color: "#ffd9a0", emissive: "#ffcf8a", emissiveIntensity: 1.6, toneMapped: false }),
      screenOff: std({ color: "#07090b", roughness: 0.2, metalness: 0.4 }),
      sign: (() => { const t = signTexture(); return new THREE.MeshStandardMaterial({ map: t, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 1.1, toneMapped: false }); })(),
      movieTv: new THREE.MeshBasicMaterial({ map: movieTexture("tv"), toneMapped: false }),
      movieStream: new THREE.MeshBasicMaterial({ map: movieTexture("stream"), toneMapped: false }),
      hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      shirts: SHIRTS.map((color) => std({ color, roughness: 0.85 })),
      skins: SKINS.map((color) => std({ color, roughness: 0.7 })),
      hair: HAIR.map((color) => std({ color, roughness: 0.9 })),
      jeans: std({ color: "#2d3e5c", roughness: 0.95 }),
      cone: std({ color: "#f97316", roughness: 0.6 }),
      paver: std({ map: canvasTexture(128, (c, sz) => { c.fillStyle = "#8d9197"; c.fillRect(0, 0, sz, sz); c.strokeStyle = "#6c7076"; c.lineWidth = 3; for (let k = 0; k <= sz; k += sz / 4) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k, sz); c.stroke(); c.beginPath(); c.moveTo(0, k); c.lineTo(sz, k); c.stroke(); } }, [4, 3]), roughness: 0.9 }),
      carromTop: std({ map: carromTexture(), roughness: 0.45 }),
      coinWhite: std({ color: "#f3ead8", roughness: 0.4 }),
      coinBlack: std({ color: "#1b1b1b", roughness: 0.4 }),
      coinRed: std({ color: "#c1121f", roughness: 0.4 }),
      bulb: new THREE.MeshStandardMaterial({ color: "#ffd9a0", emissive: "#ffcf8a", emissiveIntensity: 2.2, toneMapped: false }),
      bulbOff: std({ color: "#5a5248", roughness: 0.6 }),
      foliage: std({ color: "#2f7d32", roughness: 0.9 }),
      pot: std({ color: "#a0522d", roughness: 0.8 }),
      stripe: std({ map: canvasTexture(64, (c, sz) => { c.fillStyle = "#facc15"; c.fillRect(0, 0, sz, sz); c.fillStyle = "#111"; for (let i = -sz; i < sz * 2; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 8, 0); c.lineTo(i + 8 - sz, sz); c.lineTo(i - sz, sz); c.fill(); } }, [6, 1]), roughness: 0.6 }),
    };
  }, [hq]);
  useEffect(() => () => {
    Object.values(set).flat().forEach((m) => { m.map?.dispose?.(); m.dispose?.(); });
  }, [set]);
  return set;
}

/* ───────────── primitives ───────────── */
function Box({ args, position, rotation, m, cast = true, receive = true, ...rest }) {
  return (
    <mesh position={position} rotation={rotation} material={m} castShadow={cast} receiveShadow={receive} {...rest}>
      <boxGeometry args={args} />
    </mesh>
  );
}
function Cyl({ args, position, rotation, m, cast = true }) {
  return (
    <mesh position={position} rotation={rotation} material={m} castShadow={cast} receiveShadow>
      <cylinderGeometry args={args} />
    </mesh>
  );
}

/* ───────────── status indicator (floor outline + glow) ───────────── */
function StatusPad({ w, d, status, active, dim, pulse }) {
  const color = STATUS[status]?.color || STATUS.closed.color;
  const fill = useRef();
  const edge = useMemo(() => new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true }), [color]);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }), [color]);
  useEffect(() => () => { edge.dispose(); glow.dispose(); }, [edge, glow]);
  edge.opacity = dim ? 0.25 : 1;
  useFrame(({ clock }) => {
    if (!fill.current) return;
    const base = dim ? 0.03 : active ? 0.24 : 0.12;
    fill.current.material.opacity = pulse && !dim ? base + Math.sin(clock.elapsedTime * 3) * 0.06 : base;
  });
  const t = active ? 0.09 : 0.05;
  return (
    <group position={[0, 0.012, 0]}>
      <mesh ref={fill} rotation={[-Math.PI / 2, 0, 0]} material={glow}><planeGeometry args={[w, d]} /></mesh>
      {[[0, -d / 2, w + t, t], [0, d / 2, w + t, t], [-w / 2, 0, t, d], [w / 2, 0, t, d]].map(([x, z, a, b], i) => (
        <mesh key={i} position={[x, 0.004, z]} rotation={[-Math.PI / 2, 0, 0]} material={edge}><planeGeometry args={[a, b]} /></mesh>
      ))}
    </group>
  );
}

/* ───────────── interactive wrapper: hover + click + highlight ───────────── */
function StationShell({ station, ui, children, pad, labelY, hit }) {
  const p = STATIONS[station.code];
  const selected = ui.selected === station.code;
  const hovered = ui.hovered === station.code;
  const dim = !matchesFilter(station, ui.filter);
  const over = (e) => { e.stopPropagation(); ui.setHovered(station.code); document.body.style.cursor = "pointer"; };
  const out = () => { ui.setHovered(null); document.body.style.cursor = ""; };
  return (
    <group position={[p.x, 0, p.z]}>
      {children}
      {pad && <StatusPad w={pad[0]} d={pad[1]} status={station.status} active={selected || hovered} dim={dim} pulse={station.status === "occupied" && !ui.reduced} />}
      <mesh position={hit.pos} material={ui.mats.hit} onClick={(e) => { e.stopPropagation(); ui.onSelect(station.code); }} onPointerOver={over} onPointerOut={out}>
        <boxGeometry args={hit.size} />
      </mesh>
    </group>
  );
}

/* ───────────── live screen: game cover art (or a title card) drawn into a canvas texture ───────────── */
function useScreenTexture(title, image, caption) {
  const invalidate = useThree((st) => st.invalidate);
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 288;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.userData.canvas = c;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => {
    if (!title) return undefined;
    const c = tex.userData.canvas;
    const ctx = c.getContext("2d");
    const paint = (img) => {
      const g = ctx.createLinearGradient(0, 0, 512, 288);
      g.addColorStop(0, "#0f2a3a"); g.addColorStop(0.6, "#1f7fb0"); g.addColorStop(1, "#5b2fb8");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 288);
      if (img) {
        const r = Math.max(512 / img.width, 288 / img.height);
        ctx.drawImage(img, (512 - img.width * r) / 2, (288 - img.height * r) / 2, img.width * r, img.height * r);
      } else {
        ctx.fillStyle = "rgba(255,255,255,.08)";
        for (let i = 0; i < 9; i++) ctx.fillRect(0, i * 32 + 10, 512, 4);
        ctx.beginPath();
        ctx.moveTo(380, 60); ctx.lineTo(470, 110); ctx.lineTo(380, 160); ctx.closePath();
        ctx.fillStyle = "rgba(255,255,255,.14)";
        ctx.fill();
      }
      const band = ctx.createLinearGradient(0, 140, 0, 288);
      band.addColorStop(0, "rgba(0,0,0,0)"); band.addColorStop(1, "rgba(0,0,0,.86)");
      ctx.fillStyle = band;
      ctx.fillRect(0, 140, 512, 148);
      ctx.font = "800 22px Barlow Condensed, sans-serif";
      ctx.fillStyle = CYAN;
      ctx.fillText(caption, 22, 226);
      let size = 44;
      ctx.font = `900 ${size}px Barlow Condensed, sans-serif`;
      while (ctx.measureText(title).width > 468 && size > 22) { size -= 2; ctx.font = `900 ${size}px Barlow Condensed, sans-serif`; }
      ctx.fillStyle = "#ffffff";
      ctx.fillText(title, 22, 266);
      tex.needsUpdate = true;
      invalidate();
    };
    paint(null);
    if (!image) return undefined;
    const img = new Image();
    img.crossOrigin = "anonymous"; // the API sends CORS headers; without them the image just doesn't load (never taints)
    img.onload = () => paint(img);
    img.src = image;
    return () => { img.onload = null; };
  }, [title, image, caption, tex, invalidate]);
  return tex;
}

function useScreenMaterial(title, image, caption) {
  const tex = useScreenTexture(title, image, caption);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), [tex]);
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
}

/* ───────────── people (simple, friendly low-poly figures — only where a place is really in use) ───────────── */
function Limb({ r = 0.05, len = 0.3, position, rotation, m }) {
  return <mesh position={position} rotation={rotation} material={m} castShadow><capsuleGeometry args={[r, len, 3, 8]} /></mesh>;
}

function Person({ position, rotation = 0, i = 0, pose = "sit", reduced, prop = true }) {
  const m = useMats();
  const body = useRef();
  const shirt = m.shirts[i % m.shirts.length];
  const skin = m.skins[(i * 3 + 1) % m.skins.length];
  const hair = m.hair[i % m.hair.length];
  useFrame(({ clock }) => {
    if (!body.current || reduced) return;
    const t = clock.elapsedTime + i * 1.7;
    body.current.rotation.z = Math.sin(t * 1.2) * (pose === "drive" ? 0.06 : 0.03);
    body.current.rotation.x = pose === "stand" ? 0.25 + Math.sin(t * 0.9) * 0.04 : 0;
  });
  const stand = pose === "stand";
  const hip = stand ? 0.86 : 0;
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <group ref={body} position={[0, hip, 0]}>
        <mesh position={[0, 0.3, 0.02]} material={shirt} castShadow><capsuleGeometry args={[0.13, 0.26, 4, 10]} /></mesh>
        <mesh position={[0, 0.66, 0]} material={skin} castShadow><sphereGeometry args={[0.1, 16, 12]} /></mesh>
        <mesh position={[0, 0.69, 0.015]} material={hair}><sphereGeometry args={[0.104, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        {[-1, 1].map((sd) => (
          <Limb key={sd} r={0.042} len={pose === "drive" ? 0.3 : 0.22} m={shirt}
            position={[sd * 0.16, pose === "drive" ? 0.4 : 0.32, pose === "drive" ? -0.16 : -0.1]}
            rotation={[pose === "drive" ? 1.25 : stand ? 0.9 : 1.05, 0, sd * 0.22]} />
        ))}
        {pose === "sit" && prop && <Box args={[0.17, 0.045, 0.08]} position={[0, 0.24, -0.25]} m={m.black} cast={false} />}
        {stand && prop && <Cyl args={[0.008, 0.014, 1.45, 8]} position={[0.05, 0.25, -0.55]} rotation={[1.32, 0, 0]} m={m.wood} cast={false} />}
      </group>
      {stand ? (
        [-1, 1].map((sd) => <Limb key={sd} r={0.06} len={0.62} position={[sd * 0.08, 0.43, 0]} m={m.jeans} />)
      ) : (
        <>
          {[-1, 1].map((sd) => <Limb key={`t${sd}`} r={0.056} len={0.3} position={[sd * 0.075, 0.04, -0.2]} rotation={[Math.PI / 2, 0, 0]} m={m.jeans} />)}
          {[-1, 1].map((sd) => pose === "drive"
            ? <Limb key={`s${sd}`} r={0.05} len={0.32} position={[sd * 0.085, -0.06, -0.55]} rotation={[1.25, 0, 0]} m={m.jeans} />
            : <Limb key={`s${sd}`} r={0.05} len={0.36} position={[sd * 0.075, -0.25, -0.42]} m={m.jeans} />)}
        </>
      )}
    </group>
  );
}

/** A standing figure whose legs / arms / body are exposed on `rig` so a walker can animate them. */
function Figure({ i, rig }) {
  const m = useMats();
  const shirt = m.shirts[(i + 3) % m.shirts.length];
  const skin = m.skins[(i * 3 + 2) % m.skins.length];
  const hair = m.hair[(i + 1) % m.hair.length];
  const set = (k) => (el) => { rig.current[k] = el; };
  return (
    <group ref={set("body")}>
      {[-1, 1].map((sd, k) => (
        <group key={sd} ref={set(`leg${k}`)} position={[sd * 0.08, 0.86, 0]}>
          <Limb r={0.06} len={0.62} position={[0, -0.42, 0]} m={m.jeans} />
        </group>
      ))}
      <mesh position={[0, 1.16, 0.02]} material={shirt} castShadow><capsuleGeometry args={[0.13, 0.26, 4, 10]} /></mesh>
      <mesh position={[0, 1.52, 0]} material={skin} castShadow><sphereGeometry args={[0.1, 16, 12]} /></mesh>
      <mesh position={[0, 1.55, 0.015]} material={hair}><sphereGeometry args={[0.104, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      {[-1, 1].map((sd, k) => (
        <group key={sd} ref={set(`arm${k}`)} position={[sd * 0.17, 1.38, 0]} rotation={[0, 0, sd * 0.12]}>
          <Limb r={0.042} len={0.3} position={[0, -0.22, 0]} m={shirt} />
        </group>
      ))}
    </group>
  );
}

function stride(rig, phase, amount) {
  const r = rig.current;
  const sw = Math.sin(phase) * amount;
  if (r.leg0) { r.leg0.rotation.x = sw; r.leg1.rotation.x = -sw; }
  if (r.arm0) { r.arm0.rotation.x = -sw * 0.8; r.arm1.rotation.x = sw * 0.8; }
  if (r.body) r.body.position.y = Math.abs(Math.sin(phase)) * 0.035 * (amount ? 1 : 0);
}

/** Someone walking a closed loop (local [x, z] points) — used for the carrom corner regular. */
function Walker({ path, i = 0, offset = 0, speed = 0.42, reduced }) {
  const root = useRef();
  const rig = useRef({});
  const route = useMemo(() => {
    const lens = path.map((a, k) => { const b = path[(k + 1) % path.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    return { lens, total: lens.reduce((x, y) => x + y, 0) };
  }, [path]);
  useFrame(({ clock }) => {
    if (!root.current) return;
    const t = clock.elapsedTime;
    let rest = (((offset * route.total + (reduced ? 0 : t * speed)) % route.total) + route.total) % route.total;
    let k = 0;
    while (k < path.length - 1 && rest > route.lens[k]) { rest -= route.lens[k]; k++; }
    const a = path[k], b = path[(k + 1) % path.length], f = route.lens[k] ? rest / route.lens[k] : 0;
    root.current.position.set(a[0] + (b[0] - a[0]) * f, 0, a[1] + (b[1] - a[1]) * f);
    root.current.rotation.y = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    stride(rig, t * 6.5 + i * 1.3, reduced ? 0 : 0.55);
  });
  return <group ref={root}><Figure i={i} rig={rig} /></group>;
}

/* ── roaming: the extra people of a group wander the public floor (see WALK in layout.js) ── */
const NEIGHBOURS = (() => {
  const n = {};
  for (const [a, b] of WALK.edges) { (n[a] ||= []).push(b); (n[b] ||= []).push(a); }
  return n;
})();
const HANGOUT = new Set(WALK.hangout);
function rngFor(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

function RoamingWalker({ start, seed, registry, reduced }) {
  const root = useRef();
  const rig = useRef({});
  const st = useRef(null);
  if (!st.current) {
    const rnd = rngFor(seed + 7);
    const pick = (from, prev) => {
      const opts = NEIGHBOURS[from].filter((n) => n !== prev);
      const list = opts.length ? opts : NEIGHBOURS[from];
      return list[Math.floor(rnd() * list.length)];
    };
    st.current = { rnd, pick, from: start, to: pick(start, null), t: rnd() * 0.6, pause: rnd() * 2, phase: rnd() * 6, lane: (rnd() - 0.5) * 0.36,
      speed: 0.55 + rnd() * 0.25 };
  }
  useEffect(() => () => registry.current.delete(seed), [registry, seed]);
  useFrame((_, delta) => {
    if (!root.current) return;
    const s = st.current;
    const dt = Math.min(delta, 0.1);
    const A = WALK.nodes[s.from], B = WALK.nodes[s.to];
    const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz) || 1;
    if (!reduced) {
      if (s.pause > 0) s.pause -= dt;
      else {
        s.t += (s.speed * dt) / len;
        s.phase += dt * 6.5;
        if (s.t >= 1) {
          const prev = s.from;
          s.from = s.to; s.t = 0; s.to = s.pick(s.from, prev);
          if (HANGOUT.has(s.from) && s.rnd() < 0.4) s.pause = 2 + s.rnd() * 5; // stop and hang out for a bit
        }
      }
    }
    const A2 = WALK.nodes[s.from], B2 = WALK.nodes[s.to];
    const ex = B2[0] - A2[0], ez = B2[1] - A2[1], l2 = Math.hypot(ex, ez) || 1;
    const k = s.pause > 0 ? 0 : s.t;
    // walk slightly to one side of the line so a crowd doesn't stack up; squeeze to the middle in the doorway
    const lane = s.from === WALK.door || s.to === WALK.door ? s.lane * 0.3 : s.lane;
    const x = A2[0] + ex * k + (-ez / l2) * lane, z = A2[1] + ez * k + (ex / l2) * lane;
    root.current.position.set(x, 0, z);
    if (s.pause <= 0) root.current.rotation.y = Math.atan2(-ex, -ez);
    stride(rig, s.phase, reduced || s.pause > 0 ? 0 : 0.55);
    registry.current.set(seed, [x, z]);
  });
  return <group ref={root}><Figure i={seed} rig={rig} /></group>;
}

function nearestNode(x, z, names) {
  let best = names[0], bd = Infinity;
  for (const n of names) { const [nx, nz] = WALK.nodes[n]; const d = (nx - x) ** 2 + (nz - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}

/** Everyone in a group who doesn't fit on the seats becomes a roaming walker that starts near their place. */
function roamersFor(stations) {
  const out = [];
  stations.forEach((s, si) => {
    if (s.status !== "occupied") return;
    const n = Math.min(Math.max(1, s.players || 1), MAX_GROUP);
    let seated = n, start = "f2";
    if (s.kind === "ps5") {
      const sim = (s.modes || []).includes("simulator");
      const driving = sim && s.mode === "simulator" ? 1 : 0;
      seated = driving + Math.min(sim ? 2 : 3, n - driving);
      const p = STATIONS[s.code];
      start = p ? nearestNode(p.x, -1.7, ["p1", "p2", "p3"]) : "p2";
    } else if (s.kind === "stream") { seated = Math.min(n, 8); start = "f1"; }
    else if (s.kind === "pool") { seated = Math.min(n, 4); start = "q2"; }
    for (let k = 0; k < n - seated; k++) out.push({ key: `${s.code}-${k}`, start, seed: (si + 1) * 31 + k * 7 });
  });
  return out;
}


/** Outside the entrance: a carrom board where people hang out while the café is open (decoration — not bookable). */
const CARROM = { x: 3.7, z: D + 2.0 };
function CarromCorner({ open, reduced }) {
  const m = useMats();
  const striker = useRef();
  const coinRefs = useRef([]);
  const coins = useMemo(() => {
    const out = [{ p: [0, 0], c: "red" }];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; out.push({ p: [Math.cos(a) * 0.035, Math.sin(a) * 0.035], c: k % 2 ? "black" : "white" }); }
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + 0.26; out.push({ p: [Math.cos(a) * 0.07, Math.sin(a) * 0.07], c: k % 2 ? "white" : "black" }); }
    return out;
  }, []);
  // The three seated players take turns: each puts the striker on their own baseline and flicks it at a coin.
  const game = useMemo(() => {
    let turn = 0;
    const base = (b, rnd) => {
      const off = (rnd() - 0.5) * 0.4;
      const spot = [[off, 0.3], [-0.3, off], [off, -0.3]][turn++ % 3];
      b.x = spot[0]; b.z = spot[1];
    };
    const sim = makeTableSim(
      [...coins.map((c) => ({ x: c.p[0], z: c.p[1], r: 0.016 })), { x: 0.02, z: 0.3, r: 0.022, cue: true }],
      { hw: 0.4, hd: 0.4, pockets: [[-0.385, -0.385], [0.385, -0.385], [-0.385, 0.385], [0.385, 0.385]], pocketR: 0.03,
        friction: 2.4, roll: 0.12, cushion: 0.6, speed: [0.8, 1.25], seed: 11, beforeShot: base, onCueSink: base },
    );
    return { sim, turns: makeTurns(sim, { aim: 2.2, rerackBelow: 6, rerackPause: 3 }) };
  }, [coins]);
  useFrame((_, delta) => {
    game.turns.tick(delta, open && !reduced);
    game.sim.bodies.forEach((b, k) => {
      const mesh = b.cue ? striker.current : coinRefs.current[k];
      if (!mesh) return;
      mesh.visible = b.on;
      mesh.position.x = b.x;
      mesh.position.z = b.z;
    });
  });
  const sit = open ? [[0, 0.72, 0], [-0.72, 0, -Math.PI / 2], [0, -0.72, Math.PI]] : [];
  return (
    <group position={[CARROM.x, 0, CARROM.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} material={m.paver} receiveShadow><planeGeometry args={[3.4, 2.8]} /></mesh>
      {/* table: stand + frame + board */}
      {[[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]].map(([x, z]) => <Box key={`${x}${z}`} args={[0.05, 0.72, 0.05]} position={[x, 0.36, z]} m={m.woodDark} />)}
      <Box args={[0.98, 0.06, 0.98]} position={[0, 0.75, 0]} m={m.woodDark} />
      <mesh position={[0, 0.782, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.carromTop} receiveShadow><planeGeometry args={[0.84, 0.84]} /></mesh>
      {coins.map((cn, k) => (
        <mesh key={k} ref={(el) => { coinRefs.current[k] = el; }} position={[cn.p[0], 0.788, cn.p[1]]} material={cn.c === "red" ? m.coinRed : cn.c === "black" ? m.coinBlack : m.coinWhite}>
          <cylinderGeometry args={[0.016, 0.016, 0.008, 14]} />
        </mesh>
      ))}
      <mesh ref={striker} position={[0.02, 0.806, 0.3]} material={m.coinWhite}><cylinderGeometry args={[0.022, 0.022, 0.01, 18]} /></mesh>
      {/* stools (always there) + players and friends while open */}
      {[[0, 0.72], [-0.72, 0], [0, -0.72]].map(([x, z]) => (
        <group key={`s${x}${z}`} position={[x, 0, z]}>
          <Cyl args={[0.025, 0.025, 0.42, 10]} position={[0, 0.21, 0]} m={m.metal} />
          <Cyl args={[0.17, 0.17, 0.05, 18]} position={[0, 0.445, 0]} m={m.leather} />
        </group>
      ))}
      {sit.map(([x, z, r], k) => <Person key={k} position={[x, 0.47, z]} rotation={r} i={k + 13} prop={false} reduced={reduced} />)}
      {open && <Person position={[0.95, 0, 0.55]} rotation={1.05} pose="stand" prop={false} i={17} reduced={reduced} />}
      {open && <Person position={[1.0, 0, -0.5]} rotation={2.03} pose="stand" prop={false} i={19} reduced={reduced} />}
      {open && <Walker path={[[-1.35, 1.2], [1.4, 1.2], [1.4, -1.05], [-1.35, -1.05]]} i={23} speed={0.3} reduced={reduced} />}
      {/* string lights + plants */}
      {[-1.6, 1.6].map((x) => <Box key={x} args={[0.05, 2.4, 0.05]} position={[x, 1.2, -1.3]} m={m.trim} />)}
      <Box args={[3.2, 0.01, 0.01]} position={[0, 2.25, -1.3]} m={m.black} cast={false} />
      {Array.from({ length: 9 }, (_, k) => <mesh key={k} position={[-1.5 + k * 0.375, 2.2 - Math.sin((k / 8) * Math.PI) * 0.12, -1.3]} material={open ? m.bulb : m.bulbOff}><sphereGeometry args={[0.04, 10, 8]} /></mesh>)}
      {[[-1.5, 1.2], [1.5, 1.2]].map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <Cyl args={[0.16, 0.12, 0.34, 14]} position={[0, 0.17, 0]} m={m.pot} />
          <mesh position={[0, 0.5, 0]} material={m.foliage} castShadow><sphereGeometry args={[0.24, 12, 10]} /></mesh>
        </group>
      ))}
      {open && <pointLight position={[0, 2.0, -0.6]} color="#ffd9a0" intensity={3} distance={4.5} decay={2} />}
    </group>
  );
}

/** Two cones + striped bar: a place switched off in Screens & spaces (frozen, under maintenance). */
function MaintenanceBarrier({ width = 1.4, position = [0, 0, 0], rotation = 0 }) {
  const m = useMats();
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-width / 2, width / 2].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Cyl args={[0.025, 0.14, 0.5, 14]} position={[0, 0.27, 0]} m={m.cone} />
          <Box args={[0.32, 0.03, 0.32]} position={[0, 0.015, 0]} m={m.black} />
        </group>
      ))}
      <Box args={[width, 0.09, 0.03]} position={[0, 0.44, 0]} m={m.stripe} />
    </group>
  );
}

/* ───────────── furniture ───────────── */
function Sofa({ position, rotation = 0, width = 1.5 }) {
  const m = useMats();
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Box args={[width, 0.28, 0.82]} position={[0, 0.2, 0]} m={m.sofa} />
      <Box args={[width, 0.5, 0.2]} position={[0, 0.5, 0.31]} m={m.sofa} />
      <Box args={[0.16, 0.42, 0.82]} position={[-width / 2 + 0.08, 0.38, 0]} m={m.sofa} />
      <Box args={[0.16, 0.42, 0.82]} position={[width / 2 - 0.08, 0.38, 0]} m={m.sofa} />
      {[-0.36, 0.36].map((x) => <RoundedBox key={x} args={[width / 2 - 0.2, 0.14, 0.6]} radius={0.05} smoothness={2} position={[x * (width / 1.5), 0.41, -0.04]} material={m.cushion} castShadow />)}
      <Box args={[width - 0.1, 0.06, 0.7]} position={[0, 0.04, 0]} m={m.black} />
    </group>
  );
}

function TvWall({ playing, wide = 1.3, screen }) {
  const m = useMats();
  return (
    <group>
      <Box args={[wide + 0.4, 1.7, 0.05]} position={[0, 1.15, -0.03]} m={m.panel} />
      <Box args={[wide, wide * 0.58, 0.06]} position={[0, 1.35, 0.03]} m={m.black} />
      <mesh position={[0, 1.35, 0.065]} material={playing ? screen || m.movieTv : m.screenOff}><planeGeometry args={[wide - 0.06, wide * 0.58 - 0.06]} /></mesh>
      <Box args={[wide + 0.3, 0.025, 0.03]} position={[0, 0.98, 0.04]} m={m.led} cast={false} />
      <Box args={[1.15, 0.42, 0.42]} position={[0, 0.21, 0.2]} m={m.trim} />
      <Box args={[0.1, 0.36, 0.26]} position={[0.32, 0.6, 0.2]} m={m.white} />
      <Box args={[0.04, 0.3, 0.24]} position={[0.32, 0.6, 0.2]} m={m.black} />
    </group>
  );
}

function SimRig() {
  const m = useMats();
  return (
    <group>
      <Box args={[0.55, 0.06, 1.25]} position={[0, 0.06, 0]} m={m.metal} />
      <RoundedBox args={[0.5, 0.12, 0.52]} radius={0.05} smoothness={2} position={[0, 0.42, 0.28]} material={m.leather} castShadow />
      <RoundedBox args={[0.5, 0.75, 0.12]} radius={0.05} smoothness={2} position={[0, 0.78, 0.55]} rotation={[0.25, 0, 0]} material={m.leather} castShadow />
      <Box args={[0.06, 0.6, 0.06]} position={[0, 0.36, -0.35]} m={m.metal} />
      <mesh position={[0, 0.68, -0.3]} rotation={[0.35, 0, 0]} material={m.black} castShadow><torusGeometry args={[0.15, 0.025, 10, 28]} /></mesh>
      <Box args={[0.34, 0.04, 0.18]} position={[0, 0.12, -0.5]} rotation={[-0.4, 0, 0]} m={m.black} />
      <Box args={[0.5, 0.012, 0.012]} position={[0, 0.07, -0.62]} m={m.led} cast={false} />
    </group>
  );
}

/* ───────────── zones ───────────── */
function Ps5Station({ station, ui }) {
  const m = useMats();
  const sim = (station.modes || []).includes("simulator");
  const playing = station.status === "occupied";
  const title = playing ? station.game?.title || station.activity || "PlayStation 5" : "";
  const screen = useScreenMaterial(title, playing && station.game ? station.game.image || fallbackImage("game", station.game) : null, station.mode === "simulator" ? "RACING SIM · NOW PLAYING" : "NOW PLAYING");
  const n = playing ? Math.max(1, Math.min(station.players || 1, MAX_GROUP)) : 0;
  const driving = playing && sim && station.mode === "simulator";
  const sofaX = sim ? 0.28 : 0;
  const sofaSeats = sim ? 2 : 3; // only 2–3 fit on the sofa; everyone else stands and walks around
  const onSofa = Math.min(sofaSeats, Math.max(0, n - (driving ? 1 : 0)));
  const spots = sim ? [-0.26, 0.26] : onSofa === 1 ? [0] : onSofa === 2 ? [-0.33, 0.33] : [-0.47, 0, 0.47];
  return (
    <StationShell station={station} ui={ui} pad={[1.62, 2.7]} labelY={2.3} hit={{ pos: [0, 0.8, -0.3], size: [1.6, 1.6, 2.6] }}>
      <group position={[0, 0, -5.38 - STATIONS[station.code].z]}><TvWall playing={playing} screen={screen} /></group>
      <Sofa position={[sofaX, 0, 0.75]} rotation={0} width={sim ? 1.1 : 1.45} />
      {sim && <group position={[-0.5, 0, -0.35]}><SimRig /></group>}
      <Cyl args={[0.16, 0.16, 0.42, 16]} position={[sim ? 0.62 : 0.66, 0.21, -0.2]} m={m.trim} />
      {driving && <Person position={[-0.5, 0.48, -0.1]} pose="drive" i={1} reduced={ui.reduced} />}
      {spots.slice(0, onSofa).map((x, k) => <Person key={k} position={[sofaX + x, 0.48, 0.74]} i={k + 2 + station.code.length} reduced={ui.reduced} />)}
      {station.frozen && <MaintenanceBarrier width={1.3} position={[0, 0, 1.25]} />}
    </StationShell>
  );
}

function Ps5Zone() {
  const m = useMats();
  const z = ZONES.ps5;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(z.x0 + z.x1) / 2, 0.004, (z.z0 + z.z1) / 2]} material={m.rubber} receiveShadow><planeGeometry args={[z.x1 - z.x0, z.z1 - z.z0]} /></mesh>
      {[-6.15, -4.35].map((x) => <Box key={x} args={[0.06, 1.5, 2.6]} position={[x, 0.75, -4.2]} m={m.panel} />)}
      <Box args={[0.08, FLOOR.lowWall, 3.2]} position={[z.x1, FLOOR.lowWall / 2, -3.9]} m={m.wall} />
      <Box args={[0.04, 0.03, 3.2]} position={[z.x1, FLOOR.lowWall + 0.01, -3.9]} m={m.led} cast={false} />
      <Box args={[5.3, 0.06, 0.06]} position={[(z.x0 + z.x1) / 2, H - 0.25, -5.42]} m={m.led} cast={false} />
    </group>
  );
}

function Theatre({ station, ui }) {
  const m = useMats();
  const z = ZONES.theatre;
  const playing = station.status === "occupied";
  const screen = useScreenMaterial(playing ? station.activity || "Private screening" : "", null, "NOW SHOWING");
  // Screen on the right-hand wall; two rows face it (front row nearest), so the audience looks left -> right.
  const C = 0.65; // seating centred in front of the screen
  const seats = [];
  [0.7, -0.75].forEach((dx, row) => [-1.25, -0.42, 0.42, 1.25].forEach((dz) => seats.push([dx, row * 0.18, dz + C])));
  const total = playing ? Math.max(1, Math.min(station.players || 1, MAX_GROUP)) : 0;
  const n = Math.min(total, seats.length);
  return (
    <>
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(z.x0 + z.x1) / 2, 0.004, (z.z0 + z.z1) / 2]} material={m.carpet} receiveShadow><planeGeometry args={[z.x1 - z.x0, z.z1 - z.z0]} /></mesh>
        <Box args={[z.x1 - z.x0, 1.5, 0.12]} position={[(z.x0 + z.x1) / 2, 0.75, z.z0]} m={m.wallDark} />
        <Box args={[z.x1 - z.x0, 0.03, 0.06]} position={[(z.x0 + z.x1) / 2, 1.51, z.z0]} m={m.led} cast={false} />
        <Box args={[0.1, FLOOR.lowWall, 3.3]} position={[z.x1, FLOOR.lowWall / 2, 3.85]} m={m.wallDark} />
        <Box args={[0.1, FLOOR.lowWall, 0.8]} position={[z.x1, FLOOR.lowWall / 2, 0.8]} m={m.wallDark} />
        <Box args={[0.06, 0.03, 3.3]} position={[z.x1, FLOOR.lowWall + 0.01, 3.85]} m={m.led} cast={false} />
      </group>
      <StationShell station={station} ui={ui} pad={[4.9, 4.7]} labelY={2.75} hit={{ pos: [0, 0.8, 0], size: [5, 1.6, 4.6] }}>
        <group position={[2.42, 0, C + 0.1]}>
          <Box args={[0.14, 0.9, 3.1]} position={[0.02, 0.45, 0]} m={m.trim} />
          <Box args={[0.1, 1.75, 3.05]} position={[0, 1.6, 0]} m={m.black} />
          <mesh position={[-0.06, 1.6, 0]} rotation={[0, -Math.PI / 2, 0]} material={playing ? screen : m.screenOff}><planeGeometry args={[2.9, 1.63]} /></mesh>
          <Box args={[0.04, 0.03, 3.0]} position={[-0.06, 0.72, 0]} m={m.led} cast={false} />
          {[-1.62, 1.62].map((dz) => <Box key={dz} args={[0.28, 1.0, 0.3]} position={[-0.12, 0.5, dz]} m={m.black} />)}
        </group>
        <Box args={[1.5, 0.18, 4.0]} position={[-0.75, 0.09, C]} m={m.wallDark} />
        <Instances limit={8} material={m.seat} castShadow receiveShadow>
          <boxGeometry args={[0.7, 0.42, 0.72]} />
          {seats.map(([x, y, dz], i) => <Instance key={i} position={[x, 0.3 + y, dz]} />)}
        </Instances>
        <Instances limit={8} material={m.seat} castShadow>
          <boxGeometry args={[0.18, 0.62, 0.72]} />
          {seats.map(([x, y, dz], i) => <Instance key={i} position={[x - 0.3, 0.6 + y, dz]} rotation={[0, 0, 0.18]} />)}
        </Instances>
        <Instances limit={16} material={m.leather} castShadow>
          <boxGeometry args={[0.66, 0.5, 0.08]} />
          {seats.flatMap(([x, y, dz], i) => [-0.37, 0.37].map((o) => <Instance key={`${i}${o}`} position={[x, 0.36 + y, dz + o]} />))}
        </Instances>
        {seats.slice(0, n).map(([x, y, dz], i) => <Person key={i} position={[x - 0.06, 0.51 + y, dz]} rotation={-Math.PI / 2} i={i} reduced={ui.reduced} />)}
        {station.frozen && <MaintenanceBarrier width={1.6} position={[2.0, 0, -1.4]} rotation={Math.PI / 2} />}
      </StationShell>
      <pointLight position={[-3.4, 1.7, 3.7]} color="#5fb6ff" intensity={playing ? 6 : 0.6} distance={6} decay={2} />
    </>
  );
}

/** Café staff, always on duty: the lady at the counter (DQD uniform, long hair, tapping the till) and the chef in the
 *  kitchen — a teenage cook in a grey hoodie and a red cap, stirring, now and then stepping over to the prep counter. */
function Staff({ variant, position, rotation = 0, reduced }) {
  const m = useMats();
  const root = useRef();
  const armL = useRef();
  const armR = useRef();
  const head = useRef();
  const chef = variant === "chef";
  const mats = useMemo(() => ({
    top: new THREE.MeshStandardMaterial({ color: chef ? "#6b7385" : "#29AAE4", roughness: 0.95 }), // chef: grey hoodie
    bottom: new THREE.MeshStandardMaterial({ color: chef ? "#2b3a55" : "#2b2d42", roughness: 0.9 }), // chef: dark jeans
    apron: new THREE.MeshStandardMaterial({ color: chef ? "#596071" : "#1d6b8f", roughness: 0.95 }), // chef: hood + pocket
    cap: new THREE.MeshStandardMaterial({ color: "#d42b2b", roughness: 0.7 }),
    string: new THREE.MeshStandardMaterial({ color: "#f1f1ee", roughness: 0.8 }),
  }), [chef]);
  useEffect(() => () => Object.values(mats).forEach((x) => x.dispose()), [mats]);
  const skin = m.skins[chef ? 2 : 1];
  const hair = m.hair[chef ? 0 : 1];
  useFrame(({ clock }) => {
    if (reduced || !root.current) return;
    const t = clock.elapsedTime;
    if (chef) {
      // stir at the stove; every ~12 s walk over to the prep counter and back
      const c = t % 12; // chefAtStove(t) is c < 8 — StoveFire tosses the pan in the same window
      const step = c < 8 ? 0 : c < 9 ? (c - 8) : c < 11 ? 1 : 1 - (c - 11);
      root.current.position.x = position[0] + step * 0.9;
      // right hand stirs; left hand grips the pan and lifts with each toss (every 3 s at the stove)
      if (armR.current) { armR.current.rotation.x = 1.1 + Math.sin(t * 5) * 0.25; armR.current.rotation.z = -0.25 + Math.cos(t * 5) * 0.2; }
      const toss = c < 8 ? (t % 3) / 3 : 1;
      const lift = toss < 0.35 ? Math.sin((toss / 0.35) * Math.PI) : 0;
      if (armL.current) armL.current.rotation.x = 0.85 + lift * 0.5;
    } else {
      // tap the till, glance up at customers
      if (armR.current) armR.current.rotation.x = -0.95 + Math.sin(t * 9) * 0.08;
      if (armL.current) armL.current.rotation.x = -0.95 + Math.sin(t * 9 + 1.6) * 0.08;
      if (head.current) head.current.rotation.y = Math.sin(t * 0.6) * 0.35;
    }
  });
  return (
    <group ref={root} position={position} rotation={[0, rotation, 0]}>
      {/* legs / skirt */}
      {chef
        ? [-1, 1].map((sd) => <Limb key={sd} r={0.06} len={0.62} position={[sd * 0.08, 0.43, 0]} m={mats.bottom} />)
        : <mesh position={[0, 0.5, 0]} material={mats.bottom} castShadow><cylinderGeometry args={[0.13, 0.2, 0.62, 16]} /></mesh>}
      {!chef && [-1, 1].map((sd) => <Limb key={sd} r={0.045} len={0.22} position={[sd * 0.06, 0.12, 0]} m={skin} />)}
      {/* body + apron (chef: hoodie with the hood bunched behind the neck, drawstrings and a front pocket) */}
      <mesh position={[0, 1.16, 0.02]} material={mats.top} castShadow><capsuleGeometry args={[0.13, 0.26, 4, 10]} /></mesh>
      {chef ? (
        <>
          <mesh position={[0, 1.42, 0.08]} scale={[1, 0.55, 0.75]} material={mats.apron} castShadow><sphereGeometry args={[0.12, 14, 10]} /></mesh>
          {[-1, 1].map((sd) => <mesh key={sd} position={[sd * 0.035, 1.3, -0.115]} material={mats.string}><cylinderGeometry args={[0.005, 0.005, 0.12, 6]} /></mesh>)}
          <mesh position={[0, 1.04, -0.112]} material={mats.apron}><boxGeometry args={[0.2, 0.09, 0.02]} /></mesh>
        </>
      ) : <mesh position={[0, 1.0, -0.12]} material={mats.apron}><boxGeometry args={[0.22, 0.42, 0.02]} /></mesh>}
      {/* arms */}
      {[[-1, armL], [1, armR]].map(([sd, ref]) => (
        <group key={sd} ref={ref} position={[sd * 0.17, 1.38, 0]} rotation={[0.9, 0, sd * 0.12]}>
          <Limb r={0.042} len={0.3} position={[0, -0.22, 0]} m={mats.top} />
          <mesh position={[0, -0.42, 0]} material={skin}><sphereGeometry args={[0.04, 10, 8]} /></mesh>
        </group>
      ))}
      {/* head, hair, hat (chef: a plain red baseball cap, brim forward, a little hair showing at the back) */}
      <group ref={head} position={[0, 1.52, 0]} scale={chef ? 1.06 : 1}>
        <mesh material={skin} castShadow><sphereGeometry args={[0.1, 16, 12]} /></mesh>
        {chef ? (
          <>
            <mesh position={[0, -0.005, 0.02]} material={hair}><sphereGeometry args={[0.104, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
            <mesh position={[0, 0.02, 0]} scale={[1, 0.82, 1]} material={mats.cap} castShadow><sphereGeometry args={[0.109, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
            <mesh position={[0, 0.025, -0.1]} scale={[1, 1, 0.8]} material={mats.cap}><cylinderGeometry args={[0.075, 0.075, 0.01, 18]} /></mesh>
            <mesh position={[0, 0.112, 0]} material={mats.cap}><sphereGeometry args={[0.012, 8, 6]} /></mesh>
          </>
        ) : (
          <>
            <mesh position={[0, 0.03, 0.015]} material={hair}><sphereGeometry args={[0.106, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
            <mesh position={[0, -0.14, 0.07]} material={hair}><capsuleGeometry args={[0.08, 0.24, 4, 10]} /></mesh>
          </>
        )}
      </group>
    </group>
  );
}

/** Customer wash basin against the back wall, inside a three-sided tiled surround: pedestal, bowl, tap, soap, mirror. */
function WashBasin() {
  const m = useMats();
  const mirror = useMemo(() => new THREE.MeshStandardMaterial({ color: "#dfe8ee", roughness: 0.05, metalness: 1 }), []);
  useEffect(() => () => mirror.dispose(), [mirror]);
  const { x, z } = FIXTURES.washBasin;
  return (
    <group position={[x, 0, z]}>
      {/* surround: tiled back panel, two side panels, a lintel with a light strip */}
      <Box args={[0.8, 1.7, 0.03]} position={[0, 0.85, -0.01]} m={m.white} receive />
      {[-1, 1].map((sd) => <Box key={sd} args={[0.05, 1.7, 0.56]} position={[sd * 0.425, 0.85, 0.27]} m={m.wall} />)}
      <Box args={[0.9, 0.08, 0.56]} position={[0, 1.74, 0.27]} m={m.wall} />
      <Box args={[0.7, 0.015, 0.03]} position={[0, 1.695, 0.48]} m={m.led} cast={false} />
      <Cyl args={[0.07, 0.1, 0.78, 16]} position={[0, 0.39, 0.16]} m={m.white} />
      <mesh position={[0, 0.83, 0.2]} material={m.white} castShadow><cylinderGeometry args={[0.24, 0.17, 0.12, 24, 1, true]} /></mesh>
      <mesh position={[0, 0.775, 0.2]} material={m.metal}><cylinderGeometry args={[0.17, 0.17, 0.01, 24]} /></mesh>
      <Box args={[0.5, 0.05, 0.12]} position={[0, 0.89, 0.02]} m={m.white} />
      <Cyl args={[0.012, 0.012, 0.12, 8]} position={[0, 0.96, 0.05]} m={m.steel} />
      <Box args={[0.02, 0.02, 0.1]} position={[0, 1.01, 0.1]} m={m.steel} />
      <Box args={[0.06, 0.12, 0.05]} position={[0.18, 0.97, 0.03]} m={m.leather} />
      <mesh position={[0, 1.12, 0.012]} material={mirror}><boxGeometry args={[0.42, 0.3, 0.01]} /></mesh>
      <Box args={[0.46, 0.34, 0.008]} position={[0, 1.12, 0.006]} m={m.black} cast={false} />
    </group>
  );
}

/** Snack & drinks vending machine against the kitchen side wall, front facing right: lit glass front with rows of packs, keypad and tray. */
function vendingTexture() {
  return canvasTexture(256, (g, n) => {
    g.fillStyle = "#0b1218"; g.fillRect(0, 0, n, n);
    const packs = ["#e63946", "#f4a261", "#2a9d8f", "#e9c46a", "#457b9d", "#ff6fb5", "#8ac926", "#f77f00"];
    for (let r = 0; r < 5; r++) {
      g.fillStyle = "#1c2a35"; g.fillRect(10, 20 + r * 46 + 34, n - 20, 4); // shelf
      for (let c = 0; c < 5; c++) {
        g.fillStyle = packs[(r * 3 + c) % packs.length];
        g.fillRect(18 + c * 46, 20 + r * 46, 32, 34);
        g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(18 + c * 46, 20 + r * 46, 32, 6);
      }
    }
  });
}
function VendingMachine() {
  const m = useMats();
  const front = useMemo(() => {
    const t = vendingTexture();
    return new THREE.MeshStandardMaterial({ map: t, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.2 });
  }, []);
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1f6f9c", roughness: 0.5, metalness: 0.3 }), []);
  useEffect(() => () => { front.map?.dispose(); front.dispose(); body.dispose(); }, [front, body]);
  const { x, z } = FIXTURES.vending;
  return (
    <group position={[x, 0, z]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, 0.92, 0]} material={body} castShadow receiveShadow><boxGeometry args={[0.82, 1.84, 0.7]} /></mesh>
      <mesh position={[-0.1, 1.08, 0.352]} material={front}><planeGeometry args={[0.56, 1.3]} /></mesh>
      <Box args={[0.16, 0.5, 0.02]} position={[0.29, 1.3, 0.355]} m={m.black} cast={false} />
      {[0, 1, 2].map((r) => [0, 1].map((c) => <Box key={`${r}${c}`} args={[0.045, 0.035, 0.012]} position={[0.26 + c * 0.06, 1.42 - r * 0.06, 0.37]} m={m.metal} cast={false} />))}
      <Box args={[0.1, 0.03, 0.012]} position={[0.29, 1.16, 0.37]} m={m.led} cast={false} />
      <Box args={[0.56, 0.16, 0.04]} position={[-0.1, 0.25, 0.34]} m={m.black} />
      <Box args={[0.84, 0.05, 0.72]} position={[0, 1.86, 0]} m={m.led} cast={false} />
      <pointLight position={[0, 1.1, 0.7]} color="#bfe6ff" intensity={0.9} distance={2.2} decay={2} />
    </group>
  );
}

/** Kitchen stove while open: flames under two pans, smoke rising into the hood, and the chef tossing the front pan
 *  (a flare of fire and a few bits of food jump) whenever the chef is at the stove — same 12 s rhythm as Staff's chef. */
const chefAtStove = (t) => t % 12 < 8;
function StoveFire({ reduced }) {
  const m = useMats();
  const flames = useRef([]);
  const smoke = useRef([]);
  const panA = useRef();
  const panB = useRef();
  const bits = useRef([]);
  const light = useRef();
  const mats = useMemo(() => ({
    flame: new THREE.MeshBasicMaterial({ color: "#ff8a1f", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    core: new THREE.MeshBasicMaterial({ color: "#5fb8ff", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    food: new THREE.MeshStandardMaterial({ color: "#d9a441", roughness: 0.8 }),
    smoke: Array.from({ length: 12 }, () => new THREE.MeshBasicMaterial({ color: "#c9cdd1", transparent: true, opacity: 0, depthWrite: false })),
  }), []);
  useEffect(() => () => { mats.flame.dispose(); mats.core.dispose(); mats.food.dispose(); mats.smoke.forEach((x) => x.dispose()); }, [mats]);
  // burner spots (kitchen-stove local): the chef tosses pan A, pan B simmers
  const A = [-0.6, 0.12], B = [-1.0, 0.12];
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const at = chefAtStove(t);
    const toss = at && !reduced ? (t % 3) / 3 : 1; // a toss every 3 s while he's there
    const lift = toss < 0.35 ? Math.sin((toss / 0.35) * Math.PI) : 0;
    if (panA.current) {
      panA.current.position.set(A[0] - lift * 0.05, 0.955 + lift * 0.09, A[1] + lift * 0.06);
      panA.current.rotation.x = -lift * 0.45;
    }
    if (panB.current) panB.current.rotation.y = reduced ? 0 : Math.sin(t * 0.7) * 0.08;
    // food bits fly up out of pan A and land back
    bits.current.forEach((b, i) => {
      if (!b) return;
      const ph = Math.min(1, Math.max(0, (toss - 0.08 - i * 0.02) / 0.3));
      const h = Math.sin(ph * Math.PI) * (0.16 + i * 0.03);
      b.visible = at;
      b.position.set(A[0] + Math.cos(i * 2.1) * 0.04, 0.975 + lift * 0.09 + h, A[1] + Math.sin(i * 2.1) * 0.04 + lift * 0.06);
    });
    // flames flicker; pan A flares when tossed
    const flare = lift > 0.2 ? 1 + lift * 2.2 : 1;
    flames.current.forEach((f, i) => {
      if (!f) return;
      const big = i < 4 ? flare : 1;
      const fl = reduced ? 1 : 0.8 + Math.sin(t * 17 + i * 1.7) * 0.15 + Math.sin(t * 29 + i) * 0.08;
      f.scale.set(1, fl * big, 1);
    });
    if (light.current) light.current.intensity = reduced ? 1.2 : (1.1 + Math.sin(t * 23) * 0.25) * (flare > 1 ? 2.2 : 1);
    // smoke puffs: rise from both pans to the hood, grow and fade
    smoke.current.forEach((p, i) => {
      if (!p) return;
      const life = reduced ? 0.5 : ((t * 0.32 + i / smoke.current.length) % 1);
      const src = i % 2 ? A : B;
      p.position.set(src[0] + Math.sin(life * 6 + i) * 0.06, 1.02 + life * 0.9, src[1] - life * 0.12);
      p.scale.setScalar(0.05 + life * 0.16);
      mats.smoke[i].opacity = reduced ? 0.12 : 0.32 * Math.sin(life * Math.PI) * (life < 0.95 ? 1 : 0);
    });
  });
  const flameSet = (x, z, k0) => [0, 1, 2, 3].map((j) => {
    const a = (j / 4) * Math.PI * 2;
    return (
      <mesh key={j} ref={(el) => { flames.current[k0 + j] = el; }} position={[x + Math.cos(a) * 0.055, 0.935, z + Math.sin(a) * 0.055]} material={j % 2 ? mats.core : mats.flame}>
        <coneGeometry args={[0.018, 0.07, 8]} />
      </mesh>
    );
  });
  const pan = (ref, [x, z]) => (
    <group ref={ref} position={[x, 0.955, z]}>
      <mesh material={m.black} castShadow><cylinderGeometry args={[0.11, 0.09, 0.05, 20, 1, true]} /></mesh>
      <mesh position={[0, -0.022, 0]} material={m.black}><cylinderGeometry args={[0.09, 0.09, 0.008, 20]} /></mesh>
      <mesh position={[0, 0.0, 0.2]} rotation={[0.15, 0, 0]} material={m.woodDark}><boxGeometry args={[0.025, 0.02, 0.2]} /></mesh>
    </group>
  );
  return (
    <group>
      {flameSet(A[0], A[1], 0)}
      {flameSet(B[0], B[1], 4)}
      {pan(panA, A)}
      {pan(panB, B)}
      {[0, 1, 2, 3].map((i) => <mesh key={i} ref={(el) => { bits.current[i] = el; }} material={mats.food}><sphereGeometry args={[0.014, 8, 6]} /></mesh>)}
      {mats.smoke.map((mt, i) => <mesh key={i} ref={(el) => { smoke.current[i] = el; }} material={mt}><sphereGeometry args={[1, 10, 8]} /></mesh>)}
      <pointLight ref={light} position={[-0.8, 1.15, 0.2]} color="#ff9a3c" intensity={1.2} distance={2.2} decay={2} />
    </group>
  );
}

/** The counter lady (glasses, hair in a ponytail): sits on a tall stool facing the entrance, typing on a laptop and glancing up at the door. Every
 *  minute or so she gets up, leaves through the staff gap at the back of the counter and goes anywhere — round the
 *  café or out through the entrance (the doors open for her) to the carrom corner — hangs out for a bit, then comes back. */
const LADY_SEAT = [0.55, 0.85];           // world [x, z] (inside the counter ring)
const GAP_IN = [0.3, 0.25], GAP_OUT = [0.3, -0.7];
const BEHIND = { l1: [-1.9, -0.7], r1: [2.55, -0.7] };
const SEAT_Y = 0.64;
function bfs(from, to) {
  const prev = { [from]: null };
  const q = [from];
  while (q.length) {
    const n = q.shift();
    if (n === to) break;
    for (const nb of NEIGHBOURS[n] || []) if (!(nb in prev)) { prev[nb] = n; q.push(nb); }
  }
  const out = [];
  for (let n = to; n; n = prev[n]) out.unshift(n);
  return out[0] === from ? out : [from];
}
function ladyTrip(rnd) {
  // leave by one side of the counter, visit 1–2 hang-out spots (half the time one is outside), come back
  const side = rnd() < 0.5 ? "l1" : "r1";
  const spots = WALK.hangout.filter((n) => n !== side);
  const outside = ["c2", "c3", "c4"];
  const goals = [rnd() < 0.5 ? outside[Math.floor(rnd() * 3)] : spots[Math.floor(rnd() * spots.length)]];
  if (rnd() < 0.5) goals.push(spots[Math.floor(rnd() * spots.length)]);
  const steps = [GAP_IN, GAP_OUT, BEHIND[side]].map((p) => ({ p, pause: 0 }));
  let at = side;
  steps.push({ p: WALK.nodes[side], pause: 0 });
  for (const g of goals) {
    bfs(at, g).slice(1).forEach((n, k, arr) => steps.push({ p: WALK.nodes[n], pause: k === arr.length - 1 ? 4 + rnd() * 6 : 0 }));
    at = g;
  }
  const home = ["l1", "r1"].sort((a, b) => bfs(at, a).length - bfs(at, b).length)[0];
  bfs(at, home).slice(1).forEach((n) => steps.push({ p: WALK.nodes[n], pause: 0 }));
  [BEHIND[home], GAP_OUT, GAP_IN, LADY_SEAT].forEach((p) => steps.push({ p, pause: 0 }));
  return steps;
}
function CounterLady({ reduced, registry }) {
  const m = useMats();
  const root = useRef();
  const rig = useRef({});
  const mats = useMemo(() => ({
    top: new THREE.MeshStandardMaterial({ color: "#29AAE4", roughness: 0.8 }),
    pants: new THREE.MeshStandardMaterial({ color: "#2b2d42", roughness: 0.9 }),
    screen: new THREE.MeshBasicMaterial({ color: "#9fdcf5", toneMapped: false }),
    lens: new THREE.MeshStandardMaterial({ color: "#d6ecff", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide }),
    band: new THREE.MeshStandardMaterial({ color: "#e5484d", roughness: 0.6 }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach((x) => x.dispose()), [mats]);
  const set = (k) => (el) => { rig.current[k] = el; };
  const st = useRef(null);
  if (!st.current) {
    const rnd = rngFor(97);
    st.current = { rnd, mode: "sit", timer: 25 + rnd() * 20, steps: [], k: 0, from: LADY_SEAT, pause: 0, f: 0, phase: 0 };
  }
  useEffect(() => () => registry?.current.delete("counter-lady"), [registry]);
  useFrame((_, delta) => {
    const r = rig.current;
    if (!root.current) return;
    const s2 = st.current;
    const dt = Math.min(delta, 0.1);
    const sitPose = () => {
      root.current.position.set(LADY_SEAT[0], SEAT_Y - 0.86, LADY_SEAT[1]);
      root.current.rotation.y = Math.PI; // facing the entrance
      if (r.hip0) { r.hip0.rotation.x = Math.PI / 2; r.hip1.rotation.x = Math.PI / 2; r.knee0.rotation.x = -Math.PI / 2; r.knee1.rotation.x = -Math.PI / 2; }
      s2.phase += dt;
      const tap = reduced ? 0 : Math.sin(s2.phase * 9) * 0.07;
      if (r.arm0) { r.arm0.rotation.x = 1.2 + tap; r.arm1.rotation.x = 1.2 - tap; } // hands forward on the keyboard
      const glance = !reduced && s2.phase % 9 > 7.2;
      if (r.head) r.head.rotation.x = glance ? 0.05 : -0.3; // looking down at the screen, now and then up at the door
      if (r.body) r.body.position.y = 0;
      if (r.tail) r.tail.rotation.z = reduced ? 0 : Math.sin(s2.phase * 0.8) * 0.06; // ponytail barely sways while she types
      registry?.current.delete("counter-lady");
    };
    if (reduced || s2.mode === "sit") {
      sitPose();
      if (reduced) return;
      s2.timer -= dt;
      if (s2.timer <= 0) { s2.mode = "walk"; s2.steps = ladyTrip(s2.rnd); s2.k = 0; s2.from = LADY_SEAT; s2.f = 0; s2.pause = 0; }
      return;
    }
    // walking a trip: step by step, pausing (standing, hanging out) where the plan says so
    const step = s2.steps[s2.k];
    const a = s2.from, b = step.p;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.001;
    let moving = true;
    if (s2.f < 1) s2.f = Math.min(1, s2.f + (0.7 * dt) / len);
    else if (s2.pause < step.pause) { s2.pause += dt; moving = false; }
    else {
      s2.from = b; s2.k += 1; s2.f = 0; s2.pause = 0;
      if (s2.k >= s2.steps.length) { s2.mode = "sit"; s2.timer = 40 + s2.rnd() * 30; sitPose(); return; }
    }
    const x = a[0] + (b[0] - a[0]) * s2.f, z = a[1] + (b[1] - a[1]) * s2.f;
    root.current.position.set(x, 0, z);
    if (moving && len > 0.01) root.current.rotation.y = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    s2.phase += dt * 6.5;
    const sw = moving ? Math.sin(s2.phase) * 0.5 : 0;
    if (r.hip0) { r.hip0.rotation.x = sw; r.hip1.rotation.x = -sw; r.knee0.rotation.x = Math.max(0, -sw) * 0.6; r.knee1.rotation.x = Math.max(0, sw) * 0.6; }
    if (r.arm0) { r.arm0.rotation.x = -sw * 0.8; r.arm1.rotation.x = sw * 0.8; }
    if (r.head) r.head.rotation.x = 0;
    if (r.body) r.body.position.y = moving ? Math.abs(Math.sin(s2.phase)) * 0.03 : 0;
    if (r.tail) { r.tail.rotation.z = moving ? Math.sin(s2.phase) * 0.32 : 0; r.tail.rotation.x = moving ? 0.12 + Math.abs(Math.sin(s2.phase)) * 0.12 : 0; } // ponytail swings as she walks
    registry?.current.set("counter-lady", [x, z]); // so the entrance doors open for her too
  });
  const skin = m.skins[1];
  const hair = m.hair[1];
  return (
    <>
      {/* her stool + laptop on the counter, facing her */}
      <group position={[LADY_SEAT[0], 0, LADY_SEAT[1] - 0.05]}>
        <Cyl args={[0.03, 0.03, SEAT_Y - 0.03, 10]} position={[0, (SEAT_Y - 0.03) / 2, 0]} m={m.metal} />
        <Cyl args={[0.18, 0.18, 0.05, 18]} position={[0, SEAT_Y - 0.02, 0]} m={m.leather} />
        <mesh position={[0, 0.22, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.metal}><torusGeometry args={[0.14, 0.012, 6, 20]} /></mesh>
      </group>
      <group position={[LADY_SEAT[0] - 0.05, 1.06, LADY_SEAT[1] + 0.52]}>
        <Box args={[0.34, 0.015, 0.23]} position={[0, 0.008, 0]} m={m.black} cast={false} />
        <group position={[0, 0.015, 0.11]} rotation={[0.28, 0, 0]}>
          <Box args={[0.34, 0.22, 0.012]} position={[0, 0.11, 0]} m={m.black} cast={false} />
          <mesh position={[0, 0.11, -0.007]} rotation={[0, Math.PI, 0]} material={mats.screen}><planeGeometry args={[0.31, 0.19]} /></mesh>
        </group>
      </group>
      <group ref={root}>
        <group ref={set("body")}>
          {[-1, 1].map((sd, k) => (
            <group key={sd} ref={set(`hip${k}`)} position={[sd * 0.08, 0.86, 0]}>
              <Limb r={0.058} len={0.3} position={[0, -0.21, 0]} m={mats.pants} />
              <group ref={set(`knee${k}`)} position={[0, -0.42, 0]}>
                <Limb r={0.05} len={0.32} position={[0, -0.2, 0]} m={mats.pants} />
                <Box args={[0.09, 0.05, 0.16]} position={[0, -0.4, -0.03]} m={m.black} cast={false} />
              </group>
            </group>
          ))}
          <mesh position={[0, 1.16, 0.02]} material={mats.top} castShadow><capsuleGeometry args={[0.13, 0.26, 4, 10]} /></mesh>
          {[-1, 1].map((sd, k) => (
            <group key={sd} ref={set(`arm${k}`)} position={[sd * 0.17, 1.38, 0]} rotation={[0, 0, sd * 0.12]}>
              <Limb r={0.042} len={0.3} position={[0, -0.22, 0]} m={mats.top} />
              <mesh position={[0, -0.42, 0]} material={skin}><sphereGeometry args={[0.04, 10, 8]} /></mesh>
            </group>
          ))}
          <group ref={set("head")} position={[0, 1.52, 0]}>
            <mesh material={skin} castShadow><sphereGeometry args={[0.1, 16, 12]} /></mesh>
            <mesh position={[0, 0.03, 0.015]} material={hair}><sphereGeometry args={[0.106, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
            {/* ponytail: tied high at the back with a red band, swings while she walks */}
            <mesh position={[0, 0.06, 0.098]} rotation={[0.5, 0, 0]} material={mats.band}><torusGeometry args={[0.026, 0.009, 6, 14]} /></mesh>
            <group ref={set("tail")} position={[0, 0.06, 0.11]}>
              <mesh position={[0, -0.1, 0.035]} rotation={[0.3, 0, 0]} material={hair} castShadow><capsuleGeometry args={[0.032, 0.15, 4, 10]} /></mesh>
              <mesh position={[0, -0.2, 0.06]} material={hair}><sphereGeometry args={[0.024, 10, 8]} /></mesh>
            </group>
            {/* glasses: two round rims, lenses, bridge and arms back to the ears (she faces -z) */}
            {[-1, 1].map((sd) => (
              <group key={sd}>
                <mesh position={[sd * 0.04, 0.012, -0.099]} material={m.black}><torusGeometry args={[0.026, 0.0055, 6, 18]} /></mesh>
                <mesh position={[sd * 0.04, 0.012, -0.1]} material={mats.lens}><circleGeometry args={[0.024, 16]} /></mesh>
                <mesh position={[sd * 0.083, 0.014, -0.05]} rotation={[0, sd * 0.33, 0]} material={m.black}><boxGeometry args={[0.006, 0.006, 0.1]} /></mesh>
              </group>
            ))}
            <mesh position={[0, 0.016, -0.102]} material={m.black}><boxGeometry args={[0.03, 0.006, 0.006]} /></mesh>
          </group>
        </group>
      </group>
    </>
  );
}

/** Payment QR code for the counter standee (drawn once, looks like a real QR). */
function qrTexture() {
  return canvasTexture(128, (c, sz) => {
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, sz, sz);
    const n = 25, cell = (sz - 16) / n;
    let x = 1234567;
    c.fillStyle = "#111";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      const finder = (i < 7 && j < 7) || (i < 7 && j >= n - 7) || (i >= n - 7 && j < 7);
      if (finder) {
        const a = Math.min(i, n - 1 - i) < 7 && i < 7 ? i : i - (n - 7), b = j < 7 ? j : j - (n - 7);
        const ring = Math.max(Math.abs(a - 3), Math.abs(b - 3));
        if (ring !== 2) c.fillRect(8 + j * cell, 8 + i * cell, cell + 0.5, cell + 0.5);
      } else if (x % 3 === 0) c.fillRect(8 + j * cell, 8 + i * cell, cell + 0.5, cell + 0.5);
    }
  });
}

function labelTexture(text, bg, fg) {
  const t = canvasTexture(128, (c, sz) => {
    c.fillStyle = bg; c.fillRect(0, 0, sz, sz);
    c.fillStyle = fg; c.font = "900 30px 'Barlow Condensed', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    text.split("\n").forEach((line, k, all) => c.fillText(line, sz / 2, sz / 2 + (k - (all.length - 1) / 2) * 34));
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(1, 1);
  return t;
}

/** Big double drinks dispenser (iced tea / mojito, like the ones in cafés): two clear tanks with paddles turning,
 *  a tap under each, drip tray. Front (taps) faces +z; the counter turns it towards the staff side. */
function DrinksDispenser({ position, rotation = 0, scale = 1 }) {
  const m = useMats();
  const paddles = [useRef(), useRef()];
  const mats = useMemo(() => ({
    tank: new THREE.MeshStandardMaterial({ color: "#e8f7ff", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false }),
    mojito: new THREE.MeshStandardMaterial({ color: "#8fdc5a", roughness: 0.15, transparent: true, opacity: 0.85 }),
    tea: new THREE.MeshStandardMaterial({ color: "#c46f1e", roughness: 0.15, transparent: true, opacity: 0.88 }),
    lime: new THREE.MeshStandardMaterial({ color: "#d9f99d", roughness: 0.4 }),
    lemon: new THREE.MeshStandardMaterial({ color: "#fde68a", roughness: 0.4 }),
    lid: new THREE.MeshStandardMaterial({ color: "#f4f4f2", roughness: 0.5 }),
    labelMojito: new THREE.MeshBasicMaterial({ map: labelTexture("MOJITO", "#1f7a3a", "#ffffff"), toneMapped: false }),
    labelTea: new THREE.MeshBasicMaterial({ map: labelTexture("ICED\nTEA", "#7a3e10", "#ffffff"), toneMapped: false }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach((x) => { x.map?.dispose?.(); x.dispose(); }), [mats]);
  useFrame(({ clock }) => {
    const a = clock.elapsedTime * 1.4;
    if (paddles[0].current) paddles[0].current.rotation.y = a;
    if (paddles[1].current) paddles[1].current.rotation.y = -a * 1.1;
  });
  const tanks = [[-0.105, mats.mojito, mats.lime, mats.labelMojito], [0.105, mats.tea, mats.lemon, mats.labelTea]];
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      {/* stainless base with drip tray */}
      <Box args={[0.44, 0.17, 0.3]} position={[0, 0.085, 0]} m={m.steel} />
      <Box args={[0.4, 0.02, 0.09]} position={[0, 0.03, 0.18]} m={m.black} cast={false} />
      {[-0.15, -0.075, 0, 0.075, 0.15].map((x) => <Box key={x} args={[0.012, 0.004, 0.08]} position={[x, 0.042, 0.18]} m={m.steel} cast={false} />)}
      <Box args={[0.44, 0.01, 0.3]} position={[0, 0.172, 0]} m={m.black} cast={false} />
      {tanks.map(([x, liquid, fruit, label], k) => (
        <group key={x} position={[x, 0.175, -0.01]}>
          {/* clear tank, drink inside, fruit slices floating, paddle turning */}
          <RoundedBox args={[0.19, 0.34, 0.25]} radius={0.03} smoothness={3} position={[0, 0.17, 0]} material={mats.tank} />
          <Box args={[0.17, 0.26, 0.23]} position={[0, 0.135, 0]} m={liquid} cast={false} />
          {[[-0.04, 0.24, 0.05], [0.035, 0.2, -0.04], [0.01, 0.12, 0.07]].map(([fx, fy, fz], j) => (
            <mesh key={j} position={[fx, fy, fz]} rotation={[0.4 * j, 0.7 * j, 0.3]} material={fruit}><cylinderGeometry args={[0.025, 0.025, 0.006, 12]} /></mesh>
          ))}
          <group ref={paddles[k]} position={[0, 0.15, 0]}>
            <Box args={[0.012, 0.26, 0.012]} m={mats.lid} cast={false} />
            <Box args={[0.13, 0.02, 0.008]} position={[0, -0.07, 0]} rotation={[0, 0, 0.3]} m={mats.lid} cast={false} />
            <Box args={[0.13, 0.02, 0.008]} position={[0, 0.05, 0]} rotation={[0, Math.PI / 2, -0.3]} m={mats.lid} cast={false} />
          </group>
          <RoundedBox args={[0.2, 0.045, 0.26]} radius={0.015} smoothness={2} position={[0, 0.36, 0]} material={mats.lid} />
          <mesh position={[0, 0.22, 0.127]} material={label}><planeGeometry args={[0.12, 0.09]} /></mesh>
          {/* tap + lever under the tank */}
          <Box args={[0.05, 0.04, 0.05]} position={[0, -0.04, 0.15]} m={m.white} cast={false} />
          <Box args={[0.018, 0.06, 0.018]} position={[0, -0.075, 0.17]} m={m.black} cast={false} />
          <Box args={[0.03, 0.07, 0.012]} position={[0, 0.0, 0.18]} rotation={[-0.3, 0, 0]} m={k ? mats.tea : mats.mojito} cast={false} />
        </group>
      ))}
    </group>
  );
}

/** Things on the counter top (local to the counter): payment QR standee, card machine, telephone, drinks dispenser,
 *  (right side), tissue box, service bell, menu stand, cups + straws, receipt printer, a small plant. */
function CounterTop() {
  const m = useMats();
  const mats = useMemo(() => ({
    qr: new THREE.MeshBasicMaterial({ map: qrTexture(), toneMapped: false }),
    acrylic: new THREE.MeshStandardMaterial({ color: "#29AAE4", roughness: 0.3 }),
    paper: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 }),
    tissueBox: new THREE.MeshStandardMaterial({ color: "#2a9d8f", roughness: 0.8 }),
    gold: new THREE.MeshStandardMaterial({ color: "#d4a017", roughness: 0.3, metalness: 0.8 }),
    cup: new THREE.MeshStandardMaterial({ color: "#f4f1e8", roughness: 0.6 }),
    straw: new THREE.MeshStandardMaterial({ color: "#e63946", roughness: 0.5 }),
    screenOn: new THREE.MeshBasicMaterial({ color: "#7fdcff", toneMapped: false }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach((x) => { x.map?.dispose?.(); x.dispose(); }), [mats]);
  const Y = 1.06; // counter top
  return (
    <group>
      {/* payment QR standee, facing customers */}
      <group position={[0.92, Y, 0.8]} rotation={[0, -0.25, 0]}>
        <Box args={[0.16, 0.015, 0.08]} position={[0, 0.008, 0]} m={mats.acrylic} cast={false} />
        <Box args={[0.15, 0.2, 0.008]} position={[0, 0.115, 0]} m={mats.acrylic} cast={false} />
        <mesh position={[0, 0.125, 0.005]} material={mats.qr}><planeGeometry args={[0.11, 0.11]} /></mesh>
      </group>
      {/* card machine */}
      <group position={[0.62, Y, 0.86]} rotation={[0, 0.2, 0]}>
        <Box args={[0.08, 0.035, 0.15]} position={[0, 0.018, 0]} m={m.black} cast={false} />
        <mesh position={[0, 0.037, -0.03]} rotation={[-Math.PI / 2, 0, 0]} material={mats.screenOn}><planeGeometry args={[0.06, 0.05]} /></mesh>
      </group>
      {/* telephone */}
      <group position={[-0.75, Y, 0.74]} rotation={[0, 0.35, 0]}>
        <Box args={[0.16, 0.05, 0.12]} position={[0, 0.025, 0]} m={m.black} cast={false} />
        <Box args={[0.1, 0.004, 0.06]} position={[0.02, 0.052, 0.01]} m={m.panel} cast={false} />
        <mesh position={[0, 0.07, -0.03]} rotation={[0, 0, Math.PI / 2]} material={m.black}><capsuleGeometry args={[0.018, 0.13, 4, 8]} /></mesh>
      </group>
      {/* big double drinks dispenser (mojito / iced tea) on the right side — taps face the staff inside the counter */}
      <DrinksDispenser position={[1.73, Y, 0.12]} rotation={-Math.PI / 2 + 0.08} scale={1.6} />
      {/* tissue box */}
      <group position={[-0.32, Y, 0.92]} rotation={[0, 0.15, 0]}>
        <Box args={[0.14, 0.07, 0.08]} position={[0, 0.035, 0]} m={mats.tissueBox} cast={false} />
        <mesh position={[0, 0.085, 0]} material={mats.paper}><sphereGeometry args={[0.03, 10, 8]} /></mesh>
      </group>
      {/* service bell */}
      <group position={[0.18, Y, 1.0]}>
        <Cyl args={[0.04, 0.045, 0.01, 16]} position={[0, 0.005, 0]} m={m.black} cast={false} />
        <mesh position={[0, 0.012, 0]} material={mats.gold}><sphereGeometry args={[0.035, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        <Cyl args={[0.006, 0.006, 0.02, 8]} position={[0, 0.055, 0]} m={mats.gold} cast={false} />
      </group>
      {/* menu stand */}
      <group position={[-1.42, Y, 0.38]} rotation={[0, 0.9, 0]}>
        <Box args={[0.14, 0.2, 0.01]} position={[0, 0.1, -0.03]} rotation={[0.25, 0, 0]} m={m.black} cast={false} />
        <Box args={[0.12, 0.17, 0.005]} position={[0, 0.1, -0.024]} rotation={[0.25, 0, 0]} m={mats.paper} cast={false} />
      </group>
      {/* cups + straws */}
      <group position={[-1.22, Y, -0.6]}>
        {[0, 1, 2, 3, 4].map((k) => <Cyl key={k} args={[0.035, 0.028, 0.03, 14]} position={[0, 0.015 + k * 0.018, 0]} m={mats.cup} cast={false} />)}
        <Cyl args={[0.03, 0.03, 0.09, 14]} position={[0.12, 0.045, 0]} m={m.steel} cast={false} />
        {[-0.01, 0, 0.012].map((dx, k) => <Cyl key={k} args={[0.003, 0.003, 0.16, 6]} position={[0.12 + dx, 0.12, dx]} rotation={[dx * 8, 0, -dx * 6]} m={mats.straw} cast={false} />)}
      </group>
      {/* receipt printer next to the till */}
      <group position={[0.98, Y, -0.55]} rotation={[0, -0.4, 0]}>
        <Box args={[0.1, 0.07, 0.13]} position={[0, 0.035, 0]} m={m.black} cast={false} />
        <Box args={[0.06, 0.004, 0.05]} position={[0, 0.072, 0.09]} rotation={[0.5, 0, 0]} m={mats.paper} cast={false} />
      </group>
      {/* small plant */}
      <group position={[-1.6, Y, 0.0]}>
        <Cyl args={[0.05, 0.04, 0.08, 14]} position={[0, 0.04, 0]} m={m.pot} cast={false} />
        <mesh position={[0, 0.13, 0]} material={m.foliage}><sphereGeometry args={[0.07, 10, 8]} /></mesh>
      </group>
    </group>
  );
}

/** Oval counter: an extruded elliptical ring, open at the back for staff. */
function ovalShape(rx, rz, irx, irz, gap = 0.55) {
  const s = new THREE.Shape();
  const a0 = Math.PI / 2 + gap;
  const a1 = Math.PI / 2 - gap + Math.PI * 2;
  s.moveTo(Math.cos(a0) * rx, Math.sin(a0) * rz);
  s.absellipse(0, 0, rx, rz, a0, a1, false);
  s.lineTo(Math.cos(a1) * irx, Math.sin(a1) * irz);
  s.absellipse(0, 0, irx, irz, a1, a0, true);
  s.closePath();
  return s;
}

function CounterAndKitchen({ counter, kitchen, ui, registry }) {
  const m = useMats();
  const body = useMemo(() => new THREE.ExtrudeGeometry(ovalShape(2.0, 1.15, 1.45, 0.62), { depth: 1.0, bevelEnabled: false, curveSegments: 48 }), []);
  const top = useMemo(() => new THREE.ExtrudeGeometry(ovalShape(2.08, 1.22, 1.38, 0.56), { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 48 }), []);
  const strip = useMemo(() => new THREE.ExtrudeGeometry(ovalShape(1.97, 1.12, 1.92, 1.07), { depth: 0.03, bevelEnabled: false, curveSegments: 48 }), []);
  useEffect(() => () => { body.dispose(); top.dispose(); strip.dispose(); }, [body, top, strip]);
  const stools = Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI * 1.5 + (i - 2.5) * 0.36;
    return [Math.cos(a) * 2.45, -Math.sin(a) * 1.55];
  });
  const k = ZONES.counter;
  return (
    <>
      {counter && (
        <StationShell station={counter} ui={ui} pad={[4.6, 2.9]} labelY={1.95} hit={{ pos: [0, 0.6, 0], size: [4.2, 1.2, 2.5] }}>
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <mesh geometry={body} material={m.woodDark} castShadow receiveShadow />
            <mesh geometry={top} material={m.quartz} position={[0, 0, 1.0]} castShadow />
            <mesh geometry={strip} material={m.led} position={[0, 0, 0.06]} />
          </group>
          <Box args={[0.34, 0.24, 0.04]} position={[0.5, 1.2, -0.66]} rotation={[-0.4, 0.3, 0]} m={m.black} />
          <Box args={[0.3, 0.02, 0.22]} position={[-0.6, 1.07, -0.75]} m={m.black} />
          <CounterTop />
          <Instances limit={6} material={m.metal} castShadow>
            <cylinderGeometry args={[0.03, 0.03, 0.72, 10]} />
            {stools.map(([x, z], i) => <Instance key={i} position={[x, 0.36, z]} />)}
          </Instances>
          <Instances limit={6} material={m.leather} castShadow>
            <cylinderGeometry args={[0.19, 0.19, 0.07, 18]} />
            {stools.map(([x, z], i) => <Instance key={i} position={[x, 0.75, z]} />)}
          </Instances>
        </StationShell>
      )}
      {counter && counter.status !== "closed" && <CounterLady reduced={ui.reduced} registry={registry} />}
      {/* staff area + kitchen */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.3, 0.005, -4.05]} material={m.tiles} receiveShadow><planeGeometry args={[k.x1 - k.x0, 2.9]} /></mesh>
      <Box args={[1.9, 1.0, 0.1]} position={[-0.85, 0.5, -2.6]} m={m.wall} />
      <Box args={[1.9, 1.15, 0.04]} position={[-0.85, 1.6, -2.6]} m={m.glass} cast={false} />
      <Box args={[0.7, 1.0, 0.1]} position={[2.05, 0.5, -2.6]} m={m.wall} />
      <Box args={[0.1, 1.3, 2.9]} position={[k.x0, 0.65, -4.05]} m={m.wall} />
      <Box args={[0.1, 1.3, 2.9]} position={[k.x1, 0.65, -4.05]} m={m.wall} />
      <Box args={[0.06, 0.03, 2.9]} position={[k.x1, 1.31, -4.05]} m={m.led} cast={false} />
      <WashBasin />
      <VendingMachine />
      {kitchen && (
        <StationShell station={kitchen} ui={ui} pad={[4.0, 2.7]} labelY={2.6} hit={{ pos: [0, 1, 0], size: [4, 2, 2.6] }}>
          <group position={[0, 0, -1.05]}>
            <Box args={[3.6, 0.9, 0.62]} position={[0, 0.45, 0]} m={m.steel} />
            {[-1.0, -0.6].map((x) => [-0.12, 0.12].map((dz) => <Cyl key={`${x}${dz}`} args={[0.09, 0.09, 0.02, 16]} position={[x, 0.91, dz]} m={m.black} />))}
            {kitchen.status !== "closed" && <StoveFire reduced={ui.reduced} />}
            <Box args={[0.55, 0.12, 0.45]} position={[0.1, 0.96, 0]} m={m.black} />
            <Box args={[0.3, 0.08, 0.25]} position={[0.7, 0.95, 0]} m={m.warm} cast={false} />
            <Box args={[1.6, 0.4, 0.7]} position={[-0.6, 2.05, 0.05]} m={m.steel} />
            <Box args={[1.3, 0.5, 0.25]} position={[0.9, 1.6, -0.2]} m={m.wood} />
            {[-0.2, 0.2].map((x) => <Cyl key={x} args={[0.07, 0.07, 0.16, 12]} position={[0.9 + x, 1.93, -0.2]} m={m.white} />)}
          </group>
          <Box args={[0.75, 1.95, 0.7]} position={[1.55, 0.98, 0.35]} m={m.steel} />
          <Box args={[1.4, 0.9, 0.7]} position={[-0.4, 0.45, 0.65]} m={m.steel} />
          <Box args={[0.3, 0.1, 0.2]} position={[-0.6, 0.95, 0.65]} m={m.wood} />
          <pointLight position={[0, 2.2, 0]} color="#ffd9a0" intensity={kitchen.status === "closed" ? 0 : 4} distance={5} decay={2} />
          {kitchen.status !== "closed" && <Staff variant="chef" position={[-0.8, 0, -0.42]} rotation={0} reduced={ui.reduced} />}
        </StationShell>
      )}
    </>
  );
}

/** Free table + café open: now and then a couple of friends knock a few balls around. Pure atmosphere — the table
 *  still shows Available and can be booked; a real booking replaces them with the booked players. */
const casualPlaying = (t, reduced) => reduced || t % 100 < 62; // they play for about a minute, then the table sits empty

/** The two cues lying on the felt — put away while anyone is playing (booked game or the casual players). */
function TableCues({ busy, casual, reduced }) {
  const m = useMats();
  const g = useRef();
  useFrame(({ clock }) => {
    if (g.current) g.current.visible = !(busy || (casual && casualPlaying(clock.elapsedTime, reduced)));
  });
  return (
    <group ref={g} visible={!busy && !(casual && reduced)}>
      {[[-0.25, 0.25], [0.3, -0.1]].map(([x, r], i) => <Cyl key={i} args={[0.007, 0.013, 1.45, 8]} position={[x, 0.825, 0.1 + i * 0.2]} rotation={[Math.PI / 2, 0, r]} m={m.wood} />)}
    </group>
  );
}

function CasualPool({ reduced }) {
  const group = useRef();
  const shooter = useRef();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const on = casualPlaying(t, reduced);
    if (group.current) group.current.visible = on;
    if (!on || reduced) return;
    const c = (t % 6) / 6; // the shooter leans in, draws back and follows through now and then
    const pull = c < 0.25 ? -(c / 0.25) * 0.12 : c < 0.3 ? -0.12 + ((c - 0.25) / 0.05) * 0.2 : 0.08 * (1 - Math.min(1, (c - 0.3) / 0.3));
    if (shooter.current) shooter.current.position.x = -1.05 + pull;
  });
  return (
    <group ref={group}>
      <group ref={shooter} position={[-1.05, 0, 0.3]}>
        <Person position={[0, 0, 0]} rotation={-Math.PI / 2} pose="stand" i={31} reduced={reduced} />
      </group>
      <Person position={[0.95, 0, 1.6]} rotation={2.5} pose="stand" i={33} reduced={reduced} prop={false} />
    </group>
  );
}

function PoolTable({ station, ui }) {
  const m = useMats();
  const balls = useMemo(() => {
    const colors = ["#f5c518", "#1f4fd8", "#d62828", "#5b2a86", "#f77f00", "#1b7f3b", "#7a1f1f", "#111111", "#f5c518", "#1f4fd8", "#d62828", "#5b2a86", "#f77f00", "#1b7f3b", "#7a1f1f"];
    const out = [];
    let n = 0;
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) out.push({ p: [(i - row / 2) * 0.06, 0.83, -0.65 - row * 0.052], c: colors[n++] });
    out.push({ p: [0, 0.83, 0.75], c: "#f8f8f2", cue: true });
    return out;
  }, []);
  // Balls really roll while someone plays (a booking, or the casual players on a free table): break, collisions,
  // cushions and pockets; the table re-racks when only a couple of balls are left.
  const ballRefs = useRef([]);
  const game = useMemo(() => {
    const sim = makeTableSim(balls.map((b) => ({ x: b.p[0], z: b.p[2], r: 0.028, cue: !!b.cue })), {
      hw: 0.62, hd: 1.24, pocketR: 0.06, friction: 0.9, roll: 0.06, cushion: 0.78, speed: [1.6, 2.6], seed: 5, breakBoost: 1.8,
      pockets: [[-0.62, -1.24], [0.62, -1.24], [-0.62, 1.24], [0.62, 1.24], [-0.62, 0], [0.62, 0]],
    });
    return { sim, turns: makeTurns(sim, { aim: 2.4, rerackBelow: 3, rerackPause: 3 }) };
  }, [balls]);
  const casual = station.status === "available" && !station.frozen && ui.cafeOpen !== false;
  useFrame(({ clock }, delta) => {
    const playing = !ui.reduced && !station.frozen && (station.status === "occupied" || (casual && casualPlaying(clock.elapsedTime, ui.reduced)));
    game.turns.tick(delta, playing);
    game.sim.bodies.forEach((b, k) => {
      const inst = ballRefs.current[k];
      if (!inst) return;
      inst.position.set(b.x, 0.83, b.z);
      inst.scale.setScalar(b.on ? 1 : 0.0001); // potted
    });
  });
  return (
    <StationShell station={station} ui={ui} pad={[3.6, 5.2]} labelY={2.05} hit={{ pos: [0, 0.6, 0], size: [2.4, 1.2, 3.8] }}>
      <Box args={[1.3, 0.55, 2.5]} position={[0, 0.48, 0]} m={m.woodDark} />
      {[[-0.6, -1.2], [0.6, -1.2], [-0.6, 1.2], [0.6, 1.2]].map(([x, z]) => <Box key={`${x}${z}`} args={[0.16, 0.42, 0.16]} position={[x, 0.21, z]} m={m.woodDark} />)}
      <Box args={[1.27, 0.04, 2.54]} position={[0, 0.79, 0]} m={m.felt} cast={false} />
      {[[0, -1.34, 1.6, 0.15], [0, 1.34, 1.6, 0.15], [-0.72, 0, 0.15, 2.84], [0.72, 0, 0.15, 2.84]].map(([x, z, w, d], i) => <Box key={i} args={[w, 0.09, d]} position={[x, 0.835, z]} m={m.wood} />)}
      {[[-0.64, -1.27], [0.64, -1.27], [-0.64, 1.27], [0.64, 1.27], [-0.67, 0], [0.67, 0]].map(([x, z], i) => <Cyl key={i} args={[0.055, 0.055, 0.1, 16]} position={[x, 0.84, z]} m={m.black} cast={false} />)}
      <Instances limit={16} castShadow>
        <sphereGeometry args={[0.028, 16, 12]} />
        <meshStandardMaterial roughness={0.15} metalness={0.05} />
        {balls.map((b, i) => <Instance key={i} ref={(el) => { ballRefs.current[i] = el; }} position={b.p} color={b.c} />)}
      </Instances>
      <TableCues busy={station.status === "occupied"} casual={casual} reduced={ui.reduced} />
      <Box args={[0.5, 0.06, 2.2]} position={[0, 1.95, 0]} m={m.black} />
      <Box args={[0.42, 0.02, 2.1]} position={[0, 1.915, 0]} m={m.warm} cast={false} />
      <pointLight position={[0, 1.7, 0]} color="#ffe2b0" intensity={station.status === "occupied" ? 5 : 2.5} distance={4} decay={2} />
      {station.status === "occupied" && [[-1.05, 0.3, -Math.PI / 2], [1.05, -0.5, Math.PI / 2], [0.1, 1.85, 0], [-0.2, -1.9, Math.PI]]
        .slice(0, Math.max(1, Math.min(station.players || 1, 4)))
        .map(([x, z, r], k) => <Person key={k} position={[x, 0, z]} rotation={r} pose="stand" i={k + 5} reduced={ui.reduced} />)}
      {casual && <CasualPool reduced={ui.reduced} />}
      {station.frozen && <MaintenanceBarrier width={1.5} position={[0, 0, 2.0]} />}
    </StationShell>
  );
}

function CueRack() {
  const m = useMats();
  return (
    <group position={[W - 0.08, 0, -0.2]}>
      <Box args={[0.06, 1.3, 0.8]} position={[0, 1.15, 0]} m={m.wood} />
      {[-0.27, -0.09, 0.09, 0.27].map((z) => <Cyl key={z} args={[0.008, 0.013, 1.45, 8]} position={[-0.06, 0.95, z]} m={m.woodDark} />)}
    </group>
  );
}

function Entrance({ registry }) {
  const m = useMats();
  const left = useRef();
  const right = useRef();
  const door = useRef(0);
  useFrame((_, delta) => {
    // open while anyone is within ~1.4 m of the doorway, then swing shut
    let near = false;
    for (const [x, z] of registry.current.values()) if (Math.abs(x) < 1.6 && Math.abs(z - D) < 1.4) { near = true; break; }
    door.current += ((near ? 1 : 0) - door.current) * Math.min(1, Math.min(delta, 0.1) * 4);
    const a = door.current * 1.25;
    if (left.current) left.current.rotation.y = -a;
    if (right.current) right.current.rotation.y = a;
  });
  return (
    <group position={[0, 0, D]}>
      {[-1.1, 1.1].map((x) => <Box key={x} args={[0.14, 2.45, 0.2]} position={[x, 1.22, 0]} m={m.trim} />)}
      <Box args={[2.4, 0.18, 0.22]} position={[0, 2.5, 0]} m={m.trim} />
      <group ref={left} position={[-1.0, 0, 0.02]}>
        <Box args={[0.98, 2.2, 0.03]} position={[0.49, 1.12, 0]} m={m.glass} cast={false} />
        <Box args={[0.03, 0.34, 0.05]} position={[0.88, 1.05, 0.03]} m={m.steel} cast={false} />
      </group>
      <group ref={right} position={[1.0, 0, 0.02]}>
        <Box args={[0.98, 2.2, 0.03]} position={[-0.49, 1.12, 0]} m={m.glass} cast={false} />
        <Box args={[0.03, 0.34, 0.05]} position={[-0.88, 1.05, 0.03]} m={m.steel} cast={false} />
      </group>
      <Box args={[1.5, 0.5, 0.06]} position={[0, 2.95, 0.02]} m={m.sign} cast={false} />
      <Box args={[1.6, 0.02, 1.0]} position={[0, 0.012, -0.6]} m={m.black} cast={false} />
      <Box args={[2.6, 0.12, 1.2]} position={[0, -0.06, 0.6]} m={m.panel} />
      <Box args={[2.2, 0.02, 0.04]} position={[0, 2.4, -0.11]} m={m.led} cast={false} />
    </group>
  );
}

function Shell() {
  const m = useMats();
  const low = FLOOR.lowWall;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={m.floor}><planeGeometry args={[FLOOR.width, FLOOR.depth]} /></mesh>
      <Box args={[FLOOR.width, H, 0.18]} position={[0, H / 2, -D - 0.09]} m={m.wall} />
      <Box args={[0.18, H, FLOOR.depth]} position={[-W - 0.09, H / 2, 0]} m={m.wall} />
      <Box args={[0.14, low, FLOOR.depth]} position={[W + 0.07, low / 2, 0]} m={m.wall} />
      <Box args={[W - 1.2, low, 0.14]} position={[-(W + 1.2) / 2, low / 2, D + 0.07]} m={m.wall} />
      <Box args={[W - 1.2, low, 0.14]} position={[(W + 1.2) / 2, low / 2, D + 0.07]} m={m.wall} />
      {/* LED edge strips: tops of the low walls + ceiling line on the back wall */}
      <Box args={[0.05, 0.03, FLOOR.depth]} position={[W + 0.07, low + 0.015, 0]} m={m.led} cast={false} />
      <Box args={[W - 1.2, 0.03, 0.05]} position={[-(W + 1.2) / 2, low + 0.015, D + 0.07]} m={m.led} cast={false} />
      <Box args={[W - 1.2, 0.03, 0.05]} position={[(W + 1.2) / 2, low + 0.015, D + 0.07]} m={m.led} cast={false} />
      <Box args={[0.05, 0.05, FLOOR.depth]} position={[-W + 0.02, H - 0.08, 0]} m={m.led} cast={false} />
      {/* ceiling light bars (no ceiling slab, so the camera can look in) */}
      {[[-5.3, -1.6], [0.3, 2.6], [5.6, -2.2], [5.6, 1.9]].map(([x, z], i) => <Box key={i} args={[1.6, 0.04, 0.12]} position={[x, H + 0.05, z]} m={m.led} cast={false} />)}
      <CueRack />
    </group>
  );
}

/** Screen-space label layer: projects 3D anchor points to the DOM labels the page renders (one React tree,
 *  no per-label roots). Runs only on rendered frames, so it costs nothing while the scene is idle. */
function LabelProjector({ labelRef }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  const invalidate = useThree((st) => st.invalidate);
  // after any data/UI change, draw one frame so freshly mounted labels get positioned
  useEffect(() => { const t = setTimeout(invalidate, 30); return () => clearTimeout(t); });
  useFrame(({ camera, size }) => {
    const els = labelRef?.current;
    if (!els) return;
    els.forEach((el) => {
      const [x, y, z] = el.__anchor || [];
      if (x === undefined) return;
      v.set(x, y, z);
      const dist = camera.position.distanceTo(v);
      v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.25 || Math.abs(v.y) > 1.25) { el.style.visibility = "hidden"; return; }
      const px = (v.x * 0.5 + 0.5) * size.width;
      const py = (-v.y * 0.5 + 0.5) * size.height;
      const scale = Math.min(1.12, Math.max(0.62, 15 / dist));
      el.style.visibility = "visible";
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      el.classList.toggle("far", dist > 17);
      el.style.zIndex = String(1000 - Math.round(dist * 10));
    });
  });
  return null;
}

/* ───────────── animation ticker: only while something is pulsing ───────────── */
function Ticker({ active }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden) invalidate(); }, 60);
    return () => clearInterval(t);
  }, [active, invalidate]);
  return null;
}

/* ───────────── camera ───────────── */
const CameraRig = forwardRef(function CameraRig({ mobile, initial }, ref) {
  const controls = useRef();
  const go = (key, smooth = true) => {
    const v = VIEWS[key] || VIEWS.overview;
    const pos = (mobile && v.mobile?.pos) || v.pos;
    controls.current?.setLookAt(...pos, ...v.target, smooth);
  };
  useImperativeHandle(ref, () => ({
    view: go,
    focus: (code) => {
      const p = STATIONS[code];
      if (!p) return;
      controls.current?.setLookAt(p.x + 3.2, mobile ? 7.4 : 5.8, p.z + 6.2, p.x, 0.7, p.z, true);
    },
  }));
  useEffect(() => { go(initial, false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <CameraControls ref={controls} makeDefault minDistance={3} maxDistance={mobile ? 48 : 38} maxPolarAngle={Math.PI / 2 - 0.06}
      smoothTime={0.45} draggingSmoothTime={0.12} dollySpeed={0.6} truckSpeed={1.2}
      boundaryEnclosesCamera />
  );
});

/* ───────────── scene ───────────── */
const SceneContent = memo(function SceneContent({ stations, ui, hq, labelRef }) {
  const mats = useMaterialSet(hq);
  const by = Object.fromEntries(stations.map((s) => [s.code, s]));
  const u = { ...ui, mats };
  const pulsing = !ui.reduced && (ui.cafeOpen !== false || stations.some((s) => s.status === "occupied"));
  const registry = useRef(new Map());
  const roamers = useMemo(() => roamersFor(stations), [stations]);
  return (
    <Mats.Provider value={mats}>
      <color attach="background" args={["#1b1f23"]} />
      <fog attach="fog" args={["#1b1f23", 34, 70]} />
      <hemisphereLight args={["#cfe8ff", "#14171a", 0.55]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[7, 13, 9]} intensity={hq ? 1.15 : 0.9} castShadow={hq}
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-bias={-0.0004} />
      <pointLight position={[-5.3, 2.4, -3.6]} color={CYAN} intensity={hq ? 5 : 3} distance={7} decay={2} />
      <Shell />
      <Ps5Zone />
      {["PS5-01", "PS5-02", "PS5-03"].map((c) => by[c] && <Ps5Station key={c} station={by[c]} ui={u} />)}
      {by["STREAM-01"] && <Theatre station={by["STREAM-01"]} ui={u} />}
      <CounterAndKitchen counter={by["COUNTER-01"]} kitchen={by["KITCHEN-01"]} ui={u} registry={registry} />
      {by["POOL-01"] && <PoolTable station={by["POOL-01"]} ui={u} />}
      <Entrance registry={registry} />
      {roamers.map((r) => <RoamingWalker key={r.key} start={r.start} seed={r.seed} registry={registry} reduced={ui.reduced} />)}
      <CarromCorner open={ui.cafeOpen !== false} reduced={ui.reduced} />
      <LabelProjector labelRef={labelRef} />
      <Ticker active={pulsing} />
    </Mats.Provider>
  );
});

/**
 * <CafeScene stations ui cameraRef labelRef quality /> — ui: { selected, hovered, setHovered, onSelect, filter, reduced }
 * labelRef: Map of DOM label elements (each with __anchor = [x, y, z]) rendered by the page over the canvas.
 */
export default function CafeScene({ stations, ui, cameraRef, labelRef, quality = "high", initialView = "overview", mobile = false }) {
  const hq = quality === "high";
  return (
    <Canvas frameloop="demand" shadows={hq} dpr={hq ? [1, 1.75] : [1, 1.25]} camera={{ fov: mobile ? 46 : 38, near: 0.1, far: 140, position: [9, 14, 15] }}
      gl={{ antialias: hq, powerPreference: hq ? "high-performance" : "low-power", toneMapping: THREE.ACESFilmicToneMapping }}
      onPointerMissed={() => ui.onSelect(null)} aria-label="Interactive 3D model of the DQD Gaming café">
      <SceneContent stations={stations} ui={ui} hq={hq} labelRef={labelRef} />
      <CameraRig ref={cameraRef} mobile={mobile} initial={initialView} />
    </Canvas>
  );
}
