/**
 * Smoke tests for the newer arcade games: each one runs headless (a do-nothing canvas) for a couple of minutes of game
 * time, in attract mode and played, with random taps, drags and keys. They must not throw and must report sane scores.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH_TIME, parannuAdikkada } from "./parannu.js";
import { kadalassThoni, pooramPanic } from "./games7.js";
import { meterChaya, pattamPor, segDist } from "./games8.js";

/** A 2D context that accepts every call and returns harmless values. */
function fakeContext() {
  const gradient = { addColorStop() {} };
  const special = { createLinearGradient: () => gradient, createRadialGradient: () => gradient, measureText: (s) => ({ width: String(s).length * 7 }) };
  return new Proxy({}, {
    get: (store, k) => (k in special ? special[k] : k in store ? store[k] : () => {}),
    set: (store, k, v) => { store[k] = v; return true; },
  });
}

/** Deterministic Math.random for the duration of a run, so failures reproduce. */
function withSeed(seed, fn) {
  const real = Math.random;
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = real; }
}

const KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "a", "d", "w", "s", "j", "l", "v", "b", "Shift"];

function run(make, { W = 750, H = 1400, dpr = 2, demo = false, seconds = 120, seed = 1 } = {}) {
  return withSeed(seed, () => {
    const out = { scores: [], over: null, overCalls: 0, sfx: new Set() };
    const inst = make(fakeContext(), {
      W, H, dpr, demo,
      score: (s, x) => out.scores.push([s, x]),
      over: (s, result) => { out.overCalls++; out.over = { s, result }; },
      sfx: (n) => out.sfx.add(n),
    });
    const held = [];
    let endAt = Infinity; // keep going 2 s after the game ends, to catch a second over()
    for (let f = 0; f < seconds * 60 && f < endAt; f++) {
      if (f % 7 === 0) { // random players: fingers, a mouse and keys
        const r = Math.random(), id = 1 + Math.floor(Math.random() * 3), x = Math.random() * W, y = Math.random() * H;
        if (r < 0.25) { inst.input({ type: "tap", x, y, id, pointer: "touch" }); held.push(id); }
        else if (r < 0.5) inst.input({ type: "move", x, y, id, pointer: Math.random() < 0.5 ? "mouse" : "touch" });
        else if (r < 0.62 && held.length) inst.input({ type: "release", x, y, id: held.shift(), pointer: "touch" });
        else if (r < 0.85) inst.input({ type: "key", key: KEYS[Math.floor(Math.random() * KEYS.length)], repeat: false });
        else inst.input({ type: "release", key: KEYS[Math.floor(Math.random() * KEYS.length)] });
      }
      inst.step(1 / 60);
      if (f % 3 === 0) inst.draw();
      if (out.overCalls && endAt === Infinity) endAt = f + 120;
    }
    return out;
  });
}

const SOLO = { pooramPanic, kadalassThoni, pattamPor, meterChaya, parannuAdikkada }; // parannuAdikkada alone = practice vs CPU jets
const sizes = [{ W: 750, H: 1400, dpr: 2 }, { W: 1440, H: 800, dpr: 1 }, { W: 420, H: 230, dpr: 1.6 }]; // phone, desktop, menu cover

for (const [name, make] of Object.entries(SOLO)) {
  test(`${name}: runs at phone, desktop and cover sizes without errors`, () => {
    for (const size of sizes) {
      for (const demo of [true, false]) {
        const out = run(make, { ...size, demo, seconds: 90, seed: size.W + (demo ? 1 : 0) });
        for (const [s] of out.scores) assert.ok(Number.isFinite(s) && s >= 0, `${name} reported score ${s}`);
        if (demo) assert.equal(out.overCalls, 0, `${name} attract mode must never end the game`);
        assert.ok(out.overCalls <= 1, `${name} called over() ${out.overCalls} times`);
        if (out.over) assert.ok(Number.isFinite(out.over.s));
      }
    }
  });
}

