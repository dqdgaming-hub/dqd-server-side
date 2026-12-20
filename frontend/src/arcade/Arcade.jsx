import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, LogOut, Play, RotateCcw, Trophy, Users, Volume2, VolumeX, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { iconFor } from "../components/icons";
import { GAMES } from "./games";
import OnlineLobby from "./OnlineLobby";
import { cleanCode, isCode } from "./online";
import * as sound from "./sound";


const best = {
  get: (k) => { try { return Number(localStorage.getItem(`dqd-best-${k}`)) || 0; } catch { return 0; } },
  set: (k, v) => { try { localStorage.setItem(`dqd-best-${k}`, String(v)); } catch { /* ignore */ } },
};

// Keys every game may use; a game adds its own with `keys`.
const BASE_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "a", "d"];
const keyName = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key); // Caps Lock / Shift don't change the meaning

/** Card cover: a real frame of the game itself (self-playing attract mode, ~2 s in) — no stock images. */
function LiveCover({ game, height }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    try {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = cv.getBoundingClientRect();
      cv.width = Math.max(1, r.width * dpr);
      cv.height = Math.max(1, r.height * dpr);
      const g = cv.getContext("2d");
      const inst = game.make(g, { W: cv.width, H: cv.height, dpr: dpr * 0.8, demo: true, score: () => {}, over: () => {} });
      let frames = 0;
      let raf;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      // fast-forward into the action, then keep it gently alive while the card is on screen
      for (let i = 0; i < 130; i++) inst.step(1 / 60);
      inst.draw();
      if (reduce) return undefined;
      let visible = true;
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
      io.observe(cv);
      const loop = () => {
        frames++;
        if (visible && !document.hidden && frames % 2 === 0) { inst.step(1 / 30); inst.draw(); }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => { cancelAnimationFrame(raf); io.disconnect(); };
    } catch {
      setFailed(true);
      return undefined;
    }
  }, [game]);
  if (failed) return <img src={`/images/arcade/${game.key}.webp`} alt="" loading="lazy" style={{ height }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />;
  return <canvas ref={ref} style={{ width: "100%", height, display: "block" }} aria-hidden="true" />;
}

/**
 * Opened game: fills the whole screen (real fullscreen where the browser allows it), with a Back button on the side.
 * Online games (`game.online`) open on a lobby with a CPU match behind it; the player hosts a room, joins one with a
 * code or practises. In a match the game gets `api.net` (see online.js). They resize in place (`resize(W, H)`), so
 * rotating a phone doesn't restart a match.
 */
