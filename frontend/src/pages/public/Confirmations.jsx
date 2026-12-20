import { motion } from "framer-motion";
import { ArrowRight, CalendarPlus, Check, Gift, LayoutDashboard, MessageCircle, PartyPopper, PhoneCall, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { CONTACT } from "../../lib/constants";
import { useAuth, useSite } from "../../lib/context";
import { clean, fmtDate, fmtTime, inr } from "../../lib/format";
import { useSeo } from "../../lib/seo";

/**
 * Confirmation pages with their own URLs, so analytics can count sign-ups and bookings:
 *   /welcome                   after creating an account
 *   /booking/confirmed/:code   after a signed-in player books
 *   /booking/requested         after a guest sends a WhatsApp booking request
 */
function Done({ icon: Icon = Check, tone = "var(--primary)", title, children }) {
  return (
    <section className="container" style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "40px 16px" }}>
      <motion.div className="card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        style={{ width: "100%", maxWidth: 560, minWidth: 0, padding: "32px 20px", textAlign: "center" }}>
        <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.45, delay: 0.1 }}
          style={{ width: 80, height: 80, borderRadius: 26, margin: "0 auto 18px", display: "grid", placeItems: "center", background: tone, color: "var(--on-primary)", boxShadow: "var(--glow)" }}>
          <Icon size={38} aria-hidden="true" />
        </motion.div>
        <h1 style={{ fontSize: "clamp(28px, 6vw, 38px)", textTransform: "uppercase" }}>{title}</h1>
        {children}
      </motion.div>
    </section>
  );
}

function CallUs() {
  const { site } = useSite() || {};
  const phone = site?.phone || CONTACT.phone;
  return (
    <p className="hint" style={{ marginTop: 18 }}>
      <PhoneCall size={14} style={{ verticalAlign: -2 }} aria-hidden="true" /> Questions? Call <a href={`tel:${phone.replace(/\s/g, "")}`} className="auth-link">{phone}</a>
    </p>
  );
}

export function WelcomePage() {
  const { user, ready } = useAuth();
  useSeo({ title: "Welcome to DQD", noindex: true });
  if (ready && !user) return <Navigate to="/signup" replace />;
  return (
    <Done icon={PartyPopper} title={`Welcome${user?.first_name ? `, ${user.first_name}` : ""}!`}>
      <p className="muted" style={{ margin: "10px auto 22px", maxWidth: 420 }}>
        Your account is ready. You'll earn loyalty points on every completed booking and get a treat on your birthday.
      </p>
      <div className="row done-actions" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        <Link to="/dashboard/book" className="btn primary lg"><CalendarPlus size={18} /> Book your first session</Link>
        <Link to="/dashboard" className="btn lg"><LayoutDashboard size={18} /> Go to my dashboard</Link>
      </div>
      <p className="hint" style={{ marginTop: 18 }}><Gift size={14} style={{ verticalAlign: -2 }} aria-hidden="true" /> We've sent a welcome email to {user?.email || "your inbox"}.</p>
    </Done>
  );
}

export function BookingConfirmedPage() {
  const { code } = useParams();
  const { state } = useLocation();
  const { user, ready } = useAuth();
  const [booking, setBooking] = useState(state?.booking?.code === code ? state.booking : null);
  const [missing, setMissing] = useState(false);
  useSeo({ title: "Booking placed", noindex: true });
  useEffect(() => {
    if (booking || !user) return;
    api.get("/me/bookings").then((r) => {
      const b = r.data.find((x) => x.code === code);
      if (b) setBooking(b); else setMissing(true);
    }).catch(() => setMissing(true));
  }, [booking, user, code]);
  if (ready && !user) return <Navigate to="/login" replace state={{ from: `/dashboard/bookings` }} />;
  if (missing) return <Navigate to="/dashboard/bookings" replace />;
  const approved = booking?.status === "approved";
  return (
    <Done icon={approved ? Check : Ticket} title={approved ? "Booking confirmed!" : "Booking placed!"}>
      {!booking ? <Skeleton h={120} /> : (
        <>
          <p className="muted" style={{ margin: "10px 0 4px" }}>Booking ID <b className="gradient-text mono" style={{ fontSize: 18 }}>{booking.code}</b></p>
          <div className="card" style={{ margin: "14px auto 18px", padding: 14, maxWidth: 400, textAlign: "left", background: "var(--surface-2)" }}>
            <b>{clean(booking.item_title || "")}</b>
            <div className="hint">{fmtDate(booking.start_at, { weekday: "short", day: "numeric", month: "short" })} · {fmtTime(booking.start_at)} – {fmtTime(booking.end_at)}</div>
            <div className="hint">{booking.players} player{booking.players === 1 ? "" : "s"} · {inr(booking.total)} (pay at the venue)</div>
          </div>
          <p className="muted" style={{ maxWidth: 420, margin: "0 auto 20px" }}>
            {approved ? "Your e-ticket with the QR code has been emailed." : "We'll approve it shortly and email your PDF ticket with a QR code."}
          </p>
          <div className="row done-actions" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
            <Link to="/dashboard/bookings" className="btn primary lg"><Ticket size={18} /> View my bookings</Link>
            <Link to="/dashboard/book" className="btn lg">Book another <ArrowRight size={16} /></Link>
          </div>
        </>
      )}
      <CallUs />
    </Done>
  );
}

export function BookingRequestedPage() {
  const { state } = useLocation();
  useSeo({ title: "Booking request sent", noindex: true });
  return (
    <Done icon={MessageCircle} tone="#25D366" title="Almost there!">
      <p className="muted" style={{ margin: "10px auto 20px", maxWidth: 440 }}>
        {state?.item ? <>Your request for <b>{clean(state.item)}</b> is ready in WhatsApp. </> : "Your booking request is ready in WhatsApp. "}
        Just press send. Our team will reply to confirm your slot.
      </p>
      <div className="row done-actions" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        {state?.url && <a className="btn whatsapp lg" href={state.url} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> Open WhatsApp again</a>}
        <Link to="/signup" className="btn lg">Create an account for e-tickets & points</Link>
      </div>
      <CallUs />
    </Done>
  );
}