test("solo games eventually end when nobody plays well", () => {
  for (const [name, make] of Object.entries(SOLO)) {
    const out = run(make, { seconds: 600, seed: 7 });
    assert.equal(out.overCalls, 1, `${name} should end within 10 minutes of random input`);
  }
});

test("segDist measures distance to a string segment", () => {
  assert.equal(segDist(0, 5, -10, 0, 10, 0), 5);
  assert.equal(segDist(13, 4, 0, 0, 10, 0), 5); // past the end: distance to the end point
  assert.equal(segDist(3, 4, 0, 0, 0, 0), 5); // zero-length segment
});

test("parannuAdikkada practice ends with a scoreboard", () => {
  const out = run(parannuAdikkada, { seconds: 200, seed: 3 });
  assert.equal(out.overCalls, 1);
  const { s, result } = out.over;
  assert.equal(typeof result.won, "boolean");
  assert.equal(result.board.length, 4);
  assert.equal(result.board.filter((r) => r.me).length, 1);
  assert.equal(result.board.find((r) => r.me).kills, s);
  assert.ok(result.board.every((r, i, all) => i === 0 || all[i - 1].kills >= r.kills), "sorted by kills");
  assert.match(result.sub, /^You: \d+ kills? · \d(st|nd|rd|th) of 4$/);
});

/** Phones in one room: messages go through JSON (like the real data channel), via the host, a few frames late. */
function roomBus(seats, latency = 4) {
  const queue = [];
  const handlers = new Map(seats.map((id) => [id, new Set()]));
  let frame = 0;
  const netFor = (me, match) => ({
    me, host: me === 0, match,
    send: (msg) => { for (const id of handlers.keys()) if (id !== me) queue.push({ to: id, from: me, m: JSON.parse(JSON.stringify(msg)), at: frame + latency * (me && id ? 2 : 1) }); },
    on: (f) => { handlers.get(me).add(f); return () => handlers.get(me).delete(f); },
  });
  const tick = () => {
    frame++;
    for (let i = 0; i < queue.length;) {
      if (queue[i].at > frame) { i++; continue; }
      const { to, from, m } = queue.splice(i, 1)[0];
      handlers.get(to)?.forEach((f) => f(m, from));
    }
  };
  const leave = (id) => { handlers.delete(id); for (const set of handlers.values()) set.forEach((f) => f({ t: "left", id }, id)); };
  return { netFor, tick, leave };
}

