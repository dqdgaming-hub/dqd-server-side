/**
 * What shiny things reflect: a simple stand-in for the café (coloured walls, ceiling lamps, LED strips, the windows),
 * blurred once by three.js.  Drawing the real room six times would need every material a second time, for a
 * difference nobody can see on a chair leg.
 */
import * as THREE from "three";
import { FLOOR } from "../layout.js";
import { CEILING } from "../light/rig.js";
import { skyAt } from "./street.js";

const W = FLOOR.width / 2, D = FLOOR.depth / 2, H = FLOOR.wallHeight, PI = Math.PI;

export function makeRoom(renderer) {
  const scene = new THREE.Scene(), bin = [], mats = [];
  const quad = (w, h, x, y, z, rx, ry, colour, k, group) => {
    const g = new THREE.PlaneGeometry(w, h), m = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), q = new THREE.Mesh(g, m);
    q.position.set(x, y, z); q.rotation.set(rx, ry, 0, "YXZ"); scene.add(q); bin.push(g); mats.push({ m, colour: Array.isArray(colour) ? new THREE.Color(...colour) : new THREE.Color(colour), k, group });
  };
  quad(2 * W, 2 * D, 0, 0, 0, -PI / 2, 0, "#8d9197", 0.2, "lit"); quad(2 * W, 2 * D, 0, H, 0, PI / 2, 0, "#2a2f35", 0.12, "lit"); // floor, ceiling
  quad(2 * W, H, 0, H / 2, -D, 0, 0, "#4d6d8c", 0.3, "lit"); quad(2 * D, H, -W, H / 2, 0, 0, PI / 2, "#24507c", 0.3, "lit"); quad(2 * D, H, W, H / 2, 0, 0, -PI / 2, "#1f6470", 0.3, "lit"); // walls
  quad(2 * W, H, 0, H / 2, D, 0, PI, "#3a4148", 0.2, "lit"); for (const x of [-2.4, 0, 3.4, 6]) quad(2, 2, x, 1.3, D - 0.01, 0, PI, "#ffffff", 1, "sky"); // front with its windows
  for (const [x, z, lx, lz, c, s] of CEILING) quad(Math.max(lx, 0.12), Math.max(lz, 0.12), x, H - 0.3, z, PI / 2, 0, c, 3 + s, "lamp");
  for (const [w, x, z, ry] of [[2 * W, 0, -D + 0.04, 0], [2 * D, -W + 0.04, 0, PI / 2], [2 * D, W - 0.04, 0, -PI / 2]]) quad(w, 0.05, x, 2.5, z, 0, ry, "#6fd0ff", 7, "lamp");
  for (const x of [-7.05, -5.25, -3.45]) quad(1.2, 0.68, x, 1.44, -D + 0.1, 0, 0, "#9fd0ff", 1.6, "lamp");
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }), cam = new THREE.CubeCamera(0.1, 40, cube), pm = new THREE.PMREMGenerator(renderer);
  cam.position.set(1.2, 1.6, 2.4);
  let target = null;
  return {
    /** @returns the picture (the same object every time, so nothing has to be compiled again) */
    update({ open, hour }) {
      const s = skyAt(hour), day = 1 - s.dark;
      for (const { m, colour, k, group } of mats) m.color.copy(group === "sky" ? s.horizon : colour).multiplyScalar(group === "sky" ? 0.12 + day * 1.5 : group === "lamp" ? k * (open ? 1 : 0.4) : k * (open ? 1 : 0.4 + day * 0.4));
      cam.update(renderer, scene); target = pm.fromCubemap(cube.texture, target);
      return target.texture;
    },
    dispose() { for (const g of bin) g.dispose(); for (const { m } of mats) m.dispose(); cube.dispose(); target?.dispose(); pm.dispose(); },
  };
}
