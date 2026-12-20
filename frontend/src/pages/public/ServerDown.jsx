import { AnimatePresence, motion } from "framer-motion";
import { Gamepad2, MessageCircle, RefreshCw, Wifi } from "lucide-react";
import { useState } from "react";
import Arcade from "../../arcade/LazyArcade";
import { Ambient, ThemeToggle } from "../../components/Layout";
import { Logo } from "../../components/ui";
import { CONTACT } from "../../lib/constants";
import { useSite } from "../../lib/context";
import { useSeo } from "../../lib/seo";

/** Shown when the API can't be reached: a calm loader, auto-retry, and an arcade to pass the time. */
export default function ServerDown() {
  useSeo({ title: "We'll be right back", description: "DQD Gaming Hub is reconnecting. Book on WhatsApp or play a free arcade game while you wait.", noindex: true });
  const { retry, checking } = useSite();
  const [play, setPlay] = useState(false);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <Ambient />
      <div className="container row between" style={{ padding: "16px 20px" }}><Logo size={34} /><ThemeToggle /></div>
      <div className="container" style={{ flex: 1, display: "grid", placeItems: play ? "start stretch" : "center", paddingBottom: 40 }}>
        <AnimatePresence mode="wait">
          {!play ? (
            <motion.div key="wait" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} style={{ textAlign: "center", maxWidth: 520 }}>
              <div style={{ position: "relative", width: 150, height: 150, margin: "0 auto 26px" }}>
                {[0, 1, 2].map((i) => (
                  <motion.span key={i} style={{ position: "absolute", inset: i * 18, borderRadius: "50%", border: "2px solid", borderColor: ["var(--ice)", "var(--mint)", "var(--lime)"][i], borderTopColor: "transparent", borderLeftColor: "transparent" }}
                    animate={{ rotate: i % 2 ? -360 : 360 }} transition={{ duration: 2.4 + i, repeat: Infinity, ease: "linear" }} />
                ))}
                <motion.div animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 1.6, repeat: Infinity }} style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--mint)" }}>
                  <Gamepad2 size={42} />
                </motion.div>
              </div>
              <h1 style={{ fontSize: "clamp(28px, 5vw, 40px)" }}>We're loading the next level…</h1>
              <p className="text-2" style={{ marginTop: 12 }}>Our booking server is taking a short break. We'll reconnect automatically — no need to refresh.</p>
              <div className="row" style={{ justifyContent: "center", gap: 10, marginTop: 26, flexWrap: "wrap" }}>
                <button className="btn primary lg" onClick={() => setPlay(true)}><Gamepad2 size={18} /> Play a game while you wait</button>
                <button className="btn lg" onClick={retry} disabled={checking}><RefreshCw size={17} className={checking ? "spin" : ""} /> Try again</button>
              </div>
              <a className="btn whatsapp sm" style={{ marginTop: 18 }} href={`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent("Hi DQD! I'd like to book a slot.")}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={14} /> Book on WhatsApp instead
              </a>
              <p className="hint row" style={{ justifyContent: "center", marginTop: 18 }}><Wifi size={13} /> Retrying every few seconds</p>
            </motion.div>
          ) : (
            <motion.div key="play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ width: "100%" }}>
              <div className="row between wrap" style={{ marginBottom: 16 }}>
                <div><div className="eyebrow">DQD Arcade</div><h2 style={{ fontSize: 28 }}>Pick a game</h2></div>
                <span className="pill warn"><span className="dot live" /> Reconnecting in the background</span>
              </div>
              <Arcade />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
