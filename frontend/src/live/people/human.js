/** One person as a three.js mesh: the body from shape.js (made in the worker), bent by the poses of pose.js. */
import * as THREE from "three";
import { canvasTexture, LOGO_ICE } from "../scene/materials.js";
import { work } from "../work.js";
import { blend, makePose } from "./pose.js";
import { BONES, joints, PARENT } from "./shape.js";

const ZONE = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.15);

/** @param look see shape.js @param detail 1, or about 0.6 on phones @param material shared by everyone */
export async function makeHuman(look, detail, material) {
  const s = await work("person", look, detail), g = new THREE.BufferGeometry(), n = s.position.length / 3;
  const small = (a) => { const out = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(a[i * 3 + k] * 127); return out; };
  g.setAttribute("position", new THREE.BufferAttribute(s.position, 3)); g.setAttribute("normal", new THREE.BufferAttribute(small(s.normal), 4, true)); g.setAttribute("color", new THREE.BufferAttribute(s.color, 3));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint8Array(s.skinIndex), 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(s.skinWeight, 4)); g.setIndex(new THREE.BufferAttribute(s.index, 1));
  const J = joints(look.f || 0), bones = BONES.map(() => new THREE.Bone());
  BONES.forEach((b, i) => { const p = J[b], q = i ? J[BONES[PARENT[i]]] : [0, 0, 0]; bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (i) bones[PARENT[i]].add(bones[i]); });
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.add(bones[0]); bones[0].updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
  mesh.scale.setScalar(look.h || 1); mesh.boundingSphere = ZONE.clone(); mesh.rotation.order = "YXZ";
  const now = makePose(), old = makePose(), want = makePose();
  let fade = 1, span = 0.5;
  return {
    mesh, bones, look, pose: now,
    /** The next pose is something else: move over to it in `s` seconds instead of jumping. */
    change(sec = 0.5) { blend(old, now, now, 0); fade = 0; span = sec; },
    /** @param act (pose) → fills it in for this moment */
    play(act, dt) {
      act(want);
      fade = Math.min(1, fade + dt / span);
      const k = fade * fade * (3 - 2 * fade);
      blend(now, k < 1 ? old : want, want, k);
      now.steer = want.steer;
      for (let i = 0; i < bones.length; i++) bones[i].rotation.set(now.r[i * 3], now.r[i * 3 + 1], now.r[i * 3 + 2]);
      bones[1].position.set(now.x, J.hips[1] + now.y, now.z);
    },
    dispose() { g.dispose(); mesh.skeleton.dispose(); mesh.removeFromParent(); },
  };
}

/** The visitor's hoodie has the logo on the back. */
export function backPrint(human, mats) {
  const t = canvasTexture(256, 128, (c, w, h) => { c.fillStyle = LOGO_ICE; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "900 84px Orbitron, 'Barlow Condensed', sans-serif"; c.fillText("DQD", w / 2, h / 2 + 4, w - 12); });
  const g = new THREE.PlaneGeometry(0.21, 0.105, 6, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -((p.getX(i) / 0.21) ** 2) * 0.05);
  const m = new THREE.Mesh(g, mats.air({ map: t, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.position.set(0, 0.075, 0.125); m.rotation.x = -0.12; human.bones[3].add(m);
  document.fonts?.load("900 84px Orbitron").then(() => { const c = t.image.getContext("2d"); c.clearRect(0, 0, 256, 128); c.fillText("DQD", 128, 68, 244); t.needsUpdate = true; }).catch(() => {});
  return m;
}
