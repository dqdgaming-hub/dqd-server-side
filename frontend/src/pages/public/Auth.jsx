import { GoogleLogin } from "@react-oauth/google";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarHeart, Check, Eye, EyeOff, Gamepad2, Headset, Joystick, KeyRound, Lock, Mail, Phone, ShieldCheck, Ticket, Trophy, User, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ThemeToggle } from "../../components/Layout";
import { Button, Field, Logo, LogoMark } from "../../components/ui";
import { api } from "../../lib/api";
import { LIMITS } from "../../lib/constants";
import { useAuth, useSite, useToast } from "../../lib/context";
import { useSeo } from "../../lib/seo";

export const homeFor = (u) => (u?.role === "user" ? "/dashboard" : "/admin");

/** Invisible field that only bots fill in — the server's firewall bans anyone who submits it. */
export function Honeypot({ value, onChange }) {
  return (
    <div className="hp-field" aria-hidden="true">
      <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} /></label>
    </div>
  );
}

/* ───────────────────────── showcase panel: slow cross-fading imagery ───────────────────────── */
const SLIDES = ["/images/hero-player.webp", "/images/cat/vr.webp", "/images/hero-arcade.webp", "/images/cat/sim.webp", "/images/about.webp"];
const POINTS = [
  { icon: Ticket, text: "Instant e-tickets with QR check-in", short: "QR e-tickets" },
  { icon: Trophy, text: "Loyalty points on every hour you play", short: "Earn points" },
  { icon: ShieldCheck, text: "Secure sign-in for players and staff", short: "Secure" },
];

function Showcase({ caption }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % SLIDES.length), 5200); return () => clearInterval(t); }, []);
  return (
    <aside className="auth-visual" aria-hidden="true">
      <AnimatePresence initial={false}>
        <motion.img key={SLIDES[i]} src={SLIDES[i]} alt="" className="auth-visual-img"
          initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 1.2 }, scale: { duration: 6.5, ease: "linear" } }} />
      </AnimatePresence>
      <div className="auth-visual-shade" />
      <Floaters />
      <div className="auth-visual-body">
        <Logo size={40} />
        <div>
          <span className="auth-eyebrow">DQD Gaming Hub</span>
          <h2 className="auth-visual-title">{caption}</h2>
          <ul className="auth-points">
            {POINTS.map(({ icon: I, text, short }, k) => (
              <motion.li key={text} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + k * 0.1 }}>
                <span><I size={15} /></span><b className="auth-point-long">{text}</b><b className="auth-point-short">{short}</b>
              </motion.li>
            ))}
          </ul>
          <div className="auth-dots">{SLIDES.map((s, k) => <span key={s} className={k === i ? "on" : ""} />)}</div>
        </div>
      </div>
    </aside>
  );
}

/** Sign in / Create account switch shown at the top of the phone sheet. */
function AuthTabs({ tab }) {
  const tabs = [["login", "/login", "Sign in"], ["signup", "/signup", "Create account"]];
  return (
    <nav className="auth-tabs" aria-label="Account">
      {tabs.map(([key, to, label]) => (
        <Link key={key} to={to} replace className={tab === key ? "on" : ""} aria-current={tab === key ? "page" : undefined}>
          {tab === key && <motion.span layoutId="auth-tab" className="auth-tab-bg" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Game icons that drift over the photo on phones (decorative). */
const FLOATERS = [
  { I: Gamepad2, x: "8%", y: "26%", d: 5.5, r: -12 }, { I: Headset, x: "80%", y: "22%", d: 6.5, r: 10 },
  { I: Trophy, x: "88%", y: "56%", d: 7, r: -8 }, { I: Joystick, x: "62%", y: "34%", d: 6, r: 14 }, { I: Zap, x: "26%", y: "48%", d: 5, r: 8 },
];
function Floaters() {
  return (
    <div className="auth-floaters" aria-hidden="true">
      {FLOATERS.map(({ I, x, y, d, r }, k) => (
        <motion.span key={k} style={{ left: x, top: y }} initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1, y: [0, -9, 0], rotate: [r, -r, r] }}
          transition={{ opacity: { delay: 0.4 + k * 0.12 }, scale: { delay: 0.4 + k * 0.12, type: "spring", bounce: 0.5 }, y: { duration: d, repeat: Infinity, ease: "easeInOut" }, rotate: { duration: d * 1.4, repeat: Infinity, ease: "easeInOut" } }}>
          <I size={16} />
        </motion.span>
      ))}
    </div>
  );
}

/**
 * Phones: keep the page exactly the size of the visible area (above the on-screen keyboard) and, while
 * the keyboard is up, collapse the photo so the focused field sits in view right above the keys.
 */
function useKeyboardFit(ref) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return undefined;
    const mq = window.matchMedia("(max-width: 640px)");
    let raf = 0;
    let t = 0;
    const typing = () => el.contains(document.activeElement) && document.activeElement.matches("input:not([type=checkbox]):not([type=radio]), textarea, select");
    const reveal = () => { clearTimeout(t); t = setTimeout(() => { if (typing()) document.activeElement.scrollIntoView({ block: "center", behavior: "smooth" }); }, 120); };
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!mq.matches) { el.style.removeProperty("--vvh"); el.style.removeProperty("--vvt"); setOpen(false); return; }
        el.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
        el.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
        const kb = window.innerHeight - vv.height * vv.scale > 120 && typing();
        setOpen(kb);
        if (kb) reveal();
      });
    };
    const onFocus = () => { update(); reveal(); };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    el.addEventListener("focusin", onFocus);
    el.addEventListener("focusout", update);
    mq.addEventListener?.("change", update);
    return () => {
      cancelAnimationFrame(raf); clearTimeout(t);
      vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update);
      el.removeEventListener("focusin", onFocus); el.removeEventListener("focusout", update);
      mq.removeEventListener?.("change", update);
    };
  }, [ref]);
  return open;
}

