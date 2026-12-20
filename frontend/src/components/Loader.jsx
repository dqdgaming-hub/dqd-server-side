import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { activityBus } from "../lib/api";
import { LogoMark } from "./ui";

/** Branded loader: logo inside a spinning gradient ring + bouncing dots. Use `full` for whole-page waits. */
export function BrandLoader({ label = "Loading", full = false, size = 64 }) {
  return (
    <div className={`brand-loader ${full ? "full" : ""}`} role="status" aria-live="polite">
      <div className="bl-ring" style={{ width: size + 22, height: size + 22 }}>
        <span className="bl-spin" />
        <span className="bl-logo" style={{ width: size, height: size, display: "grid", placeItems: "center" }}>
          <LogoMark size={Math.round(size * 0.62)} />
        </span>
      </div>
      <div className="bl-label">
        {label}
        <span className="bl-dots"><i /><i /><i /></span>
      </div>
    </div>
  );
}

/** Thin progress bar along the top while any API request is running (saves, bookings, uploads…). */
export function TopProgress() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let timer;
    const on = (e) => {
      clearTimeout(timer);
      // small delay so instant requests don't flash the bar
      if (e.detail > 0) timer = setTimeout(() => setBusy(true), 120);
      else setBusy(false);
    };
    activityBus.addEventListener("change", on);
    return () => { clearTimeout(timer); activityBus.removeEventListener("change", on); };
  }, []);
  return (
    <AnimatePresence>
      {busy && (
        <motion.div className="top-progress" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { delay: 0.15 } }} aria-hidden="true">
          <span />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
