/**
 * Rooms for online arcade games: up to MAX_PLAYERS phones playing together.
 *
 * Phones find each other by a short code through the free PeerJS matchmaking service (0.peerjs.com). The host's phone
 * holds the code; each friend's phone connects straight to the host's over WebRTC (through PeerJS's free relay only
 * when a direct link isn't possible), and the host passes game messages on to everyone else. Nothing goes through the
 * DQD server. PeerJS is only downloaded when someone hosts or joins.
 *
 * A room: {
 *   role: "host" | "guest", me (seat id: host 0, friends 1…5), code,
 *   players() → seat ids in the room, onRoster(fn(ids)) → off,
 *   start() (host) → match { id, seed, players }, onStart(fn(match)) → off, open() (host: let new friends in again),
 *   send(msg) → everyone else, on(fn(msg, fromSeat)) → off, onClose(fn(why)) → off, close()
 * }
 * Game messages are small JSON objects with a type field `t`. Messages that arrive before the game is listening wait
 * in a short queue, so nothing sent at the very start of a match is lost.
 */

const PREFIX = "dqd-arcade-";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, so a code is never misread
export const CODE_LENGTH = 4;
export const MAX_PLAYERS = 6;
const CONNECT_TIMEOUT = 15000; // code found, but the phones can't reach each other
const SILENCE_LIMIT = 6000; // nothing (not even a ping) for this long: that phone is gone
const QUEUE_LIMIT = 400;
const ROOM_TYPES = new Set(["welcome", "roster", "start", "left", "full", "started", "bye", "ping"]);

/** Seats: each phone in a room gets one, and with it a colour and a call sign. */
export const SEATS = [
  { name: "Pink", color: "#ff5d8f" }, { name: "Blue", color: "#5ec8ff" }, { name: "Lime", color: "#b8f34a" },
  { name: "Orange", color: "#ff9f1c" }, { name: "Purple", color: "#c77dff" }, { name: "Yellow", color: "#ffd60a" },
];

export const newCode = (rand = Math.random) => Array.from({ length: CODE_LENGTH }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join("");
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, CODE_LENGTH);
export const isCode = (s) => s.length === CODE_LENGTH && [...s].every((c) => ALPHABET.includes(c));
export const isSeat = (n) => Number.isInteger(n) && n >= 0 && n < MAX_PLAYERS;
const seatList = (v) => (Array.isArray(v) ? [...new Set(v.filter(isSeat))].sort((a, b) => a - b) : []);

const MESSAGES = {
  "peer-unavailable": "No game with that code. Check it with your friend: a code stops working when they close the game.",
  "browser-incompatible": "This browser can't play phone-to-phone games. Try Chrome or Safari.",
  timeout: "Found the game, but couldn't reach the host's phone. Try again, or put both phones on the same Wi-Fi.",
  offline: "Couldn't reach the matchmaking service. Check your internet connection and try again.",
  full: `That game is full (${MAX_PLAYERS} players). Ask a friend to host another one.`,
  started: "That match has already started. Try again when it ends.",
  closed: "The host closed the game before you got in.",
  cancelled: "Cancelled.",
};
/** Error with a message that can be shown to players as is. */
export class LinkError extends Error {
  constructor(type) {
    super(MESSAGES[type] || (["network", "server-error", "socket-error", "socket-closed", "unavailable-id"].includes(type) ? MESSAGES.offline : "Couldn't connect. Try again."));
    this.type = type;
  }
}

async function loadPeer() {
  try { return (await import("peerjs")).Peer; } catch { throw new LinkError("offline"); }
}

function opened(peer) {
  return new Promise((resolve, reject) => {
    peer.once("open", resolve);
    peer.once("error", (err) => reject(new LinkError(err?.type)));
  });
}

/** Listener lists shared by both ends of a room. */
function hub() {
  const sets = { game: new Set(), roster: new Set(), start: new Set(), close: new Set() };
  let queue = [];
  const add = (set) => (f) => { set.add(f); return () => set.delete(f); };
  return {
    sets,
    /** a game message; `keep` = queue it if the game isn't listening yet */
    deliver(msg, from, keep = true) {
      if (sets.game.size) sets.game.forEach((f) => f(msg, from));
      else if (keep && queue.length < QUEUE_LIMIT) queue.push([msg, from]);
    },
    clear() { queue = []; },
    on(f) { sets.game.add(f); const q = queue; queue = []; q.forEach(([m, from]) => f(m, from)); return () => sets.game.delete(f); },
    onRoster: add(sets.roster), onStart: add(sets.start), onClose: add(sets.close),
  };
}

