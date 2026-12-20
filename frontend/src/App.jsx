import { GoogleOAuthProvider } from "@react-oauth/google";
import EmailQuotaAlert from "./components/EmailQuota";
import CookieBanner from "./components/CookieBanner";
import {
  Archive, Cake, Palette, Footprints, Mail, Megaphone, CalendarCheck, Coins, Gamepad2, Gauge, Gift, Home as HomeIcon, LayoutDashboard, MonitorPlay, Package, PartyPopper, Plus, Radar,
  MessageSquareHeart, Radio, ScanLine, ScrollText, ShieldAlert, ShieldCheck, Sparkles, Ticket, Trophy, User, UserRound, Users, UtensilsCrossed, Wallet,
} from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import DashShell from "./components/DashShell";
import PublicLayout, { Ambient } from "./components/Layout";
import SeasonLayer from "./components/Season";
import { NewYearTakeover } from "./components/NewYear";
import { BrandLoader, TopProgress } from "./components/Loader";
import { useAuth, useSite } from "./lib/context";
import { ForgotPage, LoginPage, SignupPage } from "./pages/public/Auth";
import { CatalogPage, DetailPage, HappyHoursPage } from "./pages/public/Catalog";
import FeedbackPage from "./pages/public/Feedback";
import { MenuPage, ReviewsPage } from "./pages/public/MenuReviews";
import Home from "./pages/public/Home";
import { AboutPage, ArcadePage, CancellationPage, ContactPage, FaqPage, PrivacyPage, RulesPage, TermsPage } from "./pages/public/InfoPages";
import NotFound from "./pages/public/NotFound";
import { BookingConfirmedPage, BookingRequestedPage, WelcomePage } from "./pages/public/Confirmations";
import ServerDown from "./pages/public/ServerDown";
import PosterPage from "./pages/public/PosterPage";

const userPages = () => import("./pages/user/UserPages");
const adminCore = () => import("./pages/admin/AdminCore");
const adminCrud = () => import("./pages/admin/AdminCrud");
const adminOps = () => import("./pages/admin/AdminOps");
const adminPeople = () => import("./pages/admin/AdminPeople");
const adminLive = () => import("./pages/admin/AdminLive");
const adminSecurity = () => import("./pages/admin/AdminSecurity");
const LivePage = lazy(() => import("./pages/public/LivePage")); // Three.js only loads here
const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

// Created once at module load so React keeps component identity between renders.
const P = {
  UserOverview: lazyNamed(userPages, "UserOverview"), UserBook: lazyNamed(userPages, "UserBook"), UserBookings: lazyNamed(userPages, "UserBookings"),
  UserLoyalty: lazyNamed(userPages, "UserLoyalty"), ProfilePage: lazyNamed(userPages, "ProfilePage"),
  AdminDashboard: lazyNamed(adminCore, "AdminDashboard"), AdminBookings: lazyNamed(adminCore, "AdminBookings"), AdminScanner: lazyNamed(adminCore, "AdminScanner"),
  CrudPage: lazyNamed(adminCrud, "CrudPage"), AdminCustomers: lazyNamed(adminCrud, "AdminCustomers"), AdminStaff: lazyNamed(adminCrud, "AdminStaff"),
  AdminLoyalty: lazyNamed(adminOps, "AdminLoyalty"), AdminLeads: lazyNamed(adminOps, "AdminLeads"), AdminFinance: lazyNamed(adminOps, "AdminFinance"),
  AdminLogs: lazyNamed(adminOps, "AdminLogs"), AdminVitals: lazyNamed(adminOps, "AdminVitals"), AdminBackups: lazyNamed(adminOps, "AdminBackups"),
  AdminSettings: lazyNamed(adminOps, "AdminSettings"), AdminFeedback: lazyNamed(adminOps, "AdminFeedback"),
  AdminNotify: lazyNamed(() => import("./pages/admin/AdminNotify"), "AdminNotify"),
  AdminMail: lazyNamed(() => import("./pages/admin/AdminMail"), "AdminMail"),
  AdminPosters: lazyNamed(() => import("./pages/admin/AdminPosters"), "AdminPosters"),
  AdminPosterEdit: lazyNamed(() => import("./pages/admin/AdminPosters"), "AdminPosterEdit"),
  AdminBirthdays: lazyNamed(adminPeople, "AdminBirthdays"), AdminVisitors: lazyNamed(adminPeople, "AdminVisitors"), AdminLive: lazyNamed(adminLive, "AdminLive"), AdminFirewall: lazyNamed(adminSecurity, "AdminFirewall"),
};
const PageLoader = () => <BrandLoader label="Loading" />;
const L = (_loader, name) => { const C = P[name]; return <Suspense fallback={<PageLoader />}><C /></Suspense>; };

