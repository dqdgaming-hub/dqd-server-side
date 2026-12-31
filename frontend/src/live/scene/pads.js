/** Marks on the floor: a soft outline around each place in the colour of its status, and the spot you are walking to. */
import * as THREE from "three";
import { AREA } from "../walk/plan.js";

const PI = Math.PI;

function outline(w, d, round) {
  const size = [w + 0.8, d + 0.8], m = new THREE.ShaderMaterial({
    uniforms: { tone: { value: new THREE.Color("#ffffff") }, k: { value: 0.6 }, fill: { value: 0.1 } }, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: "varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: `uniform vec3 tone; uniform float k, fill; varying vec2 vP;
      void main() {
        float d = length( max( abs( vP ) - vec2( ${(w / 2 - round).toFixed(3)}, ${(d / 2 - round).toFixed(3)} ), 0.0 ) ) - ${round.toFixed(3)}, e = max( fwidth( d ), 0.002 );
        float a = smoothstep( 0.022 + e, 0.022, abs( d ) ) * 0.95 + exp( -abs( d ) * 9.0 ) * 0.42 * smoothstep( 0.4, 0.15, d ) + smoothstep( 0.0, -e, d ) * fill;
        gl_FragColor = vec4( tone, clamp( a * k, 0.0, 1.0 ) );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size).rotateX(-PI / 2), m);
  mesh.renderOrder = 1;
  return mesh;
}

export function makePads() {
  const group = new THREE.Group(), pads = {};
  for (const [c, [x, z, w, d]] of Object.entries(AREA)) { const m = outline(w, d, 0.16); m.position.set(x, 0.012, z); pads[c] = m; m.userData.k = 0.5; group.add(m); }
  const ring = outline(0.44, 0.44, 0.22); ring.material.uniforms.tone.value.set("#8fe3ff"); ring.visible = false;
  let picked = null, over = null, dimmed = null;
  return {
    group, ring,
    set(by, STATUS) { for (const [c, m] of Object.entries(pads)) m.material.uniforms.tone.value.set((STATUS[by[c]?.status] || STATUS.closed).color); },
    pick(c) { picked = c; }, hover(c) { over = c; }, dim(codes) { dimmed = codes; },
    mark(p) { ring.position.set(p.x, 0.014, p.z); ring.visible = true; ring.userData.at = 0; },
    tick(t, dt, path) {
      for (const [c, m] of Object.entries(pads)) {
        const want = c === picked ? 1 + 0.16 * Math.sin(t * 3.2) : c === over ? 0.95 : dimmed?.includes(c) ? 0.12 : 0.6;
        m.userData.k += (want - m.userData.k) * (dt ? 1 - Math.exp(-dt * 9) : 1); m.material.uniforms.k.value = m.userData.k; m.material.uniforms.fill.value = c === picked ? 0.24 : 0.12;
      }
      if (ring.visible) { if (!path) ring.visible = false; else { ring.userData.at += dt; const s = 1 + 0.12 * Math.sin(ring.userData.at * 5); ring.scale.set(s, 1, s); ring.material.uniforms.k.value = Math.min(1, ring.userData.at * 4); } }
    },
    dispose() { for (const m of [...Object.values(pads), ring]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
