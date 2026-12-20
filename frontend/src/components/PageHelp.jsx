import { Compass, Info as InfoIcon, Lightbulb, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CONTACT, whatsappLink } from "../lib/constants";
import { hintsFor } from "../lib/pageHints";
import { replayTour } from "../lib/tour";
import { Modal } from "./ui";

const SEEN = "dqd-help-seen";
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || []; } catch { return []; } };

/** "i" button in the dashboard header: how to use the page you're on. A dot marks pages whose tips you haven't opened yet. */
export default function PageHelp({ title, audience = "user" }) {
  const loc = useLocation();
  const hints = hintsFor(loc.pathname);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  useEffect(() => setOpen(false), [loc.pathname]);
  if (!hints) return null;
  const fresh = !seen.includes(hints.key);
  const show = () => {
    setOpen(true);
    if (fresh) {
      const next = [...seen, hints.key];
      setSeen(next);
      try { localStorage.setItem(SEEN, JSON.stringify(next)); } catch { /* private mode */ }
    }
  };
  return (
    <>
      <button type="button" className={`btn icon theme-toggle page-help-btn ${fresh ? "fresh" : ""}`} data-tour="help" onClick={show}
        aria-label={`How to use ${title || "this page"}`} title="How to use this page">
        <InfoIcon size={18} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`How to use: ${title || "this page"}`} subtitle="Quick tips for this page" icon={<Lightbulb size={18} />}
        footer={<>
          {/* The dashboard tour (components/Tour.jsx) starts again from here. */}
          <button type="button" className="btn ghost" onClick={() => { setOpen(false); setTimeout(replayTour, 250); }}><Compass size={16} /> Replay tour</button>
          <button className="btn primary" onClick={() => setOpen(false)} autoFocus>Got it</button>
        </>}>
        <ol className="page-help-list">
          {hints.tips.map((t, i) => <li key={i}><span className="page-help-n">{i + 1}</span><span>{t}</span></li>)}
        </ol>
        {audience === "user" ? (
          <a className="help-card" style={{ marginTop: 16 }} href={whatsappLink("Hi DQD! I need help with my booking.", CONTACT.whatsapp)} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={18} /><span><b>Still stuck?</b><small>Chat with us on WhatsApp</small></span>
          </a>
        ) : (
          <p className="hint" style={{ marginTop: 14 }}>Look for the small <InfoIcon size={12} style={{ verticalAlign: -2 }} /> icons next to fields for more detail.</p>
        )}
      </Modal>
    </>
  );
}
