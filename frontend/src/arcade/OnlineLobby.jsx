import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Bot, Check, Copy, KeyRound, LogOut, Play, Share2, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Field } from "../components/ui";
import { CODE_LENGTH, cleanCode, hostRoom, isCode, joinRoom, MAX_PLAYERS, SEATS } from "./online";

const fade = { initial: { opacity: 0, x: 16 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -16 }, transition: { duration: 0.18 } };

/** Who's in the room, with each phone's colour. */
function Roster({ room }) {
  const [ids, setIds] = useState(() => room.players());
  useEffect(() => { setIds(room.players()); return room.onRoster(setIds); }, [room]);
  return (
    <ul className="arcade-roster" aria-label="Players in this game">
      {ids.map((id) => (
        <li key={id}>
          <span className="arcade-seat" style={{ background: SEATS[id].color }} aria-hidden="true" />
          <b>{SEATS[id].name}</b>
          <span className="hint">{[id === room.me && "you", id === 0 && "host"].filter(Boolean).join(" · ")}</span>
        </li>
      ))}
      {ids.length < MAX_PLAYERS && <li className="arcade-roster-free hint">{MAX_PLAYERS - ids.length} more can join</li>}
    </ul>
  );
}

/** The host starts the match once at least one friend is in. */
function StartButton({ room }) {
  const [count, setCount] = useState(() => room.players().length);
  useEffect(() => room.onRoster((ids) => setCount(ids.length)), [room]);
  return (
    <Button className="primary lg" disabled={count < 2} onClick={() => room.start()}>
      {count < 2 ? "Waiting for friends…" : <><Play size={18} /> Start match · {count} players</>}
    </Button>
  );
}

/**
 * Lobby for an online game: host a room (show a code), join one (type a code) or practise against the CPU.
 * Once in a room it shows who's in; the host starts the match. The game's CPU match keeps playing behind it.
 * `initialCode` comes from a shared invite link.
 */
