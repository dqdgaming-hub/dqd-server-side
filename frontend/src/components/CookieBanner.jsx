import { AnimatePresence, motion } from "framer-motion";
import { Cookie } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getConsent, loadAnalytics, OPEN_SETTINGS_EVENT, setConsent } from "../lib/consent";

/**
 * Cookie banner: Accept and Reject are the same size and style. Shown until the visitor chooses;
 * reopened from the footer's "Cookie settings". Sits above the mobile dock so neither covers the other.
 */
export default function CookieBanner() {
  const [open, setOpen] = useState(() => getConsent() === null);
  const current = getConsent();

  useEffect(() => {
    loadAnalytics(); // returning visitor who already accepted
    const show = () => setOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, show);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, show);
  }, []);

  const choose = (choice) => { setConsent(choice); setOpen(false); };

  return (
    <AnimatePresence>
      {open && (
        <motion.section className="cookie-bar" role="dialog" aria-modal="false" aria-labelledby="cookie-title" aria-describedby="cookie-text"
          initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
          <div className="cookie-head">
            <span className="cookie-ic" aria-hidden="true"><Cookie size={18} /></span>
            <h2 id="cookie-title">Cookies & tracking</h2>
          </div>
          <p id="cookie-text" className="text-2">
            We use essential storage to keep you signed in and remember your theme. With your OK we also save a visitor ID
            to count visits and improve the site. <Link to="/privacy" className="cookie-link">Privacy policy</Link>
            {current && <> · You chose: <b>{current === "accepted" ? "Accept" : "Reject"}</b></>}
          </p>
          <div className="cookie-actions">
            <button type="button" className="btn" onClick={() => choose("rejected")}>Reject</button>
            <button type="button" className="btn" onClick={() => choose("accepted")}>Accept</button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
