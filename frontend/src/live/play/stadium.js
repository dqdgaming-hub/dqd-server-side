/**
 * What the TV shows during the penalty shoot-out: a real little 3D stadium with a goalkeeper, drawn into a picture that
 * scene/screens.js puts on the screen.  The rules are in penalty.js.
 */
import * as THREE from "three";
import { makeHuman } from "../people/human.js";
import { diving } from "../people/pose.js";
import { BONES } from "../people/shape.js";
import { canvasTexture } from "../scene/materials.js";
import { GOAL, KICKS } from "./penalty.js";

const PI = Math.PI, FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif", KEEPER = { f: 0, skin: "#8d5a3a", top: "#d8e12c", topStyle: "tee", sleeve: "long", pants: "#1a1d22", shoes: "#ff5a36", sole: "#f7f7f4", hair: "short", hairColor: "#14100d", h: 1.06 };

/** @param w width of the picture in pixels @param detail of the keeper, see human.js */
export async function makeStadium(w, detail) {
  const h = Math.round((w * 9) / 16), target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(21, 16 / 9, 0.5, 90), bin = [target], own = (x) => (bin.push(x), x);
  scene.background = new THREE.Color("#070d1c"); scene.fog = new THREE.Fog("#0b1730", 24, 70);
  scene.add(new THREE.HemisphereLight("#cfe2ff", "#2c5a2c", 1.25)); for (const [x, y, z, k] of [[-14, 15, 9, 1.7], [15, 14, 8, 1.5], [0, 9, 16, 0.7]]) { const l = new THREE.DirectionalLight("#fff6e6", k); l.position.set(x, y, z); scene.add(l); }

  /* grass with mown stripes and lines */
  const grass = new THREE.Mesh(own(new THREE.PlaneGeometry(80, 60).rotateX(-PI / 2)), own(new THREE.ShaderMaterial({
    vertexShader: "varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: `varying vec3 vP; float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); } float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float line( float d ) { float e = fwidth( d ) + 0.01; return smoothstep( 0.06 + e, 0.06, abs( d ) ); }
      void main() { vec2 p = vP.xz; float far = smoothstep( 30.0, 4.0, length( p - vec2( 0.0, 12.0 ) ) );
        vec3 c = mix( vec3( 0.042, 0.092, 0.024 ), vec3( 0.058, 0.122, 0.032 ), step( 0.5, fract( p.y / 5.5 + 0.18 ) ) ); c *= 0.78 + 0.3 * noise( p * 3.0 ) + ( 0.24 * noise( p * vec2( 60.0, 26.0 ) ) - 0.06 ) * far; c *= 0.72 + 0.5 * exp( -dot( p * vec2( 0.07, 0.05 ), p * vec2( 0.07, 0.05 ) ) );
        float l = line( p.y ) + line( p.y - 5.5 ) * step( abs( p.x ), 9.16 ) + line( abs( p.x ) - 9.16 ) * step( 0.0, p.y ) * step( p.y, 5.5 ) + smoothstep( 0.13, 0.1, length( p - vec2( 0.0, ${GOAL.spot.toFixed(1)} ) ) );
        c = mix( c, vec3( 0.86, 0.9, 0.86 ), clamp( l, 0.0, 1.0 ) * 0.85 ); gl_FragColor = vec4( c, 1.0 ); }` }))); scene.add(grass);

  /* people in the stand; they jump when a goal is scored */
  const fans = own(canvasTexture(1024, 256, (c, W, H) => { c.fillStyle = "#0a0f1a"; c.fillRect(0, 0, W, H); const tops = ["#d9dde2", "#29aae4", "#c8372f", "#e6b93a", "#2f8f5b", "#1d2a44", "#d9dde2", "#29aae4"], skins = ["#8d5a3a", "#b57f58", "#6d432a", "#d9a87c"]; for (let r = 0; r < 14; r++) for (let i = 0; i < 74; i++) { const n = (r * 7919 + i * 104729) % 9973, x = i * 13.9 + (n % 5) + (r % 2) * 7, y = H - 14 - r * 18 + (n % 4); if (n % 17 === 0) continue; c.fillStyle = tops[n % 8]; c.beginPath(); c.roundRect(x, y, 11, 15, 4); c.fill(); c.fillStyle = skins[n % 4]; c.beginPath(); c.arc(x + 5.5, y - 3, 4.2, 0, 7); c.fill(); } }, { mip: true })); fans.wrapS = THREE.RepeatWrapping;
  const stand = own(new THREE.ShaderMaterial({ uniforms: { map: { value: fans }, time: { value: 0 }, cheer: { value: 0 } }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }", fragmentShader: "uniform sampler2D map; uniform float time, cheer; varying vec2 vUv; void main() { vec2 p = vUv * vec2( 3.0, 1.0 ); float n = fract( sin( floor( p.x * 74.0 ) * 12.98 + floor( p.y * 14.0 ) * 78.2 ) * 43758.5 ); p.y -= ( 0.004 + 0.022 * cheer ) * abs( sin( time * ( 2.0 + 5.0 * cheer ) + n * 6.28 ) ); vec3 c = texture2D( map, p, 1.6 ).rgb; c *= c; float flash = step( 0.9993, fract( sin( dot( floor( vUv * vec2( 220.0, 40.0 ) ), vec2( 12.9, 78.2 ) ) + floor( time * 8.0 ) ) * 43758.5 ) ); c = mix( vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ), c, 0.75 ); gl_FragColor = vec4( c * ( 0.2 + 0.14 * vUv.y ) + flash * 0.9, 1.0 ); }" }));
  const tribune = new THREE.Mesh(own(new THREE.PlaneGeometry(66, 9.5)), stand); tribune.position.set(0, 5.3, -15); tribune.rotation.x = -0.5; scene.add(tribune);
  /* boards behind the goal */
  const ads = own(canvasTexture(1024, 64, (c, W, H) => { const list = [["DQD GAMING HUB", "#0c2230", "#88dfc2"], ["PLAY TOGETHER", "#29aae4", "#04131c"], ["KOCHI", "#101418", "#f4f7f8"], ["PS5 · POOL · RACING", "#b3231d", "#fff"]]; list.forEach(([t, b, f], i) => { c.fillStyle = b; c.fillRect((i * W) / 4, 0, W / 4, H); c.fillStyle = f; c.font = `800 44px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(t, ((i + 0.5) * W) / 4, H / 2 + 3, W / 4 - 22); }); })); ads.wrapS = THREE.RepeatWrapping; ads.repeat.x = 2;
  const boards = new THREE.Mesh(own(new THREE.PlaneGeometry(34, 0.95)), own(new THREE.MeshBasicMaterial({ map: ads, color: "#b9c0c8" }))); boards.position.set(0, 0.48, -5.2); scene.add(boards);
  /* floodlights */
  const glare = own(canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "#fff"); g.addColorStop(0.18, "rgba(255,250,235,.8)"); g.addColorStop(0.5, "rgba(190,215,255,.16)"); g.addColorStop(1, "rgba(190,215,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const lampMat = own(new THREE.SpriteMaterial({ map: glare, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); for (const x of [-9.5, -8.3, 8.3, 9.5]) { const s = new THREE.Sprite(lampMat); s.position.set(x * 1.25, 9.1, -24); s.scale.setScalar(5); scene.add(s); }

  /* goal and net */
  const white = own(new THREE.MeshStandardMaterial({ color: "#f4f6f7", roughness: 0.35 })), post = (l, x, y, rz) => { const m = new THREE.Mesh(own(new THREE.CylinderGeometry(0.06, 0.06, l, 12)), white); m.position.set(x, y, 0); m.rotation.z = rz; scene.add(m); }; for (const s of [-1, 1]) post(GOAL.h + 0.06, s * (GOAL.w + 0.06), GOAL.h / 2 + 0.03, 0); post(GOAL.w * 2 + 0.24, 0, GOAL.h + 0.06, PI / 2);
  const threads = []; { const X = GOAL.w, Y = GOAL.h, back = (y) => -1.0 - 0.75 * (1 - y / Y), step = 0.2; const run = (n, at) => { for (let i = 0; i < n; i++) threads.push(...at(i / n), ...at((i + 1) / n)); };
    for (let x = -X; x <= X + 0.01; x += step) { run(10, (k) => [x, Y * k, back(Y * k)]); run(3, (k) => [x, Y, -1.0 * k]); } for (let y = 0; y <= Y + 0.01; y += step) { run(30, (k) => [-X + 2 * X * k, y, back(y)]); for (const s of [-1, 1]) run(4, (k) => [s * X, y, back(y) * k]); } for (let q = step; q < 1; q += step) run(20, (k) => [-X + 2 * X * k, Y, -q]); for (const s of [-1, 1]) for (let q = step; q < 1.75; q += step) run(6, (k) => { const y = Y * Math.min(1, (1.75 - q) / 0.75 + 0) * k; return [s * X, y, -q]; }); }
  const netU = { hit: { value: new THREE.Vector3() } }, net = new THREE.LineSegments(own(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(threads, 3))), own(new THREE.ShaderMaterial({ uniforms: netU, transparent: true, depthWrite: false, vertexShader: "uniform vec3 hit; void main() { vec3 p = position; float d = distance( p.xy, hit.xy ); p.z -= hit.z * 0.95 * exp( -d * d * 1.1 ); p.y += hit.z * 0.12 * exp( -d * d * 0.8 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }", fragmentShader: "void main() { gl_FragColor = vec4( 0.75, 0.8, 0.84, 0.42 ); }" }))); scene.add(net);

  /* ball */
  const skin = own(canvasTexture(256, 128, (c, W, H) => { c.fillStyle = "#f7f8f8"; c.fillRect(0, 0, W, H); c.fillStyle = "#15181c"; for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) { const x = ((i + (r % 2) * 0.5 + 0.25) * W) / 5, y = ((r + 0.5) * H) / 3; for (const q of [x, x - W]) { c.beginPath(); for (let k = 0; k < 5; k++) c.lineTo(q + Math.cos((k * 2 * PI) / 5 - PI / 2) * 13, y + Math.sin((k * 2 * PI) / 5 - PI / 2) * 12); c.fill(); } } })), ball = new THREE.Mesh(own(new THREE.SphereGeometry(0.115, 24, 18)), own(new THREE.MeshStandardMaterial({ map: skin, roughness: 0.4 }))); scene.add(ball);
  const dark = own(new THREE.MeshBasicMaterial({ map: own(canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,.62)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); })), transparent: true, depthWrite: false })), flat = own(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2)), shadow = [0, 1].map(() => { const m = new THREE.Mesh(flat, dark); m.position.y = 0.01; scene.add(m); return m; });

  /* keeper */
  const cloth = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })), man = await makeHuman(KEEPER, detail, cloth), turn = new THREE.Group(), glove = own(new THREE.MeshStandardMaterial({ color: "#ff6a3c", roughness: 0.6 })), fist = own(new THREE.SphereGeometry(1, 14, 10));
  for (const K of ["handL", "handR"]) { const m = new THREE.Mesh(fist, glove); m.scale.set(0.05, 0.088, 0.056); m.position.set(0, -0.075, 0); man.bones[BONES.indexOf(K)].add(m); } man.mesh.frustumCulled = false; man.mesh.position.y = -0.3; man.mesh.rotation.y = PI; turn.add(man.mesh); scene.add(turn);

  /* aim, power and the score, right in front of the lens */
  const mark = new THREE.Mesh(own(new THREE.RingGeometry(0.2, 0.26, 36)), own(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthTest: false, depthWrite: false, fog: false }))), dot = new THREE.Mesh(own(new THREE.CircleGeometry(0.055, 18)), mark.material); mark.add(dot); mark.renderOrder = 8; dot.renderOrder = 8; mark.position.z = 0.1; scene.add(mark);
  const words = own(canvasTexture(1024, 576, null, { mip: false })), glass = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1)), own(new THREE.MeshBasicMaterial({ map: words, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }))); glass.renderOrder = 9; camera.add(glass); scene.add(camera); { const d = 1, k = 2 * d * Math.tan((camera.fov * PI) / 360); glass.position.z = -d; glass.scale.set((k * 16) / 9, k, 1); }
  let text = "";
  function score(g) {
    const step = Math.round(g.power * 40), key = `${g.kick}|${g.marks}|${g.note}|${g.phase}|${step}|${g.holding}`; if (key === text) return; text = key;
    const c = words.image.getContext("2d"); c.clearRect(0, 0, 1024, 576); c.textBaseline = "middle";
    c.font = `800 36px ${FONT}`; const from = 62 + c.measureText("PENALTIES").width; c.fillStyle = "rgba(6,12,20,.74)"; c.beginPath(); c.roundRect(28, 24, from + KICKS * 28 - 28, 58, 12); c.fill(); c.fillStyle = "#fff"; c.textAlign = "left"; c.fillText("PENALTIES", 46, 55);
    for (let i = 0; i < KICKS; i++) { const x = from + 12 + i * 28, m = g.marks[i]; c.beginPath(); c.arc(x, 53, 10, 0, 7); if (m === undefined) { c.strokeStyle = i === g.kick ? "#fff" : "rgba(255,255,255,.4)"; c.lineWidth = 3; c.stroke(); } else { c.fillStyle = m ? "#3cf08a" : "#ff5d4f"; c.fill(); } }
    const say = g.note && g.phase !== "aim" ? g.note : ""; if (say) { c.textAlign = "center"; c.font = `800 112px ${FONT}`; c.lineWidth = 14; c.lineJoin = "round"; c.strokeStyle = "rgba(4,10,18,.75)"; c.strokeText(say.toUpperCase(), 512, 250, 940); c.fillStyle = g.marks.at(-1) ? "#fff" : "#ffd9d3"; c.fillText(say.toUpperCase(), 512, 250, 940); }
    if (g.holding || g.phase === "aim") { c.fillStyle = "rgba(6,12,20,.74)"; c.beginPath(); c.roundRect(692, 508, 304, 38, 19); c.fill(); const n = Math.max(0, step / 40) * 288, q = c.createLinearGradient(700, 0, 988, 0); q.addColorStop(0, "#5fd0ff"); q.addColorStop(0.62, "#3cf08a"); q.addColorStop(0.86, "#ffd84d"); q.addColorStop(0.93, "#ff5d4f"); c.fillStyle = q; if (n > 8) { c.beginPath(); c.roundRect(700, 517, n, 20, 10); c.fill(); } c.fillStyle = "rgba(255,255,255,.85)"; c.fillRect(700 + 288 * 0.88, 512, 3, 30); }
    words.needsUpdate = true;
  }
  document.fonts?.load(`800 44px ${FONT}`).then(() => { text = ""; }).catch(() => {});
  const look = new THREE.Vector3(); let follow = 0;
  return {
    texture: target.texture,
    /** Everything into the graphics chip before the first picture. */
    async ready(renderer) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); const made = renderer.compileAsync(scene, camera); renderer.setRenderTarget(was); await made; },
    /** The point of the goal at this place of the picture (−1 … 1 each way). */
    at(x, y) { const p = look.set(x, y, 0.5).unproject(camera).sub(camera.position), k = -camera.position.z / p.z; return { x: camera.position.x + p.x * k, y: camera.position.y + p.y * k }; },
    /** @param g makePenalty() */
    draw(renderer, g, t, dt) {
      const b = g.ball, k = g.keeper; ball.position.set(b.x, b.y, GOAL.spot - b.z); ball.rotation.set(-b.spin, b.spin * 0.3, 0); shadow[0].position.set(b.x, 0.012, GOAL.spot - b.z + 0.03); shadow[0].scale.setScalar(0.34 + b.y * 0.25);
      turn.position.set(k.x, k.y + 0.3, 0.12); turn.rotation.z = -k.lean; man.play((p) => diving(p, t, k), dt); shadow[1].position.set(k.x + Math.sin(k.lean) * 0.7, 0.011, 0.15); shadow[1].scale.set(1.1 + Math.abs(k.lean) * 1.3, 1, 0.9);
      mark.visible = g.phase === "aim"; mark.position.set(g.aim.x, g.aim.y, 0.1); mark.scale.setScalar(g.holding ? 1.15 - 0.35 * g.power : 1.05 + 0.06 * Math.sin(t * 5)); mark.material.color.set(g.holding && g.power > 0.9 ? "#ff8a78" : "#ffffff"); netU.hit.value.set(g.net.x, g.net.y, g.net.k); stand.uniforms.time.value = t; stand.uniforms.cheer.value = g.cheer; score(g);
      follow += ((g.phase === "fly" || g.phase === "after" ? 1 : 0) - follow) * (1 - Math.exp(-dt * 3)); camera.position.set(b.x * 0.12 * follow, 1.12 + 0.1 * follow, GOAL.spot + 6.2 - 2.1 * follow); camera.lookAt(look.set(b.x * 0.22 * follow, 0.98 + 0.1 * follow, 0));
      const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(was);
    },
    dispose() { man.dispose(); for (const x of bin) x.dispose(); },
  };
}
