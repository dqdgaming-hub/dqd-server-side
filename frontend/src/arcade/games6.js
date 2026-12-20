/**
 * CHAYA MAN — an original rope-swinging hero (teal suit, gold tea-leaf emblem, kasavu cape) swinging through the
 * Munnar tea hills. Hold to fire the rope at a silver-oak branch, let go to fly. Dodge the bee swarms, grab the chai
 * glasses, and don't drop into the misty valley. Everything is drawn on canvas.
 * api.demo = true runs a self-playing attract mode (used for the live covers on the arcade menu).
 */
import { clamp, hint, lerp, makeCallout, makeParticles, rnd } from "./kit";

/** Fluffy cumulus: layered puffs lit from above, lavender underneath, flat base. */
function cloud(g, x, y, w) {
  const puffs = [[-0.32, 0.05, 0.22], [-0.12, -0.12, 0.3], [0.12, -0.2, 0.34], [0.34, -0.02, 0.24], [0.05, 0.06, 0.28]];
  const grad = g.createLinearGradient(0, y - w * 0.55, 0, y + w * 0.2);
  grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.6, "#f4f6ff"); grad.addColorStop(1, "#c9d0ec");
  g.fillStyle = grad;
  g.beginPath();
  for (const [dx, dy, r] of puffs) { g.moveTo(x + dx * w + r * w, y + dy * w); g.arc(x + dx * w, y + dy * w, r * w, 0, 7); }
  g.fill();
  g.fillStyle = "#c9d0ec"; g.beginPath(); g.ellipse(x, y + w * 0.16, w * 0.52, w * 0.07, 0, 0, 7); g.fill(); // flat base
  g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(x + w * 0.05, y - w * 0.36, w * 0.14, w * 0.06, -0.2, 0, 7); g.fill(); // sun glint
}

/** Silver-oak shade tree (tea estates) rising out of the mist, with a glowing hook ring on its branch. */
function tree(g, a, S, t, near, H) {
  const { x, y } = a;
  // tapered trunk rising out of the mist, plus a side branch
  g.fillStyle = "#4a3b33";
  g.beginPath(); g.moveTo(x - 38 * S, H); g.quadraticCurveTo(x - 40 * S, y + 140 * S, x - 29 * S, y - 20 * S);
  g.lineTo(x - 23 * S, y - 20 * S); g.quadraticCurveTo(x - 30 * S, y + 140 * S, x - 22 * S, H); g.closePath(); g.fill();
  g.strokeStyle = "#4a3b33"; g.lineCap = "round";
  g.lineWidth = 4 * S; g.beginPath(); g.moveTo(x - 27 * S, y + 6 * S); g.quadraticCurveTo(x - 10 * S, y - 6 * S, x, y); g.stroke(); // branch to the hook
  g.lineWidth = 3.5 * S; g.beginPath(); g.moveTo(x - 33 * S, y + 90 * S); g.quadraticCurveTo(x - 50 * S, y + 70 * S, x - 62 * S, y + 64 * S); g.stroke();
  g.fillStyle = "#3a8045"; g.beginPath(); g.arc(x - 66 * S, y + 58 * S, 13 * S, 0, 7); g.fill();
  g.fillStyle = "#2f6d3a"; g.beginPath(); g.arc(x - 56 * S, y + 54 * S, 10 * S, 0, 7); g.fill();
  // foliage: soft clusters with a lighter top
  for (const [dx, dy, r, c] of [[-46, -40, 30, "#2f6d3a"], [-14, -58, 34, "#3a8045"], [-58, -12, 24, "#2a6234"], [-22, -26, 26, "#45924f"], [8, -36, 22, "#2f6d3a"], [-24, -70, 18, "#5aa762"]]) {
    g.fillStyle = c; g.beginPath(); g.arc(x + dx * S, y + dy * S, r * S, 0, 7); g.fill();
  }
  // hook ring
  const glow = near ? 0.6 + 0.4 * Math.sin(t * 8) : 0.35;
  g.strokeStyle = `rgba(255,214,10,${glow})`; g.lineWidth = 3 * S; g.beginPath(); g.arc(x, y + 6 * S, 6 * S, 0, 7); g.stroke();
  if (near) { g.strokeStyle = "rgba(255,214,10,.25)"; g.lineWidth = 2 * S; g.beginPath(); g.arc(x, y + 6 * S, 12 * S + Math.sin(t * 8) * 2 * S, 0, 7); g.stroke(); }
  g.lineCap = "butt";
}

