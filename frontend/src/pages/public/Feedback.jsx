import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, ExternalLink, MessageSquareHeart, Send, Star } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Field, SectionHead } from "../../components/ui";
import { api } from "../../lib/api";
import { CONTACT } from "../../lib/constants";
import { useAuth, useSite, useToast } from "../../lib/context";
import { useSeo } from "../../lib/seo";

const LABELS = ["", "Not great", "Could be better", "Good", "Really good", "Loved it"];

function Stars({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="stars" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={`star-btn ${n <= shown ? "on" : ""}`} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}
          whileTap={{ scale: 0.8 }} animate={value === n ? { scale: [1, 1.35, 1], rotate: [0, -12, 0] } : {}}>
          <Star size={38} fill={n <= shown ? "currentColor" : "none"} strokeWidth={1.6} />
        </motion.button>
      ))}
    </div>
  );
}

export default function FeedbackPage() {
  const { user } = useAuth();
  const { site } = useSite() || {};
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [form, setForm] = useState({ name: "", contact: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useSeo({ title: "Feedback", description: "Tell us how your visit to DQD Gaming Hub went, or leave us a Google review.", keywords: ["DQD Gaming feedback", "gaming lounge Kochi review"] });
  const reviewUrl = site?.google_review_url || CONTACT.googleReview;
  const happy = rating >= 4;

  const [fe, setFe] = useState({});
  async function send(extra = {}) {
    setBusy(true); setFe({});
    try {
      await api.post("/feedback", { rating: rating || null, ...form, ...extra });
      setDone(true);
    } catch (e) {
      const fields = Object.fromEntries(Object.entries(e.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setFe(fields);
      if (!["message", "name", "contact"].some((k) => fields[k])) toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  function toGoogle() {
    if (form.message) navigator.clipboard?.writeText(form.message).catch(() => {});
    window.open(reviewUrl, "_blank", "noopener");
    send({ sent_to_google: true });
  }

  return (
    <section className="container" style={{ paddingTop: 30, maxWidth: 760 }}>
      <SectionHead page eyebrow={<><MessageSquareHeart size={13} style={{ verticalAlign: -2 }} /> Feedback</>} title="How was your visit?"
        sub="Your words help us make every session better. Loved it? A Google review means the world to a small team." />
      <AnimatePresence mode="wait">
        {done ? (
          <motion.div key="done" className="card" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} style={{ padding: 36, textAlign: "center" }}>
            <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }} style={{ display: "inline-grid", color: "var(--mint)" }}>
              <CheckCircle2 size={64} />
            </motion.span>
            <h3 style={{ fontSize: 24, marginTop: 12 }}>Thank you{user ? `, ${user.first_name}` : ""}!</h3>
            <p className="muted" style={{ marginTop: 6 }}>We read every message. See you at the next session.</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 18 }}><Link to="/" className="btn primary">Back to home</Link></div>
          </motion.div>
        ) : (
          <motion.div key="form" className="card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ padding: "clamp(20px, 4vw, 34px)" }}>
            <div style={{ textAlign: "center" }}>
              <Stars value={rating} onChange={setRating} />
              <div className="hint" style={{ marginTop: 6, minHeight: 20, fontWeight: 700 }}>{LABELS[rating] || "Tap a star"}</div>
            </div>
            <div className="form-grid" style={{ marginTop: 20 }}>
              {!user && <Field label="Your name (optional)" error={fe.name}><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>}
              {!user && <Field label="Email or mobile (optional)" error={fe.contact} info="Only if you'd like us to reply."><input className="input" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>}
              <Field className="full" label={happy ? "What did you enjoy?" : "Tell us what we can improve"} info="This message goes privately to our admins." error={fe.message}>
                <textarea className="textarea" rows={5} maxLength={3000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder={happy ? "The PS5 setup, the staff, the snacks…" : "What went wrong, and how could we make it right?"} />
              </Field>
            </div>
            <AnimatePresence>
              {happy && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} style={{ overflow: "hidden" }}>
                  <div className="card" style={{ marginTop: 16, padding: 16, background: "var(--ice-soft)", border: "1px solid transparent" }}>
                    <b>Would you share this on Google?</b>
                    <p className="hint" style={{ marginTop: 4 }}>We'll copy your message so you can paste it in the review box.</p>
                    <Button className="primary" style={{ marginTop: 12 }} loading={busy} onClick={toGoogle}><ExternalLink size={16} /> Review us on Google</Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 18 }}>
              <Button className={happy ? "" : "primary"} loading={busy} disabled={!rating && !form.message.trim()} onClick={() => send()}>
                <Send size={16} /> Send to the team
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
