/**
 * The penalty shoot-out on the café's TVs: five kicks against a keeper who guesses.  Rules and state only; the picture
 * is drawn in ../scene/screens.js.  Metres in the goal: x −3.66 … 3.66, y 0 … 2.44.
 */
export const GOAL = { w: 3.66, h: 2.44, spot: 8.5 }, KICKS = 5;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt)), smooth = (t) => t * t * (3 - 2 * t);

export function makePenalty(rnd = Math.random) {
  const me = {
    phase: "aim", kick: 0, goals: 0, marks: [], note: "", power: 0, holding: false, cheer: 0,
    aim: { x: 0, y: 1.1 }, ball: { x: 0, y: 0.11, z: 0, spin: 0 }, keeper: { x: 0, y: 0, lean: 0, stretch: 0 }, net: { x: 0, y: 0, k: 0 },
  };
  let t = 0, T = 0.6, down = 0, wx = 0, wy = 0, held = 0, shot = null, dive = null;
  function next() { me.phase = "aim"; me.power = 0; me.note = ""; me.holding = false; t = 0; me.ball = { x: 0, y: 0.11, z: 0, spin: 0 }; me.net.k = 0; }
  function kick() {
    const p = me.power, wild = Math.max(0, p - 0.88) * 9, tame = Math.max(0, 0.34 - p);
    // hit too hard it flies high and wide, too softly it arrives late
    shot = { x: me.aim.x * (1 + wild * 0.28) + (rnd() - 0.5) * 0.24, y: Math.max(0.11, me.aim.y + wild * 1.5 + (rnd() - 0.5) * 0.2 - tame * 1.2), arc: 0.25 + 0.5 * (1 - p) };
    T = 0.98 - 0.52 * Math.min(1, p / 0.88);
    const guess = rnd(), side = Math.abs(shot.x) < 1 ? 0 : Math.sign(shot.x), go = guess < 0.5 ? side : [-1, 0, 1][Math.floor(rnd() * 3)]; // he guesses right about two times in three
    dive = { side: go, y: go === side ? clamp(shot.y + (rnd() - 0.5) * 0.7, 0.3, 2.3) : 0.5 + rnd() * 1.4, far: 2.1 + rnd() * 1.1, wait: 0.08 + rnd() * 0.14 };
    me.phase = "fly"; t = 0; me.note = "";
  }
  /** Where the keeper is `s` seconds after the kick. */
  function save(s) {
    const k = smooth(clamp((s - dive.wait) / 0.52, 0, 1)), g = me.keeper;
    if (!dive.side) { g.x = 0; g.y = Math.max(0, dive.y - 1.75) * k; g.lean = 0; g.stretch = k; return; }
    const low = clamp((1.5 - dive.y) / 1.5, 0, 1);
    g.x = dive.side * dive.far * 0.52 * k; g.lean = dive.side * k * (0.95 + 0.5 * low); g.stretch = k; g.y = Math.max(0, Math.sin(Math.min(1, k) * Math.PI * 0.62) * (0.55 - 0.45 * low));
  }
  /** His hands, body and feet as circles [x, y, r]: what stops a ball. */
  function reach() {
    const g = me.keeper, s = Math.sin(g.lean), c = Math.cos(g.lean), at = (x, y) => [g.x + x * c + (y - 0.3) * s, g.y + 0.3 + (y - 0.3) * c - x * s], up = 1.45 + 0.75 * g.stretch;
    return [[...at(-0.3 + 0.15 * g.stretch, up), 0.27], [...at(0.3 - 0.15 * g.stretch, up), 0.27], [...at(0, 1.72), 0.25], [...at(0, 1.25), 0.32], [...at(0, 0.8), 0.3], [...at(0, 0.3), 0.27]];
  }
  Object.assign(me, {
    reach,
    start() { me.kick = 0; me.goals = 0; me.marks = []; me.note = ""; me.aim = { x: 0, y: 1.1 }; me.cheer = 0; next(); },
    /** @param x −1 … 1, @param y −1 … 1: buttons that are being held */
    steer(x, y = 0) { if (x !== wx || y !== wy) held = 0; wx = x; wy = y; },
    /** Move the mark by metres in the goal (finger or mouse). */
    move(dx, dy) { if (me.phase === "aim") { me.aim.x = clamp(me.aim.x + dx, -3.9, 3.9); me.aim.y = clamp(me.aim.y + dy, 0.2, 2.6); } },
    press(yes) {
      if (yes) { if (me.phase === "aim") { me.holding = true; down = 0; } return; }
      if (!me.holding) return;
      me.holding = false;
      if (down < 0.13) { me.power = 0; me.note = "Hold the button, then let go"; return; }
      kick();
    },
    /** @returns whether something is moving (on a TV something always is) */
    tick(dt) {
      t += dt; me.cheer = ease(me.cheer, me.phase === "after" && me.marks.at(-1) ? 1 : 0, 3, dt);
      if (me.phase === "aim") {
        held += dt; const v = 1.1 + Math.min(1, held / 0.7) * 2.6; me.move(wx * v * dt, wy * v * 0.7 * dt);
        if (me.holding) { down += dt; me.power = Math.min(1, down / 1.15); }
        const g = me.keeper; g.x = ease(g.x, Math.sin(t * 1.7) * 0.32, 5, dt); g.y = ease(g.y, 0, 8, dt); g.lean = ease(g.lean, Math.sin(t * 3.4) * 0.05, 7, dt); g.stretch = ease(g.stretch, 0, 7, dt);
      } else if (me.phase === "fly") {
        const k = Math.min(1, t / T), b = me.ball; save(t);
        b.x = shot.x * k; b.z = GOAL.spot * k; b.y = 0.11 + (shot.y - 0.11) * k + Math.sin(k * Math.PI) * shot.arc; b.spin += dt * 16;
        if (k < 1) return true;
        const { x, y } = shot, caught = reach().some(([hx, hy, r]) => Math.hypot(hx - x, hy - y) < r + 0.11), out = Math.abs(x) > GOAL.w || y > GOAL.h, post = !out && (Math.abs(x) > GOAL.w - 0.13 || y > GOAL.h - 0.13), goal = !caught && !out && !post;
        me.goals += goal ? 1 : 0; me.marks.push(goal); me.note = goal ? ["Goal!", "What a shot!", "Top corner!"][x ** 2 > 8 && y > 1.7 ? 2 : Math.abs(x) > 2.6 ? 1 : 0] : caught ? "Saved!" : post ? "Off the post!" : y > GOAL.h ? "Over the bar!" : "Just wide!";
        if (goal) me.net = { x, y, k: 1 };
        shot.off = goal ? [x * 0.03, -1.5, 1.6] : caught ? [x * 0.8, 0.9, -3.4] : post ? [-Math.sign(x) * 1.4, 0.6, -4] : [x * 0.4, 0.6, 7]; me.phase = "after"; t = 0;
      } else if (me.phase === "after") {
        const b = me.ball, o = shot.off, s = Math.min(1, t * 1.6); b.x += o[0] * dt * (1 - s * 0.6); b.z = Math.min(GOAL.spot + 1.5, b.z + o[2] * dt * (1 - s * 0.7)); o[1] -= 9 * dt; b.y += o[1] * dt; if (b.y < 0.11) { b.y = 0.11; o[1] = Math.abs(o[1]) * 0.5; } b.spin += dt * 9 * (1 - s); save(T + t); if (t > 0.45) me.keeper.y = ease(me.keeper.y, 0, 9, dt); me.net.k = Math.exp(-t * 2.2) * (0.75 + 0.25 * Math.cos(t * 17));
        if (t > 1.7) { me.kick += 1; if (me.kick >= KICKS) me.phase = "end"; else next(); }
      }
      return true;
    },
  });
  return me;
}
