/** The visitor's own hands as three.js meshes: where they are, which way they point, and how the fingers hold things. */
import * as THREE from "three";
import { work } from "../work.js";
import { BONE, FINGERS } from "./handShape.js";

/**
 * How the fingers are bent, thumb first: [turn, first joint, second, third] in radians; bent = towards the palm.
 * `turn` is towards the thumb's side; for the thumb itself it is added to its resting place.
 */
export const GRIP = {
  rest: [[0, 0.15, 0.2, 0.25], [0.1, 0.32, 0.42, 0.25], [0.03, 0.4, 0.5, 0.3], [-0.04, 0.46, 0.55, 0.32], [-0.14, 0.5, 0.55, 0.3]],
  flat: [[-0.1, 0.05, 0.1, 0.1], [0.08, 0.1, 0.12, 0.08], [0.02, 0.1, 0.12, 0.08], [-0.04, 0.12, 0.14, 0.1], [-0.12, 0.14, 0.16, 0.1]],
  fist: [[0.1, 0.3, 0.6, 0.5], [0.06, 1.1, 1.5, 0.9], [0.02, 1.15, 1.55, 0.9], [-0.03, 1.2, 1.55, 0.9], [-0.08, 1.2, 1.5, 0.9]],
};
/**
 * How a right hand holds something, worked out so that the fingers touch it and never go through it: the wrist `at`, the
 * fingers' direction `f` and the back of the hand `u`, all as seen from the thing, and the `grip`.
 */
export const HOLD = {
  pad: { at: [0.093, 0.008, 0.117], f: [0.034, -0.219, -0.975], u: [0.995, 0.098, 0.013], grip: [[-0.01, 0.282, 0.368, 0.258], [0.061, 0.273, 0.494, 0.296], [-0.218, 0.424, 1.033, 0.632], [0.094, 0.502, 1.278, 0.774], [0.388, 0.477, 1.23, 0.759]] },
  can: { at: [0.059, -0.066, 0.058], f: [-0.168, 0.493, -0.854], u: [0.979, -0.016, -0.202], grip: [[0.183, 0.286, 0.243, 0.189], [-0.083, 0.389, 0.825, 0.496], [0.042, 0.631, 0.967, 0.572], [0.063, 0.664, 0.963, 0.571], [0, 0.656, 0.717, 0.431]] }, // a can standing at the origin
  wheel: { at: [0.042, -0.041, 0.067], f: [-0.108, 0.426, -0.898], u: [0.985, -0.073, -0.153], grip: [[-0.072, -0.001, 0.69, 0.454], [-0.064, 0.623, 1.306, 0.873], [0.087, 0.917, 1.489, 0.898], [0.007, 0.964, 1.457, 0.88], [-0.09, 0.94, 1.227, 0.769]] }, // the rim, upright at the origin
  bridge: { at: [0.006, 0.02, 0.011], f: [-0.01, 0.116, -0.993], u: [0.316, 0.943, 0.107], grip: [[-0.221, -0.053, -0.027, -0.01], [0.282, 0.323, 0.459, 0.276], [0.059, 0.183, 0.465, 0.28], [-0.191, 0.01, 0.472, 0.3], [-0.406, -0.014, 0.243, 0.181]] }, // on a table at y = 0, the cue runs beside the thumb
  flick: { at: [0.015, 0.064, 0], f: [0.205, 0.094, -0.974], u: [0.279, 0.948, 0.15], grip: [[-0.059, 0.295, 0.519, 0.341], [0.075, 0.882, 0.938, 0.592], [0.002, 0.624, 0.802, 0.486], [-0.065, 0.505, 0.831, 0.509], [-0.203, 0.596, 0.602, 0.377]] }, // on a board at y = 0, first finger drawn back
};
/** The first finger after the flick. */
export const FLICKED = HOLD.flick.grip.map((f, i) => (i === 1 ? [0.075, 0.42, 0.14, 0.08] : i ? f : [-0.059, 0.2, 0.3, 0.2]));
/** Something between two grips. */
export const between = (a, b, k) => a.map((f, i) => f.map((v, j) => v + (b[i][j] - v) * k));

