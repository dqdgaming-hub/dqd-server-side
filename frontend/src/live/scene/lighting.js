/** Brings the calculated light (../light, worked out in the background) into the scene. */
import * as THREE from "three";
import { atlasFor, gridsFor } from "../light/job.js";
import { work } from "../work.js";
import { lightTexture } from "./sheets.js";

/**
 * @param mats materials.js @param scale 1, or less for phones
 * @returns { atlas, probes: Object3D[], watch(meshes), run(state) → promise, dispose() }
 */
export function makeLighting(mats, scale) {
  const map = lightTexture(), probes = gridsFor(scale).map((g, i) => {
    const o = new THREE.Object3D(), dark = new Uint16Array(4 * 7 * 3); // three.js needs a texture from the start: an evenly dim one
    for (let t = 0; t < 3; t++) dark.set([0x3800, 0x3800, 0x3900, 0x3000], t * 4);
    const t = new THREE.Data3DTexture(dark, 1, 1, 21);
    Object.assign(t, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, needsUpdate: true });
    o.isLight = o.isLightProbeGrid = true; o.priority = i; o.texture = t;
    o.boundingBox = new THREE.Box3(new THREE.Vector3(...g.min), new THREE.Vector3(...g.max)); o.resolution = new THREE.Vector3(1, 1, 1);
    return o;
  });
  mats.light(map);
  const parts = [];
  let ticket = 0;
  return {
    atlas: atlasFor(scale), probes,
    /**
     * Furniture whose corners get light, now and at every later run. Until the first result they are evenly dim.
     * @param town these are houses and trees around the café
     */
    watch(meshes, town = false) {
      for (const m of meshes) { const a = new Uint8Array(m.geometry.attributes.position.count * 4).fill(town ? 60 : 96); m.geometry.setAttribute("irr", new THREE.BufferAttribute(a, 4, true)); m.userData.town = town; parts.push(m); }
    },
    /**
     * @param only just these meshes: the rest already has the light of this moment. (An empty list works out the walls
     * and the air alone, which can start before there is any furniture.) @param draft a quick first go
     */
    async run(state, only = null, draft = false) {
      const mine = only ? ticket : ++ticket, list = only || parts.slice();
      const out = await work("light", state, scale, list.map((m) => ({ pos: m.geometry.attributes.position.array, nor: m.geometry.attributes.normal.array, town: m.userData.town })), draft);
      if (mine !== ticket) return false; // something newer is on its way
      const a = atlasFor(scale);
      if (out.atlas) {
        mats.ground(out.ground);
        map.dispose(); map.image = { data: out.atlas, width: a.w, height: a.h }; map.needsUpdate = true;
        probes.forEach((p, i) => { const [nx, ny, nz] = out.res[i]; p.texture.dispose(); p.texture.image = { data: out.probes[i], width: nx, height: ny, depth: 7 * (nz + 2) }; p.texture.needsUpdate = true; p.resolution.set(nx, ny, nz); });
      }
      list.forEach((m, i) => { const irr = m.geometry.attributes.irr; irr.array.set(out.points[i]); irr.needsUpdate = true; });
      return true;
    },
    dispose() { ticket++; parts.length = 0; map.dispose(); probes.forEach((p) => p.texture.dispose()); },
  };
}
