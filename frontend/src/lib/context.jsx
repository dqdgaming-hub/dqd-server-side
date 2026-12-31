import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, healthBus, tokens } from "./api";
import { LIMITS } from "./constants";
import { previewKey } from "./season";

/* ───────────── theme ───────────── */
const ThemeCtx = createContext(null);
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#5C6368" : "#E6E9EB");
  }, [theme]);
  // Graphite (dark) is the signature look; visitors can switch to Paper (light) and the choice is remembered.
  const toggle = useCallback(() => setTheme((t) => {
    const next = t === "dark" ? "light" : "dark";
    try { localStorage.setItem("dqd-theme", next); } catch { /* ignore */ }
    return next;
  }), []);
  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>;
}
export const useTheme = () => useContext(ThemeCtx);

/* ───────────── toasts ───────────── */
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, tone = "ok") => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200);
  }, []);
  const toast = useMemo(() => ({ ok: (t) => push(t, "ok"), error: (t) => push(t, "error") }), [push]);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} className={`toast ${t.tone}`} initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.96 }}>
              {t.tone === "ok" ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ───────────── auth ───────────── */
const AuthCtx = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onUser = (e) => setUser(e.detail);
    window.addEventListener("dqd-user", onUser);
    let loading = false;
    let loaded = false;
    const fetchMe = () => {
      if (loading || loaded || !tokens.get()) return;
      loading = true;
      api.get("/auth/me").then((r) => { loaded = true; setUser(r.data); }).catch(() => {}).finally(() => { loading = false; setReady(true); });
    };
    if (tokens.get()) fetchMe(); else setReady(true);
    // If the server was down at page load, pick the session back up as soon as it returns.
    healthBus.addEventListener("up", fetchMe);
    return () => { window.removeEventListener("dqd-user", onUser); healthBus.removeEventListener("up", fetchMe); };
  }, []);

  const signIn = useCallback((payload) => {
    tokens.set({ access: payload.access, refresh: payload.refresh });
    setUser(payload.user);
    return payload.user;
  }, []);

  const signOut = useCallback(async () => {
    const t = tokens.get();
    try { if (t?.refresh) await api.post("/auth/logout", { refresh: t.refresh }); } catch { /* ignore */ }
    tokens.set(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (key) => !!user && (user.role === "super_admin" || (user.role === "admin" && (user.permissions || []).includes(key))),
    [user]
  );
  const value = useMemo(() => ({ user, setUser, ready, signIn, signOut, can, isStaff: user && user.role !== "user" }), [user, ready, signIn, signOut, can]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

/* ───────────── site info + server health + season ───────────── */
const SiteCtx = createContext(null);
export function SiteProvider({ children }) {
  const [site, setSite] = useState(null);
  const [down, setDown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [offline, setOffline] = useState(() => navigator.onLine === false);
  const asking = useRef(false);

  /** One lost request is not an outage (weak signal, an ad blocker): ask the server twice before showing the "short break" page. */
  const verify = useCallback(async () => {
    if (asking.current || navigator.onLine === false) return;
    asking.current = true;
    let alive = false;
    for (let i = 0; i < 2 && !alive; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1500));
      try { await api.get("/health", { timeout: 8000, silent: true, probe: true }); alive = true; } catch (e) { alive = !!e.response && e.response.status < 500; }
    }
    asking.current = false;
    setDown(!alive && navigator.onLine !== false);
  }, []);

  const load = useCallback(async () => {
    setChecking(true);
    try {
      const r = await api.get("/site", { silent: true, probe: true });
      setSite(r.data);
      setDown(false);
      return true;
    } catch (e) {
      if (!e.response || e.response.status >= 500) await verify();
      return false;
    } finally {
      setChecking(false);
    }
  }, [verify]);

  useEffect(() => {
    load();
    const up = () => setDown(false);
    const lost = () => setOffline(true);
    const back = () => { setOffline(false); load(); };
    healthBus.addEventListener("trouble", verify);
    healthBus.addEventListener("up", up);
    window.addEventListener("offline", lost);
    window.addEventListener("online", back);
    return () => {
      healthBus.removeEventListener("trouble", verify);
      healthBus.removeEventListener("up", up);
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", back);
    };
  }, [load, verify]);

  // keep the live open/closed status and season fresh while the tab is visible
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) api.get("/site", { silent: true }).then((r) => setSite(r.data)).catch(() => {}); }, 120000);
    return () => clearInterval(t);
  }, []);

  // ?season=onam: look at a festival early. Only this tab changes; ?season=off (or closing the tab) goes back.
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    let store = null;
    try { store = window.sessionStorage; } catch { /* storage blocked */ }
    const key = previewKey(window.location.search, store);
    if (key) api.get("/season", { params: { preview: key }, silent: true }).then((r) => setPreview(r.data.season)).catch(() => {});
  }, []);

  // while down, quietly retry every 15s
  useEffect(() => {
    if (!down) return;
    const t = setInterval(load, LIMITS.serverRetryMs);
    return () => clearInterval(t);
  }, [down, load]);

  return <SiteCtx.Provider value={{ site, down, offline, checking, retry: load, season: preview || site?.season || null, googleId: site?.google_client_id || "" }}>{children}</SiteCtx.Provider>;
}
export const useSite = () => useContext(SiteCtx);