const SLEEVE = 0.326; // length of the forearm in handShape.js; it gets longer when the elbow is further away
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), BACK = new THREE.Vector3(0, 0, 1), [W1, W2, W3, W4] = [0, 1, 2, 3].map(() => new THREE.Vector3());

/** Geometry of something from the worker: numbers in, three.js out. */
export function soft(s) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(s.position, 3)); g.setAttribute("normal", new THREE.BufferAttribute(s.normal, 3)); g.setAttribute("color", new THREE.BufferAttribute(s.color, 3));
  if (s.skinIndex) { g.setAttribute("skinIndex", new THREE.BufferAttribute(s.skinIndex, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(s.skinWeight, 4)); }
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  return g;
}

/** @param look { skin, top } @param fine size of the smallest detail in metres @param material the people's material */
export async function makeHands(look, fine, material) {
  const g = soft(await work("hand", { skin: look.skin, top: look.top }, fine)), group = new THREE.Group(), side = {};
  for (const K of ["L", "R"]) { // the left hand is the right one in a mirror
    const root = new THREE.Bone(), fore = new THREE.Bone(), palm = new THREE.Bone(), bones = [fore, palm], bind = [];
    root.add(fore, palm);
    FINGERS.forEach((f, i) => {
      const q = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(X.crossVectors(new THREE.Vector3(...f.dir), new THREE.Vector3(...f.up)), Y.set(...f.up), Z.set(...f.dir).negate()));
      let parent = palm;
      for (let j = 0; j < 3; j++) { const b = new THREE.Bone(); if (j) b.position.set(0, 0, -f.len[j - 1]); else { b.position.set(...f.at); b.quaternion.copy(q); } parent.add(b); bones[BONE(i, j)] = b; parent = b; }
      bind.push({ q, turn: i ? Math.asin(-f.dir[0]) : 0 });
    });
    const mesh = new THREE.SkinnedMesh(g, material); mesh.add(root); root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones)); mesh.frustumCulled = false; mesh.scale.x = K === "L" ? -1 : 1; mesh.visible = false; mesh.name = "hand" + K; group.add(mesh);
    side[K] = { mesh, bones, bind, fore };
  }
  return {
    group,
    /**
     * @param K "L" or "R" @param at the wrist @param f where the fingers point @param u where the back of the hand looks
     * @param elbow where the arm comes from @param grip one of GRIP
     */
    set(K, at, f, u, elbow, grip) {
      const { mesh, bones, bind, fore } = side[K];
      Z.copy(f).normalize().negate(); X.crossVectors(u, Z).normalize(); Y.crossVectors(Z, X);
      mesh.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); mesh.position.copy(at); mesh.visible = true;
      X.copy(elbow).sub(at).applyQuaternion(Q.copy(mesh.quaternion).invert()).normalize(); if (K === "L") X.x *= -1;
      fore.quaternion.setFromUnitVectors(BACK, X); fore.scale.z = Math.max(1, (elbow.distanceTo(at) + 0.05) / SLEEVE);
      grip.forEach(([turn, a, b, c], i) => { const w = bind[i]; bones[BONE(i, 0)].quaternion.copy(w.q).multiply(Q.setFromEuler(E.set(-a, turn - w.turn, 0))); bones[BONE(i, 1)].rotation.set(-b, 0, 0); bones[BONE(i, 2)].rotation.set(-c, 0, 0); });
    },
    /** Take hold of `thing` (an Object3D) as described in HOLD. @param elbow a point in the room, or [x, y, z] seen from the thing, for a right arm @param shift where on the thing */
    hold(K, thing, how, elbow, grip = how.grip, shift = [0, 0, 0]) {
      const s = K === "L" ? -1 : 1, m = thing.matrixWorld, at = (v, o) => o.set((v[0] + shift[0]) * s, v[1] + shift[1], v[2] + shift[2]).applyMatrix4(m), to = (v, o) => o.set(v[0] * s, v[1], v[2]).transformDirection(m);
      this.set(K, at(how.at, W1), to(how.f, W2), to(how.u, W3), elbow.isVector3 ? elbow : at(elbow, W4), grip);
    },
    hide(K) { for (const k of K ? [K] : ["L", "R"]) side[k].mesh.visible = false; },
    dispose() { g.dispose(); for (const s of Object.values(side)) s.mesh.skeleton.dispose(); group.removeFromParent(); },
  };
}
