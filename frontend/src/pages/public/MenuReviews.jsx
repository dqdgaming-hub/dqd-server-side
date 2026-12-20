import { motion } from "framer-motion";
import { Download, ExternalLink, MessageCircle, PenLine, QrCode, Send, Star, UtensilsCrossed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MenuBoard } from "../../components/Showcase";
import { Avatar, Button, Empty, Field, Modal, Reveal, SectionHead, Skeleton } from "../../components/ui";
import { api, download } from "../../lib/api";
import { BRAND, CONTACT, whatsappLink } from "../../lib/constants";
import { useAuth, useSite, useToast } from "../../lib/context";
import { fmtDate } from "../../lib/format";
import { businessLd, useSeo } from "../../lib/seo";
import { Honeypot } from "./Auth";

/* ───────────────────────── food & drinks menu ───────────────────────── */
function menuLd(items) {
  const sections = [...new Map(items.map((x) => [x.category, x.category_label])).entries()];
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    name: `${BRAND.name} food & drinks menu`,
    inLanguage: "en-IN",
    hasMenuSection: sections.map(([key, label]) => ({
      "@type": "MenuSection",
      name: label,
      hasMenuItem: items.filter((x) => x.category === key).map((x) => ({
        "@type": "MenuItem", name: x.name, description: x.description || undefined,
        suitableForDiet: x.is_veg ? "https://schema.org/VegetarianDiet" : undefined,
        offers: { "@type": "Offer", price: String(x.price), priceCurrency: "INR" },
      })),
    })),
  };
}

export function MenuPage() {
  const [data, setData] = useState(null);
  const { site } = useSite() || {};
  useEffect(() => { api.get("/menu").then((r) => setData(r.data.items)).catch(() => setData([])); }, []);
  useSeo({
    title: "Food & Drinks Menu",
    description: `Burgers, loaded fries, mojitos, shakes and coffee at ${BRAND.name}, Kochi, served to your gaming seat. See prices and order at the counter.`,
    keywords: ["gaming cafe food Kochi", "burgers Kadavanthra", "mojito Kochi", "snacks while gaming", "DQD menu"],
    jsonLd: data?.length ? menuLd(data) : undefined,
  });
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page eyebrow={<><UtensilsCrossed size={13} style={{ verticalAlign: -2 }} /> Food & drinks</>} title={<>The DQD <span className="gradient-text">menu</span></>}
        sub="Everything is made fresh and brought to your screen. We don't take food orders online — tell us at the counter or send your order on WhatsApp with your screen number." />
      {!data ? <Skeleton h={420} /> : data.length ? <MenuBoard items={data} whatsapp={site?.whatsapp} />
        : <Empty icon="UtensilsCrossed" title="The menu is being updated" action={<a className="btn whatsapp" href={whatsappLink("Hi DQD! What food is available today?", site?.whatsapp || CONTACT.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Ask on WhatsApp</a>}>Ask us what's cooking today.</Empty>}
    </section>
  );
}

/* ───────────────────────── reviews ───────────────────────── */
function Stars({ value = 0, size = 16 }) {
  return <span className="rv-stars" aria-label={`${value} out of 5 stars`}>{[1, 2, 3, 4, 5].map((k) => <Star key={k} size={size} fill={k <= Math.round(value) ? "currentColor" : "none"} />)}</span>;
}

function ReviewCard({ r, i }) {
  return (
    <Reveal i={i % 4} className="card rv-card">
      <div className="row" style={{ gap: 12 }}>
        {r.photo ? <img src={r.photo} alt="" width="42" height="42" className="rv-photo" referrerPolicy="no-referrer" loading="lazy" /> : <Avatar user={{ id: r.name, full_name: r.name, avatar_url: r.avatar_url, avatar_preset: r.avatar_preset }} size={42} />}
        <div style={{ minWidth: 0 }}>
          <b>{r.author || r.name}</b>
          <div className="hint">{r.when || (r.created_at ? fmtDate(r.created_at, { day: "numeric", month: "short", year: "numeric" }) : "")}{r.google ? " · Google" : ""}</div>
        </div>
      </div>
      {r.rating ? <Stars value={r.rating} /> : null}
      <p className="rv-text">{r.text}</p>
    </Reveal>
  );
}

function ReviewForm({ googleUrl }) {
  const { user } = useAuth();
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [name, setName] = useState(user?.full_name || "");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { toast.error("Tap the stars to rate your visit."); return; }
    setBusy(true);
    try { await api.post("/feedback", { rating, name, message, website }); setDone(true); }
    catch (ex) { toast.error(ex.message); } finally { setBusy(false); }
  };
  if (done) {
    return (
      <motion.div className="card pad rv-done" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <h3 style={{ fontSize: 26, textTransform: "uppercase" }}>Thank you!</h3>
        <p className="muted" style={{ marginTop: 6 }}>Your review reaches our team right away and appears here after a quick check.</p>
        {rating >= 4 && googleUrl && <a className="btn primary" style={{ marginTop: 14 }} href={googleUrl} target="_blank" rel="noopener noreferrer"><Star size={16} /> Also post it on Google</a>}
      </motion.div>
    );
  }
  return (
    <form className="card pad stack" onSubmit={submit} id="write">
      <h3 style={{ fontSize: 24, textTransform: "uppercase" }}><PenLine size={18} style={{ verticalAlign: -2 }} /> Write a review</h3>
      <div className="stars" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((k) => (
          <button key={k} type="button" role="radio" aria-checked={rating === k} aria-label={`${k} star${k > 1 ? "s" : ""}`} className={`star-btn ${k <= rating ? "on" : ""}`} onClick={() => setRating(k)}>
            <Star size={32} fill={k <= rating ? "currentColor" : "none"} />
          </button>
        ))}
      </div>
      <Field label="Your name"><input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="How should we show your name?" /></Field>
      <Field label="Your review"><textarea className="textarea" value={message} maxLength={3000} onChange={(e) => setMessage(e.target.value)} placeholder="What did you play? How was the setup, the food, the staff?" /></Field>
      <Honeypot value={website} onChange={setWebsite} />
      <Button className="primary" loading={busy} type="submit"><Send size={16} /> Submit review</Button>
      <p className="hint">Reviews are checked by our team before they appear on this page.</p>
    </form>
  );
}