const sheetItem = { hidden: { opacity: 0, y: 14 }, show: (i) => ({ opacity: 1, y: 0, transition: { delay: 0.12 + i * 0.07, duration: 0.4, ease: [0.22, 1, 0.36, 1] } }) };

function Shell({ children, title, sub, caption, footer, wide, tab }) {
  const page = useRef(null);
  const kb = useKeyboardFit(page);
  return (
    <div ref={page} className={`auth-page topo topo-band ${tab ? "has-tabs" : ""} ${kb ? "kb-open" : ""}`}>
      <div className="login-scene" aria-hidden="true"><img src="/images/login.webp" alt="" /></div>
      <div className="auth-top row between">
        <Link to="/" className="btn sm ghost auth-back" aria-label="Back to website"><ArrowLeft size={15} /> <span className="auth-back-text">Back to website</span></Link>
        <Link to="/" className="auth-m-brand" aria-label="DQD Gaming Hub home">
          <motion.span className="auth-m-ring" animate={{ rotate: 360 }} transition={{ duration: 6, ease: "linear", repeat: Infinity }} />
          <motion.span className="auth-m-tile" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.45, duration: 0.7 }}>
            <LogoMark size={26} />
          </motion.span>
        </Link>
        <ThemeToggle />
      </div>
      <motion.div className={`auth-shell glass-panel ${wide ? "wide" : ""}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
        <Showcase caption={caption} />
        <main className="auth-form">
          <span className="auth-handle" aria-hidden="true" />
          <motion.div className="auth-form-inner" initial="hidden" animate="show">
            {tab && <motion.div variants={sheetItem} custom={0}><AuthTabs tab={tab} /></motion.div>}
            <motion.h1 className="auth-h1" variants={sheetItem} custom={1}>{title}</motion.h1>
            {sub && <motion.p className="muted auth-p" variants={sheetItem} custom={2}>{sub}</motion.p>}
            <motion.div className="auth-body" variants={sheetItem} custom={3}>{children}</motion.div>
            {footer && <motion.div className="auth-foot" variants={sheetItem} custom={4}>{footer}</motion.div>}
          </motion.div>
        </main>
      </motion.div>
    </div>
  );
}

function IconInput({ icon: I, trail, ...props }) {
  return (
    <div className="input-wrap auth-input">
      <I size={17} />
      <input className="input" {...props} />
      {trail && <span className="trail">{trail}</span>}
    </div>
  );
}

function PasswordInput({ value, onChange, placeholder = "Password", autoComplete = "current-password" }) {
  const [show, setShow] = useState(false);
  return (
    <IconInput icon={Lock} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete}
      trail={<button type="button" className="btn icon sm ghost" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>} />
  );
}

function ErrorBar({ text }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="auth-error" role="alert">{text}</motion.div>
      )}
    </AnimatePresence>
  );
}

function Divider() {
  return <div className="row auth-or"><div className="divider" style={{ flex: 1, margin: 0 }} /><span className="hint">or</span><div className="divider" style={{ flex: 1, margin: 0 }} /></div>;
}

/* ───────────────────────── sign in ───────────────────────── */
export function LoginPage() {
  const [form, setForm] = useState({ identifier: "", password: "", website: "" });
  const [err, setErr] = useState("");
  const [fieldErr, setFieldErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState(null); // staff 2-step: { otp_id, sent_to, dev_code }
  const [cool, setCool] = useState(0);
  const { signIn, user } = useAuth();
  useEffect(() => { if (!cool) return; const t = setTimeout(() => setCool((c) => c - 1), 1000); return () => clearTimeout(t); }, [cool]);
  const { googleId } = useSite() || {};
  const nav = useNavigate();
  const loc = useLocation();
  useSeo({ title: "Sign in", description: "Sign in to DQD Gaming Hub with your email or mobile number to book gaming slots, see e-tickets and loyalty points.", noindex: true });
  useEffect(() => { if (user) nav(homeFor(user), { replace: true }); }, [user]); // eslint-disable-line

  // The account decides where to go: players → dashboard, staff → admin console.
  const go = (u) => {
    const from = loc.state?.from;
    const allowed = from && (u.role === "user" ? from.startsWith("/dashboard") : from.startsWith("/admin"));
    nav(allowed ? from : homeFor(u), { replace: true });
  };
  async function submit(e) {
    e.preventDefault();
    setErr("");
    const missing = {
      identifier: form.identifier.trim() ? undefined : "Enter the email or mobile number you signed up with.",
      password: form.password ? undefined : "Enter your password.",
    };
    setFieldErr(missing);
    if (missing.identifier || missing.password) return;
    setBusy(true);
    try {
      const r = (await api.post("/auth/login", form)).data;
      if (r.otp_required) { setOtp(r); setCool(30); } else go(signIn(r));
    }
    catch (ex) {
      // Wrong email/password stays one general message (we never say which one was wrong).
      const fe = Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setFieldErr(fe);
      if (!fe.identifier && !fe.password) setErr(ex.message);
    }
    finally { setBusy(false); }
  }
  async function verify(code) {
    setErr(""); setBusy(true);
    try { go(signIn((await api.post("/auth/login/verify", { otp_id: otp.otp_id, code })).data)); }
    catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }
  async function resend() {
    setErr("");
    try { const r = (await api.post("/auth/otp/resend", { otp_id: otp.otp_id })).data; setOtp({ ...otp, ...r }); setCool(30); }
    catch (ex) { setErr(ex.message); }
  }
  async function google(cred) {
    setErr("");
    try {
      const r = (await api.post("/auth/google", { credential: cred.credential })).data;
      if (r.otp_required) { setOtp(r); setCool(30); } else go(signIn(r));
    }
    catch (ex) { setErr(ex.message); }
  }
  if (otp) {
    return (
      <Shell title="Confirm it's you" sub={`We emailed a 6-digit code to ${otp.sent_to}. Staff accounts confirm every sign-in.`} caption="One more step for staff.">
        <div className="stack" style={{ gap: 16 }}>
          <div className="auth-badge"><KeyRound size={26} /></div>
          <OtpInput onComplete={verify} disabled={busy} />
          {otp.dev_code && <p className="hint" style={{ textAlign: "center" }}>Development mode — your code is <b className="mono">{otp.dev_code}</b></p>}
          <ErrorBar text={err} />
          <p className="hint" style={{ textAlign: "center" }}>3 wrong codes pause sign-in for 15 minutes. The code expires in a few minutes.</p>
          <div className="row" style={{ justifyContent: "center", gap: 8 }}>
            <button className="btn sm ghost" onClick={() => { setOtp(null); setErr(""); }}><ArrowLeft size={14} /> Back</button>
            <button className="btn sm" disabled={cool > 0} onClick={resend}>{cool > 0 ? `Resend in ${cool}s` : "Resend code"}</button>
          </div>
        </div>
      </Shell>
    );
  }
  return (
    <Shell tab="login" title="Welcome back" sub="Sign in to your DQD account to book and manage your sessions." caption="Good to see you again."
      footer={<p className="muted">Don't have an account? <Link to="/signup" className="auth-link">Create one</Link></p>}>
      <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
        <Field label="Email or mobile number" error={fieldErr.identifier}>
          <IconInput icon={Mail} value={form.identifier} onChange={(e) => { setForm({ ...form, identifier: e.target.value }); setFieldErr((x) => ({ ...x, identifier: undefined })); }} placeholder="you@email.com or 98765 43210" autoComplete="username" autoFocus />
        </Field>
        <Field label={<span className="row between" style={{ width: "100%" }}>Password <Link to="/forgot-password" className="auth-link" style={{ fontSize: 13 }}>Forgot password?</Link></span>} error={fieldErr.password}>
          <PasswordInput value={form.password} onChange={(v) => { setForm({ ...form, password: v }); setFieldErr((x) => ({ ...x, password: undefined })); }} />
        </Field>
        <Honeypot value={form.website} onChange={(v) => setForm({ ...form, website: v })} />
        <ErrorBar text={err} />
        <Button className="primary lg block" loading={busy} type="submit">Sign in <ArrowRight size={17} /></Button>
      </form>
      {googleId && (
        <>
          <Divider />
          {/* Same as the original AuthForm: FedCM shows Google's account chooser inside the page (no pop-up window). */}
          <div style={{ display: "flex", justifyContent: "center" }}>
            <GoogleLogin onSuccess={google} onError={() => setErr("Google sign-in was cancelled.")}
              ux_mode="popup" use_fedcm_for_button auto_select={false}
              theme="filled_black" shape="pill" size="large" text="signin_with" width="320" />
          </div>
        </>
      )}
      <p className="hint auth-note"><ShieldCheck size={13} /> Players, staff and admins use the same sign-in.</p>
    </Shell>
  );
}

/* ───────────────────────── create account (3 short steps) ───────────────────────── */
const STEPS = [
  { name: "About you", fields: ["first_name", "last_name", "gender", "dob"] },
  { name: "Contact", fields: ["phone", "email"] },
  { name: "Password", fields: ["password"] },
];

function Stepper({ step, done }) {
  return (
    <ol className="stepper" aria-label="Sign-up progress">
      {STEPS.map((s, i) => {
        const state = done || i < step ? "done" : i === step ? "on" : "";
        return (
          <li key={s.name} className={state}>
            <span className="stepper-dot">{state === "done" ? <Check size={13} /> : i + 1}</span>
            <span className="stepper-label">{s.name}</span>
          </li>
        );
      })}
    </ol>
  );
}

function OtpInput({ onComplete, disabled }) {
  const [vals, setVals] = useState(Array(6).fill(""));
  const refs = useRef([]);
  const set = (i, v) => {
    const digits = v.replace(/\D/g, "");
    const next = [...vals];
    if (digits.length > 1) digits.slice(0, 6 - i).split("").forEach((d, k) => { next[i + k] = d; });
    else next[i] = digits;
    setVals(next);
    if (digits) refs.current[Math.min(5, i + digits.length)]?.focus();
    if (next.every(Boolean)) onComplete(next.join(""));
  };
  return (
    <div className="row otp-row">
      {vals.map((v, i) => (
        <input key={i} ref={(el) => (refs.current[i] = el)} className={`input otp-cell ${v ? "on" : ""}`} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6} value={v} disabled={disabled} autoFocus={i === 0} aria-label={`Digit ${i + 1}`}
          onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Backspace" && !v && i) refs.current[i - 1]?.focus(); }} />
      ))}
    </div>
  );
}

export function SignupPage() {
  const [form, setForm] = useState({ first_name: "", last_name: "", phone: "", email: "", password: "", gender: "", dob: "", website: "" });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [otp, setOtp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cool, setCool] = useState(0);
  const { signIn } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  useSeo({ title: "Create account", description: "Create a free DQD Gaming Hub account — earn loyalty points, get instant e-tickets and a birthday treat.", noindex: true });
  useEffect(() => { if (cool <= 0) return; const t = setTimeout(() => setCool((c) => c - 1), 1000); return () => clearTimeout(t); }, [cool]);
  const f = (k) => ({ value: form[k], onChange: (e) => { setForm({ ...form, [k]: e.target.value }); setErrors((x) => ({ ...x, [k]: undefined })); } });

  const check = (s) => {
    const e = {};
    if (s === 0) {
      if (!form.first_name.trim()) e.first_name = "Please enter your first name.";
      if (!form.gender) e.gender = "Please choose an option.";
      if (!form.dob) e.dob = "Please enter your date of birth.";
    }
    if (s === 1) {
      if (form.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a valid mobile number.";
      if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = "Enter a valid email address.";
    }
    if (s === 2 && form.password.length < LIMITS.minPasswordLength) e.password = `Use at least ${LIMITS.minPasswordLength} characters.`;
    setErrors(e);
    return !Object.keys(e).length;
  };

  async function submit() {
    if (!check(2)) return;
    setBusy(true);
    try {
      const r = await api.post("/auth/signup", form);
      setOtp(r.data); setCool(30);
      if (r.data.dev_code) toast.ok(`Dev mode: your code is ${r.data.dev_code}`);
    } catch (ex) {
      const fe = Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
      setErrors(fe);
      const back = STEPS.findIndex((s) => s.fields.some((k) => fe[k]));
      if (back >= 0) setStep(back);
      if (!Object.keys(fe).length) toast.error(ex.message);
    } finally { setBusy(false); }
  }
  async function verify(code) {
    setBusy(true);
    try {
      const u = signIn((await api.post("/auth/signup/verify", { otp_id: otp.otp_id, code })).data);
      toast.ok(`Welcome to DQD, ${u.first_name}!`);
      nav("/welcome", { replace: true });
    } catch (ex) { toast.error(ex.message); }
    finally { setBusy(false); }
  }
  async function resend() {
    try { const r = await api.post("/auth/otp/resend", { otp_id: otp.otp_id }); setOtp(r.data); setCool(30); toast.ok("A new code is on its way"); if (r.data.dev_code) toast.ok(`Dev code: ${r.data.dev_code}`); }
    catch (ex) { toast.error(ex.message); }
  }

  return (
    <Shell wide tab={otp ? undefined : "signup"} title={otp ? "Verify your email" : "Create your account"} caption="Your next game night starts here."
      sub={otp ? <>Enter the 6-digit code we sent to <b>{otp.sent_to}</b>.</> : "It only takes a minute — and every hour you play earns points."}
      footer={<p className="muted">Already have an account? <Link to="/login" className="auth-link">Sign in</Link></p>}>
      <Stepper step={step} done={!!otp} />
      <Honeypot value={form.website} onChange={(v) => setForm({ ...form, website: v })} />
      <AnimatePresence mode="wait">
        {otp ? (
          <motion.div key="otp" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="stack" style={{ gap: 18, alignItems: "center", marginTop: 10 }}>
            <span className="auth-badge"><KeyRound size={24} /></span>
            <OtpInput onComplete={verify} disabled={busy} />
            <div className="row" style={{ gap: 10 }}>
              <button className="btn sm" onClick={resend} disabled={cool > 0}>{cool > 0 ? `Resend in ${cool}s` : "Resend code"}</button>
              <button className="btn sm ghost" onClick={() => { setOtp(null); setStep(0); }}>Change details</button>
            </div>
            <p className="hint">For your security, 3 incorrect codes pause verification for 5 minutes.</p>
          </motion.div>
        ) : (
          <motion.form key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }}
            onSubmit={(e) => { e.preventDefault(); if (step < 2) { if (check(step)) setStep(step + 1); } else submit(); }} className="form-grid auth-grid" style={{ marginTop: 6 }}>
            {step === 0 && (
              <>
                <Field label="First name" required error={errors.first_name} className="half"><IconInput icon={User} autoComplete="given-name" autoFocus {...f("first_name")} /></Field>
                <Field label="Last name" error={errors.last_name} className="half"><IconInput icon={User} autoComplete="family-name" {...f("last_name")} /></Field>
                <Field label="Gender" required error={errors.gender} className="full">
                  <div className="seg-pick">
                    {[["male", "Male"], ["female", "Female"], ["other", "Other"], ["prefer_not", "Prefer not to say"]].map(([v, l]) => (
                      <button key={v} type="button" className={form.gender === v ? "on" : ""} onClick={() => { setForm({ ...form, gender: v }); setErrors((x) => ({ ...x, gender: undefined })); }}>{l}</button>
                    ))}
                  </div>
                </Field>
                <Field label="Date of birth" required error={errors.dob} className="full"><IconInput icon={CalendarHeart} type="date" max={new Date().toISOString().slice(0, 10)} {...f("dob")} /></Field>
              </>
            )}
            {step === 1 && (
              <>
                <Field label="Mobile number" required error={errors.phone} info="You can also sign in with this number." className="full"><IconInput icon={Phone} inputMode="tel" autoComplete="tel" placeholder="98765 43210" autoFocus {...f("phone")} /></Field>
                <Field label="Email address" required error={errors.email} info="We'll send your verification code and e-tickets here." className="full"><IconInput icon={Mail} type="email" autoComplete="email" placeholder="you@email.com" {...f("email")} /></Field>
              </>
            )}
            {step === 2 && (
              <>
                <Field label="Password" className="full" required error={errors.password} hint={`At least ${LIMITS.minPasswordLength} characters. Avoid common passwords.`}>
                  <PasswordInput value={form.password} onChange={(v) => { setForm({ ...form, password: v }); setErrors((x) => ({ ...x, password: undefined })); }} autoComplete="new-password" placeholder="Create a password" />
                </Field>
                <div className="full strength" aria-hidden="true">{[8, 10, 12].map((n, i) => <span key={n} className={form.password.length >= n ? `s${i}` : ""} />)}</div>
                <p className="hint full">By creating an account you agree to our <Link to="/terms" className="auth-link">Terms</Link>, <Link to="/rules" className="auth-link">House rules</Link> and <Link to="/privacy" className="auth-link">Privacy policy</Link>.</p>
              </>
            )}
            <div className="full row" style={{ gap: 10, marginTop: 6 }}>
              {step > 0 && <button type="button" className="btn lg" onClick={() => setStep(step - 1)}><ArrowLeft size={16} /> Back</button>}
              <Button className="primary lg" style={{ flex: 1 }} loading={busy} type="submit">
                {step < 2 ? <>Continue <ArrowRight size={17} /></> : "Create account"}
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </Shell>
  );
}

/* ───────────────────────── forgot password ───────────────────────── */
export function ForgotPage() {
  const [step, setStep] = useState(0);
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState(null);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [fe, setFe] = useState({});
  const toast = useToast();
  const nav = useNavigate();
  useSeo({ title: "Reset password", noindex: true });
  const fail = (ex, keys) => {
    const fields = Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
    setFe(fields);
    if (!keys.some((k) => fields[k])) toast.error(ex.message);
  };
  async function send(e) {
    e.preventDefault(); setFe({});
    if (!identifier.trim()) { setFe({ identifier: "Enter the email or mobile number linked to your account." }); return; }
    setBusy(true);
    try { const r = await api.post("/auth/forgot", { identifier }); setOtp(r.data); setStep(1); if (r.data.dev_code) toast.ok(`Dev code: ${r.data.dev_code}`); }
    catch (ex) { fail(ex, ["identifier"]); } finally { setBusy(false); }
  }
  async function reset(e) {
    e.preventDefault(); setFe({});
    const missing = { code: code.length === 6 ? undefined : "Enter the 6-digit code from the email.", password: pw ? undefined : "Choose a new password." };
    if (missing.code || missing.password) { setFe(missing); return; }
    setBusy(true);
    try { await api.post("/auth/reset", { otp_id: otp.otp_id, code, password: pw }); toast.ok("Password updated. Please sign in."); nav("/login"); }
    catch (ex) { fail(ex, ["code", "password"]); } finally { setBusy(false); }
  }
  return (
    <Shell title="Reset your password" caption="Back in the game in a minute."
      sub={step ? <>If an account exists, we've sent a code to <b>{otp?.sent_to}</b>.</> : "Enter the email or mobile number linked to your account."}
      footer={<p className="muted"><Link to="/login" className="auth-link">Back to sign in</Link></p>}>
      {!step ? (
        <form onSubmit={send} className="stack">
          <Field label="Email or mobile number" error={fe.identifier}><IconInput icon={Mail} value={identifier} onChange={(e) => { setIdentifier(e.target.value); setFe({}); }} placeholder="you@email.com or 98765 43210" autoFocus /></Field>
          <Button className="primary lg block" loading={busy} type="submit">Send reset code</Button>
        </form>
      ) : (
        <form onSubmit={reset} className="stack">
          <Field label="Verification code" error={fe.code}><IconInput icon={KeyRound} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} style={{ letterSpacing: 8, fontWeight: 700, fontSize: 18 }} /></Field>
          <Field label="New password" error={fe.password} hint={`At least ${LIMITS.minPasswordLength} characters.`}><PasswordInput value={pw} onChange={setPw} autoComplete="new-password" placeholder="New password" /></Field>
          <Button className="primary lg block" loading={busy} type="submit" disabled={!otp?.otp_id}>Update password</Button>
        </form>
      )}
    </Shell>
  );
}