/** The hero. ang: rope direction (radians, 0 = straight up) when swinging, null when flying. */
export function hero(g, x, y, S, vx, vy, ang, dead, t) {
  g.save(); g.translate(x, y);
  if (dead) g.rotate(t * 10);
  const lean = ang == null ? clamp(vx / (900 * S), -0.4, 0.4) + clamp(vy / (1400 * S), -0.3, 0.3) : ang * 0.6;
  g.rotate(lean);
  // kasavu cape streaming behind the motion
  const sp = Math.hypot(vx, vy) || 1, cx = -vx / sp, cy = -vy / sp;
  const flutter = Math.sin(t * 18) * 3 * S;
  g.fillStyle = "#f5efe0";
  const px = -cy, py = cx; // sideways across the cape
  const ex = cx * 30 * S, ey = cy * 30 * S + flutter;
  g.beginPath(); g.moveTo(-7 * S, -11 * S); g.lineTo(7 * S, -11 * S);
  g.quadraticCurveTo(cx * 16 * S + px * 9 * S, cy * 16 * S + py * 9 * S + flutter, ex + px * 10 * S, ey + py * 10 * S);
  g.lineTo(ex - px * 10 * S, ey - py * 10 * S); g.quadraticCurveTo(cx * 16 * S - px * 9 * S, cy * 16 * S - py * 9 * S - flutter, -7 * S, -11 * S); g.closePath(); g.fill();
  g.strokeStyle = "#d4a017"; g.lineWidth = 2.4 * S; g.beginPath(); g.moveTo(ex + px * 10 * S, ey + py * 10 * S); g.lineTo(ex - px * 10 * S, ey - py * 10 * S); g.stroke(); // kasavu border
  // legs
  g.strokeStyle = "#147d70"; g.lineWidth = 5 * S; g.lineCap = "round";
  const kick = ang == null ? 0.5 : Math.sin(t * 6) * 0.25;
  g.beginPath(); g.moveTo(-3 * S, 6 * S); g.lineTo(-6 * S - kick * 6 * S, 18 * S); g.moveTo(3 * S, 6 * S); g.lineTo(6 * S + kick * 4 * S, 17 * S); g.stroke();
  g.strokeStyle = "#1d2b36"; g.lineWidth = 5.5 * S; g.beginPath(); g.moveTo(-6 * S - kick * 6 * S, 18 * S); g.lineTo(-7 * S - kick * 6 * S, 21 * S); g.moveTo(6 * S + kick * 4 * S, 17 * S); g.lineTo(7 * S + kick * 4 * S, 20 * S); g.stroke();
  // torso + belt + tea-leaf emblem
  g.fillStyle = "#1aa391"; g.beginPath(); g.roundRect(-7 * S, -12 * S, 14 * S, 20 * S, 6 * S); g.fill();
  g.fillStyle = "#ff9f1c"; g.fillRect(-7 * S, 3 * S, 14 * S, 3 * S);
  g.save(); g.translate(0, -4 * S); g.rotate(-0.5); g.fillStyle = "#ffd60a"; g.beginPath(); g.ellipse(0, 0, 4.2 * S, 2.3 * S, 0, 0, 7); g.fill();
  g.strokeStyle = "#147d70"; g.lineWidth = 0.9 * S; g.beginPath(); g.moveTo(-3.5 * S, 0); g.lineTo(3.5 * S, 0); g.stroke(); g.restore();
  // arms: one up the rope when swinging, spread when flying
  g.strokeStyle = "#1aa391"; g.lineWidth = 4.5 * S;
  g.beginPath();
  if (ang != null) { const ra = ang - lean; g.moveTo(4 * S, -9 * S); g.lineTo(4 * S + Math.sin(ra) * 15 * S, -9 * S - Math.cos(ra) * 15 * S); g.moveTo(-4 * S, -9 * S); g.lineTo(-13 * S, -2 * S); }
  else { g.moveTo(4 * S, -9 * S); g.lineTo(16 * S, -14 * S); g.moveTo(-4 * S, -9 * S); g.lineTo(-15 * S, -13 * S); }
  g.stroke();
  // head: teal mask with big amber goggles
  g.fillStyle = "#0e6e63"; g.beginPath(); g.arc(0, -19 * S, 7.5 * S, 0, 7); g.fill();
  for (const ex of [-3, 3]) {
    g.fillStyle = "#ffcf5a"; g.beginPath(); g.arc(ex * S + 1 * S, -19.5 * S, 3 * S, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(ex * S + 0.2 * S, -20.5 * S, 1 * S, 0, 7); g.fill();
  }
  g.fillStyle = "#0b5a51"; g.beginPath(); g.moveTo(-2 * S, -26.5 * S); g.lineTo(2 * S, -31 * S); g.lineTo(3 * S, -26 * S); g.closePath(); g.fill(); // tuft
  g.lineCap = "butt";
  g.restore();
}

function chai(g, x, y, S, t) {
  g.save(); g.translate(x, y + Math.sin(t * 3 + x) * 4 * S);
  const gl = g.createRadialGradient(0, 0, 0, 0, 0, 22 * S); gl.addColorStop(0, "rgba(255,214,10,.45)"); gl.addColorStop(1, "rgba(255,214,10,0)");
  g.fillStyle = gl; g.fillRect(-22 * S, -22 * S, 44 * S, 44 * S);
  g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.moveTo(-7 * S, -9 * S); g.lineTo(7 * S, -9 * S); g.lineTo(5 * S, 10 * S); g.lineTo(-5 * S, 10 * S); g.closePath(); g.fill(); // glass
  const tea = g.createLinearGradient(0, -5 * S, 0, 10 * S); tea.addColorStop(0, "#d8a66a"); tea.addColorStop(1, "#9b5e2a");
  g.fillStyle = tea; g.beginPath(); g.moveTo(-6.3 * S, -4 * S); g.lineTo(6.3 * S, -4 * S); g.lineTo(4.6 * S, 9 * S); g.lineTo(-4.6 * S, 9 * S); g.closePath(); g.fill();
  g.fillStyle = "#f3e2c4"; g.beginPath(); g.ellipse(0, -4.5 * S, 6.5 * S, 2 * S, 0, 0, 7); g.fill(); // froth
  g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5 * S; g.beginPath(); g.moveTo(-3 * S, -13 * S); g.quadraticCurveTo(-1 * S, -16 * S, -3 * S, -19 * S); g.moveTo(2 * S, -13 * S); g.quadraticCurveTo(4 * S, -16 * S, 2 * S, -19 * S); g.stroke(); // steam
  g.restore();
}

function bees(g, b, S, t) {
  g.save(); g.translate(b.x, b.y);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, b.r * 1.4); halo.addColorStop(0, "rgba(255,170,0,.28)"); halo.addColorStop(1, "rgba(255,170,0,0)");
  g.fillStyle = halo; g.beginPath(); g.arc(0, 0, b.r * 1.4, 0, 7); g.fill();
  for (let i = 0; i < 12; i++) {
    const a = t * (2.5 + (i % 3)) + i * 2.1, rr = b.r * (0.35 + ((i * 37) % 10) / 16);
    const bx = Math.cos(a) * rr, by = Math.sin(a * 1.3) * rr * 0.7;
    g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.ellipse(bx, by - 4.2 * S, 3.4 * S, 2 * S, Math.sin(t * 60 + i), 0, 7); g.fill();
    g.fillStyle = "#ffcf3f"; g.beginPath(); g.ellipse(bx, by, 5.5 * S, 3.6 * S, 0, 0, 7); g.fill();
    g.fillStyle = "#2b2100"; g.fillRect(bx - 2.6 * S, by - 3.4 * S, 1.6 * S, 6.8 * S); g.fillRect(bx + 0.6 * S, by - 3.4 * S, 1.6 * S, 6.8 * S);
  }
  g.restore();
}

