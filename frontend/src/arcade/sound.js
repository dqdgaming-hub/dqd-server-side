/**
 * Arcade sound: a tiny Web Audio synth. Short effects (jump, coin, crash…) and a looping chiptune per game,
 * all generated in code, so there are no audio files and no extra dependencies.
 *
 * Only GameStage uses this. Covers on the arcade grid never play sound (their api has no sfx).
 * Browsers only allow audio after a tap or key press, so the context starts from unlock(), called on one.
 * The on/off choice is remembered in localStorage.
 */

const KEY = "dqd-arcade-sound";
let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();

export const soundOn = () => on;

export function setSoundOn(v) {
  on = v;
  try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* private mode */ }
  if (master) master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.03);
  if (v) unlock();
}

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    master = ctx.createGain();
    master.gain.value = on ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.3; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.6; sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

/** Start (or wake) audio. Call from a tap/key handler or right after one. */
export function unlock() {
  const c = ensure();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

export function pause() { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); }

/* ───────── voices ───────── */
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function tone(t, { f, f2, dur = 0.12, type = "square", vol = 0.3, bus = sfxBus, attack = 0.005, cutoff }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = o;
  if (cutoff) { const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = cutoff; o.connect(fl); out = fl; }
  out.connect(g); g.connect(bus);
  o.start(t); o.stop(t + dur + 0.03);
}