/** Host a room: resolves once the code is reserved; friends can then join until the match starts. Abort with signal. */
export async function hostRoom({ signal } = {}) {
  const Peer = await loadPeer();
  let peer, code;
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new LinkError("cancelled");
    code = newCode();
    peer = new Peer(PREFIX + code, { debug: 0 });
    try { await opened(peer); break; }
    catch (err) {
      peer.destroy();
      if (err.type === "unavailable-id" && attempt < 4) continue; // someone else has this code right now
      throw err;
    }
  }
  if (signal?.aborted) { peer.destroy(); throw new LinkError("cancelled"); }

  const h = hub();
  const guests = new Map(); // seat → { conn, send, heard }
  let closed = false, locked = false;
  const seats = () => [0, ...[...guests.keys()].sort((a, b) => a - b)];
  const toAll = (msg, except) => guests.forEach((g, seat) => { if (seat !== except) g.send(msg); });
  const rosterChanged = () => { const ids = seats(); toAll({ t: "roster", players: ids }); h.sets.roster.forEach((f) => f(ids)); };
  const drop = (seat) => {
    const g = guests.get(seat);
    if (!g) return;
    guests.delete(seat);
    try { g.conn.close(); } catch { /* already closed */ }
    toAll({ t: "left", id: seat });
    h.deliver({ t: "left", id: seat }, seat, false);
    rosterChanged();
  };
  const onHide = () => toAll({ t: "bye" }); // tab closed: tell the friends straight away
  const end = (why) => {
    if (closed) return;
    closed = true;
    clearInterval(watch);
    window.removeEventListener("pagehide", onHide);
    toAll({ t: "bye" });
    setTimeout(() => { guests.forEach((g) => { try { g.conn.close(); } catch { /* fine */ } }); try { peer.destroy(); } catch { /* fine */ } }, 120);
    h.sets.close.forEach((f) => f(why));
  };
  window.addEventListener("pagehide", onHide);

  peer.on("connection", (conn) => {
    conn.on("open", () => {
      const send = (m) => { if (conn.open) try { conn.send(m); } catch { /* reported by close/error */ } };
      const refuse = (t) => { send({ t }); setTimeout(() => { try { conn.close(); } catch { /* fine */ } }, 400); };
      if (closed) { conn.close(); return; }
      if (locked) { refuse("started"); return; }
      if (guests.size >= MAX_PLAYERS - 1) { refuse("full"); return; }
      let seat = 1;
      while (guests.has(seat)) seat++;
      guests.set(seat, { conn, send, heard: Date.now() });
      conn.on("data", (d) => {
        const g = guests.get(seat);
        if (!g || g.conn !== conn) return;
        g.heard = Date.now();
        if (!d || typeof d !== "object" || typeof d.t !== "string") return;
        if (d.t === "bye") { drop(seat); return; }
        if (ROOM_TYPES.has(d.t)) return; // only the host runs the room
        toAll({ ...d, from: seat }, seat);
        h.deliver(d, seat);
      });
      conn.on("close", () => { if (guests.get(seat)?.conn === conn) drop(seat); });
      conn.on("error", () => { if (guests.get(seat)?.conn === conn) drop(seat); });
      send({ t: "welcome", id: seat, players: seats() });
      rosterChanged();
    });
  });
  // keep the code alive if the matchmaking connection drops (phone asleep, switching apps)
  peer.on("disconnected", () => { if (!closed) try { peer.reconnect(); } catch { /* the code may be gone; friends already in are fine */ } });
  peer.on("error", () => { /* matchmaking hiccups don't affect phones that are already in */ });
  const watch = setInterval(() => {
    const now = Date.now();
    guests.forEach((g, seat) => { if (now - g.heard > SILENCE_LIMIT) drop(seat); else g.send({ t: "ping" }); });
  }, 1000);

  return {
    role: "host", me: 0, code,
    players: seats,
    send: (msg) => toAll({ ...msg, from: 0 }),
    on: h.on, onRoster: h.onRoster, onStart: h.onStart, onClose: h.onClose,
    start() {
      locked = true;
      const match = { id: Math.floor(Math.random() * 2 ** 30), seed: Math.floor(Math.random() * 2 ** 30), players: seats() };
      h.clear();
      toAll({ t: "start", match });
      h.sets.start.forEach((f) => f(match));
      return match;
    },
    open() { locked = false; },
    close: () => end("you"),
  };
}

