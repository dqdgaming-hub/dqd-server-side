import { Copy, Download, Link2, Send, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shareUrl } from "../lib/api";
import { BRAND, SHARE_TEXT } from "../lib/constants";
import { useToast } from "../lib/context";
import { clean, fmtDate, fmtTime, inr, KIND_LABEL, KIND_PATH } from "../lib/format";
import { fallbackImage, Modal } from "./ui";

/** Draws a branded share card (1080×1350) for any game / event / combo / space. */
async function drawCard(kind, item) {
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0B0B12"); bg.addColorStop(1, "#161622");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, "transparent"); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  glow(120, 120, 620, "rgba(139,92,246,.28)"); glow(W, H, 700, "rgba(34,211,238,.12)");

  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // image
  const img = await new Promise((res) => {
    const load = (url, next) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = next; i.src = url; };
    const fb = fallbackImage(kind === "space" ? "space" : "game", item);
    if (item.image_url) load(item.image_url, () => load(fb, () => res(null))); else load(fb, () => res(null));
  });
  g.save(); rr(70, 70, W - 140, 640, 48); g.clip();
  if (img) {
    const s = Math.max((W - 140) / img.width, 640 / img.height);
    g.drawImage(img, 70 + ((W - 140) - img.width * s) / 2, 70 + (640 - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    const ig = g.createLinearGradient(70, 70, W - 70, 710); ig.addColorStop(0, "#20202E"); ig.addColorStop(1, "#161622");
    g.fillStyle = ig; g.fillRect(70, 70, W - 140, 640);
    g.fillStyle = "rgba(255,255,255,.08)";
    for (let x = 90; x < W - 70; x += 28) for (let y = 90; y < 710; y += 28) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
    g.font = "800 220px 'Barlow Condensed', sans-serif"; g.fillStyle = "rgba(139,92,246,.9)"; g.textAlign = "center"; g.fillText("DQD", W / 2, 480); g.textAlign = "left";
  }
  g.restore();
  // badge
  g.font = "700 30px 'Inter', sans-serif";
  const badge = (KIND_LABEL[kind] || "").toUpperCase();
  const bw = g.measureText(badge).width + 48;
  rr(110, 110, bw, 60, 30); g.fillStyle = "rgba(11,11,18,.75)"; g.fill();
  g.fillStyle = "#22D3EE"; g.fillText(badge, 134, 151);
  // title
  g.fillStyle = "#F4F4F8"; g.font = "800 84px 'Barlow Condensed', sans-serif";
  const words = clean(item.title || item.name).split(" "); let line = "", y = 830; const lines = [];
  for (const w of words) { if (g.measureText(line + w).width > W - 160) { lines.push(line); line = ""; } line += w + " "; }
  lines.push(line);
  lines.slice(0, 2).forEach((l) => { g.fillText(l.trim(), 80, y); y += 92; });
  // meta
  g.font = "600 38px 'Inter', sans-serif"; g.fillStyle = "#B8B8C9";
  const meta = kind === "event" ? `${fmtDate(item.date, { weekday: "short", day: "numeric", month: "long" })} · ${fmtTime(item.start_time)}`
    : kind === "combo" ? `${item.duration_hours} hours · up to ${item.max_players} players`
    : kind === "space" ? `Private mini theatre · ${item.capacity} seats`
    : `${item.category_name || "Game"} · up to ${item.max_players} players`;
  g.fillText(meta, 80, y + 10);
  // price pill
  const price = kind === "event" ? `${inr(item.price)} / player` : kind === "combo" ? inr(item.price) : kind === "space" ? `${inr(item.hourly_rate)} / hour` : `${inr(item.default_rate)} / hr`;
  g.font = "800 46px 'Inter', sans-serif";
  const pw = g.measureText(price).width + 64;
  rr(80, y + 60, pw, 84, 42);
  const pg = g.createLinearGradient(80, 0, 80 + pw, 0); pg.addColorStop(0, "#7C4FEA"); pg.addColorStop(1, "#8B5CF6");
  g.fillStyle = pg; g.fill(); g.fillStyle = "#FFFFFF"; g.fillText(price, 112, y + 118);
  // footer
  g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(80, H - 150, W - 160, 2);
  g.font = "800 42px 'Barlow Condensed', sans-serif"; g.fillStyle = "#F4F4F8"; g.fillText(BRAND.name, 80, H - 80);
  g.font = "600 30px 'Inter', sans-serif"; g.fillStyle = "#22D3EE"; g.textAlign = "right"; g.fillText("Book in 30 seconds →", W - 80, H - 82);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

export default function ShareSheet({ open, onClose, kind, item }) {
  const toast = useToast();
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState(null);
  const urlRef = useRef(null);
  const link = item ? shareUrl(kind, item.id) : "";
  const appLink = item ? `${window.location.origin}/${KIND_PATH[kind]}/${item.id}` : "";
  const text = item ? `${clean(item.title || item.name)} at ${BRAND.name} — ${SHARE_TEXT[kind] || SHARE_TEXT.default}!` : "";

  useEffect(() => {
    if (!open || !item) return;
    let alive = true;
    document.fonts?.ready.then(() => drawCard(kind, item)).then((b) => {
      if (!alive || !b) return;
      setBlob(b);
      const u = URL.createObjectURL(b);
      urlRef.current = u;
      setPreview(u);
    });
    return () => { alive = false; if (urlRef.current) URL.revokeObjectURL(urlRef.current); setPreview(null); setBlob(null); };
  }, [open, kind, item]);

  const native = async () => {
    const file = blob && new File([blob], `dqd-${kind}-${item.id}.png`, { type: "image/png" });
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: clean(item.title || item.name), text: `${text}\n${link}` });
      else if (navigator.share) await navigator.share({ title: clean(item.title || item.name), text, url: link });
      else { await navigator.clipboard.writeText(`${text}\n${link}`); toast.ok("Link copied"); }
    } catch { /* user cancelled */ }
  };
  const enc = encodeURIComponent;
  const targets = [
    { name: "WhatsApp", color: "#25d366", href: `https://wa.me/?text=${enc(`${text}\n${link}`)}` },
    { name: "Telegram", color: "#2aabee", href: `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}` },
    { name: "Facebook", color: "#1877f2", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}` },
    { name: "X", color: "#111", href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(link)}` },
    { name: "Email", color: "#38bdf8", href: `mailto:?subject=${enc(clean(item?.title || ""))}&body=${enc(`${text}\n${link}`)}` },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Share with your squad" subtitle="Send the card to any app — friends get a preview with the booking link." icon={<Share2 size={18} />}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 220px) 1fr", gap: 18, alignItems: "start" }} className="share-grid">
        <div style={{ borderRadius: 18, overflow: "hidden", border: "1px solid var(--line)", aspectRatio: "4/5", background: "var(--surface-2)" }}>
          {preview ? <img src={preview} alt="Share card preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div className="skeleton" style={{ height: "100%" }} />}
        </div>
        <div className="stack">
          <button className="btn primary block" onClick={native}><Send size={16} /> Share card…</button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
            {targets.map((t) => (
              <a key={t.name} className="btn sm" href={t.href} target="_blank" rel="noopener noreferrer" style={{ justifyContent: "flex-start" }}>
                <span className="dot" style={{ color: t.color }} /> {t.name}
              </a>
            ))}
          </div>
          <div className="row">
            <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(appLink); toast.ok("Link copied"); }}><Copy size={14} /> Copy link</button>
            {preview && <a className="btn sm" href={preview} download={`dqd-${kind}-${item?.id}.png`}><Download size={14} /> Save card</a>}
          </div>
          <div className="hint row"><Link2 size={13} /> {appLink}</div>
        </div>
      </div>
      <style>{`@media (max-width:560px){.share-grid{grid-template-columns:1fr !important}.share-grid>div:first-child{max-width:240px;margin:0 auto}}`}</style>
    </Modal>
  );
}
