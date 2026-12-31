import { useEffect, useState } from "react";
import { openStatus } from "../lib/format";

/** "Open now · till 3 AM" / "Opens today at 3 PM · till 3 AM" / "Closed today · reason" — re-checked every minute. */
export function OpenPill({ site, compact, className = "" }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const st = openStatus(site, now);
  return (
    <span className={`pill open-pill ${st.state} ${className}`} title={st.detail}>
      <span className={`dot ${st.state === "open" ? "live" : ""}`} />
      {st.label}{!compact && st.detail ? <span className="open-detail"> · {st.till || st.detail}</span> : null}
    </span>
  );
}
