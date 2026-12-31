/**
 * The live café in 3D.  Two ways to look at it: "over" (the building and its street from above, with the roof off) and
 * "walk" (inside it, on foot).  One building, one street, one light, one set of people for both.  No React in here —
 * see CafeView.jsx.
 *
 * It draws only as often as needed: every frame while something is being moved, about 30 times a second while only the
 * people in the café move, not at all when the page is hidden or scrolled away.  If a phone can't keep up, the picture
 * gets a little coarser instead of slower.
 */
import * as THREE from "three";
import { STATIONS } from "./layout.js";
import { kochiHour } from "./light/rig.js";
import { STATUS } from "./logic.js";
import { makeCrowd } from "./people/crowd.js";
import { backPrint, makeHuman } from "./people/human.js";
import { stand, walk } from "./people/pose.js";
import { VISITOR } from "./people/shape.js";
import { Builder } from "./scene/builder.js";
import { building } from "./scene/building.js";
import { spread } from "./scene/frame.js";
import { makeLighting } from "./scene/lighting.js";
import { makeMaterials } from "./scene/materials.js";
import { makeMirror } from "./scene/mirror.js";
import { makeMoving } from "./scene/moving.js";
import { FOV, HIT, hitPlace, makeOrbit } from "./scene/orbit.js";
import { makePads } from "./scene/pads.js";
import { makeDots } from "./scene/props.js";
import { makeRoom } from "./scene/room.js";
import { makeSheets } from "./scene/sheets.js";
import { shopSheet } from "./scene/shops.js";
import { floorSign, leafSheet, makeSky, pavement, planters } from "./scene/street.js";
import { buildings, ground, makeTown } from "./scene/town.js";
import { makeDoing } from "./walk/doing.js";
import { placeAt, solids, SPOTS } from "./walk/plan.js";
import { ease, makeGrid } from "./walk/steer.js";
import { aimAt, makeWalker } from "./walk/walker.js";
import { stopWork } from "./work.js";

const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", KeyW: "up", KeyS: "down", KeyA: "left2", KeyD: "right2", ShiftLeft: "run", ShiftRight: "run" };
const typing = (el) => !!el?.closest?.("input, textarea, select, [contenteditable='true']");

/**
 * @param host the element to fill @param o { phone, weak, reduced, walk (start inside), eye (start at eye height), menu }
 * @param on callbacks, all optional: progress(0…1), ready(), fail(error), pick(code), hover(code), grouped(yes),
 *   place(key), step(x, z, yaw), staff(), walked(), doing(what the visitor does or could do, see walk/doing.js),
 *   note(text), power(0…1)
 */