function CrudRoute({ cfg }) {
  const [crud, setCrud] = useState(null);
  useEffect(() => { adminCrud().then((m) => setCrud(m.CRUD)); }, []);
  if (!crud) return <PageLoader />;
  return <Suspense fallback={<PageLoader />}><P.CrudPage key={cfg} cfg={crud[cfg]} /></Suspense>;
}

function RequireRole({ roles }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <BrandLoader full label="Getting your account ready" />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (!roles.includes(user.role)) return <Navigate to={user.role === "user" ? "/dashboard" : "/admin"} replace />;
  return <Outlet />;
}

function Feature({ k, children }) {
  const { can } = useAuth();
  return can(k) ? children : <Navigate to="/admin" replace />;
}

const USER_NAV = [
  { to: "/dashboard", end: true, label: "Overview", short: "Home", icon: LayoutDashboard },
  { to: "/dashboard/book", label: "Book a session", short: "Book", icon: Plus, fab: true }, // fab: raised middle button on the phone menu bar
  { to: "/dashboard/bookings", label: "My bookings", short: "Tickets", icon: Ticket },
  { to: "/dashboard/loyalty", label: "Loyalty points", short: "Points", icon: Gift },
  { to: "/dashboard/profile", label: "Profile", icon: User },
  { to: "/", end: true, label: "Back to website", icon: HomeIcon },
];

// Each "perm" is a staff permission key; the staff form lists these sections with the same names (hub/models.py STAFF_PERMISSIONS).
const ADMIN_NAV = [
  { to: "/admin", end: true, label: "Dashboard", short: "Home", icon: LayoutDashboard, perm: "dashboard", group: "Overview" },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck, perm: "bookings", group: "Overview" },
  { to: "/admin/scanner", label: "Ticket scanner", short: "Scan", icon: ScanLine, perm: "scanner", group: "Overview", fab: true },
  { to: "/admin/live", label: "Live café", short: "Live", icon: Radio, perm: "live", group: "Overview" },
  { to: "/admin/leads", label: "WhatsApp bookings", short: "WhatsApp", icon: Radar, perm: "leads", group: "Overview" },
  { to: "/admin/screens", label: "Screens & spaces", icon: MonitorPlay, perm: "screens", group: "Catalogue" },
  { to: "/admin/games", label: "Games", icon: Gamepad2, perm: "games", group: "Catalogue" },
  { to: "/admin/events", label: "Events", icon: Trophy, perm: "events", group: "Catalogue" },
  { to: "/admin/combos", label: "Combo packs", icon: Package, perm: "combos", group: "Catalogue" },
  { to: "/admin/happy-hours", label: "Happy hours", icon: Sparkles, perm: "happy_hours", group: "Catalogue" },
  { to: "/admin/menu", label: "Food & drinks", icon: UtensilsCrossed, perm: "menu", group: "Catalogue" },
  { to: "/admin/customers", label: "Customers", icon: Users, perm: "users", group: "People" },
  { to: "/admin/loyalty", label: "Loyalty points", icon: Coins, perm: "loyalty", group: "People" },
  { to: "/admin/birthdays", label: "Birthdays", icon: Cake, perm: "birthdays", group: "People" },
  { to: "/admin/staff", label: "Staff & permissions", icon: ShieldCheck, superOnly: true, group: "People" },
  { to: "/admin/mail", label: "Mail", icon: Mail, perm: "mail", group: "Messages" },
  { to: "/admin/notifications", label: "Notifications & emails", short: "Notify", icon: Megaphone, perm: "notify", group: "Messages" },
  { to: "/admin/feedback", label: "Feedback & reviews", icon: MessageSquareHeart, perm: "feedback", group: "Messages" },
  { to: "/admin/posters", label: "Posters & invites", short: "Posters", icon: Palette, perm: "posters", group: "Messages" },
  { to: "/admin/finance", label: "Revenue & expenses", icon: Wallet, perm: "finance", group: "Business" },
  { to: "/admin/visitors", label: "Website visitors", short: "Visitors", icon: Footprints, perm: "visitors", group: "System" },
  { to: "/admin/logs", label: "Activity logs", icon: ScrollText, perm: "logs", group: "System" },
  { to: "/admin/firewall", label: "Firewall", icon: ShieldAlert, superOnly: true, group: "System" },
  { to: "/admin/vitals", label: "Vitals", icon: Gauge, perm: "vitals", group: "System" },
  { to: "/admin/backups", label: "Backups", icon: Archive, perm: "backups", group: "System" },
  { to: "/admin/settings", label: "Hours, season & settings", icon: PartyPopper, perm: "settings", group: "System" },
  { to: "/admin/profile", label: "My profile", icon: UserRound, group: "System" },
];

