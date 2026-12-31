/**
 * The materials of the café, one per bucket of builder.js, made once per visit to /live.
 *
 * There are no lamps to calculate while drawing: walls and floors get their light from a light map, furniture from a
 * value per corner ("irr"), people and other moving things from the light probes — all worked out in ../light.
 */
import * as THREE from "three";
import { RANGE } from "../light/bake.js";
import { litWindows, openShop } from "../town.js";
import { work } from "../work.js";
import { SHOP } from "./shops.js";
import { HAZE, SINK, townMaterial, townUniforms } from "./townShader.js";

export const CYAN = "#29AAE4", LOGO_ICE = "#88DFC2"; // logo ice green (docs/DESIGN_SYSTEM.md)
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin;

/**
 * kind: "map" (light map), "corner" (light per corner) or "air" (light probes).  Shiny things reflect the room, but
 * only as much as light reaches them.  With `how`, each wall disappears above its own height (U.cuts), which opens the
 * building up in the overview; "cap" is the trim that rides on top of a lowered wall.  "sink" is for things out in the
 * street: they sink into the ground when they are in the way, and fade into the distance (see townShader.js).
 */
function patch(mat, U, kind, how = "", tinted = kind !== "air") {
  const sink = how === "sink", cut = sink ? "" : how, adds = mat.blending === THREE.AdditiveBlending;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uGain = U.gain;
    if (cut) s.uniforms.uCuts = U.cuts;
    if (sink) Object.assign(s.uniforms, { uSink: U.sink, uFog: U.fog, uHaze: U.haze });
    const lit = !mat.isMeshBasicMaterial, sway = mat.name === "frond";
    if (sway) s.uniforms.uTime = U.time;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${tinted ? "attribute vec4 tint;\nvarying vec3 vTint;" : ""}\n${kind === "corner" && lit ? "attribute vec4 irr;\nvarying vec3 vIrr;" : ""}\n${cut ? `uniform float uCuts[ ${U.cuts.value.length} ];\nvarying float vTop;\nvarying float vCut;` : ""}\n${sink ? `${SINK}\nvarying vec3 vFar;` : ""}\n${sway ? "uniform float uTime;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${tinted ? "vTint = tint.rgb * tint.rgb;" : ""}\n${kind === "corner" && lit ? `vIrr = irr.rgb * irr.rgb * ${RANGE.toFixed(2)};` : ""}\n${cut ? "vCut = uCuts[ int( tint.w * 255.0 + 0.5 ) ];\nvTop = ( modelMatrix * vec4( position, 1.0 ) ).y;" : ""}\n${cut === "cap" ? "transformed.y += vCut;\nvTop = 0.0;" : ""}\n${sway ? "transformed += vec3( sin( uTime * 1.1 + position.x * 0.6 + position.z ), 0.6 * sin( uTime * 1.7 + position.x * 1.3 ), cos( uTime * 0.9 + position.z * 0.7 ) ) * uv.x * 0.11;" : ""}\n${sink ? "transformed.y -= uSink[ int( tint.w * 255.0 + 0.5 ) ];\nvFar = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;" : ""}`);
    let f = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uGain;\n${tinted ? "varying vec3 vTint;" : ""}\n${kind === "corner" && lit ? "varying vec3 vIrr;" : ""}\n${cut ? "varying float vTop;\nvarying float vCut;" : ""}\n${sink ? `${HAZE}\nvarying vec3 vFar;` : ""}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${tinted ? "diffuseColor.rgb *= vTint;" : ""}\n${cut ? "if ( vTop > vCut ) discard;" : ""}`);
    if (sink) f = f.replace("#include <colorspace_fragment>", `gl_FragColor.rgb = ${adds ? "gl_FragColor.rgb * ( 1.0 - haze( vFar ) )" : "mix( gl_FragColor.rgb, uHaze, haze( vFar ) )"};\n#include <colorspace_fragment>`);
    if (lit) {
      let lights = LIGHTS;
      if (kind !== "air") lights = lights.replace("#if NUM_LIGHT_PROBE_GRIDS > 0", "#if 0");
      f = f.replace("#include <lights_fragment_begin>", lights)
        .replace("#include <lights_fragment_maps>", `
        #if defined( RE_IndirectDiffuse )
          ${kind === "corner" ? "irradiance += vIrr;" : ""}
          irradiance *= uGain;
        #endif
        #include <lights_fragment_maps>
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          iblIrradiance = vec3( 0.0 );
          radiance *= clamp( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.6, 0.04, 1.9 );
        #endif`);
    }
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `dqd-${kind}-${how}-${tinted}-${mat.name === "frond"}-${adds}`;
  return mat;
}

/** Drawn with the 2D canvas: signs, labels, boards. */
export function canvasTexture(w, h, draw, { mip = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw?.(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = mip;
  if (!mip) t.minFilter = THREE.LinearFilter;
  return t;
}

/** Colour, roughness and bump of a pattern (see surfaces.js); plain grey until the worker has painted it. */
function pattern(name, perMetre, wait, hq, grey = 200) {
  const make = (srgb, first) => {
    const t = new THREE.DataTexture(new Uint8Array(first), 1, 1, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(perMetre, perMetre);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = hq ? 8 : 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const map = make(true, [grey, grey, grey, 255]), rough = make(false, [128, 180, 0, 255]);
  const set = (t, w, h, data) => { t.dispose(); t.image = { data, width: w, height: h }; t.needsUpdate = true; };
  wait.push(work("surface", name, hq ? 512 : 256).then((p) => {
    const both = new Uint8Array(p.w * p.h * 4), col = new Uint8Array(p.data); // bump in red, roughness in green
    for (let i = 0; i < p.w * p.h; i++) { both[i * 4] = p.bump[i]; both[i * 4 + 1] = p.data[i * 4 + 3]; both[i * 4 + 3] = 255; col[i * 4 + 3] = 255; }
    set(map, p.w, p.h, col); set(rough, p.w, p.h, both);
  }).catch(() => {})); // the plain colour is fine too
  return { map, roughnessMap: rough, bumpMap: rough };
}

/**
 * @param hq false on phones: smaller textures, no bumps
 * @param sheets the signs and posters (sheets.js)
 */
export function makeMaterials(hq, sheets) {
  const U = { gain: { value: 0 }, time: { value: 0 }, cuts: { value: [99, 99, 99, 99, 99, 99] }, ...townUniforms() }, wait = [], made = new Map(), all = [];
  const std = (o, kind = "corner") => patch(new THREE.MeshStandardMaterial(o), U, kind);
  const tex = (name, m, grey, o, kind) => { const p = pattern(name, m, wait, hq, grey); if (!hq) delete p.bumpMap; return std({ ...p, roughness: 1, ...o }, kind); };
  const glow = (o = {}) => patch(new THREE.MeshBasicMaterial({ toneMapped: false, ...o }), U, "corner");
  const recipe = {
    // furniture: light per corner
    matte: () => std({ roughness: 0.82 }), satin: () => std({ roughness: 0.42 }), gloss: () => std({ roughness: 0.14 }), metal: () => std({ roughness: 0.3, metalness: 0.92 }),
    wood: () => tex("wood", 1, 190, { bumpScale: 0.5 }), fabric: () => tex("fabric", 4, 190, { bumpScale: 0.5 }), leaf: () => std({ roughness: 0.7, side: THREE.DoubleSide }), frond: () => std({ map: sheets.leaves, alphaTest: 0.4, roughness: 0.75, side: THREE.DoubleSide }),
    glass: () => std({ transparent: true, opacity: 0.17, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide }),
    prints: () => std({ map: sheets.prints.texture, roughness: 0.55, alphaTest: 0.4 }),
    // big flat surfaces: light map
    plaster: () => tex("plaster", 0.5, 230, { bumpScale: 0.4 }, "map"), concrete: () => tex("concrete", 0.25, 90, { bumpScale: 0.8 }, "map"), carpet: () => tex("carpet", 0.5, 45, {}, "map"), velvet: () => tex("velvet", 0.5, 32, {}, "map"),
    tiles: () => std({ map: tiles(), roughness: 0.28 }, "map"), pavers: () => tex("pavers", 1 / 1.2, 130, { bumpScale: 1.2 }, "map"),
    // the street: one material for all of it
    town: () => { U.noise.value = pattern("town", 1, wait, false, 128).map; U.noise.value.colorSpace = THREE.NoColorSpace; U.shops.value = sheets.shops.texture; return townMaterial(U); },
    // things that shine by themselves
    glow: () => glow(), night: () => glow(), signs: () => glow({ map: sheets.signs.texture, transparent: true, alphaTest: 0.02 }),
    halo: () => glow({ map: haloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), haloNight: () => glow({ map: haloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  };
  let halo = null, tile = null;

  // left half: round glow; right half: glow around a rectangle half as wide and half as high (light behind a screen or sign)
  const haloTexture = () => (halo ||= canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = "#000"; c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 63); for (const [p, a] of [[0, 0.75], [0.14, 0.4], [0.35, 0.16], [0.65, 0.045], [1, 0]]) g.addColorStop(p, `rgba(255,255,255,${a})`);
    c.fillStyle = g; c.fillRect(0, 0, h, h);
    for (let i = 30; i > 0; i--) { c.globalAlpha = 0.012 + 0.05 * (1 - i / 30) ** 2; c.fillStyle = "#fff"; c.beginPath(); c.roundRect(160 - i, 32 - i, 64 + 2 * i, 64 + 2 * i, 3 + i); c.fill(); }
  }));
  const tiles = () => (tile ||= (() => { const t = canvasTexture(256, 256, (c, w) => { const h = w / 2; c.fillStyle = "#c9cfd4"; c.fillRect(0, 0, w, w); c.fillStyle = "#99a2aa"; c.fillRect(0, 0, h, h); c.fillRect(h, h, h, h); c.strokeStyle = "rgba(50,56,62,.6)"; c.lineWidth = 3; for (const p of [0, h, w]) { c.beginPath(); c.moveTo(p, 0); c.lineTo(p, w); c.moveTo(0, p); c.lineTo(w, p); c.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.25, 1.25); return t; })());

  const shiny = new Set(["satin", "gloss", "metal", "glass", "concrete", "tiles", ...(hq ? ["wood", "prints", "plaster"] : [])]);
  let lightTex = null, envTex = null;
  const dress = (m, name) => {
    if (m.isMeshStandardMaterial) {
      if (["plaster", "concrete", "carpet", "velvet", "tiles", "pavers"].includes(name)) { m.lightMap = lightTex; }
      if (envTex && shiny.has(name)) m.envMap = envTex;
    }
    return m;
  };
  /** Material for a bucket; "wood#cut" is wood on a wall that can be lowered, "wood#air" wood on something that moves, "frond#sink" leaves in the street. */
  const get = (key) => {
    let m = made.get(key);
    if (!m) {
      const [name, how] = key.split("#");
      if (name === "town" || (how === "air" && ["glow", "night", "signs", "halo", "haloNight"].includes(name))) { if (how) return get(name); } // sinks, or shines, by itself
      if (!how) m = recipe[name]();
      else m = how === "air" ? patch(get(name).clone(), U, "air", "", true) : patch(get(name).clone(), U, name === "plaster" ? "map" : "corner", how);
      m.name = name;
      made.set(key, dress(m, name)); all.push(m);
    }
    return m;
  };
  const each = (f) => { for (const m of all) f(m, m.name); };
  const extra = {
    /** People and other moving things. */
    people: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), U, "air"),
    solid: patch(new THREE.MeshStandardMaterial({ roughness: 0.4 }), U, "air"),
    shade: new THREE.MeshBasicMaterial({ map: canvasTexture(64, 64, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, "rgba(0,0,0,.7)"); g.addColorStop(0.45, "rgba(0,0,0,.36)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(0, 0, w, w); }), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  };
  /* light on the ground around the café, seen from above (light/town.js) */
  const ground = new THREE.DataTexture(new Uint8Array([70, 72, 80, 255]), 1, 1, THREE.RGBAFormat); ground.magFilter = ground.minFilter = THREE.LinearFilter; ground.needsUpdate = true; U.ground.value = ground;
  return {
    U, get, extra, ready: () => Promise.all(wait),
    ground: ({ w, h, data }) => { ground.dispose(); ground.image = { data, width: w, height: h }; ground.needsUpdate = true; },
    /** The sky at this hour (see skyAt): what windows mirror and distant things fade into; which windows and shops are lit. */
    sky: (s, hour) => { U.haze.value.copy(s.haze); U.top.value.copy(s.top); U.low.value.copy(s.horizon); U.sun.value.copy(s.sun); U.dark.value = s.dark; U.lit.value = litWindows(hour); for (const [n, i] of Object.entries(SHOP)) U.open.value[i] = openShop(n, hour) ? 1 : 0; },
    /** A material of your own that gets its light from the probes, like the people's. */
    air: (o) => { const m = patch(new THREE.MeshStandardMaterial(o), U, "air"); all.push(m); if (envTex && o.shiny !== false) m.envMap = envTex; return m; },
    halo: haloTexture,
    /** Lamps and LED strips inside (0 = off), and those that only burn after dark. */
    open: (k) => { each((m, n) => { if (n === "glow" || n === "halo") m.color.setScalar(k); }); },
    night: (k) => { each((m, n) => { if (n === "night" || n === "haloNight") m.color.setScalar(k); }); },
    light: (t) => { lightTex = t; each(dress); each((m) => { if (m.lightMap) m.needsUpdate = true; }); },
    env: (t) => { envTex = t; each((m, n) => { dress(m, n); m.needsUpdate = true; }); extra.solid.envMap = t; extra.solid.needsUpdate = true; },
    /** Brightness of everything lit: 0 = lamps off … 1 = as calculated. */
    gain: (k) => { U.gain.value = k * GAIN; each((m) => { if (m.lightMap) m.lightMapIntensity = RANGE * k * GAIN; }); },
    dispose: () => { for (const m of [...all, ...Object.values(extra)]) { for (const k of ["map", "roughnessMap"]) m[k]?.dispose(); m.dispose(); } ground.dispose(); U.noise.value?.dispose(); U.shops.value?.dispose(); },
  };
}
const GAIN = 6.5; // how bright the camera is set (3.1 = a white wall in full light is white)