function GameStage({ game, joinCode = "", onExit }) {
  const shell = useRef(null);
  const wrap = useRef(null);
  const canvas = useRef(null);
  const instRef = useRef(null);
  const [score, setScore] = useState(0);
  const [extra, setExtra] = useState("");
  const [over, setOver] = useState(null);
  const [round, setRound] = useState(0);
  const [hi, setHi] = useState(best.get(game.key));
  const [size, setSize] = useState("");
  const [howOpen, setHowOpen] = useState(true);
  const [audio, setAudio] = useState(sound.soundOn);
  const [room, setRoom] = useState(null); // online: the room this phone is in
  const [match, setMatch] = useState(null); // online: the match being played (or just finished)
  const [practice, setPractice] = useState(false);
  const [lost, setLost] = useState(null); // "host-left" | "lost": the room is gone
  const [invite, setInvite] = useState(joinCode); // code from a shared link, offered once
  const online = !!game.online;
  const playing = !online || !!match || practice;
  const toggleAudio = () => { const v = !audio; setAudio(v); sound.setSoundOn(v); };

  // Sound: opening the game was a tap, so audio may start now; any later tap or key wakes it if the browser held it back.
  // It pauses while the tab is hidden and stops when the game closes.
  useEffect(() => {
    sound.unlock();
    const wake = () => sound.unlock();
    const vis = () => (document.hidden ? sound.pause() : sound.unlock());
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      document.removeEventListener("visibilitychange", vis);
      sound.stopMusic();
      sound.pause();
    };
  }, []);

  const start = useCallback(() => { setOver(null); setScore(0); setExtra(""); setRound((r) => r + 1); }, []);

  // The room: the host starting a match (on every phone), the room closing. It closes when the player leaves it or the game.
  useEffect(() => {
    if (!room) return undefined;
    const offStart = room.onStart((m) => { setOver(null); setLost(null); setMatch(m); });
    const offClose = room.onClose((why) => { if (why !== "you") setLost(why); });
    return () => { offStart(); offClose(); room.close(); };
  }, [room]);
  const leaveRoom = () => { setRoom(null); setMatch(null); setOver(null); setLost(null); };
  const backToRoom = () => { room?.open(); setMatch(null); setOver(null); };
  const endPractice = () => { setPractice(false); setOver(null); };

  // Browser fullscreen (not on iPhone Safari, where the fixed full-viewport layer does the job), page scroll locked.
  useEffect(() => {
    const el = shell.current;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let entered = false;
    const onChange = () => {
      if (document.fullscreenElement === el) entered = true;
      // left fullscreen with Esc or the system back gesture; an online game stays open (sharing the code or
      // switching apps can drop fullscreen, and that mustn't end the match)
      else if (entered && !online) onExit();
    };
    document.addEventListener("fullscreenchange", onChange);
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    const t = setTimeout(() => setHowOpen(false), 5000);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
    };
  }, [onExit, online]);

  // Restart the canvas at the new size when the screen size changes (entering fullscreen, rotating a phone).
  useEffect(() => {
    let timer, applied = null;
    const ro = new ResizeObserver(([e]) => {
      clearTimeout(timer);
      const { width: w, height: h } = e.contentRect;
      // small changes (a phone's address bar sliding) just stretch the canvas instead of restarting the game
      if (applied && Math.abs(w - applied.w) / applied.w < 0.12 && Math.abs(h - applied.h) / applied.h < 0.12) return;
      timer = setTimeout(() => { applied = { w, h }; setSize(`${Math.round(w)}x${Math.round(h)}`); }, 150);
    });
    ro.observe(wrap.current);
    return () => { clearTimeout(timer); ro.disconnect(); };
  }, []);

  // online games keep their instance when the size changes (see the resize effect below)
  const sizeKey = online ? !!size : size;
  useEffect(() => {
    if (!size) return undefined;
    const cv = canvas.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = wrap.current.getBoundingClientRect();
    cv.width = rect.width * dpr;
    cv.height = rect.height * dpr;
    const g = cv.getContext("2d");
    let ended = false;
    setScore(0); setExtra("");
    sound.startMusic(game.key);
    const inst = game.make(g, {
      W: cv.width, H: cv.height, dpr,
      demo: !playing,
      net: match && room ? { me: room.me, host: room.role === "host", match, send: room.send, on: room.on } : null,
      score: (s, x) => { setScore(s); if (x) setExtra(x); },
      sfx: sound.sfx,
      over: (s, result) => {
        if (ended) return;
        ended = true;
        sound.stopMusic();
        if (result) { // a match against others: count wins instead of a high score
          if (result.won) { const w = best.get(game.key) + 1; best.set(game.key, w); setHi(w); }
          if (room?.role === "host") room.open(); // friends may join for the next match
          setTimeout(() => sound.sfx(result.won ? "record" : "over"), 450);
          setTimeout(() => setOver({ score: s, result }), 650);
          return;
        }
        const b = best.get(game.key);
        setTimeout(() => sound.sfx(s > b ? "record" : "over"), 450);
        if (s > b) { best.set(game.key, s); setHi(s); }
        setTimeout(() => setOver({ score: s, record: s > b }), 650);
      },
    });
    instRef.current = inst;
    let raf, last = performance.now();
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000)); // the first frame can start a hair before `last`
      last = now;
      inst.step(dt);
      inst.draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // id + pointer let games follow one finger through a drag and treat a mouse differently
    const toLocal = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr, id: e.pointerId, pointer: e.pointerType }; };
    const down = (e) => { e.preventDefault(); inst.input({ type: "tap", ...toLocal(e) }); };
    const move = (e) => inst.input({ type: "move", ...toLocal(e) });
    const gameKeys = new Set([...BASE_KEYS, ...(game.keys || [])]);
    // keys typed on the game-over buttons belong to those buttons
    const onOverlay = (e) => e.target?.closest?.(".arcade-over");
    const key = (e) => {
      if (e.key === "Escape") { onExit(); return; }
      const k = keyName(e);
      if (!gameKeys.has(k) || e.ctrlKey || e.metaKey || e.altKey || onOverlay(e)) return;
      e.preventDefault();
      inst.input({ type: "key", key: k, repeat: e.repeat });
    };
    // "release" (finger/mouse lifted or key let go) is for hold-to-act games; the others ignore it
    const up = (e) => inst.input({ type: "release", ...toLocal(e) });
    const keyUp = (e) => { const k = keyName(e); if (gameKeys.has(k)) inst.input({ type: "release", key: k }); };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", keyUp);
    return () => {
      instRef.current = null; cancelAnimationFrame(raf); sound.stopMusic(); inst.destroy?.();
      cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key); window.removeEventListener("keyup", keyUp);
    };
  }, [game, round, sizeKey, onExit, online, playing, match, room]); // sizeKey stands in for size

  useEffect(() => {
    if (!online || !size || !instRef.current?.resize) return;
    const cv = canvas.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = wrap.current.getBoundingClientRect();
    cv.width = rect.width * dpr;
    cv.height = rect.height * dpr;
    instRef.current.resize(cv.width, cv.height);
  }, [online, size]);

  return createPortal(
    <div ref={shell} className={`arcade-full${game.action ? " has-action" : ""}`} role="dialog" aria-modal="true" aria-label={game.name}>
      <div ref={wrap} className="arcade-full-stage">
        <canvas key={`${round}-${online ? "" : size}`} ref={canvas} aria-label={`${game.name} game`} />
      </div>
      <button type="button" className="arcade-back" onClick={onExit} aria-label="Back to all games"><ArrowLeft size={20} /><span>Back</span></button>
      <button type="button" className="arcade-sound" onClick={toggleAudio} aria-pressed={audio} aria-label={audio ? "Turn sound off" : "Turn sound on"} title={audio ? "Sound on" : "Sound off"}>
        {audio ? <Volume2 size={20} /> : <VolumeX size={20} />}
      </button>
      {game.action && !over && playing && (
        // fires on press (not release) so timing games feel instant; Enter works too, Space is handled by the window listener.
        // Letting go is passed on too, for games where holding the button keeps acting.
        <button type="button" className="arcade-action" aria-label={game.action.label}
          onPointerDown={(e) => { e.preventDefault(); instRef.current?.input({ type: "key", key: game.action.key }); }}
          onPointerUp={() => instRef.current?.input({ type: "release", key: game.action.key })}
          onPointerCancel={() => instRef.current?.input({ type: "release", key: game.action.key })}
          onPointerLeave={() => instRef.current?.input({ type: "release", key: game.action.key })}
          onClick={(e) => { if (e.detail === 0) instRef.current?.input({ type: "key", key: game.action.key }); }}>
          <Zap size={26} /><span>{game.action.label}</span>
        </button>
      )}
      {!online && (
        <div className="arcade-stats">
          <span className="pill">Score <b className="mono">{score}</b></span>
          {extra && <span className="pill arcade-extra">{extra}</span>}
          <span className="pill"><Trophy size={13} /> <b className="mono">{hi}</b></span>
        </div>
      )}
      {!playing && (
        <OnlineLobby game={game} room={room} initialCode={invite}
          onRoom={(r) => { setInvite(""); setMatch(null); setRoom(r); }}
          onPractice={() => { setInvite(""); setPractice(true); }} />
      )}
      <AnimatePresence>
        {/* two-phone games explain themselves in the lobby and on the first round */}
        {howOpen && !over && !online && (
          <motion.button type="button" className="arcade-how" onClick={() => setHowOpen(false)} initial={{ opacity: 0, y: 10, x: "-50%" }} animate={{ opacity: 1, y: 0, x: "-50%" }} exit={{ opacity: 0, y: 10, x: "-50%" }}>
            {game.how}
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {lost ? (
          <motion.div key="lost" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="arcade-over">
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", bounce: 0.3 }} className="card arcade-result" role="alert">
              <div className="eyebrow">Game ended</div>
              <h3 className="arcade-result-title">{lost === "host-left" ? "The host closed the game" : "Lost the connection to the game"}</h3>
              <p className="muted">Host a new game, join another one, or practise against the CPU.</p>
              <div className="row wrap" style={{ justifyContent: "center" }}>
                <button className="btn primary" onClick={leaveRoom} autoFocus>Back to lobby</button>
                <button className="btn" onClick={onExit}>All games</button>
              </div>
            </motion.div>
          </motion.div>
        ) : over && (
          <motion.div key="over" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="arcade-over">
            <motion.div initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", bounce: 0.4 }} className="card arcade-result">
              {over.result ? (
                <>
                  <div className="eyebrow">{match ? "Match over" : "Practice match"}</div>
                  <div className="gradient-text arcade-result-big">{over.result.title}</div>
                  <p className="muted">{over.result.sub}</p>
                  {over.result.board && (
                    <ol className="arcade-board" aria-label="Final scores">
                      {over.result.board.map((r, i) => (
                        <li key={i} className={r.me ? "me" : undefined}>
                          <span className="arcade-seat" style={{ background: r.color }} aria-hidden="true" />
                          <b>{r.name}</b>
                          <span className="mono">{r.kills} {r.kills === 1 ? "kill" : "kills"}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {match && room?.role === "guest" && <p className="arcade-wait" role="status"><span className="btn-spinner" aria-hidden="true" /> Waiting for the host to start the next match…</p>}
                  <div className="row wrap" style={{ justifyContent: "center", marginTop: 16 }}>
                    {match ? (room?.role === "host" ? (
                      <>
                        <button className="btn primary" onClick={() => room.start()} autoFocus><RotateCcw size={16} /> Play again</button>
                        <button className="btn" onClick={backToRoom}><Users size={16} /> Back to room</button>
                      </>
                    ) : (
                      <button className="btn" onClick={leaveRoom} autoFocus><LogOut size={16} /> Leave</button>
                    )) : (
                      <>
                        <button className="btn primary" onClick={start} autoFocus><RotateCcw size={16} /> Play again</button>
                        <button className="btn" onClick={endPractice}>Back to lobby</button>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="eyebrow">{over.record ? "New high score!" : "Game over"}</div>
                  <div className="gradient-text" style={{ fontFamily: "var(--display)", fontSize: 64, fontWeight: 800 }}>{over.score}</div>
                  <p className="muted" style={{ marginBottom: 16 }}>Best: {hi}</p>
                  <div className="row wrap" style={{ justifyContent: "center" }}>
                    <button className="btn primary" onClick={start} autoFocus><RotateCcw size={16} /> Play again</button>
                    <button className="btn" onClick={onExit}>All games</button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}

function GameCard({ g, i, compact, onOpen }) {
  const I = typeof g.icon === "string" ? iconFor(g.icon) : g.icon;
  const h = compact ? 130 : 180;
  return (
    <motion.button type="button" onClick={() => onOpen(g)} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.06 }}
      whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} className="card" style={{ padding: 0, overflow: "hidden", textAlign: "left", cursor: "pointer" }}>
      <div className="arcade-cover" style={{ height: h }}>
        <LiveCover game={g} height={h} />
        <span className={`arcade-badge tone-${g.tone || "ice"}`}><I size={18} /></span>
        <span className="pill arcade-best"><Trophy size={11} /> {g.online ? "Wins" : "Best"} {best.get(g.key)}</span>
      </div>
      <div style={{ padding: 16 }}>
        <div className="row between">
          <div style={{ minWidth: 0 }}><h3 style={{ fontSize: 19 }}>{g.name}</h3><div className="hint">{g.tag}</div></div>
          <span className="btn icon primary sm" aria-hidden="true"><Play size={15} /></span>
        </div>
      </div>
    </motion.button>
  );
}

/** An invite link (/arcade?join=CODE) opens the online game with the code filled in; the player still taps Join. */
function readInvite() {
  if (typeof window === "undefined") return null;
  const code = cleanCode(new URLSearchParams(window.location.search).get("join"));
  const game = GAMES.find((g) => g.online);
  return game && isCode(code) ? { game, code } : null;
}
function dropInviteFromUrl() { // so a reload or Back doesn't reopen it
  const params = new URLSearchParams(window.location.search);
  if (!params.has("join")) return;
  params.delete("join");
  const qs = params.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
}

export default function Arcade({ compact }) {
  const [invite, setInvite] = useState(readInvite);
  const [active, setActive] = useState(() => invite?.game || null);
  useEffect(() => { if (invite) dropInviteFromUrl(); }, [invite]);
  const exit = useCallback(() => { setActive(null); setInvite(null); }, []);
  if (active) return <GameStage game={active} joinCode={invite && active === invite.game ? invite.code : ""} onExit={exit} />;
  return (
    <div className="arcade-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${compact ? 210 : 260}px), 1fr))` }}>
      {GAMES.map((g, i) => <GameCard key={g.key} g={g} i={i} compact={compact} onOpen={setActive} />)}
    </div>
  );
}
