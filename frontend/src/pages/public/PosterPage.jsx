/* Public page of a published poster or invitation: /p/<slug>. Shows the rendered PNG (no editor code here). */
import { CalendarCheck, Download, ExternalLink, FileText, MessageCircle, RotateCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { useToast } from "../../lib/context";
import { useSeo } from "../../lib/seo";
import NotFound from "./NotFound";

const CTA_ICON = { book: CalendarCheck, whatsapp: MessageCircle, link: ExternalLink };

function Cta({ cta, className = "" }) {
  if (!cta) return null;
  const I = CTA_ICON[cta.kind] || ExternalLink;
  const cls = `btn lg ${cta.kind === "whatsapp" ? "whatsapp" : "primary"} ${className}`;
  if (cta.href.startsWith("/")) return <Link className={cls} to={cta.href}><I size={18} /> {cta.label}</Link>;
  return <a className={cls} href={cta.href} target="_blank" rel="noopener noreferrer"><I size={18} /> {cta.label}</a>;
}

export default function PosterPage() {
  const { slug } = useParams();
  const toast = useToast();
  const [p, setP] = useState(null);
  const [state, setState] = useState("loading");
  const load = () => {
    setState("loading");
    api.get(`/posters/${slug}`).then((r) => { setP(r.data); setState("ok"); })
      .catch((ex) => setState(ex.response?.status === 404 ? "missing" : "error"));
  };
  useEffect(load, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Title stays under 60 characters once " · DQD Gaming Hub" is added.
  const title = p ? (p.title.length > 42 ? `${p.title.slice(0, 41)}…` : p.title) : "Poster";
  const description = p ? (p.description || `${p.title} at DQD Gaming Hub, Kadavanthra, Kochi.`).slice(0, 154) : undefined;
  useSeo({ title, description, image: p?.preview_url, noindex: state === "missing" });

  if (state === "missing") return <NotFound />;

  const share = async () => {
    const data = { title: p.title, text: p.description || p.title, url: p.share_url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(p.public_url); toast.ok("Link copied"); } catch { toast.error("Couldn't copy. Copy the address from your browser bar."); }
  };

  return (
    <section className="container poster-page">
      {state === "error" ? (
        <div className="card pad" style={{ textAlign: "center", maxWidth: 520, margin: "40px auto" }}>
          <h1 style={{ fontSize: 28 }}>We couldn't load this poster</h1>
          <p className="muted" style={{ margin: "8px 0 16px" }}>Check your connection and try again.</p>
          <button type="button" className="btn primary" onClick={load}><RotateCw size={16} /> Try again</button>
        </div>
      ) : (
        <div className="poster-layout">
          <div className="poster-head">
            {p ? <h1>{p.title}</h1> : <Skeleton h={44} w="70%" />}
            {p?.cta && <Cta cta={p.cta} className="poster-cta-top" />}
          </div>
          <figure className="poster-figure" style={{ aspectRatio: p ? `${p.width} / ${p.height}` : "4 / 5" }}>
            {p ? <img src={p.preview_url || p.image_url} alt={p.description ? `${p.title}: ${p.description}` : p.title} width={p.width} height={p.height} decoding="async" />
              : <Skeleton h="100%" r="var(--r-lg)" />}
          </figure>
          <div className="poster-info">
            {p?.description && <p className="poster-desc">{p.description}</p>}
            {p?.cta && <Cta cta={p.cta} className="poster-cta-side" />}
            {p && (
              <div className="row wrap" style={{ gap: 8 }}>
                <button type="button" className="btn" onClick={share}><Share2 size={16} /> Share</button>
                <a className="btn" href={p.png_url} download><Download size={16} /> Save image</a>
                <a className="btn" href={p.pdf_url} download><FileText size={16} /> PDF</a>
              </div>
            )}
            <p className="hint">DQD Gaming Hub · Kadavanthra, Kochi. <Link to="/events">See all events</Link></p>
          </div>
        </div>
      )}
    </section>
  );
}