export default function OnlineLobby({ game, room, initialCode = "", onRoom, onPractice }) {
  const [view, setView] = useState(initialCode ? "join" : "menu");
  const [code, setCode] = useState(initialCode); // join: what the player typed
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const job = useRef(null);
  const alive = useRef(true);
  const canShare = typeof navigator !== "undefined" && !!navigator.share;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; job.current?.abort(); };
  }, []);

  const stop = () => { job.current?.abort(); job.current = null; };
  const back = () => { stop(); setBusy(false); setError(""); setView("menu"); };

  async function connect(make) {
    stop(); setBusy(true); setError("");
    const ctl = new AbortController();
    job.current = ctl;
    try {
      const r = await make(ctl.signal);
      if (ctl.signal.aborted || !alive.current) { r.close(); return; }
      setBusy(false);
      onRoom(r);
    } catch (err) {
      if (alive.current && !ctl.signal.aborted) { setError(err.message); setBusy(false); }
    }
  }
  const host = () => { setView("host"); connect((signal) => hostRoom({ signal })); };
  function join(e) {
    e.preventDefault();
    const c = cleanCode(code);
    if (!isCode(c)) { setError(`Type the ${CODE_LENGTH} letters shown on your friend's screen.`); return; }
    connect((signal) => joinRoom(c, { signal }));
  }
  const leave = () => { setView("menu"); onRoom(null); };

  async function share() {
    const url = `${window.location.origin}/arcade?join=${room.code}`;
    const text = `Join my ${game.name} game on DQD Arcade. Code: ${room.code}`;
    if (canShare) {
      try { await navigator.share({ title: game.name, text, url }); } catch { /* share sheet closed */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => { if (alive.current) setCopied(false); }, 2200);
    } catch { /* clipboard blocked: the code is on screen to read out */ }
  }

  const screen = room ? "room" : view;
  return (
    // .arcade-over: keys typed here belong to the lobby, not the game behind it
    <div className="arcade-over arcade-lobby">
      <motion.div className="card arcade-lobby-card" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0.25 }}>
        <AnimatePresence mode="wait" initial={false}>
          {screen === "menu" && (
            <motion.div key="menu" {...fade}>
              <div className="eyebrow">Up to {MAX_PLAYERS} phones</div>
              <h2 className="arcade-lobby-title">{game.name}</h2>
              <p className="muted arcade-lobby-how">{game.how}</p>
              <div className="arcade-lobby-actions">
                <button type="button" className="btn primary lg" onClick={host}><Users size={18} /> Host a game</button>
                <button type="button" className="btn lg" onClick={() => { setError(""); setView("join"); }}><KeyRound size={18} /> Join with a code</button>
                <button type="button" className="btn ghost" onClick={onPractice}><Bot size={18} /> Practice vs CPU</button>
              </div>
              <p className="hint arcade-lobby-note">Phones find each other through PeerJS, a free matchmaking service. The match then runs between the phones. Nothing goes through DQD.</p>
            </motion.div>
          )}

          {screen === "host" && (
            <motion.div key="host" {...fade}>
              <div className="eyebrow">Host a game</div>
              {error ? (
                <>
                  <p className="err arcade-lobby-msg" role="alert">{error}</p>
                  <div className="arcade-lobby-actions"><button type="button" className="btn primary" onClick={host}>Try again</button></div>
                </>
              ) : (
                <p className="arcade-wait" role="status"><span className="btn-spinner" aria-hidden="true" /> Getting a game code…</p>
              )}
              <div className="arcade-lobby-actions"><button type="button" className="btn ghost" onClick={back}><ArrowLeft size={16} /> Back</button></div>
            </motion.div>
          )}

          {screen === "join" && (
            <motion.form key="join" {...fade} onSubmit={join} noValidate>
              <div className="eyebrow">Join a game</div>
              <p className="muted arcade-lobby-msg">Type the code on your friend's screen.</p>
              <Field label="Game code" error={error} hint={`${CODE_LENGTH} letters, like KTPM`}>
                <input className="input arcade-code-input" value={code} maxLength={CODE_LENGTH} aria-label="Game code" aria-invalid={error ? "true" : undefined}
                  autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" autoFocus disabled={busy}
                  onChange={(e) => { setCode(cleanCode(e.target.value)); if (error) setError(""); }} />
              </Field>
              <div className="arcade-lobby-actions">
                <Button type="submit" className="primary lg" loading={busy}>{busy ? "Connecting…" : "Join game"}</Button>
                <button type="button" className="btn ghost" onClick={back}><ArrowLeft size={16} /> {busy ? "Cancel" : "Back"}</button>
              </div>
            </motion.form>
          )}

          {screen === "room" && room.role === "host" && (
            <motion.div key="room-host" {...fade}>
              <div className="eyebrow">Your game</div>
              <p className="muted arcade-lobby-msg">Friends open DQD Arcade, pick {game.name}, tap <b>Join with a code</b> and type:</p>
              <div className="arcade-code" role="img" aria-label={`Game code ${room.code.split("").join(" ")}`}>
                {room.code.split("").map((c, i) => <span key={i}>{c}</span>)}
              </div>
              <div className="arcade-lobby-actions">
                <button type="button" className="btn" onClick={share}>
                  {canShare ? <Share2 size={16} /> : copied ? <Check size={16} /> : <Copy size={16} />}
                  {canShare ? "Share invite" : copied ? "Link copied" : "Copy invite link"}
                </button>
              </div>
              <Roster room={room} />
              <div className="arcade-lobby-actions">
                <StartButton room={room} />
                <button type="button" className="btn ghost" onClick={leave}><LogOut size={16} /> Close game</button>
              </div>
            </motion.div>
          )}

          {screen === "room" && room.role === "guest" && (
            <motion.div key="room-guest" {...fade}>
              <div className="eyebrow">You're in</div>
              <h2 className="arcade-lobby-title row"><span className="arcade-seat lg" style={{ background: SEATS[room.me].color }} aria-hidden="true" /> You fly {SEATS[room.me].name}</h2>
              <p className="arcade-wait" role="status"><span className="btn-spinner" aria-hidden="true" /> Waiting for the host to start…</p>
              <Roster room={room} />
              <div className="arcade-lobby-actions"><button type="button" className="btn ghost" onClick={leave}><LogOut size={16} /> Leave</button></div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