function playRoom({ seats, seed, sizes, leaveAt = null }) {
  return withSeed(seed, () => {
    const bus = roomBus(seats);
    const match = { id: 77, seed: 1234, players: seats };
    const ended = new Map(seats.map((id) => [id, []]));
    let clock = 0; // simulated real time
    const phones = new Map(seats.map((id, i) => [id, parannuAdikkada(fakeContext(), {
      ...sizes[i % sizes.length], demo: false, net: bus.netFor(id, match), now: () => clock + id * 0.05, score() {}, sfx() {}, over: (s, result) => ended.get(id).push({ s, result }),
    })]));
    const held = new Map();
    for (let f = 0; f < 60 * (MATCH_TIME + 20); f++) {
      clock = f / 60;
      if (leaveAt !== null && f === leaveAt * 60) { const id = seats[seats.length - 1]; phones.get(id).destroy(); phones.delete(id); bus.leave(id); }
      for (const [id, p] of phones) { // everyone steers and fires at random
        if (f % 9 === 0) p.input({ type: "key", key: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"][Math.floor(Math.random() * 4)] });
        if (f % 13 === 0) p.input({ type: "release", key: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"][Math.floor(Math.random() * 4)] });
        if (f % 11 === 0) { const on = !held.get(id); held.set(id, on); p.input(on ? { type: "key", key: " " } : { type: "release", key: " " }); }
        p.step(1 / 60);
        if (f % 5 === 0) p.draw();
      }
      bus.tick();
      if ([...phones.keys()].every((id) => ended.get(id).length)) break;
    }
    return { ended, phones };
  });
}

test("parannuAdikkada: phones in a room agree on the final scores", () => {
  const sizes = [{ W: 750, H: 1400, dpr: 2 }, { W: 1440, H: 800, dpr: 1 }, { W: 820, H: 1180, dpr: 2 }];
  for (const seed of [11, 12]) {
    const { ended } = playRoom({ seats: [0, 1, 2], seed, sizes });
    const results = [...ended.values()];
    for (const r of results) assert.equal(r.length, 1, "every phone sees the match end once");
    const boards = results.map(([r]) => r.result.board.map((b) => [b.color, b.kills, b.deaths]));
    for (const b of boards) assert.deepEqual(b, boards[0], "same scoreboard on every phone");
    assert.ok(results.filter(([r]) => r.result.won).length <= 1, "at most one winner");
    for (const [r] of results) assert.equal(r.result.board.length, 3);
  }
});

test("parannuAdikkada: a player leaving mid-match drops off the board; the host ends it when alone", () => {
  const { ended } = playRoom({ seats: [0, 3], seed: 5, sizes: [{ W: 750, H: 1400, dpr: 2 }], leaveAt: 20 });
  const [host] = ended.get(0);
  assert.ok(host, "the host's match ends when everyone else has left");
  assert.equal(host.result.board.length, 1);
});

test("parannuAdikkada ignores junk from other phones", () => {
  withSeed(5, () => {
    const bus = roomBus([0, 1], 1);
    const match = { id: 9, seed: 1, players: [0, 1] };
    const ended = [];
    let clock = 0;
    const host = parannuAdikkada(fakeContext(), { W: 750, H: 1400, dpr: 2, net: bus.netFor(0, match), now: () => clock, score() {}, sfx() {}, over: (s) => ended.push(s) });
    const guest = bus.netFor(1, match);
    const junk = [
      { t: "s", x: "1e999", y: {}, a: null, m: 9 }, { t: "s", x: Infinity, y: 3, a: 0, m: 9 }, { t: "f", x: 1, y: 1, a: 0, n: "x", m: 9 },
      { t: "hit", by: 99, hp: -5, b: 1, m: 8 }, { t: "grab", p: 12345, m: 9 }, { t: "got", p: 1, who: 1, m: 9 }, { t: "end", board: [[0, 99, 0]], m: 9 },
      { t: "pk", p: 1, x: "a", m: 9 }, { t: "left", id: 42 }, { m: 9 }, { t: "hit", by: 0, hp: "3", m: 9 },
    ];
    for (let f = 0; f < 60 * 20; f++) {
      clock = f / 60;
      if (f % 9 === 0) guest.send(junk[(f / 9) % junk.length]);
      host.step(1 / 60); host.draw(); bus.tick();
    }
    assert.equal(ended.length, 0, "junk must not end the match");
    host.destroy();
  });
});

test("parannuAdikkada keeps its match through a resize", () => {
  withSeed(2, () => {
    const out = [];
    const p = parannuAdikkada(fakeContext(), { W: 750, H: 1400, dpr: 2, score() {}, sfx() {}, over: (s, r) => out.push(r) });
    for (let f = 0; f < 60 * 30; f++) { if (f === 600) p.resize(1400, 750); p.step(1 / 60); if (f % 4 === 0) p.draw(); }
    for (let f = 0; f < 60 * 100 && !out.length; f++) p.step(1 / 60);
    assert.equal(out.length, 1, "the practice match still ends on time after a resize");
  });
});

test("parannuAdikkada: in a match the clock follows real time, even at a low frame rate", () => {
  withSeed(4, () => {
    let clock = 0;
    const ended = [];
    const match = { id: 1, seed: 1, players: [0] };
    const solo = parannuAdikkada(fakeContext(), { W: 750, H: 1400, dpr: 2, net: { me: 0, host: true, match, send() {}, on: () => () => {} }, now: () => clock, score() {}, sfx() {}, over: (s) => ended.push(s) });
    for (let f = 0; f < 15 * (MATCH_TIME + 4) && !ended.length; f++) { clock = f / 15; solo.step(1 / 30); } // 15 fps, each frame clamped to 1/30 s
    assert.equal(ended.length, 1, "the match ends after 2 real minutes, not 4");
  });
});