/** Join a friend's room by code; resolves once the host lets you in. Abort with signal. */
export async function joinRoom(code, { signal } = {}) {
  const Peer = await loadPeer();
  if (signal?.aborted) throw new LinkError("cancelled");
  const peer = new Peer({ debug: 0 });
  try { await opened(peer); } catch (err) { peer.destroy(); throw err; }
  if (signal?.aborted) { peer.destroy(); throw new LinkError("cancelled"); }
  return new Promise((resolve, reject) => {
    let done = false;
    const fail = (type) => { if (done) return; done = true; clearTimeout(timer); peer.destroy(); reject(new LinkError(type)); };
    const timer = setTimeout(() => fail("timeout"), CONNECT_TIMEOUT);
    signal?.addEventListener("abort", () => fail("cancelled"), { once: true });
    peer.on("error", (err) => fail(err?.type));
    const conn = peer.connect(PREFIX + code, { serialization: "json", reliable: true });
    conn.on("data", (d) => {
      if (done || !d || typeof d !== "object") return;
      if (d.t === "full" || d.t === "started") fail(d.t);
      else if (d.t === "welcome" && isSeat(d.id)) { done = true; clearTimeout(timer); resolve(guestRoom(peer, conn, code, d)); }
    });
    conn.on("close", () => fail("closed"));
  });
}

function guestRoom(peer, conn, code, welcome) {
  const h = hub();
  let ids = seatList(welcome.players), closed = false, heard = Date.now();
  const send = (m) => { if (!closed && conn.open) try { conn.send(m); } catch { /* reported by close/error */ } };
  const onHide = () => send({ t: "bye" });
  const end = (why) => {
    if (closed) return;
    closed = true;
    clearInterval(watch);
    window.removeEventListener("pagehide", onHide);
    try { conn.close(); } catch { /* already closed */ }
    try { peer.destroy(); } catch { /* already gone */ }
    h.sets.close.forEach((f) => f(why));
  };
  window.addEventListener("pagehide", onHide);
  conn.on("data", (d) => {
    heard = Date.now();
    if (!d || typeof d !== "object" || typeof d.t !== "string") return;
    if (d.t === "bye") end("host-left");
    else if (d.t === "roster") { ids = seatList(d.players); h.sets.roster.forEach((f) => f(ids)); }
    else if (d.t === "start") {
      const m = d.match;
      if (!m || !Number.isInteger(m.id) || !Number.isInteger(m.seed)) return;
      const match = { id: m.id, seed: m.seed, players: seatList(m.players) };
      h.clear();
      h.sets.start.forEach((f) => f(match));
    } else if (d.t === "left") { if (isSeat(d.id)) h.deliver({ t: "left", id: d.id }, d.id, false); }
    else if (!ROOM_TYPES.has(d.t)) h.deliver(d, isSeat(d.from) ? d.from : 0);
  });
  conn.on("close", () => end("lost"));
  conn.on("error", () => end("lost"));
  peer.on("error", () => { /* matchmaking hiccups don't matter once you're in */ });
  const watch = setInterval(() => { if (Date.now() - heard > SILENCE_LIMIT) end("lost"); else send({ t: "ping" }); }, 1000);
  // in the room: leave the matchmaking service, the host's phone is all we need now
  try { peer.disconnect(); } catch { /* fine */ }
  return {
    role: "guest", me: welcome.id, code,
    players: () => ids,
    send,
    on: h.on, onRoster: h.onRoster, onStart: h.onStart, onClose: h.onClose,
    start() { throw new Error("Only the host starts a match"); },
    open() {},
    close: () => { send({ t: "bye" }); setTimeout(() => end("you"), 80); },
  };
}