export function createCafe(host, o, on = {}) {
  const hq = !o.weak, canvas = document.createElement("canvas"), veil = document.createElement("div");
  canvas.className = "lv-gl"; veil.className = "lv-veil"; host.append(canvas, veil);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  if (!import.meta.env?.DEV) renderer.debug.checkShaderErrors = false; // saves a wait per material
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 160), orbit = makeOrbit();
  const world = solids(); let map = null; const grid = () => (map ||= makeGrid(world)), walker = makeWalker(world, grid); // the map for finding a way is only drawn when somebody needs one
  walker.me.eye = !!o.eye;

  let W = 1, H = 1, phone = o.phone, dead = false, ready = false, mode = "over", moving = false, t = 0, state = { by: {}, open: true };
  let sheets, mats, lighting, crowd, things, pads, dots, doing, mirror, sky, town, guest = null, model = null, cutaway = [], gain = 0, dirty = true, ratio = Math.min(devicePixelRatio || 1, hq ? 2 : 1.75), room = null, picked = null;
  let gotData; const data = new Promise((r) => { gotData = r; });
  const call = (name, ...args) => { if (!dead) on[name]?.(...args); };
  const redraw = () => { dirty = true; };

  /* ───── putting it together ───── */
  let slice = performance.now();
  /** Let the page breathe between two steps if the last ones took a while. */
  const breath = async (always) => { if (!always && performance.now() - slice < 12) return; await new Promise((r) => { if (window.scheduler?.yield) scheduler.yield().then(r); else setTimeout(r, 0); }); slice = performance.now(); };
  const gone = () => { if (dead) throw new Error("left"); };

  const needsLight = (g) => g.children.filter((m) => m.name === "town" || (m.material.isMeshStandardMaterial && !m.material.lightMap));
  async function assemble(steps, step) {
    const b = new Builder(hq ? 2 : 1);
    for (let i = 0; i < steps.length; i++) { steps[i](b); await breath(); gone(); step?.((i + 1) / steps.length); }
    const g = new THREE.Group();
    for (const m of b.each(mats.get)) { if (/^(halo|glass|signs)/.test(m.name)) m.renderOrder = 2; g.add(m); await breath(); gone(); }
    return g;
  }
  async function build() {
    await breath(true);
    sheets = makeSheets(hq, redraw); sheets.leaves = leafSheet(); sheets.shops = shopSheet(hq ? 384 : 256); if (o.menu?.length) sheets.menu(o.menu);
    mats = makeMaterials(hq, sheets); lighting = makeLighting(mats, hq ? 1 : 0.7); sky = makeSky(); call("progress", 0.05); await breath(true); gone();
    let first; const known = Promise.race([data, wait(2500)]).then(() => { if (!dead) first = lightUp([], true); }); // walls and air: worked out in the background while everything else is put together
    await sheets.paint(breath); gone(); call("progress", 0.14); sheets.fonts(breath);
    await known; gone(); room = makeRoom(renderer); mats.env(room.update(lightState)); call("progress", 0.2); await breath(true); gone();
    const A = lighting.atlas, cafe = await assemble([...building(A, sheets, state.by), (b) => pavement(b, A), planters], (k) => call("progress", 0.2 + k * 0.3));
    const roads = await assemble([ground]); model = await assemble([(b) => floorSign(b, sheets)]); // the sign is only there for the view from above
    cutaway = cafe.children.filter((m) => m.name.endsWith("#cap"));
    things = makeMoving({ mats, sheets, hq, redraw }); await breath(); gone();
    crowd = makeCrowd({ mats, moving: things, grid, max: hq ? 26 : 14, detail: hq ? 1 : 0.62 }); pads = makePads(); dots = makeDots(); mirror = makeMirror(hq);
    doing = makeDoing({ scene, camera, mats, hq, renderer, moving: things, crowd, walker, guest: () => guest, glide: glideIn, touch: o.touch ?? o.phone, call, redraw: () => wake() });
    scene.add(cafe, roads, model, things.group, crowd.group, pads.group, pads.ring, dots.points, mirror.mesh, sky.mesh, ...lighting.probes);
    const lit = needsLight(cafe); lighting.watch(lit);
    dress(); place(); apply(true); call("progress", 0.55);
    await Promise.all([first.then(() => lighting.run(lightState, lit, true)), renderer.compileAsync(scene, camera).then(() => call("progress", 0.75)).then(() => warmUp())]); gone();
    if (wants === "walk") { await Promise.all([buildTown(), buildGuest()]); stepIn(wantSpot); await swap("walk"); }
    ready = true; slice = performance.now(); resize(); wake(); canvas.classList.add("on"); call("progress", 1); call("ready");
    lighting.run(lightState).then(redraw).catch(quiet); // the first picture has quick, rough light: now the fine one
    if (mode === "over") { if (!o.reduced) { orbit.now.dist *= 1.16; orbit.now.theta += 0.16; } setTimeout(() => { if (!dead) buildTown().then(() => buildGuest()).catch(quiet); }, 120); }
  }
  /** Hand everything to the graphics chip a little at a time, before anybody sees it: no long freeze at the first picture. */
  async function warmUp() {
    const list = []; scene.traverse((m) => { if (m.isMesh || m.isPoints) list.push([m, m.visible, m.frustumCulled]); });
    for (const [m] of list) m.visible = false;
    for (let i = 0; i < list.length && !dead; i += 3) { const some = list.slice(i, i + 3); for (const [m] of some) { m.visible = true; m.frustumCulled = false; } renderer.render(scene, camera); for (const [m, , cull] of some) { m.visible = false; m.frustumCulled = cull; } await breath(); }
    for (const [m, was] of list) m.visible = was;
  }
  /** The houses around the café and the traffic: right after the first picture, they rise out of the ground. */
  let makingTown = null, makingGuest = null;
  const buildTown = () => (makingTown ||= (async () => {
    await sheets.shops.paint(breath); gone();
    const g = await assemble(buildings(hq)), lit = needsLight(g); lighting.watch(lit, true); g.visible = false;
    const make = (fn) => { const b = new Builder(hq ? 2 : 1); b.only = "town"; fn(b); return b.meshes(mats.get).children[0]; };
    town = makeTown({ mats, make, few: !hq, still: o.reduced }); town.group.visible = false; scene.add(g, town.group); await breath(); gone();
    await Promise.all([lighting.run(lightState, lit), renderer.compileAsync(g, camera, scene), renderer.compileAsync(town.group, camera, scene)]); gone();
    g.visible = town.group.visible = true; town.grow(); wake();
  })());
  /** The visitor's own figure: only needed on foot. */
  const buildGuest = () => (makingGuest ||= (async () => {
    const h = await makeHuman(VISITOR, hq ? 1 : 0.8, mats.extra.people); gone();
    h.mesh.visible = false; guest = h; backPrint(h, mats); scene.add(h.mesh); await renderer.compileAsync(h.mesh, camera, scene); gone();
  })());

  /* ───── live data and light ───── */
  let lightState = { open: true, hour: 20, on: [] }, lightKey = "", hour = 20;
  async function lightUp(only, draft) {
    hour = kochiHour(o.now?.() ?? Date.now());
    lightState = { open: state.open, hour: Math.round(hour * 2) / 2, on: Object.values(state.by).filter((s) => s.status === "occupied" && !s.frozen && /^(PS5|STREAM)/.test(s.code)).map((s) => s.code).sort() };
    const s = sky.set(hour); mats.sky(s, hour); mats.night(s.dark); mats.open(state.open ? 1 : 0.55);
    const key = JSON.stringify(lightState);
    if (key === lightKey) return;
    lightKey = key; room?.update(lightState);
    if (await lighting.run(lightState, only, draft)) redraw();
  }
  function apply(first) {
    things.set(state.by, state.open); crowd.set(state.by, state.open); doing.set(state.by, state.open); pads.set(state.by, STATUS);
    (first ? lightUp([], true) : lightUp()).catch(quiet);
    redraw();
  }
  const quiet = (e) => { if (e?.message !== "left") console.warn("Live café:", e); };

  /* ───── size, labels ───── */
  function resize() {
    const r = host.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
    camera.aspect = W / H; edge = o.phone ? { top: Math.min(90, H * 0.2), bottom: Math.min(66, H * 0.15) } : { top: Math.min(46, H * 0.08), bottom: Math.min(66, H * 0.11) };
    lens(); orbit.size(W, H, W < 620, H - edge.top - edge.bottom); if (ready) { place(); draw(0); }
  }
  let edge = { top: 0, bottom: 0 }; // the buttons at the top and bottom of the picture: the building stays between them
  /** On foot the view is as wide as a tall phone picture allows without bending the walls. */
  const footFov = () => clamp((2 * Math.atan(Math.tan(0.56) / camera.aspect) * 180) / PI, walker.me.eye ? 62 : 56, 80);
  function lens() { camera.fov = mode === "over" ? FOV : footFov(); camera.near = mode === "over" ? 1 : 0.06; if (mode === "over") camera.setViewOffset(W, H, 0, (edge.bottom - edge.top) / 2, W, H); else camera.clearViewOffset(); camera.updateProjectionMatrix(); }
  const labels = new Map(), sizes = new ResizeObserver((list) => { for (const e of list) for (const l of labels.values()) if (l.el === e.target) { l.w = e.target.offsetWidth; l.h = e.target.offsetHeight; } redraw(); }), P = new THREE.Vector3();
  let grouped = null;
  function placeLabels(dt) {
    if (mode !== "over") return;
    camera.updateMatrixWorld();
    const at = (x, y, z) => { P.set(x, y, z).project(camera); return [(P.x * 0.5 + 0.5) * W, (0.5 - P.y * 0.5) * H, P.z < 1]; };
    const a = STATIONS["PS5-01"], b = STATIONS["PS5-02"], g = Math.hypot(at(a.x, 1.5, a.z)[0] - at(b.x, 1.5, b.z)[0], 0) < 62;
    if (g !== grouped) { grouped = g; call("grouped", g); }
    const list = [];
    for (const l of labels.values()) { const [x, y, front] = at(...l.at); l.ax = x; l.ay = y; l.off = !front || x < -40 || x > W + 40 || y < -30 || y > H + 60; l.x = x; l.y = y - l.stem; if (!l.off) list.push(l); }
    spread(list.sort((p, q) => p.ay - q.ay), W, H, { top: o.phone ? 62 : 10, bottom: o.phone ? 66 : 70, side: 8 }, 5);
    for (const l of labels.values()) {
      l.px = l.px === undefined || !dt ? l.x : ease(l.px, l.x, 16, dt); l.py = l.py === undefined || !dt ? l.y : ease(l.py, l.y, 16, dt);
      const s = l.off ? "off" : `${l.px.toFixed(1)},${l.py.toFixed(1)},${l.ax.toFixed(0)},${l.ay.toFixed(0)}`;
      if (s === l.was) continue;
      l.was = s; l.el.style.visibility = l.off ? "hidden" : "visible";
      if (l.off) continue;
      const dx = l.ax - l.px, dy = l.ay - l.py;
      l.el.style.transform = `translate3d(${(l.px - l.w / 2).toFixed(1)}px,${(l.py - l.h).toFixed(1)}px,0)`; l.el.style.setProperty("--stem", `${Math.hypot(dx, dy).toFixed(1)}px`); l.el.style.setProperty("--lean", `${(-Math.atan2(dx, dy)).toFixed(3)}rad`);
      if (Math.abs(l.px - l.x) + Math.abs(l.py - l.y) > 0.6) dirty = true;
    }
  }

  /* ───── camera and modes ───── */
  let glide = null, pose = "stand";
  const eye = new THREE.Vector3(), turnQ = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ");
  /** What is shown in each mode. */
  function dress() {
    const over = mode === "over";
    model.visible = pads.group.visible = over; for (const m of cutaway) m.visible = over; things.foot(!over);
    if (over) mats.U.fog.value.set(27, 50); else mats.U.fog.value.set(34, 92); // from above the street fades out a few houses away, on foot you see further
    mats.U.calm.value = over ? 0.16 : 0;
    canvas.style.touchAction = over && o.phone ? "pan-y" : "none"; canvas.style.cursor = over ? "" : "grab"; // on phones the page still scrolls when you swipe up over the building
    if (!over) mats.U.cuts.value.fill(99); else orbit.cuts(mats.U.cuts.value, 0);
  }
  function place() {
    if (mode === "over") { orbit.place(camera); return; }
    const c = walker.me.cam, own = doing?.view; let fov = own ? own.fov : doing ? doing.angle(footFov()) : footFov();
    if (own) { eye.copy(doing.lens.position); turnQ.copy(doing.lens.quaternion); } else { eye.set(c.x, c.y + c.bob, c.z); turnQ.setFromEuler(E.set(-c.tilt, c.yaw, 0)); }
    if (glide) { const k = glide.soft ? glide.k ** 2 * (3 - 2 * glide.k) : 1 - (1 - glide.k) ** 3; camera.position.lerpVectors(glide.p, eye, k); camera.quaternion.slerpQuaternions(glide.q, turnQ, k); if (glide.fov) fov = glide.fov + (fov - glide.fov) * k; } else { camera.position.copy(eye); camera.quaternion.copy(turnQ); }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  /** From where the camera is now to its new place, for sitting down and getting up. */
  function glideIn(s) { glide = o.reduced ? null : { k: 0, s, soft: true, eyes: !!doing?.view || walker.me.eye, fov: camera.fov, p: camera.position.clone(), q: camera.quaternion.clone() }; wake(); }
  async function swap(to) {
    mode = to; lens(); dress();
    if (to === "walk") {
      walker.settle(); glide = null;
      if (!o.reduced) { const c = walker.me.cam, back = W < H ? 4.8 : 3.2; glide = { k: 0, s: back / 3, p: new THREE.Vector3(c.x + Math.sin(c.yaw) * back, c.y + 1.3, c.z + Math.cos(c.yaw) * back), q: new THREE.Quaternion().setFromEuler(E.set(-c.tilt - 0.16, c.yaw, 0)) }; if (walker.me.z < 6) glide = null; }
      call("place", walker.me.place); call("step", walker.me.x, walker.me.z, walker.me.yaw);
    } else { doing.away(); walker.stop(); orbit.show("overview", true); orbit.now.dist *= 0.82; orbit.cuts(mats.U.cuts.value, 0); labels.forEach((l) => { l.px = undefined; l.was = ""; }); }
    place(); town?.tick(0, camera, to === "over", { hour, dark: mats.U.dark.value, t, snap: true }); redraw();
  }
  let turnstile = Promise.resolve(), wants = o.walk ? "walk" : "over", wantSpot = null, been = false;
  /** The visitor starts on the pavement in front of the door, or right at the place they asked for. */
  function stepIn(spot) { if (SPOTS[spot]) walker.put(SPOTS[spot]); else if (!been) walker.put(SPOTS.outside); been = true; }
  /** Change between "over" and "walk", through a short fade. @param spot where to stand (a key of SPOTS) */
  function setMode(to, spot) {
    wants = to; wantSpot = spot;
    turnstile = turnstile.then(async () => {
      if (dead || !ready || wants !== to) return;
      if (to === mode) { if (to === "walk" && spot) goTo(spot); return; }
      veil.classList.add("on"); if (to === "walk") orbit.dive(0.7); wake();
      await Promise.all([to === "walk" ? Promise.all([buildTown(), buildGuest()]) : null, wait(o.reduced ? 120 : 260)]); if (dead) return;
      if (to === "walk") stepIn(spot);
      await swap(to); draw(0); await wait(30); veil.classList.remove("on"); wake();
    }).catch(quiet);
    return turnstile;
  }
  const goTo = (key, then) => { const s = typeof key === "string" ? SPOTS[key] : key; if (!s) return false; doing?.drop(); const ok = walker.goTo(s, then); if (ok) { pads.mark(s); glide = null; } wake(); return ok; };

  /* ───── one picture ───── */
  const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), feet = [], sight = { intersectsSphere: (s) => frustum.intersectsSphere(s) || mirror.sees(s) };
  let staffAt = -9, lastPlace, lastStep = "", walkedFor = 0, own = 0;
  function tick(dt) {
    const live = o.reduced ? 0 : dt, me = walker.me, onFoot = mode === "walk"; t += live; own += dt;
    if (gain < 1) { gain = Math.min(1, gain + (o.reduced ? 1 : dt / 0.9)); mats.gain(gain * (2 - gain)); }
    let busy = gain < 1;
    if (onFoot) {
      if (glide && (glide.k += dt / glide.s) >= 1) glide = null;
      const { hit } = walker.tick(dt, crowd.walkers), sp = Math.hypot(me.v, me.side); busy ||= walker.busy() || !!glide || Math.abs(me.cam.yaw - me.yaw - me.look.yaw) > 0.002;
      if (hit?.staff && t - staffAt > 4) { staffAt = t; call("staff"); }
      if (me.place !== lastPlace) { lastPlace = me.place; call("place", me.place); }
      const s = `${me.x.toFixed(2)},${me.z.toFixed(2)},${me.yaw.toFixed(2)}`; if (s !== lastStep) { lastStep = s; call("step", me.x, me.z, me.yaw); }
      if (sp > 0.3 && walkedFor >= 0 && (walkedFor += dt) > 1.2) { walkedFor = -1; call("walked"); }
      if (doing?.tick(dt)) busy = true;
      if (guest) { // you don't see yourself through your own eyes
        const sits = doing.pose(), eyes = doing.view || me.eye, seen = eyes ? !!glide && !glide.eyes && glide.k < 0.4 : glide ? !glide.eyes || glide.k > 0.35 : me.cam.seen > 0.5, want = sits ? "sit" : sp > 0.08 ? "walk" : "stand"; guest.mesh.visible = seen;
        if (want !== pose) { guest.change(sits || pose === "sit" ? 0.6 : 0.28); pose = want; }
        if (seen || mirror.on) { guest.mesh.position.set(me.x, me.y, me.z); guest.mesh.rotation.y = me.yaw; guest.play((p) => doing.holding(sits ? sits(p) : pose === "walk" ? walk(p, me.ph, me.v < -0.05 ? -sp : sp, me.spin * 0.2) : stand(p, own, 3)), dt); }
      }
    } else { busy = orbit.tick(dt, o.reduced) || busy; orbit.cuts(mats.U.cuts.value, dt); if (guest) guest.mesh.visible = false; }
    place(); camera.updateMatrixWorld(); if (onFoot) doing?.follow(dt, H * ratio); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    feet.length = 0; feet.push(...crowd.walkers); if (onFoot) feet.push(me);
    things.tick(t, doing?.active ? dt : live, { near: feet, size: (H * ratio) / (2 * Math.tan((camera.fov * PI) / 360)) });
    if (town?.tick(dt, camera, !onFoot, { hour, dark: mats.U.dark.value, t })) busy = true;
    crowd.tick(t, live, { guest: onFoot ? { x: me.x, y: me.y, z: me.z, shade: !me.eye && !doing?.view } : null, frustum: sight });
    pads.tick(own, dt, onFoot && me.path); dots.tick(onFoot && doing ? doing.list : [], me, doing?.near, own, dt, ratio, !!doing?.active);
    sky.tick(t); mats.U.time.value = t;
    return busy;
  }
  let inGlass = false; // what only the mirror sees: you; and what it must not see: your hands in front of your eyes
  const behindGlass = (yes) => { if (!guest) return; if (yes) inGlass = guest.mesh.visible; guest.mesh.visible = yes || inGlass; doing.hideHands(yes); dots.points.visible = !yes && dots.shown.length > 0; };
  function draw(dt) {
    const busy = tick(dt); placeLabels(dt); doing?.draw(dt);
    if (mode === "walk") mirror.draw(renderer, scene, camera, frustum, behindGlass); else mirror.mesh.visible = mirror.on = false;
    renderer.render(scene, camera); return busy || mirror.on;
  }

  /* ───── when to draw ───── */
  let raf = 0, last = 0, busy = false, shown = true, touched = performance.now(), slow = [], floor = hq ? 0.8 : 0.85, tried = 0;
  const wake = () => { touched = performance.now(); dirty = true; };
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const ms = now - last, idle = now - touched > 60000, gap = busy || dirty ? 0 : o.reduced ? 250 : idle ? 66 : hq ? 33 : 41;
    if (ms < gap - 3) return;
    const steady = busy && ms < 200; last = now; dirty = false;
    busy = draw(Math.min(0.05, ms / 1000));
    if (steady && busy) { slow.push(ms); if (slow.length >= 45) { slow.sort((a, b) => a - b); const m = slow[22]; slow = []; if (m > 23 && ratio > floor) { ratio = Math.max(floor, ratio * (m > 34 ? 0.72 : 0.85)); tried++; resize(); } } }
  }
  const run = () => { const go = ready && shown && !document.hidden && !dead; if (go && !raf) { last = performance.now(); slow = []; raf = requestAnimationFrame(loop); } else if (!go && raf) { cancelAnimationFrame(raf); raf = 0; } };
  const see = new IntersectionObserver((e) => { shown = e.at(-1).isIntersecting; run(); }, { threshold: 0.02 }), fit = new ResizeObserver(() => resize());

  /* ───── fingers, mouse, keys ───── */
  const down = new Map(); let drag = null, pinch = 0;
  const ray = (e) => { const r = canvas.getBoundingClientRect(); P.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return { from: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, dir: { x: P.x, y: P.y, z: P.z } }; };
  const two = () => { const [a, b] = [...down.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const H_ = {
    pointerdown(e) {
      if (!ready || (e.pointerType === "mouse" && e.button > 2)) return;
      wake(); canvas.setPointerCapture?.(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 1) drag = { x: e.clientX, y: e.clientY, at: performance.now(), far: 0, pan: e.button > 0 || e.shiftKey, v: 0, touch: e.pointerType !== "mouse" };
      else if (down.size === 2) { pinch = two(); drag = null; }
      if (mode === "walk") { if (doing.view) doing.grab(ray(e)); else walker.me.dragging = true; if (e.pointerType === "mouse") e.preventDefault(); host.focus?.({ preventScroll: true }); }
    },
    pointermove(e) {
      const p = down.get(e.pointerId);
      if (!p) { if (ready && mode === "over" && e.pointerType === "mouse") { const r = ray(e), c = hitPlace(r.from, r.dir); if (c !== hoverAt) { hoverAt = c; pads.hover(c); canvas.style.cursor = c ? "pointer" : ""; call("hover", c); wake(); } } return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; wake();
      if (down.size === 2 && mode === "over") { const q = two(); orbit.zoom(pinch.d / Math.max(20, q.d)); orbit.pan((q.x - pinch.x) / H, (q.y - pinch.y) / H); pinch = q; return; }
      if (!drag) return;
      drag.far += Math.hypot(dx, dy); if (drag.far < 6) return;
      const now = performance.now(), dt = Math.max(1, now - (drag.t || now - 16)); drag.t = now;
      if (mode === "walk" && doing.view) doing.move((dx * 2) / W, (dy * 2) / H, ray(e));
      else if (mode === "walk") walker.drag(dx * (drag.touch ? 0.0062 : 0.0045), dy * (drag.touch ? 0.0045 : 0.0035));
      else if (drag.pan) orbit.pan(dx / H, dy / H);
      else { const k = (drag.touch ? 3.6 : 3) / Math.max(320, Math.min(W, 900)); orbit.turn(dx * k, dy * k * 0.8); drag.v = drag.v * 0.6 + ((dx * k * 1000) / dt) * 0.4; }
    },
    pointerup(e) {
      if (!down.delete(e.pointerId)) return;
      walker.me.dragging = down.size > 0; doing.release(); wake();
      if (!drag) return;
      const d = drag, tap = d.far < 8 && performance.now() - d.at < 420; drag = null;
      if (tap) { const r = ray(e); if (mode === "over") call("pick", hitPlace(r.from, r.dir)); else if (doing.view) doing.tap(r); else if (!doing.active || doing.active.phase === "go") tapped(r); } else if (mode === "over" && !d.pan && performance.now() - d.t < 60 && !o.reduced) orbit.fling(d.v);
    },
    pointercancel(e) { down.delete(e.pointerId); drag = null; walker.me.dragging = false; doing?.release(); },
    pointerleave() { if (hoverAt && !down.size) { hoverAt = null; pads.hover(null); canvas.style.cursor = ""; call("hover", null); wake(); } },
    wheel(e) { if (!ready || (o.phone && !e.ctrlKey)) return; e.preventDefault(); wake(); const k = Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -160, 160) * 0.0013); if (mode === "over") orbit.zoom(k); else if (!walker.me.eye) walker.me.far = clamp(walker.me.far * k, 1.5, 4.4); },
    contextmenu(e) { e.preventDefault(); },
  };
  let hoverAt = null;
  /** A tap while on foot: walk to that point of the floor, or to the place that was tapped. */
  function tapped(r) {
    let dot = null, close = 0.09; // a white dot: go there and use it
    for (const q of dots.shown) { P.set(q.x - r.from.x, q.y - r.from.y, q.z - r.from.z); const l = P.length(), a = Math.acos(clamp((P.x * r.dir.x + P.y * r.dir.y + P.z * r.dir.z) / l, -1, 1)) / Math.max(0.6, camera.fov / 62); if (a < close) { close = a; dot = q; } }
    if (dot) { glide = null; doing.use(dot.id); wake(); return; }
    const p = aimAt(r.from, r.dir, world); if (!p) return;
    if (p.what === "floor") { if (!goTo({ x: p.x, z: p.z, yaw: Math.atan2(-(p.x - walker.me.x), -(p.z - walker.me.z)) }) && placeAt(p.x, p.z)) goTo(placeAt(p.x, p.z)); return; }
    let best = null, near = 2.6;
    for (const [k, s] of Object.entries(SPOTS)) { const h = HIT[k], d = h ? Math.hypot(Math.max(h[0] - p.x, 0, p.x - h[1]), Math.max(h[3] - p.z, 0, p.z - h[4])) : Math.hypot(s.x - p.x, s.z - p.z); if (d < near) { near = d; best = k; } }
    if (best) goTo(best);
  }
  /** An arrow goes to whatever the visitor is doing; otherwise they walk. Letting go always reaches both. */
  function arrow(k, on) { const taken = doing?.key(k, on); if (!taken && on) glide = null; if (!taken || !on) walker.press(k, on); wake(); }
  const act = (on) => { const did = !!doing?.primary(on); wake(); return did; };
  const keydown = (e) => {
    if (mode !== "walk" || !ready || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector(".overlay, .tour-layer")) return;
    if (e.code === "KeyE" || (e.code === "Space" && !e.target.closest?.("button, a"))) { e.preventDefault(); if (!e.repeat) act(true); return; }
    if (/^(Digit|Numpad)[1-9]$/.test(e.code) && doing.choose(doing.drinks[e.code.slice(-1) - 1])) { wake(); return; }
    const k = KEYS[e.code]; if (!k) return;
    if (k !== "run") e.preventDefault();
    if (!e.repeat) arrow(k, true);
  };
  const keyup = (e) => { if (e.code === "KeyE" || e.code === "Space") act(false); const k = KEYS[e.code]; if (k) arrow(k, false); };
  /* the picture itself can be turned with the keyboard too */
  const hostKey = (e) => { if (mode !== "over" || e.target !== host || !ready) return; const f = { ArrowLeft: () => orbit.turn(-0.16, 0), ArrowRight: () => orbit.turn(0.16, 0), ArrowUp: () => orbit.turn(0, 0.1), ArrowDown: () => orbit.turn(0, -0.1), "+": () => orbit.zoom(0.86), "=": () => orbit.zoom(0.86), "-": () => orbit.zoom(1.16) }[e.key]; if (f) { e.preventDefault(); f(); wake(); } };
  const letGo = () => { walker.me.held = {}; down.clear(); drag = null; doing?.letGo(); };
  const seen = () => { if (document.hidden) letGo(); run(); };
  const lost = (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; ready = false; }, back = () => { ready = true; room.update(lightState); resize(); run(); wake(); };
  for (const [k, f] of Object.entries(H_)) canvas.addEventListener(k, f, k === "wheel" ? { passive: false } : undefined);
  canvas.addEventListener("webglcontextlost", lost); canvas.addEventListener("webglcontextrestored", back);
  window.addEventListener("keydown", keydown); window.addEventListener("keyup", keyup); window.addEventListener("blur", letGo); host.addEventListener("keydown", hostKey); document.addEventListener("visibilitychange", seen);
  resize(); orbit.show("overview", true);
  const clock = setInterval(() => { if (ready) { things.set(state.by, state.open); lightUp().catch(quiet); redraw(); } }, 30000);
  build().then(() => { see.observe(host); fit.observe(host); run(); }).catch((e) => { if (!dead) { console.warn("Live café:", e); on.fail?.(e); } });

  return {
    /** @param stations as they come from useLive() @param open is the café open right now */
    set(stations, open) { state = { by: Object.fromEntries(stations.map((s) => [s.code, s])), open }; if (stations.length) gotData(); if (things && ready) apply(); else if (things) things.set(state.by, open); },
    menu(items) { o.menu = items; if (sheets && items?.length) sheets.menu(items); },
    mode: setMode, goTo,
    view(k) { orbit.show(k); picked = null; pads?.pick(null); wake(); },
    pick(code) { if (code === picked) return; picked = code; pads?.pick(code); if (code && mode === "over") orbit.show(code); wake(); },
    dim(codes) { pads?.dim(codes); wake(); },
    press: arrow,
    /** The big button: held down or let go. */
    act,
    /** Use one of the things around (see walk/things.js), get up again, once more, choose a drink. */
    use(id) { glide = null; const ok = doing?.use(id); wake(); return ok; }, /** @returns true when there was something to stop */ stop() { const was = !!doing?.active && doing.active.phase !== "out"; doing?.end(); wake(); return was; }, again() { doing?.again(); wake(); }, choose(k) { doing?.choose(k); wake(); },
    eye(yes) { walker.me.eye = yes; if (guest) guest.mesh.visible = !yes; if (!doing?.view) lens(); wake(); },
    look() { walker.me.look.yaw = 0; walker.me.look.pitch = 0; wake(); },
    /** A label that floats over a place. @param at [x, y, z] in the café @param stem how far above it (pixels) */
    label(key, el, at, stem = 16) { const old = labels.get(key); if (old && old.el !== el) { sizes.unobserve(old.el); labels.delete(key); } if (el) { labels.set(key, { el, at, stem, w: el.offsetWidth, h: el.offsetHeight }); sizes.observe(el); } redraw(); },
    /** What the visitor is doing or could do (as sent by the callback of the same name), and where they stand. */
    get doing() { return doing?.state || null; }, get at() { return walker.me; },
    /** For tests and measuring. */
    debug: { scene, camera, renderer, walker, orbit, get doing() { return doing; }, get moving() { return things; }, step: (s) => { for (let i = 0; i < s * 30; i++) tick(1 / 30); draw(0); }, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length, ratio, tried, people: crowd?.count() }) },
    dispose() {
      dead = true; cancelAnimationFrame(raf); clearInterval(clock); see.disconnect(); fit.disconnect(); sizes.disconnect(); stopWork();
      window.removeEventListener("keydown", keydown); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", letGo); host.removeEventListener("keydown", hostKey); document.removeEventListener("visibilitychange", seen);
      doing?.dispose(); crowd?.dispose(); guest?.dispose(); things?.dispose(); town?.dispose(); pads?.dispose(); dots?.dispose(); mirror?.dispose(); lighting?.dispose(); room?.dispose(); sky?.dispose(); sheets?.stop(); mats?.dispose();
      scene.traverse((m) => m.geometry?.dispose()); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); veil.remove();
    },
  };
}