/* ───────────────────────── CHAYA MAN ───────────────────────── */
export function chayaMan(g, api) {
  const { W, H, dpr, demo } = api;
  const S = Math.min(H / 620, W / 480); // narrow phones shrink the world so the next branch stays on screen
  const camF = W < H ? 0.22 : 0.32; // where the hero sits across the screen
  const [yA0, yA1] = W < H ? [0.2, 0.42] : [0.13, 0.33]; // branch heights (lower on tall portrait screens)
  const G = 1500 * S, PUMP = 240 * S, MAXV = 1050 * S, RANGE = 400 * S, LMAX = 250 * S, LMIN = 80 * S;
  const mistY = H * 0.88, failY = H * 0.97;
  const parts = makeParticles(), call = makeCallout();
  const clouds = Array.from({ length: 7 }, (_, i) => ({ x: i * (W / 5) + rnd(0, 80) * S, y: rnd(H * 0.08, H * 0.36), w: rnd(70, 130) * S }));
  const far = Array.from({ length: 30 }, (_, i) => Math.abs(Math.sin(i * 0.7) * 80 + Math.sin(i * 1.9) * 35));
  const near = Array.from({ length: 30 }, (_, i) => Math.abs(Math.sin(i * 1.1 + 2) * 55 + Math.sin(i * 2.7) * 22));
  const kurinji = Array.from({ length: 70 }, () => ({ x: rnd(0, 1), y: rnd(0, 1), r: rnd(1.5, 3.2) }));
  let p, rope, anchors, swarms, cups, camX, startX = 0, lastX, chaiN, t, started, dead, deadT, held, best = 0, shoot, lastMark = 0;

  const reset = () => {
    anchors = []; swarms = []; cups = []; best = 0; startX = 0; lastMark = 0;
    lastX = W * 0.36;
    anchors.push({ x: lastX, y: H * yA0 });
    while (lastX < W * 2.5) addAnchor();
    const a = anchors[0];
    rope = { a, L: 170 * S };
    p = { x: a.x - Math.sin(0.9) * rope.L, y: a.y + Math.cos(0.9) * rope.L, vx: 0, vy: 0 };
    camX = p.x - W * camF; startX = p.x; best = 0; chaiN = 0; t = 0; started = !!demo; dead = false; deadT = 0; held = true; shoot = null;
  };
  const dist = () => Math.max(0, Math.floor((best - startX) / (40 * S)));
  const points = () => dist() + chaiN * 10;
  const report = () => api.score(points(), `${dist()} m · ${chaiN} chai`);
  function addAnchor() {
    const d = Math.min(1, dist() / 600);
    const prev = lastX;
    lastX += rnd(210, 300) * S * (1 + d * 0.35);
    anchors.push({ x: lastX, y: rnd(H * yA0, H * yA1) });
    const mid = (prev + lastX) / 2;
    if (Math.random() < 0.18 + d * 0.32 && lastX > W) swarms.push({ x: mid + rnd(-30, 30) * S, by: rnd(H * 0.42, H * 0.72), y: 0, r: 26 * S, ph: rnd(0, 6) });
    if (Math.random() < 0.6) cups.push({ x: mid + rnd(-50, 50) * S, y: rnd(H * 0.3, H * 0.66), got: false });
  }
  const pickAnchor = () => {
    let bestA = null, score = Infinity;
    for (const a of anchors) {
      if (a.x < p.x - 40 * S || a.y > p.y - 30 * S) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d > RANGE) continue;
      const s = Math.abs(a.x - (p.x + 150 * S));
      if (s < score) { score = s; bestA = a; }
    }
    return bestA;
  };
  const attach = () => {
    if (dead || rope) return;
    const a = pickAnchor();
    shoot = { a: a || { x: p.x + 160 * S, y: p.y - 260 * S }, t: 0, miss: !a };
    api.sfx?.(a ? "rope" : "miss");
    if (!a) return;
    rope = { a, L: clamp(Math.hypot(a.x - p.x, a.y - p.y), LMIN, RANGE) };
    parts.burst(a.x - camX, a.y + 6 * S, "#ffd60a", 8, 2.5 * S, 0.01);
  };
  const letGo = () => {
    if (!rope || dead) return;
    rope = null; started = true;
    p.vx += 30 * S; p.vy -= 70 * S; // a little flick on release
    api.sfx?.("whoosh");
  };
  const die = (why) => {
    if (dead) return;
    dead = true; rope = null; deadT = 0;
    call.show(why, "#ff5d8f"); api.sfx?.("crash");
    parts.burst(p.x - camX, p.y, "#ffcf3f", 18, 4 * S);
    if (!demo) api.over(points());
  };
  reset();
  report();

  return {
    input(e) {
      const press = e.type === "tap" || (e.type === "key" && !e.repeat && (e.key === " " || e.key === "ArrowUp"));
      if (press) { held = true; attach(); }
      if (e.type === "release" && (e.key === undefined || e.key === " " || e.key === "ArrowUp")) { held = false; letGo(); }
    },
    step(dt) {
      t += dt;
      parts.step(dt); call.step(dt);
      if (shoot) { shoot.t += dt; if (shoot.t > 0.25) shoot = null; }
      if (dead) {
        deadT += dt; p.vy += G * dt; p.y += p.vy * dt; p.x += p.vx * dt * 0.3;
        if (demo && deadT > 1.2) reset();
        return;
      }
      if (rope) {
        const { a } = rope;
        p.vy += G * dt;
        const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
        const tx = -dy / d, ty = dx / d; // tangent
        const vt = p.vx * tx + p.vy * ty;
        if (started && vt !== 0) { const k = Math.sign(vt) * PUMP * dt; p.vx += tx * k; p.vy += ty * k; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (rope.L > LMAX) rope.L = Math.max(LMAX, rope.L - 500 * S * dt); // reel in long ropes
        const d2 = Math.hypot(p.x - a.x, p.y - a.y);
        if (d2 > rope.L) {
          const rx = (p.x - a.x) / d2, ry = (p.y - a.y) / d2;
          p.x = a.x + rx * rope.L; p.y = a.y + ry * rope.L;
          const vr = p.vx * rx + p.vy * ry;
          if (vr > 0) { p.vx -= vr * rx; p.vy -= vr * ry; }
        }
      } else {
        p.vy += G * dt;
        p.vx *= Math.exp(-0.15 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > MAXV) { p.vx *= MAXV / sp; p.vy *= MAXV / sp; }
      if (p.y < -H * 0.3) { p.y = -H * 0.3; p.vy = Math.max(0, p.vy); }
      // attract mode: grab the next branch while falling, let go on the forward upswing
      if (demo) {
        // rope angle: 0 = hanging straight down, + = ahead of the branch
        if (rope) { const ang = Math.atan2(p.x - rope.a.x, p.y - rope.a.y); if (ang > 0.5 && p.vx > 0 && p.vy < 0) letGo(); }
        else if (p.vy > 0) attach();
      }
      camX = lerp(camX, p.x - W * camF, Math.min(1, dt * 4));
      best = Math.max(best, p.x);
      while (lastX < camX + W * 1.8) addAnchor();
      anchors = anchors.filter((a) => a.x > camX - W * 0.5 || (rope && rope.a === a));
      swarms = swarms.filter((b) => b.x > camX - W * 0.3);
      cups = cups.filter((c) => c.x > camX - W * 0.3 && !c.got);
      for (const b of swarms) {
        b.y = b.by + Math.sin(t * 1.6 + b.ph) * 30 * S;
        if (!demo && Math.hypot(b.x - p.x, b.y - p.y) < b.r + 10 * S) { die("BEE ATTACK!"); return; }
      }
      for (const c of cups) if (Math.hypot(c.x - p.x, c.y - p.y) < 26 * S) {
        c.got = true; chaiN++; parts.burst(c.x - camX, c.y, "#ffd60a", 14, 3 * S, 0.01);
        api.sfx?.(chaiN % 10 === 0 ? "level" : "coin");
        if (chaiN % 10 === 0) call.show(`${chaiN} CHAI!`, "#ffd60a");
      }
      if (p.y > failY) { die("LOST IN THE MIST!"); return; }
      const m = dist();
      if (m >= lastMark + 100) { lastMark = m - (m % 100); call.show(`${lastMark} m!`, "#7cf5c8"); api.sfx?.("level"); }
      report();
    },
    draw() {
      // morning sky over the hills
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#3d8fd1"); sky.addColorStop(0.5, "#a9d8f0"); sky.addColorStop(0.8, "#ffe6c4"); sky.addColorStop(1, "#ffd9b0");
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      const sx = W * 0.8, sy = H * 0.22;
      const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 160 * S); sg.addColorStop(0, "rgba(255,250,220,.95)"); sg.addColorStop(0.2, "rgba(255,240,190,.6)"); sg.addColorStop(1, "rgba(255,240,190,0)");
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
      g.fillStyle = "#fffbe6"; g.beginPath(); g.arc(sx, sy, 26 * S, 0, 7); g.fill();
      // clouds drift slowly with a little parallax
      const span = W + 300 * S;
      for (const c of clouds) {
        const x = ((c.x - camX * 0.06 - t * 6 * S) % span + span) % span - 150 * S;
        cloud(g, x, c.y, c.w);
      }
      // mountain ridges (Anamudi range) with parallax
      const ridge = (pts, base, col, factor, stepW) => {
        const o = camX * factor, i0 = Math.floor(o / stepW), off = o - i0 * stepW;
        g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
        for (let i = 0; i < Math.ceil(W / stepW) + 3; i++) g.lineTo(i * stepW - off, base - pts[(((i + i0) % pts.length) + pts.length) % pts.length] * S);
        g.lineTo(W + stepW * 2, H); g.closePath(); g.fill();
      };
      ridge(far, H * 0.6, "#8fb3c6", 0.08, 70 * S);
      ridge(near, H * 0.7, "#6c9f86", 0.18, 80 * S);
      // Neelakurinji blooms on the near slopes
      const ko = (camX * 0.18) % W;
      for (const k of kurinji) { g.fillStyle = "rgba(146,110,214,.85)"; g.beginPath(); g.arc(((k.x * W - ko) % W + W) % W, H * (0.66 + k.y * 0.08), k.r * S, 0, 7); g.fill(); }
      // tea-garden hills with contour rows
      const hy = H * 0.8, period = 260 * S, off = (camX * 0.4) % period;
      g.fillStyle = "#3f8f4a"; g.beginPath(); g.moveTo(0, H);
      for (let x = -off - period; x < W + period; x += period) g.quadraticCurveTo(x + period / 2, hy - 55 * S, x + period, hy);
      g.lineTo(W, H); g.closePath(); g.fill();
      g.strokeStyle = "rgba(170,225,120,.35)"; g.lineWidth = 3 * S;
      for (let r = 1; r < 6; r++) { g.beginPath(); for (let x = -off - period; x < W + period; x += period) { g.moveTo(x, hy + r * 14 * S); g.quadraticCurveTo(x + period / 2, hy - 55 * S + r * 16 * S, x + period, hy + r * 14 * S); } g.stroke(); }

      g.save(); g.translate(-camX, 0);
      const target = !rope && !dead ? pickAnchor() : null;
      for (const a of anchors) if (a.x > camX - 120 * S && a.x < camX + W + 120 * S) tree(g, a, S, t, a === target || (rope && rope.a === a), H);
      for (const c of cups) if (!c.got) chai(g, c.x, c.y, S, t);
      for (const b of swarms) bees(g, b, S, t);
      // rope: glowing line from the hand to the hook (shoots out over a few frames)
      const handAng = rope ? Math.atan2(rope.a.x - p.x, p.y - rope.a.y) : null;
      if (rope || shoot) {
        const a = rope ? rope.a : shoot.a;
        const k = shoot ? Math.min(1, shoot.t / 0.08) : 1;
        const ex = lerp(p.x, a.x, k), ey = lerp(p.y - 10 * S, a.y + 6 * S, k);
        g.strokeStyle = shoot?.miss ? `rgba(255,255,255,${1 - shoot.t * 4})` : "rgba(255,214,10,.35)"; g.lineWidth = 6 * S;
        g.beginPath(); g.moveTo(p.x, p.y - 10 * S); g.lineTo(ex, ey); g.stroke();
        g.strokeStyle = shoot?.miss ? `rgba(255,255,255,${1 - shoot.t * 4})` : "#fff3b0"; g.lineWidth = 2 * S;
        g.beginPath(); g.moveTo(p.x, p.y - 10 * S); g.lineTo(ex, ey); g.stroke();
      }
      hero(g, p.x, p.y, S * 1.4, p.vx, p.vy, handAng, dead, t);
      g.restore();
      // misty valley
      const mg = g.createLinearGradient(0, mistY - 40 * S, 0, H);
      mg.addColorStop(0, "rgba(255,255,255,0)"); mg.addColorStop(0.5, "rgba(245,248,255,.85)"); mg.addColorStop(1, "rgba(255,255,255,.98)");
      g.fillStyle = mg; g.fillRect(0, mistY - 40 * S, W, H - mistY + 40 * S);
      for (let i = 0; i < 6; i++) {
        const x = ((i * W / 4 - camX * 0.6 - t * 14 * S) % (W + 300 * S) + W + 300 * S) % (W + 300 * S) - 150 * S;
        g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.ellipse(x, mistY + Math.sin(t + i) * 4 * S, 140 * S, 14 * S, 0, 0, 7); g.fill();
      }
      parts.draw(g, dpr);
      call.draw(g, W, H, dpr);
      if (!demo && !started) hint(g, W, H * 0.5, dpr, "Let go to fly · press and hold to fire the rope at a branch");
    },
  };
}