function ReviewsQrModal({ open, onClose }) {
  const toast = useToast();
  const [src, setSrc] = useState(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) {
      setSrc(null);
      setError("");
      return undefined;
    }
    let active = true;
    let objectUrl = null;
    setSrc(null);
    setError("");
    api.get("/reviews/qr", { responseType: "blob" }).then((r) => {
      objectUrl = URL.createObjectURL(r.data);
      if (active) setSrc(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch((ex) => {
      if (!active) return;
      setError(ex.message);
      toast.error("We couldn't load the QR code. Please try again.");
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, toast]);

  const savePdf = async () => {
    setDownloading(true);
    try {
      await download("/reviews/qr.pdf", "DQD-reviews-qr.pdf");
      toast.ok("QR code PDF downloaded");
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Share our reviews" subtitle="Let visitors scan this code to open the DQD Reviews page." icon={<QrCode size={18} />}
      footer={<Button className="primary" type="button" loading={downloading} onClick={savePdf}><Download size={16} /> Download PDF</Button>}>
      <div className="review-qr">
        {src ? <img src={src} alt="QR code that opens the DQD Gaming Hub reviews page" /> : error ? <p className="err" role="alert">{error}</p> : <Skeleton h={240} w={240} r={20} />}
        {!error && <p className="muted">Scan with your phone camera to visit this page.</p>}
      </div>
    </Modal>
  );
}

export function ReviewsPage() {
  const [data, setData] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const { site } = useSite() || {};
  const formRef = useRef(null);
  useEffect(() => { api.get("/reviews").then((r) => setData(r.data)).catch(() => setData({ site: { reviews: [] } })); }, []);
  useSeo({
    title: "Reviews",
    description: `Read what players say about ${BRAND.name}, Kochi — Google reviews and reviews from our visitors. Played with us? Leave a review.`,
    keywords: ["DQD Gaming Hub reviews", "gaming cafe Kochi reviews", "best gaming lounge Kochi", "PS5 lounge reviews Ernakulam"],
    jsonLd: businessLd(site),
  });
  const g = data?.google;
  const q = data?.maps_query || `${BRAND.name}, ${BRAND.city}`;
  const googleUrl = data?.google_review_url || g?.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const rating = g?.rating ?? data?.site?.average;
  const total = g?.total ?? data?.site?.count;
  const all = [...(g?.reviews || []).map((r) => ({ ...r, google: true })), ...(data?.site?.reviews || [])];
  return (
    <section className="container" style={{ paddingTop: 30 }}>
      <SectionHead page eyebrow="Reviews" title={<>Loved by <span className="gradient-text">players</span></>} sub="Honest words from people who played with us — on Google and right here." />
      <div className="rv-hero card topo topo-band">
        <div className="rv-score">
          <b>{rating ? Number(rating).toFixed(1) : "—"}</b>
          <Stars value={rating || 0} size={20} />
          <small>{total ? `${total} review${total > 1 ? "s" : ""}${g ? " on Google" : ""}` : "Be the first to review us"}</small>
        </div>
        <div className="rv-actions">
          <a className="btn primary lg" href={googleUrl} target="_blank" rel="noopener noreferrer"><Star size={18} /> Review us on Google <ExternalLink size={15} /></a>
          <div className="rv-review-action">
            <button className="btn lg outline" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}><PenLine size={17} /> Write a review here</button>
            <Button className="lg icon outline rv-qr-button" type="button" onClick={() => setQrOpen(true)} aria-label="Show QR code for this Reviews page" title="Show QR code for this Reviews page"><QrCode size={18} /></Button>
          </div>
        </div>
      </div>

      <div className="rv-layout">
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          {!data ? <Skeleton h={240} /> : all.length ? <div className="rv-grid">{all.map((r, i) => <ReviewCard key={`${r.google ? "g" : "s"}-${r.id || r.time || i}`} r={r} i={i} />)}</div>
            : <Empty icon="Star" title="No reviews on this page yet">Our Google reviews are on the map — and yours could be the first one here.</Empty>}
          {!g && (
            <div className="card rv-map">
              <div className="row between wrap" style={{ padding: "14px 16px 10px", gap: 8 }}>
                <b>{BRAND.name} on Google Maps</b>
                <a className="btn sm" href={googleUrl} target="_blank" rel="noopener noreferrer">Open reviews on Google <ExternalLink size={13} /></a>
              </div>
              <iframe title={`${BRAND.name} on Google Maps`} src={`https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
            </div>
          )}
        </div>
        <div ref={formRef} style={{ scrollMarginTop: 90 }}><ReviewForm googleUrl={googleUrl} /></div>
      </div>
      <ReviewsQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </section>
  );
}
