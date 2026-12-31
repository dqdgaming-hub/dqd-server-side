import { Navigate, useLocation } from "react-router-dom";
import QuickBook from "../../booking/QuickBook";
import { useAuth, useSite } from "../../lib/context";
import { useSeo } from "../../lib/seo";
import { breadcrumbLd, pageMeta, trailFor } from "../../lib/seoData";

/** /book: the booking page for visitors. Signed-in players book inside their dashboard (e-tickets and points). */
export default function BookPage() {
  const { user } = useAuth();
  const { site } = useSite() || {};
  const loc = useLocation();
  useSeo({ ...pageMeta("/book", site), jsonLd: breadcrumbLd(trailFor("/book")) });
  if (user?.role === "user") return <Navigate to={`/dashboard/book${loc.search}`} replace />;
  return <section className="container qb-page"><QuickBook /></section>;
}
