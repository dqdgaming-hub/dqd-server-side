import { motion } from "framer-motion";
import { Gamepad2, Home } from "lucide-react";
import { Link } from "react-router-dom";
import { useSeo } from "../../lib/seo";

export default function NotFound() {
  useSeo({ title: "Page not found", noindex: true });
  return (
    <section className="container topo topo-band" style={{ minHeight: "70vh", display: "grid", placeItems: "center", textAlign: "center", padding: "40px 20px" }}>
      <div>
        <div style={{ position: "relative", display: "inline-block" }}>
          <motion.h1 initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="gradient-text" style={{ fontSize: "clamp(120px, 26vw, 260px)", fontWeight: 800, lineHeight: 0.85 }}>404</motion.h1>
          <span aria-hidden="true" style={{ position: "absolute", right: -22, top: -6, color: "var(--muted)", transform: "rotate(-12deg)" }}><Gamepad2 size={50} /></span>
        </div>
        <h2 style={{ fontSize: 28, marginTop: 18 }}>Game over… for this link.</h2>
        <p className="muted" style={{ maxWidth: 420, margin: "10px auto 26px" }}>The page you're looking for doesn't exist or has moved. Respawn at home and pick another level.</p>
        <div className="row" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <Link to="/" className="btn primary lg"><Home size={18} /> Back to home</Link>
          <Link to="/arcade" className="btn lg">Play the arcade</Link>
        </div>
      </div>
    </section>
  );
}