function AdminLayout() {
  const { can, user } = useAuth();
  const items = ADMIN_NAV.filter((i) => (i.superOnly ? user?.role === "super_admin" : !i.perm || can(i.perm)));
  return <DashShell items={items} audience="admin" label={user?.role === "super_admin" ? "Super Admin" : "Admin"} />;
}

function AdminHome() {
  const { can } = useAuth();
  if (can("dashboard")) return L(adminCore, "AdminDashboard");
  const first = ADMIN_NAV.find((i) => i.perm && i.perm !== "dashboard" && can(i.perm));
  return first ? <Navigate to={first.to} replace /> : L(userPages, "ProfilePage");
}

export default function App() {
  const { down, googleId } = useSite();
  const loc = useLocation();
  if (down && !loc.pathname.startsWith("/arcade")) return <ServerDown />;

  const routes = (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="games" element={<CatalogPage kind="game" />} />
        <Route path="games/:id" element={<DetailPage kind="game" />} />
        <Route path="events" element={<CatalogPage kind="event" />} />
        <Route path="events/:id" element={<DetailPage kind="event" />} />
        <Route path="combos" element={<CatalogPage kind="combo" />} />
        <Route path="combos/:id" element={<DetailPage kind="combo" />} />
        <Route path="spaces" element={<CatalogPage kind="space" />} />
        <Route path="spaces/:id" element={<DetailPage kind="space" />} />
        <Route path="happy-hours" element={<HappyHoursPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="feedback" element={<FeedbackPage />} />
        <Route path="arcade" element={<ArcadePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="rules" element={<RulesPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="cancellation-policy" element={<CancellationPage />} />
        {/* Confirmation pages (own URLs so sign-ups and bookings can be counted) */}
        <Route path="welcome" element={<WelcomePage />} />
        <Route path="booking/confirmed/:code" element={<BookingConfirmedPage />} />
        <Route path="booking/requested" element={<BookingRequestedPage />} />
        <Route path="p/:slug" element={<PosterPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="live" element={<Suspense fallback={<BrandLoader full label="Opening the live café" />}><LivePage /></Suspense>} />
      <Route path="login" element={<LoginPage />} />
      <Route path="signup" element={<SignupPage />} />
      <Route path="forgot-password" element={<ForgotPage />} />

      <Route element={<RequireRole roles={["user"]} />}>
        <Route path="dashboard" element={<DashShell items={USER_NAV} label="Player" audience="user" />}>
          <Route index element={L(userPages, "UserOverview")} />
          <Route path="book" element={L(userPages, "UserBook")} />
          <Route path="bookings" element={L(userPages, "UserBookings")} />
          <Route path="loyalty" element={L(userPages, "UserLoyalty")} />
          <Route path="profile" element={L(userPages, "ProfilePage")} />
        </Route>
      </Route>

      <Route element={<RequireRole roles={["admin", "super_admin"]} />}>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<AdminHome />} />
          <Route path="bookings" element={<Feature k="bookings">{L(adminCore, "AdminBookings")}</Feature>} />
          <Route path="scanner" element={<Feature k="scanner">{L(adminCore, "AdminScanner")}</Feature>} />
          <Route path="live" element={<Feature k="live">{L(adminLive, "AdminLive")}</Feature>} />
          <Route path="games" element={<Feature k="games"><CrudRoute cfg="games" /></Feature>} />
          <Route path="screens" element={<Feature k="screens"><CrudRoute cfg="screens" /></Feature>} />
          <Route path="events" element={<Feature k="events"><CrudRoute cfg="events" /></Feature>} />
          <Route path="combos" element={<Feature k="combos"><CrudRoute cfg="combos" /></Feature>} />
          <Route path="happy-hours" element={<Feature k="happy_hours"><CrudRoute cfg="happyHours" /></Feature>} />
          <Route path="menu" element={<Feature k="menu"><CrudRoute cfg="menu" /></Feature>} />
          <Route path="customers" element={<Feature k="users">{L(adminCrud, "AdminCustomers")}</Feature>} />
          <Route path="staff" element={L(adminCrud, "AdminStaff")} />
          <Route path="loyalty" element={<Feature k="loyalty">{L(adminOps, "AdminLoyalty")}</Feature>} />
          <Route path="birthdays" element={<Feature k="birthdays">{L(adminPeople, "AdminBirthdays")}</Feature>} />
          <Route path="visitors" element={<Feature k="visitors">{L(adminPeople, "AdminVisitors")}</Feature>} />
          <Route path="notifications" element={<Feature k="notify">{L(() => import("./pages/admin/AdminNotify"), "AdminNotify")}</Feature>} />
          <Route path="mail" element={<Feature k="mail">{L(null, "AdminMail")}</Feature>} />
          <Route path="leads" element={<Feature k="leads">{L(adminOps, "AdminLeads")}</Feature>} />
          <Route path="feedback" element={<Feature k="feedback">{L(adminOps, "AdminFeedback")}</Feature>} />
          <Route path="posters" element={<Feature k="posters">{L(null, "AdminPosters")}</Feature>} />
          <Route path="posters/:id" element={<Feature k="posters">{L(null, "AdminPosterEdit")}</Feature>} />
          <Route path="finance" element={<Feature k="finance">{L(adminOps, "AdminFinance")}</Feature>} />
          <Route path="logs" element={<Feature k="logs">{L(adminOps, "AdminLogs")}</Feature>} />
          <Route path="firewall" element={L(adminSecurity, "AdminFirewall")} />
          <Route path="vitals" element={<Feature k="vitals">{L(adminOps, "AdminVitals")}</Feature>} />
          <Route path="backups" element={<Feature k="backups">{L(adminOps, "AdminBackups")}</Feature>} />
          <Route path="settings" element={<Feature k="settings">{L(adminOps, "AdminSettings")}</Feature>} />
          <Route path="profile" element={L(userPages, "ProfilePage")} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );

  return (
    <>
      <Ambient />
      <TopProgress />
      <EmailQuotaAlert />
      <SeasonLayer />
      <NewYearTakeover />
      <CookieBanner />
      {/* Always mounted so the route tree never remounts; Google buttons only render once the id has loaded. */}
      <GoogleOAuthProvider clientId={googleId || "not-configured"}>{routes}</GoogleOAuthProvider>
    </>
  );
}

