/**
 * The mirror over the wash basin.  A real one: while somebody stands close to it, the café is drawn once more as seen
 * from behind the glass.  From further away it is only a grey sheet of glass and costs nothing.
 *
 * The second picture is drawn on the canvas first and copied from there.  Drawn straight into a texture, every material
 * of the café would need a second shader, and making those takes seconds.
 */
import * as THREE from "three";
import { FIXTURES } from "../layout.js";

const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** @param fine sharper on computers @param w, h size of the glass in metres */
export function makeMirror(fine, w = 0.54, h = 0.68) {
  const at = new THREE.Vector3(FIXTURES.washBasin.x + 0.03, 1.49, FIXTURES.washBasin.z + 0.0325), cam = new THREE.PerspectiveCamera(), M = new THREE.Matrix4(), size = new THREE.Vector2(), sight = new THREE.Frustum(), geo = new THREE.PlaneGeometry(w, h);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { map: { value: null }, M: { value: M }, k: { value: 0 } },
    vertexShader: "uniform mat4 M; varying vec4 vP; varying vec2 vUv; void main() { vUv = uv; vP = M * vec4( position, 1.0 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: "uniform sampler2D map; uniform float k; varying vec4 vP; varying vec2 vUv; void main() { vec2 e = smoothstep( 0.0, 0.03, 0.5 - abs( vUv - 0.5 ) ); vec3 c = texture2DProj( map, vP ).rgb * 0.94 + 0.025; gl_FragColor = vec4( c + ( 1.0 - e.x * e.y ) * 0.08, k ); }",
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.copy(at); mesh.visible = false; mesh.renderOrder = 3; mesh.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), P = new THREE.Vector4(), was = { x: 0, y: 0, z: 0, yaw: 0, n: 0 };
  let map = null;
  /** The camera's place and turn, seen in the glass. */
  function flip(camera) {
    eye.setFromMatrixPosition(camera.matrixWorld); aim.set(0, 0, -1).transformDirection(camera.matrixWorld).add(eye); up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    for (const v of [eye, aim]) v.z = 2 * at.z - v.z;
    up.z *= -1; cam.position.copy(eye); cam.up.copy(up); cam.lookAt(aim); cam.updateMatrixWorld(true); cam.projectionMatrix.copy(camera.projectionMatrix);
    M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); sight.setFromProjectionMatrix(M); M.premultiply(HALF).multiply(mesh.matrixWorld);
    // cut away the wall and everything else that stands between that camera and the glass
    plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  return {
    mesh, /** is it drawn right now, and what can be seen in it */ on: false, sees: (sphere) => mesh.visible && sight.intersectsSphere(sphere),
    /** Before the picture itself. @param show(yes): put on what only the mirror sees (you), take off what it must not see */
    draw(renderer, scene, camera, frustum, show) {
      const d = Math.hypot(camera.position.x - at.x, camera.position.y - at.y, camera.position.z - at.z), k = camera.position.z > at.z + 0.08 ? Math.min(1, Math.max(0, (3.1 - d) / 0.8)) : 0;
      this.on = mesh.visible = k > 0 && frustum.intersectsObject(mesh); if (!this.on) return;
      mat.uniforms.k.value = k; renderer.getSize(size); const s = fine ? 0.75 : 0.6, W = Math.floor(size.x * s), H = Math.floor(size.y * s), r = renderer.getPixelRatio(), pw = Math.floor(W * r), ph = Math.floor(H * r);
      const c = camera.position, yaw = camera.quaternion.y, still = Math.abs(c.x - was.x) + Math.abs(c.y - was.y) + Math.abs(c.z - was.z) < 0.004 && Math.abs(yaw - was.yaw) < 0.001;
      if (still && map && map.image.width === pw && ++was.n % (fine ? 2 : 3)) return; // nothing but other people moves: not every time
      was.x = c.x; was.y = c.y; was.z = c.z; was.yaw = yaw; flip(camera);
      if (!map || map.image.width !== pw || map.image.height !== ph) { map?.dispose(); map = new THREE.FramebufferTexture(pw, ph); map.minFilter = map.magFilter = THREE.LinearFilter; map.generateMipmaps = false; mat.uniforms.map.value = map; }
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.set((x * w) / 2, (y * h) / 2, 0, 1).applyMatrix4(M); const u = P.w > 0.02 ? P.x / P.w : 0.5 + Math.sign(P.x) * 9, v = P.w > 0.02 ? P.y / P.w : 0.5 + Math.sign(P.y) * 9; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1); if (x1 <= x0 || y1 <= y0) return;
      // only the part of the picture that lands in the glass
      mesh.visible = false; show(true); renderer.setViewport(0, 0, W, H); renderer.setScissor(x0 * W - 2, y0 * H - 2, (x1 - x0) * W + 4, (y1 - y0) * H + 4); renderer.setScissorTest(true); renderer.render(scene, cam);
      renderer.copyFramebufferToTexture(map); renderer.setScissorTest(false); renderer.setScissor(0, 0, size.x, size.y); renderer.setViewport(0, 0, size.x, size.y); show(false); mesh.visible = true;
    },
    dispose() { geo.dispose(); mat.dispose(); map?.dispose(); },
  };
}
