/**
 * Tiny 2D table physics for the live café: pool balls and carrom coins that roll, slow down, bounce off the
 * cushions and each other, and drop into pockets. Pure JS (no three.js), stepped from useFrame.
 *
 * makeTableSim(rack, opts) → { bodies, step(dt), moving(), shoot(), reset(), left() }
 *   rack:  [{ x, z, r, cue? }]       starting positions (table-local metres); the `cue` body is the one that's struck
 *   opts:  { hw, hd, pockets: [[x, z]], pocketR, friction, roll, cushion, speed: [min, max], onCueSink(cue, rnd) }
 */
export function makeTableSim(rack, opts) {
  const { hw, hd, pockets, pocketR, friction = 1.1, roll = 0.08, cushion = 0.75, speed = [1.4, 2.2] } = opts;
  let seed = opts.seed || 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const bodies = rack.map((b) => ({ ...b, x0: b.x, z0: b.z, vx: 0, vz: 0, on: true }));
  const cue = bodies.find((b) => b.cue);

  const reset = () => bodies.forEach((b) => { b.x = b.x0; b.z = b.z0; b.vx = 0; b.vz = 0; b.on = true; });
  const moving = () => bodies.some((b) => b.on && (b.vx || b.vz));
  const left = () => bodies.filter((b) => b.on && !b.cue).length;

  /** brk: a hard break straight into the middle of the pack, so every ball (or coin) scatters. */
  function shoot(brk = false) {
    if (!cue) return;
    if (opts.beforeShot) opts.beforeShot(cue, rnd);
    const targets = bodies.filter((b) => b.on && !b.cue);
    if (!targets.length) return;
    const t = brk
      ? { x: targets.reduce((n, b) => n + b.x, 0) / targets.length, z: targets.reduce((n, b) => n + b.z, 0) / targets.length }
      : targets[Math.floor(rnd() * targets.length)];
    const a = Math.atan2(t.z - cue.z, t.x - cue.x) + (rnd() - 0.5) * (brk ? 0.02 : 0.06); // not every shot is perfect
    const v = brk ? speed[1] * (opts.breakBoost || 1.6) : speed[0] + rnd() * (speed[1] - speed[0]);
    cue.vx = Math.cos(a) * v;
    cue.vz = Math.sin(a) * v;
    cue.on = true;
    // A break shakes the whole pack: every ball gets a small push away from the hit, so none sit still.
    if (brk) for (const b of targets) {
      const d = Math.atan2(b.z - cue.z, b.x - cue.x) + (rnd() - 0.5) * 1.2;
      const k = (0.15 + rnd() * 0.25) * speed[0];
      b.vx += Math.cos(d) * k; b.vz += Math.sin(d) * k;
    }
  }

  function sub(dt) {
    for (const b of bodies) {
      if (!b.on || (!b.vx && !b.vz)) continue;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      // rolling friction: proportional drag plus a small constant slow-down, then stop
      const sp = Math.hypot(b.vx, b.vz);
      const ns = Math.max(0, sp * Math.exp(-friction * dt) - roll * dt);
      if (ns < 0.01) { b.vx = 0; b.vz = 0; } else { b.vx *= ns / sp; b.vz *= ns / sp; }
      // pockets
      for (const [px, pz] of pockets) {
        if ((b.x - px) ** 2 + (b.z - pz) ** 2 < pocketR * pocketR) {
          b.vx = 0; b.vz = 0;
          if (b.cue) { b.x = b.x0; b.z = b.z0; if (opts.onCueSink) opts.onCueSink(b, rnd); } // cue ball comes back
          else b.on = false;
          break;
        }
      }
      if (!b.on) continue;
      // cushions
      if (b.x < -hw + b.r) { b.x = -hw + b.r; b.vx = Math.abs(b.vx) * cushion; }
      if (b.x > hw - b.r) { b.x = hw - b.r; b.vx = -Math.abs(b.vx) * cushion; }
      if (b.z < -hd + b.r) { b.z = -hd + b.r; b.vz = Math.abs(b.vz) * cushion; }
      if (b.z > hd - b.r) { b.z = hd - b.r; b.vz = -Math.abs(b.vz) * cushion; }
    }
    // collisions (≤ 20 bodies, so pairwise is fine); the lighter body takes more of the hit
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.on) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (!c.on) continue;
        const dx = c.x - a.x, dz = c.z - a.z;
        const min = a.r + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
        const ma = a.r * a.r, mc = c.r * c.r; // mass ∝ area for discs of equal thickness
        const push = (min - d) / 2;
        a.x -= nx * push; a.z -= nz * push; c.x += nx * push; c.z += nz * push;
        const rel = (a.vx - c.vx) * nx + (a.vz - c.vz) * nz;
        if (rel <= 0) continue;
        const imp = (2 * rel * 0.95) / (ma + mc);
        a.vx -= imp * mc * nx; a.vz -= imp * mc * nz;
        c.vx += imp * ma * nx; c.vz += imp * ma * nz;
      }
    }
  }

  function step(dt) {
    const t = Math.min(dt, 0.1); // a hidden tab or a slow frame never teleports balls through each other
    const n = Math.max(1, Math.ceil(t / 0.004));
    for (let k = 0; k < n; k++) sub(t / n);
  }

  return { bodies, step, moving, shoot, reset, left, rnd };
}

/**
 * Turn-taking around a sim: wait `aim` seconds after everything stops, shoot; re-rack after a pause once
 * fewer than `rerackBelow` object balls are left. Call tick(dt, playing) every frame.
 */
export function makeTurns(sim, { aim = 1.8, rerackBelow = 3, rerackPause = 2.5 } = {}) {
  let wait = aim;
  let brk = true; // a fresh rack always starts with a break
  return {
    tick(dt, playing) {
      if (!playing) return;
      sim.step(dt);
      if (sim.moving()) { wait = aim; return; }
      wait -= dt;
      if (wait > 0) return;
      if (sim.left() < rerackBelow) { sim.reset(); brk = true; wait = rerackPause; return; }
      sim.shoot(brk);
      brk = false;
      wait = aim;
    },
  };
}
