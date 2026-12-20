import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellRing, Cake, ChevronDown, ChevronRight, Coins, Compass, Ellipsis, Paperclip, Grid2x2, Home, LogOut, MessageCircle, Moon, Search, Sun, UserRoundPen, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api, download } from "../lib/api";
import { timeAgo } from "../lib/format";
import { CONTACT, whatsappLink } from "../lib/constants";
import { useAuth, useTheme } from "../lib/context";
import { keyboardOpen, subscribeKeyboard } from "../lib/keyboard";
import { replayTour } from "../lib/tour";
import { SeasonBanner, SeasonEffectsToggle } from "./Season";
import { Avatar, Info, Logo, Modal } from "./ui";
import PageHelp from "./PageHelp";
import Tour from "./Tour";

const isActive = (item, path) => (item.end ? path === item.to : path === item.to || path.startsWith(item.to + "/"));

/** True while a phone's on-screen keyboard is open (tracked once for the whole app in lib/keyboard.js). */
function useKeyboardOpen() {
  const [open, setOpen] = useState(keyboardOpen);
  useEffect(() => subscribeKeyboard(setOpen), []);
  return open;
}

/** Fun level from loyalty points (players only; purely cosmetic). */
export function playerLevel(points = 0) {
  const names = ["Rookie", "Challenger", "Pro", "Elite", "Champion", "Legend"];
  const lvl = Math.floor(points / 100) + 1;
  return { level: lvl, name: names[Math.min(names.length - 1, lvl - 1)], progress: points % 100 };
}

/* ───────── staff birthdays: pop-up on screen + bell list ───────── */
function useStaffBirthdays(enabled) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => api.get("/admin/staff-birthdays", { silent: true }).then((r) => alive && setData(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 30 * 60 * 1000); // re-check every 30 min (crosses midnight on long shifts)
    return () => { alive = false; clearInterval(t); };
  }, [enabled]);
  return data;
}

const CONFETTI = ["#29AAE4", "#FFD369", "#FF8FAB", "#8BE37A", "#B58CF2", "#FFFFFF"];

function BirthdayPopup({ people, onClose }) {
  const p = people[0];
  const pieces = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.4, rot: Math.random() * 360,
    color: CONFETTI[i % CONFETTI.length], w: 6 + Math.random() * 6,
  })), []);
  return (
    <motion.div className="bday-pop" role="alertdialog" aria-label={`${p.first_name || p.name}'s birthday`}
      initial={{ opacity: 0, y: 40, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.95 }}
      transition={{ type: "spring", bounce: 0.3, duration: 0.6 }}>
      <div className="bday-confetti" aria-hidden="true">
        {pieces.map((c, i) => <i key={i} style={{ left: `${c.left}%`, background: c.color, width: c.w, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, rotate: `${c.rot}deg` }} />)}
      </div>
      <button className="btn icon sm ghost bday-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
      <div className="bday-avatars">
        {people.slice(0, 3).map((x) => <Avatar key={x.id} user={x} size={people.length > 1 ? 64 : 88} ring />)}
      </div>
      <div className="eyebrow"><Cake size={13} style={{ verticalAlign: -2 }} /> Team birthday</div>
      <h3 className="bday-title">
        {people.length === 1 ? <>It's {p.first_name || p.name}'s birthday!</> : <>{people.length} birthdays today!</>}
      </h3>
      <p className="muted" style={{ marginTop: 6 }}>
        {people.length === 1
          ? <>{p.name} {p.role === "super_admin" ? "(Super Admin)" : "(Staff)"} turns {p.turning} today. Say happy birthday when you see them!</>
          : people.map((x) => x.first_name || x.name).join(", ") + " are celebrating today. Send them some love!"}
      </p>
      <button className="btn primary" style={{ marginTop: 14 }} onClick={onClose}><Cake size={16} /> Got it — I'll wish them</button>
    </motion.div>
  );
}

