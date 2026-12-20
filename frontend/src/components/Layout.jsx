import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ArrowRight, CalendarDays, CalendarPlus, Gamepad2, Home, LayoutDashboard, LogIn, Mail, MapPin, Moon, Phone, Radio, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth, useSite, useTheme } from "../lib/context";
import { BRAND, CONTACT, FOOTER_COLUMNS, HOURS, NAV_LINKS } from "../lib/constants";
import { openHours } from "../lib/format";
import { trackVisit } from "../lib/visitor";
import { openConsentSettings } from "../lib/consent";
import { SocialLinks } from "./Social";
import { Avatar, Logo } from "./ui";

/** Graphite backdrop with static topographic contour lines (one SVG mask, no per-frame work). */
export function Ambient() {
  return <div className="ambient" aria-hidden="true" />;
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" className="btn icon theme-toggle" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title={theme === "dark" ? "Light mode" : "Dark mode"}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ duration: 0.18 }} style={{ display: "grid" }}>
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

const LINKS = NAV_LINKS;

function dashPath(user) {
  return user?.role === "user" ? "/dashboard" : "/admin";
}

/** Two-line burger that morphs into an X. */
export function Burger({ open, onClick }) {
  return (
    <button type="button" className="burger" onClick={onClick} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="m-menu">
      <i aria-hidden="true"><span /><span /></i>
    </button>
  );
}

const menuList = { show: { transition: { staggerChildren: 0.045, delayChildren: 0.08 } } };
const menuItem = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } } };

/** Full-screen phone/tablet menu: big condensed links over a contour field. */
export function MobileMenu({ open, onClose }) {
  const { user } = useAuth();
  const { site } = useSite() || {};
  const loc = useLocation();
  useEffect(() => { if (open) onClose(); }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div id="m-menu" className="m-menu topo topo-band" role="dialog" aria-modal="true" aria-label="Menu"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          <div className="m-menu-head">
            <Link to="/" aria-label="DQD Gaming Hub home" onClick={onClose}><Logo size={30} /></Link>
            <div className="row" style={{ gap: 8 }}>
              <ThemeToggle />
              <Burger open onClick={onClose} />
            </div>
          </div>
          <motion.ul className="m-menu-links" variants={menuList} initial="hidden" animate="show">
            {[{ to: "/", label: "Home" }, ...LINKS].map((l, i) => (
              <motion.li key={l.to} variants={menuItem}>
                <NavLink to={l.to} end={l.to === "/"} className={({ isActive }) => (isActive ? "on" : "")} onClick={onClose}>
                  <small>{String(i + 1).padStart(2, "0")}</small>{l.label}{l.live && <span className="live-dot big" aria-label="live" />}
                </NavLink>
              </motion.li>
            ))}
          </motion.ul>
          <motion.div className="m-menu-foot" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.35 }}>
            {user ? (
              <Link className="m-menu-user" to={dashPath(user)} onClick={onClose}>
                <Avatar user={user} size={44} />
                <span className="m-menu-user-text"><b>{user.full_name || user.first_name || "My account"}</b><small>{user.role === "user" ? "Open my dashboard" : "Open the admin console"}</small></span>
                <LayoutDashboard size={18} aria-hidden="true" />
              </Link>
            ) : (
              <Link className="btn primary lg block" to="/login" onClick={onClose}><LogIn size={18} /> Sign in / Create account</Link>
            )}
            <div className="m-menu-meta">
              <span>Open daily {openHours(site, HOURS)}</span>
              <SocialLinks site={site} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function Navbar() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    // Passive listener that only flips a boolean; React skips re-renders while the value is unchanged.
    const f = () => setScrolled(window.scrollY > 12);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={`site-nav ${scrolled ? "scrolled" : ""}`}>
      <div className="container">
        <nav className="nav-row" aria-label="Main">
          <Link to="/" aria-label="DQD Gaming Hub home"><Logo size={32} /></Link>
          <div className="nav-links">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav-link ${isActive ? "on" : ""} ${l.live ? "is-live" : ""}`}>{l.live && <span className="live-dot" aria-hidden="true" />}{l.label}</NavLink>
            ))}
          </div>
          <div className="nav-actions">
            <span className="nav-theme"><ThemeToggle /></span>
            {user ? (
              <Link className="btn primary sm nav-cta" to={dashPath(user)}><LayoutDashboard size={15} /> Dashboard</Link>
            ) : (
              <Link className="btn primary sm nav-cta" to="/login">Sign in <ArrowRight size={15} className="arrow" /></Link>
            )}
            <span className="nav-burger"><Burger open={open} onClick={() => setOpen((o) => !o)} /></span>
          </div>
        </nav>
      </div>
      <MobileMenu open={open} onClose={() => setOpen(false)} />
    </header>
  );
}

function BottomDock() {
  const { user } = useAuth();
  const items = [
    { to: "/", icon: Home, label: "Home", end: true },
    { to: "/games", icon: Gamepad2, label: "Games" },
    { to: "/events", icon: CalendarDays, label: "Events" },
    { to: "/live", icon: Radio, label: "Live" },
    user ? { to: dashPath(user), icon: LayoutDashboard, label: "Me" } : { to: "/login", icon: LogIn, label: "Sign in" },
  ];
  // Mobile-only sticky call to action: players go straight to booking, everyone else picks a game first.
  const bookTo = user?.role === "user" ? "/dashboard/book" : "/games";
  const links = items.map(({ to, icon: I, label, end }) => (
    <NavLink key={to} to={to} end={end} className={({ isActive }) => `dock-i ${isActive ? "on" : ""}`}>
      <I size={20} /><span>{label}</span>
    </NavLink>
  ));
  return (
    <nav className="dock" aria-label="Quick">
      {links.slice(0, 2)}
      <Link to={bookTo} className="dock-book" aria-label="Book a session"><CalendarPlus size={20} /><span>Book</span></Link>
      {links.slice(2)}
    </nav>
  );
}

function Footer() {
  const { site } = useSite() || {};
  const year = new Date().getFullYear();
  const cols = FOOTER_COLUMNS;
  return (
    <footer className="site-footer topo topo-band">
      <div className="container foot-inner">
        <div className="foot-grid">
          <div className="foot-brand">
            <Logo size={38} />
            <p className="muted">{BRAND.tagline} — PS5, VR, racing sims, PC eSports, board games and a private mini theatre.</p>
            <address className="foot-contact">
              <span className="foot-business">{site?.venue || BRAND.name}</span>
              <span><MapPin size={15} aria-hidden="true" /> {site?.address || CONTACT.address}</span>
              <a href={`mailto:${CONTACT.email}`} className="foot-a"><Mail size={15} aria-hidden="true" /> {CONTACT.email}</a>
              <a href={`tel:${(site?.phone || CONTACT.phone).replace(/\s/g, "")}`} className="foot-a"><Phone size={15} aria-hidden="true" /> {site?.phone || CONTACT.phone}</a>
            </address>
            <SocialLinks site={site} />
          </div>
          {cols.map((c) => (
            <nav key={c.h} className="foot-col" aria-label={c.h}>
              <h4>{c.h}</h4>
              <ul>
                {c.links.map(([to, label]) => <li key={to}><Link to={to} className="foot-a">{label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="foot-word" aria-hidden="true">DQD Gaming</div>
        <div className="foot-bottom muted">
          <span>© {year} {BRAND.name}, {BRAND.city}. All rights reserved.</span>
          <span>Open daily {openHours(site, HOURS)} · Play fair, play kind.</span>
          <button type="button" className="foot-a foot-cookie" onClick={openConsentSettings}>Cookie settings</button>
        </div>
      </div>
    </footer>
  );
}

function ScrollBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return <motion.div className="scroll-bar" style={{ scaleX }} aria-hidden="true" />;
}

export default function PublicLayout() {
  const loc = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); trackVisit(); }, [loc.pathname]);
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <ScrollBar />
      <Navbar />
      <main id="main">
        <AnimatePresence mode="wait">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
      <BottomDock />
    </>
  );
}