function noise(t, { dur = 0.1, vol = 0.3, type = "highpass", freq = 6000, f2, q = 1, bus = sfxBus }) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(freq, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(bus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
}

const arp = (t, notes, step, opts) => notes.forEach((m, i) => tone(t + i * step, { f: hz(m), dur: step * 1.6, ...opts }));

/* ───────── effects ───────── */
const SFX = {
  tap: (t) => tone(t, { f: 660, f2: 880, dur: 0.05, vol: 0.12 }),
  move: (t) => tone(t, { f: 420, f2: 560, dur: 0.06, type: "triangle", vol: 0.22 }),
  step: (t) => tone(t, { f: 300 + Math.random() * 60, f2: 200, dur: 0.06, type: "triangle", vol: 0.25 }),
  jump: (t) => tone(t, { f: 320, f2: 760, dur: 0.14, vol: 0.16, cutoff: 3000 }),
  jump2: (t) => tone(t, { f: 520, f2: 1240, dur: 0.16, vol: 0.16, cutoff: 3500 }),
  coin: (t) => { tone(t, { f: 988, dur: 0.06, vol: 0.14 }); tone(t + 0.06, { f: 1319, dur: 0.16, vol: 0.14 }); },
  hit: (t) => { noise(t, { dur: 0.08, vol: 0.35, type: "bandpass", freq: 1800 }); tone(t, { f: 260, f2: 110, dur: 0.09, type: "triangle", vol: 0.3 }); },
  swing: (t) => noise(t, { dur: 0.14, vol: 0.3, type: "bandpass", freq: 700, f2: 3200, q: 2 }),
  whoosh: (t) => noise(t, { dur: 0.28, vol: 0.22, type: "bandpass", freq: 500, f2: 2400, q: 1.5 }),
  rope: (t) => { tone(t, { f: 1100, f2: 320, dur: 0.12, type: "sawtooth", vol: 0.08, cutoff: 2200 }); noise(t, { dur: 0.06, vol: 0.12, freq: 4000 }); },
  splash: (t) => noise(t, { dur: 0.4, vol: 0.35, type: "lowpass", freq: 2600, f2: 300 }),
  shot: (t) => { noise(t, { dur: 0.14, vol: 0.4, freq: 1400 }); tone(t, { f: 180, f2: 55, dur: 0.12, type: "sine", vol: 0.45 }); },
  drum: (t) => { tone(t, { f: 170, f2: 60, dur: 0.2, type: "sine", vol: 0.6 }); noise(t, { dur: 0.05, vol: 0.2, type: "bandpass", freq: 1400 }); },
  perfect: (t) => { SFX.drum(t); tone(t + 0.02, { f: 1568, dur: 0.12, type: "triangle", vol: 0.16 }); },
  four: (t) => arp(t, [72, 76, 79], 0.06, { type: "triangle", vol: 0.2 }),
  six: (t) => { arp(t, [72, 76, 79, 84], 0.07, { type: "square", vol: 0.14, cutoff: 4000 }); noise(t + 0.28, { dur: 0.6, vol: 0.12, type: "bandpass", freq: 1200 }); },
  level: (t) => arp(t, [72, 76, 79], 0.07, { type: "triangle", vol: 0.18 }),
  fanfare: (t) => { arp(t, [67, 72, 76, 79], 0.08, { type: "square", vol: 0.13, cutoff: 3500 }); tone(t + 0.32, { f: hz(84), dur: 0.5, type: "triangle", vol: 0.18 }); },
  miss: (t) => tone(t, { f: 320, f2: 200, dur: 0.16, type: "triangle", vol: 0.18 }),
  hurt: (t) => { tone(t, { f: 440, f2: 220, dur: 0.18, vol: 0.14, cutoff: 2000 }); tone(t + 0.12, { f: 330, f2: 160, dur: 0.2, vol: 0.14, cutoff: 2000 }); },
  crash: (t) => { noise(t, { dur: 0.55, vol: 0.5, type: "lowpass", freq: 3200, f2: 180 }); tone(t, { f: 220, f2: 40, dur: 0.45, type: "sawtooth", vol: 0.2, cutoff: 1200 }); },
  over: (t) => arp(t, [67, 64, 60, 55], 0.13, { type: "square", vol: 0.12, cutoff: 1800 }),
  boom: (t) => { tone(t, { f: 120, f2: 40, dur: 0.3, type: "sine", vol: 0.4 }); noise(t, { dur: 0.35, vol: 0.22, type: "lowpass", freq: 1800, f2: 200 }); },
  graze: (t) => tone(t, { f: 1760 + Math.random() * 200, dur: 0.035, type: "triangle", vol: 0.07 }),
  record: (t) => { arp(t, [72, 76, 79, 84, 88], 0.08, { type: "square", vol: 0.12, cutoff: 4000 }); tone(t + 0.4, { f: hz(91), dur: 0.7, type: "triangle", vol: 0.16 }); },
};

const lastAt = {};
/** Play a named effect. Unknown names and calls before audio is allowed are ignored. */
export function sfx(name) {
  if (!on || !ctx || ctx.state !== "running" || !SFX[name]) return;
  const now = ctx.currentTime;
  if (now - (lastAt[name] || 0) < 0.035) return; // the same sound fired twice in one frame
  lastAt[name] = now;
  SFX[name](now + 0.005);
}

/* ───────── music: a short generated loop per game ───────── */
// Scales named after the Carnatic ragas they match, for a Kerala flavour.
const MOHANAM = [0, 2, 4, 7, 9];
const HINDOLAM = [0, 3, 5, 8, 10];
const MINOR_PENT = [0, 3, 5, 7, 10];
const MAYAMALAVAGOWLA = [0, 1, 4, 5, 7, 8, 11];
const KALYANI = [0, 2, 4, 6, 7, 9, 11];

// drums: k kick · s snare · h hat · t chenda tom · c clap · . rest (16 steps a bar). bass: x plays the chord root.
const THEMES = {
  // no drums here: the game plays its own chenda beat to paddle on, and a second beat would throw players off
  vallam:   { bpm: 100, root: 50, scale: MOHANAM,         prog: [0, 0, 3, 4],  drums: "................", bass: "x.......x.......", lead: "triangle", bassType: "triangle", density: 0.3 },
  chayaman: { bpm: 100, root: 55, scale: KALYANI,         prog: [0, 4, 5, 3],  drums: "k...h.h.k.h.h...", bass: "x.......x...x...", lead: "triangle", bassType: "sine",     density: 0.45 },
  coconut:  { bpm: 140, root: 53, scale: MOHANAM,         prog: [0, 3, 0, 4],  drums: "k.h.s.h.k.k.s.h.", bass: "x.x...x.x.x...x.", lead: "square",   bassType: "triangle", density: 0.5 },
  rooftop:  { bpm: 150, root: 45, scale: MINOR_PENT,      prog: [0, 0, 3, 2],  drums: "k.h.s.hkk.h.s.hh", bass: "x.xx.x.xx.xx.x.x", lead: "square",   bassType: "sawtooth", density: 0.55 },
  nethaul:  { bpm: 92,  root: 52, scale: HINDOLAM,        prog: [0, 2, 3, 1],  drums: "k.....h.k...h..h", bass: "x.......x.......", lead: "triangle", bassType: "sine",     density: 0.4 },
  kakka:    { bpm: 124, root: 48, scale: MAYAMALAVAGOWLA, prog: [0, 1, 0, 4],  drums: "k.hsk.h.k.hsk.hs", bass: "x..x..x.x..x..x.", lead: "square",   bassType: "triangle", density: 0.45 },
  drift:    { bpm: 156, root: 45, scale: MINOR_PENT,      prog: [0, 3, 2, 4],  drums: "k.h.s.h.k.h.s.hk", bass: "xxxxxxxxxxxxxxxx", lead: "sawtooth", bassType: "sawtooth", density: 0.5 },
  pooram:    { bpm: 132, root: 50, scale: MAYAMALAVAGOWLA, prog: [0, 4, 3, 4], drums: "t.t.k.t.t.t.k.tt", bass: "x..x..x.x..x..x.", lead: "square",   bassType: "triangle", density: 0.5 },
  pattam:    { bpm: 108, root: 53, scale: MOHANAM,         prog: [0, 3, 4, 0], drums: "k...h...k.h.h...", bass: "x.......x...x...", lead: "triangle", bassType: "sine",     density: 0.4 },
  thoni:     { bpm: 96,  root: 48, scale: HINDOLAM,        prog: [0, 2, 3, 2], drums: "k.....h.k.....h.", bass: "x.......x.......", lead: "triangle", bassType: "sine",     density: 0.35 },
  parannu:   { bpm: 138, root: 45, scale: MINOR_PENT,      prog: [0, 3, 4, 2], drums: "k.h.s.hkk.h.s.hs", bass: "x.xx.x.xx.xx.x.x", lead: "square",   bassType: "sawtooth", density: 0.5 },
  chaya:     { bpm: 118, root: 55, scale: KALYANI,         prog: [0, 3, 4, 3], drums: "k.c.k.c.k.c.k.cc", bass: "x...x...x...x.x.", lead: "triangle", bassType: "triangle", density: 0.45 },
  cricket:  { bpm: 116, root: 52, scale: MOHANAM,         prog: [0, 3, 4, 0],  drums: "k...c...k.k.c...", bass: "x...x.x.x...x.x.", lead: "square",   bassType: "triangle", density: 0.45 },
};
const FALLBACK_THEME = THEMES.coconut;

function seeded(str) {
  let a = [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761), 1779033703) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Four one-bar melodies (scale steps above the chord root), the same every time for a given game. */
function compose(theme, key) {
  const rnd = seeded(key);
  const moves = [-2, -1, -1, 0, 1, 1, 2];
  return [0, 1, 2, 3].map(() => {
    let d = [0, 2, 4][Math.floor(rnd() * 3)];
    return Array.from({ length: 16 }, (_, s) => {
      const chance = s % 4 === 0 ? 0.8 : s % 2 === 0 ? theme.density : theme.density * 0.35;
      if (rnd() > chance) return null;
      d = Math.max(-1, Math.min(9, d + moves[Math.floor(rnd() * moves.length)]));
      return d;
    });
  });
}

const ORDER = [0, 0, 1, 0, 2, 2, 1, 3]; // A A B A C C B D
let timer = null, stepN = 0, nextT = 0, theme = null, phrases = null;

const note = (deg) => {
  const n = theme.scale.length, i = ((deg % n) + n) % n;
  return theme.root + theme.scale[i] + 12 * Math.floor(deg / n);
};

function drum(ch, t) {
  const bus = musicBus;
  if (ch === "k") tone(t, { f: 150, f2: 45, dur: 0.16, type: "sine", vol: 0.8, bus });
  else if (ch === "s") { noise(t, { dur: 0.12, vol: 0.32, type: "bandpass", freq: 1800, bus }); tone(t, { f: 190, dur: 0.07, type: "triangle", vol: 0.15, bus }); }
  else if (ch === "h") noise(t, { dur: 0.03, vol: 0.12, freq: 7000, bus });
  else if (ch === "t") { tone(t, { f: 240, f2: 130, dur: 0.11, type: "sine", vol: 0.45, bus }); noise(t, { dur: 0.025, vol: 0.18, type: "bandpass", freq: 2600, bus }); }
  else if (ch === "c") { noise(t, { dur: 0.09, vol: 0.28, type: "bandpass", freq: 1500, q: 0.8, bus }); noise(t + 0.012, { dur: 0.07, vol: 0.2, type: "bandpass", freq: 1300, bus }); }
}

function playStep(i, t, spb) {
  const bar = Math.floor(i / 16), s = i % 16;
  const chord = theme.prog[bar % theme.prog.length];
  drum(theme.drums[s], t);
  if (theme.bass[s] === "x") tone(t, { f: hz(note(chord) - 12), dur: spb * 1.7, type: theme.bassType, vol: 0.32, cutoff: 900, bus: musicBus });
  const d = phrases[ORDER[bar % ORDER.length]][s];
  if (d !== null) tone(t, { f: hz(note(chord + d) + 12), dur: spb * 1.5, type: theme.lead, vol: theme.lead === "triangle" ? 0.2 : 0.09, cutoff: 3200, bus: musicBus, attack: 0.01 });
}

function tick() {
  if (!ctx || ctx.state !== "running") return;
  const spb = 60 / theme.bpm / 4;
  if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05; // woke up after a pause: don't play the backlog
  while (nextT < ctx.currentTime + 0.12) { playStep(stepN, nextT, spb); nextT += spb; stepN++; }
}

/** Loop the music for a game until stopMusic(). Safe to call again (restarts). */
export function startMusic(key) {
  stopMusic();
  if (!ensure()) return;
  theme = THEMES[key] || FALLBACK_THEME;
  phrases = compose(theme, key);
  stepN = 0;
  nextT = ctx.currentTime + 0.1;
  timer = setInterval(tick, 25);
}

export function stopMusic() { clearInterval(timer); timer = null; }