function StaffBirthdays({ data }) {
  const key = `dqd-bday-seen-${new Date().toISOString().slice(0, 10)}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!data?.today?.length) return;
    try { if (localStorage.getItem(key) === data.today.map((p) => p.id).join(",")) return; } catch { /* ignore */ }
    const t = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(t);
  }, [data, key]);
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(key, data.today.map((p) => p.id).join(",")); } catch { /* ignore */ }
  };
  return <AnimatePresence>{open && <BirthdayPopup people={data.today} onClose={close} />}</AnimatePresence>;
}

/** Players: messages from the team (and festival wishes) — unread dot, mark read, attachments. */
/** Header icon buttons. On phones and tablets they fold behind one "more" button (a dot on it flags unread items); desktop shows them all. */
function HeaderTools({ children }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  return (
    <div className={`hdr-tools ${open ? "open" : ""}`}>
      <div className="hdr-tools-items">{children}</div>
      <button type="button" className="btn icon theme-toggle hdr-tools-toggle" data-tour="tools" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label={open ? "Hide quick buttons" : "Show help, notifications and more"} title={open ? "Hide" : "More"}>
        {open ? <X size={18} /> : <Ellipsis size={18} />}
      </button>
    </div>
  );
}

function PlayerBell() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const ref = useRef(null);
  const load = useCallback(() => api.get("/me/notifications", { silent: true }).then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const [full, setFull] = useState(null); // a long message opened in its own window
  const read = async (id) => { await api.post("/me/notifications/read", id ? { id } : {}, { silent: true }).catch(() => {}); load(); };
  const items = data?.results || [];
  const unread = data?.unread || 0;
  // More than fits in the two-line preview: open it in a window instead of squeezing it into the menu.
  const isLong = (n) => (n.body || "").length > 110 || (n.body || "").split("\n").length > 2;
  const openNote = (n) => {
    if (!n.read) read(n.id);
    if (isLong(n)) { setFull(n); setOpen(false); } else setExpanded(expanded === n.id ? null : n.id);
  };
  return (
    <div className="bell" ref={ref} data-tour="bell">
      <button className="btn icon theme-toggle" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} aria-expanded={open}>
        <Bell size={18} />{unread > 0 && <span className="bell-dot">{unread > 9 ? "9+" : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="bell-menu notes" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            <div className="bell-head row between"><span>Messages</span>{unread > 0 && <button className="bell-link" onClick={() => read()}>Mark all read</button>}</div>
            <div className="notes-list">
              {items.map((n) => (
                <div key={n.id} className={`note-row ${n.read ? "" : "unread"}`}>
                  <button type="button" className="note-main" onClick={() => openNote(n)} aria-expanded={isLong(n) ? undefined : expanded === n.id}
                    aria-haspopup={isLong(n) ? "dialog" : undefined}>
                    <span className="note-ic"><BellRing size={15} /></span>
                    <span className="note-text"><b>{n.title}</b><small className={expanded === n.id ? "open" : ""}>{n.body}</small>
                      <em>{timeAgo(n.created_at)}{isLong(n) && <span className="note-more"> · Read more <ChevronRight size={11} /></span>}</em></span>
                  </button>
                  {(n.attachment || n.link) && expanded === n.id && (
                    <div className="note-actions">
                      {n.attachment && <button className="btn sm" onClick={() => download(`/me/notifications/${n.id}/attachment`, n.attachment.name)}><Paperclip size={13} /> {n.attachment.name}</button>}
                      {n.link && <a className="btn sm primary" href={n.link}>Open</a>}
                    </div>
                  )}
                </div>
              ))}
              {!items.length && <p className="hint" style={{ padding: "6px 12px 12px" }}>No messages yet. Offers and festival wishes from the team show up here.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Modal open={!!full} onClose={() => setFull(null)} icon={<BellRing size={18} />} title={full?.title} subtitle={full ? timeAgo(full.created_at) : ""}
        footer={full && (full.attachment || full.link) ? <>
          {full.attachment && <button className="btn" onClick={() => download(`/me/notifications/${full.id}/attachment`, full.attachment.name)}><Paperclip size={14} /> {full.attachment.name}</button>}
          {full.link && <a className="btn primary" href={full.link}>Open</a>}
        </> : null}>
        <p className="note-full">{full?.body}</p>
      </Modal>
    </div>
  );
}

function BellMenu({ data }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const today = data?.today || [];
  const soon = data?.soon || [];
  const count = today.length + (data?.me_today ? 1 : 0);
  return (
    <div className="bell" ref={ref} data-tour="bell">
      <button className="btn icon theme-toggle" onClick={() => setOpen((o) => !o)} aria-label="Notifications" aria-expanded={open}>
        <Bell size={18} />{count > 0 && <span className="bell-dot">{count}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="bell-menu" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            <div className="bell-head">Team birthdays</div>
            {data?.me_today && <div className="bell-row me"><Cake size={16} /><span><b>Happy birthday to you!</b><small>Check your inbox — the team sent a wish.</small></span></div>}
            {today.map((p) => <div key={p.id} className="bell-row"><Avatar user={p} size={34} /><span><b>{p.name}</b><small>Birthday today · turns {p.turning}</small></span></div>)}
            {soon.map((p) => <div key={p.id} className="bell-row"><Avatar user={p} size={34} /><span><b>{p.name}</b><small>In {p.days_to_go} day{p.days_to_go > 1 ? "s" : ""} · {new Date(p.next).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></span></div>)}
            {!today.length && !soon.length && !data?.me_today && <p className="hint" style={{ padding: "6px 12px 12px" }}>No team birthdays this week.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────── admin quick find (jump to any section) ───────── */
function QuickFind({ items }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const nav = useNavigate();
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const list = items.filter((i) => i.to !== "/" && (i.label + " " + (i.group || "")).toLowerCase().includes(q.toLowerCase()));
  const go = (to) => { setOpen(false); setQ(""); nav(to); };
  return (
    <>
      <button className="quick-find" data-tour="find" onClick={() => setOpen(true)}><Search size={15} /><span>Jump to…</span><kbd className="kbd">Ctrl K</kbd></button>
      <Modal open={open} onClose={() => setOpen(false)} title="Jump to a section" icon={<Search size={18} />}>
        <input className="input" autoFocus placeholder="Bookings, menu, birthdays…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && list[0] && go(list[0].to)} />
        <div className="qf-list">
          {list.map(({ to, label, icon: I, group }) => (
            <button key={to} className="qf-item" onClick={() => go(to)}><I size={17} /><span>{label}</span>{group && <small>{group}</small>}<ChevronRight size={15} /></button>
          ))}
          {!list.length && <p className="hint" style={{ padding: 10 }}>Nothing matches “{q}”.</p>}
        </div>
      </Modal>
    </>
  );
}

/* ───────── avatar menu: theme, edit profile, website, sign out ───────── */
function ProfileMenu({ user, profileTo, onSignOut, levelText }) {
  const [open, setOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const ref = useRef(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const off = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", off);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc); };
  }, [open]);
  const setTheme = (t) => t !== theme && toggle();
  return (
    <div className="pmenu" ref={ref}>
      <button type="button" className={`pmenu-btn ${open ? "on" : ""}`} data-tour="profile" onClick={() => setOpen((o) => !o)} aria-label="Account menu" aria-haspopup="menu" aria-expanded={open}>
        <Avatar user={user} size={36} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="pmenu-pop" role="menu" initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.16 }}>
            <div className="pmenu-head">
              <Avatar user={user} size={48} ring />
              <div style={{ minWidth: 0 }}>
                <b>{user?.full_name}</b>
                <small>{user?.email || user?.phone}</small>
                <span className="pmenu-chip">{levelText}</span>
              </div>
            </div>
            <div className="pmenu-label">Appearance</div>
            <div className="pmenu-theme" role="radiogroup" aria-label="Theme">
              <button type="button" role="radio" aria-checked={theme === "dark"} className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}><Moon size={15} /> Dark</button>
              <button type="button" role="radio" aria-checked={theme === "light"} className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}><Sun size={15} /> Light</button>
            </div>
            <SeasonEffectsToggle />
            <div className="pmenu-list">
              <Link role="menuitem" to={profileTo}><UserRoundPen size={17} /> Edit profile<ChevronRight size={15} /></Link>
              <Link role="menuitem" to="/"><Home size={17} /> Website home<ChevronRight size={15} /></Link>
              <button role="menuitem" type="button" onClick={() => { setOpen(false); replayTour(); }}><Compass size={17} /> Replay the tour</button>
              <button role="menuitem" type="button" className="danger" onClick={onSignOut}><LogOut size={17} /> Sign out</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Dashboard layout.
 *  Player portal: playful, app-like.  Admin console: dense, professional, with quick find + team notifications.
 *  Desktop: sidebar.  Phone: top app bar + bottom menu bar (4 items, the `fab` one raised in the middle) with a grouped "More" sheet. */
export default function DashShell({ items, label, audience = "user" }) {
  const { user, signOut } = useAuth();
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const admin = audience === "admin";
  const birthdays = useStaffBirthdays(admin);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    // glass title bar only once content scrolls underneath (passive listener, boolean state)
    const f = () => setStuck(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  useEffect(() => { setMore(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const groups = items.reduce((acc, it) => { (acc[it.group || ""] ||= []).push(it); return acc; }, {});
  const current = items.find((i) => isActive(i, loc.pathname));
  const named = Object.keys(groups).some(Boolean);
  // Sidebar sections are collapsed; the one you're in opens itself, click a heading to open another.
  const [openGroup, setOpenGroup] = useState(() => current?.group || Object.keys(groups)[0]);
  useEffect(() => { if (current?.group) setOpenGroup(current.group); }, [current?.group]);
  const inApp = items.filter((i) => i.to !== "/");
  // Phone bar: 4 tabs + "More". The main action (item marked `fab`) sits raised in the middle, if this person can use it.
  const fab = inApp.find((i) => i.fab);
  const others = inApp.filter((i) => i !== fab).slice(0, fab ? 3 : 4);
  const tabs = fab ? [...others.slice(0, 2), fab, ...others.slice(2)] : others;
  const rest = inApp.filter((i) => !tabs.includes(i));
  const keyboard = useKeyboardOpen();
  const restBadge = rest.reduce((n, i) => n + (Number(i.badge) || 0), 0);
  const restGroups = rest.reduce((acc, it) => { (acc[it.group || ""] ||= []).push(it); return acc; }, {});
  // "More" sheet (admin): one category open at a time, like the sidebar; it opens on the one holding the current page.
  const [moreGroup, setMoreGroup] = useState(null);
  const openMore = () => { setMoreGroup(current?.group && restGroups[current.group] ? current.group : Object.keys(restGroups)[0]); setMore(true); };
  const out = async () => { await signOut(); nav("/"); };
  const lvl = playerLevel(user?.loyalty_points);
  const profileTo = inApp.find((i) => /profile/.test(i.to))?.to || "#";

  return (
    <div className={`dash dash-${audience}`}>
      <aside className="dash-side hide-sm" data-tour="nav">
        <div className="stack" style={{ gap: 4, height: "100%" }}>
          <Link to="/" className="dash-brand"><Logo size={32} /></Link>
          {admin ? (
            <div className="console-tag"><span className="dot" style={{ color: "var(--success)" }} /> {label} console</div>
          ) : (
            <Link to={profileTo} className="player-card">
              <Avatar user={user} size={52} ring />
              <div style={{ minWidth: 0 }}>
                <b>{user?.first_name || user?.full_name}</b>
                <span className="player-lvl">Lv {lvl.level} · {lvl.name}</span>
                <span className="player-xp"><i style={{ width: `${lvl.progress}%` }} /></span>
              </div>
            </Link>
          )}
          <nav style={{ flex: 1, overflowY: "auto", marginTop: 6 }} aria-label={`${label} menu`}>
            {Object.entries(groups).map(([g, list]) => {
              const collapsible = named && !!g;
              const isOpen = !collapsible || openGroup === g;
              const hasActive = list.some((i) => isActive(i, loc.pathname));
              const badges = list.reduce((n, i) => n + (Number(i.badge) || 0), 0);
              const links = list.map(({ to, label: l, icon: I, end, badge, fab: main }) => (
                <NavLink key={to} to={to} end={end} className={({ isActive: a }) => `side-link ${a ? "on" : ""}`} data-tour={main ? "main" : undefined}>
                  {({ isActive: a }) => (
                    <>
                      {a && <motion.span layoutId={`side-${label}`} className="side-bg" transition={{ type: "spring", bounce: 0.18, duration: 0.4 }} />}
                      <I size={admin ? 17 : 19} /><span style={{ flex: 1 }}>{l}</span>
                      {badge ? <span className="pill warn" style={{ padding: "1px 8px", fontSize: 11 }}>{badge}</span> : null}
                    </>
                  )}
                </NavLink>
              ));
              return (
                <div key={g} className={`side-group ${collapsible ? "fold" : ""} ${isOpen ? "open" : ""}`}>
                  {collapsible ? (
                    <button type="button" className={`side-group-btn ${hasActive ? "has-active" : ""}`} aria-expanded={isOpen} onClick={() => setOpenGroup(isOpen ? null : g)}>
                      <span>{g}</span>
                      {!isOpen && badges > 0 && <span className="side-group-badge">{badges}</span>}
                      {!isOpen && hasActive && <span className="side-group-dot" aria-hidden="true" />}
                      <small className="side-group-count">{list.length}</small>
                      <ChevronDown size={14} className="side-group-caret" />
                    </button>
                  ) : g && <div className="side-group-label">{g}</div>}
                  {collapsible ? (
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div key="links" className="side-group-links" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.4, 0, 0.2, 1] }}>
                          {links}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  ) : links}
                </div>
              );
            })}
          </nav>
          {!admin && (
            <a className="help-card" href={whatsappLink("Hi DQD! I need help with my booking.", CONTACT.whatsapp)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} /><span><b>Need a hand?</b><small>Chat with us on WhatsApp</small></span>
            </a>
          )}
          <div className="side-user">
            <Avatar user={user} size={36} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user?.full_name}</div>
              <div className="hint" style={{ fontSize: 12, textTransform: "capitalize" }}>{admin ? user?.role?.replace("_", " ") : <><Coins size={11} style={{ verticalAlign: -1 }} /> {user?.loyalty_points || 0} points</>}</div>
            </div>
            <button className="btn icon sm ghost" onClick={out} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="dash-main">
        {/* phone: top app bar */}
        <header className={`dash-mbar ${stuck ? "stuck" : ""}`}>
          <Link to="/" aria-label="Website home"><Logo size={30} word={false} /></Link>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="hint" style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>{admin ? `${label} console` : `Lv ${lvl.level} · ${lvl.name}`}</div>
            <div style={{ fontWeight: 700, fontFamily: "var(--display)", fontSize: 19, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{current?.label || "Dashboard"}</div>
          </div>
          <HeaderTools>
            <PageHelp title={current?.label} audience={audience} />
            {admin ? <BellMenu data={birthdays} /> : <PlayerBell />}
          </HeaderTools>
          <ProfileMenu user={user} profileTo={profileTo} onSignOut={out} levelText={admin ? `${label} console` : `Lv ${lvl.level} · ${lvl.name} · ${user?.loyalty_points || 0} pts`} />
        </header>

        {/* desktop: page title bar */}
        <header className={`dash-top ${stuck ? "stuck" : ""}`}>
          <div style={{ minWidth: 0 }}>
            {admin && <div className="crumbs">{label} <ChevronRight size={12} /> {current?.group || "Overview"}</div>}
            <h1>{current?.label || "Dashboard"}</h1>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {admin && <QuickFind items={items} />}
            <HeaderTools>
              <PageHelp title={current?.label} audience={audience} />
              {admin ? <BellMenu data={birthdays} /> : <PlayerBell />}
              <Link to="/" className="btn icon theme-toggle" aria-label="Website home" title="Website"><Home size={18} /></Link>
            </HeaderTools>
            <ProfileMenu user={user} profileTo={profileTo} onSignOut={out} levelText={admin ? `${label} console` : `Lv ${lvl.level} · ${lvl.name} · ${user?.loyalty_points || 0} pts`} />
          </div>
        </header>

        <SeasonBanner audience={audience} />
        <AnimatePresence mode="wait">
          <motion.div key={loc.pathname} className="dash-content" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* phone: bottom menu bar (slides away while the on-screen keyboard is open, so it never covers a field) */}
      <nav className={`dash-tabs ${keyboard ? "kb" : ""}`} data-tour="nav" aria-label={`${label} quick menu`} aria-hidden={keyboard || undefined}>
        {tabs.map((it) => {
          const on = isActive(it, loc.pathname);
          const I = it.icon;
          return (
            <NavLink key={it.to} to={it.to} end={it.end} className={`dash-tab ${it.fab ? "fab" : ""} ${on ? "on" : ""}`} title={it.label} data-tour={it.fab ? "main" : undefined}
              aria-current={on ? "page" : undefined} tabIndex={keyboard ? -1 : undefined}
              onClick={() => on && window.scrollTo({ top: 0, behavior: "smooth" })}>
              <span className="tab-ic">
                {on && !it.fab && <motion.span layoutId={`tab-${label}`} className="tab-pill" transition={{ type: "spring", bounce: 0.25, duration: 0.45 }} />}
                <I size={it.fab ? 22 : 20} strokeWidth={on || it.fab ? 2.3 : 2} />
                {Number(it.badge) > 0 && <span className="tab-badge">{it.badge > 9 ? "9+" : it.badge}</span>}
              </span>
              <span className="tab-label">{it.short || it.label.split(" ")[0]}</span>
            </NavLink>
          );
        })}
        {rest.length > 0 && (() => {
          const on = more || rest.some((i) => isActive(i, loc.pathname));
          return (
            <button type="button" className={`dash-tab ${on ? "on" : ""}`} onClick={openMore} aria-haspopup="dialog" aria-expanded={more}
              aria-label={`More${restBadge ? ` (${restBadge} new)` : ""}`} tabIndex={keyboard ? -1 : undefined}>
              <span className="tab-ic">
                {on && <motion.span layoutId={`tab-${label}`} className="tab-pill" transition={{ type: "spring", bounce: 0.25, duration: 0.45 }} />}
                <Grid2x2 size={20} strokeWidth={on ? 2.3 : 2} />
                {restBadge > 0 && <span className="tab-badge">{restBadge > 9 ? "9+" : restBadge}</span>}
              </span>
              <span className="tab-label" aria-hidden="true">More</span>
            </button>
          );
        })()}
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title={`${label} menu`} subtitle={user?.full_name}>
        <div className="more-sheet">
          {/* Named sections (admin) fold like the sidebar, plus an always-open "Account" section; a plain list (players) stays one grid. */}
          {[...Object.entries(restGroups), ...(Object.keys(restGroups).some(Boolean) ? [["Account", []]] : [])].map(([g, list], idx, all) => {
            const fold = !!g && g !== "Account";
            const isOpen = !fold || moreGroup === g;
            const hasActive = list.some((i) => isActive(i, loc.pathname));
            const badges = list.reduce((n, i) => n + (Number(i.badge) || 0), 0);
            const gridId = `more-${idx}`;
            const grid = (
              <div className="more-grid" id={gridId}>
                {list.map(({ to, label: l, icon: I, end, badge }) => (
                  <NavLink key={to} to={to} end={end} className={({ isActive: a }) => (a ? "on" : "")}>
                    <span className="more-ic"><I size={17} /></span><span className="more-text">{l}</span>
                    {Number(badge) > 0 && <span className="pill warn more-badge">{badge}</span>}
                  </NavLink>
                ))}
                {idx === all.length - 1 && <>
                  <Link to="/"><span className="more-ic"><Home size={17} /></span><span className="more-text">Website</span></Link>
                  <button type="button" className="danger" onClick={out}><span className="more-ic"><LogOut size={17} /></span><span className="more-text">Sign out</span></button>
                </>}
              </div>
            );
            return (
              <section key={g} className={`more-group ${fold ? "fold" : ""} ${isOpen ? "open" : ""}`}>
                {fold ? (
                  <button type="button" className={`more-head ${hasActive ? "has-active" : ""}`} aria-expanded={isOpen} aria-controls={gridId}
                    onClick={() => setMoreGroup(isOpen ? null : g)}>
                    <span className="more-head-label">{g}</span>
                    {hasActive && !isOpen && <span className="side-group-dot" aria-label="Current page is here" />}
                    {badges > 0 && <span className="pill warn more-badge" aria-label={`${badges} new`}>{badges > 99 ? "99+" : badges}</span>}
                    <small className="more-head-count" aria-label={`${list.length} sections`}>{list.length}</small>
                    <ChevronDown size={16} className="more-head-caret" aria-hidden="true" />
                  </button>
                ) : g && <h4 className="more-label">{g}</h4>}
                {fold ? (
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div key="grid" className="more-fold" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.4, 0, 0.2, 1] }}>
                        {grid}
                      </motion.div>
                    )}
                  </AnimatePresence>
                ) : grid}
              </section>
            );
          })}
        </div>
      </Modal>

      {admin && birthdays && <StaffBirthdays data={birthdays} />}
      <Tour audience={audience} />
    </div>
  );
}

/** KPI tile. `info` (optional) adds an ⓘ button whose popover explains the number. */
export function Stat({ icon: I, label, value, hint, tone = "ice", i = 0, info }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -2 }} className="card stat">
      <div className="row between">
        <span className="stat-label">{label}{info && <Info wide label={`About: ${typeof label === "string" ? label : "this number"}`}>{info}</Info>}</span>
        {I && <span className="stat-ico" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}><I size={17} /></span>}
      </div>
      <div className="stat-value mono">{value}</div>
      {hint && <div className="hint" style={{ marginTop: 2 }}>{hint}</div>}
    </motion.div>
  );
}
