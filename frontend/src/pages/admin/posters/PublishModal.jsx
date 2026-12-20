import { Copy, Download, EyeOff, ExternalLink, Globe, Megaphone, MessageCircle, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Field, Modal, Segmented } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useAuth, useToast } from "../../../lib/context";

const CTA = [
  { value: "none", label: "No button" },
  { value: "book", label: "Book now" },
  { value: "whatsapp", label: "WhatsApp RSVP" },
  { value: "link", label: "Link" },
];
const firstError = (v) => (Array.isArray(v) ? v[0] : v);

/** Publish (or update) the poster's public page, then share it: link, WhatsApp, a notification to players, or the PNG. */
export default function PublishModal({ open, onClose, poster, name, renderPng, formData, onPublished, downloadPng }) {
  const toast = useToast();
  const nav = useNavigate();
  const { can } = useAuth();
  const [f, setF] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [unpub, setUnpub] = useState(false);
  const live = poster.status === "published";

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setF({ title: poster.title || name || "", description: poster.description || "", cta_kind: poster.cta_kind || "none",
      cta_label: poster.cta_label || "", cta_url: poster.cta_url || "" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const publish = async () => {
    setBusy(true);
    setErrors({});
    try {
      const fd = await formData();
      const png = await renderPng();
      fd.append("image", new File([png], `${poster.slug}.png`, { type: "image/png" }));
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      const r = await api.post(`/admin/posters/${poster.id}/publish`, fd, { timeout: 120000 });
      onPublished(r.data);
      toast.ok(live ? "Public page updated" : "Published");
    } catch (ex) {
      setErrors(Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, firstError(v)])));
      toast.error(ex.message);
    } finally { setBusy(false); }
  };
  const unpublish = async () => {
    setUnpub(true);
    try {
      const r = await api.post(`/admin/posters/${poster.id}/unpublish`);
      onPublished(r.data);
      toast.ok("Taken offline. The link and QR code now show “not found”.");
    } catch (ex) { toast.error(ex.message); } finally { setUnpub(false); }
  };
  const copy = () => navigator.clipboard?.writeText(poster.public_url).then(() => toast.ok("Link copied"), () => toast.error("Couldn't copy the link."));
  const shareText = `${poster.title || name}\n${poster.share_url}`;
  const notify = async () => {
    const prefill = { subject: (poster.title || name).slice(0, 150), message: `${poster.description || poster.title || name}\n\n${poster.public_url}`.slice(0, 5000), link: poster.public_url };
    let attachment = null;
    try {
      const blob = await fetch(poster.image_url).then((r) => r.blob());
      attachment = new File([blob], `${poster.slug}.png`, { type: "image/png" });
    } catch { /* the link alone is enough */ }
    try { nav("/admin/notifications", { state: { prefill, attachment } }); } catch { nav("/admin/notifications", { state: { prefill } }); }
  };
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  return (
    <Modal open={open} onClose={onClose} wide icon={<Globe size={18} />} title={live ? "Public page" : "Publish poster"}
      subtitle={live ? "Update what people see at the link, or share it." : "Gives the poster its own page with a link and the QR code."}
      footer={<>
        {live && <Button className="danger" loading={unpub} onClick={unpublish}><EyeOff size={15} /> Take offline</Button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={onClose}>Close</button>
        <Button className="primary" loading={busy} onClick={publish}><Send size={15} /> {live ? "Publish update" : "Publish"}</Button>
      </>}>
      <div className="stack" style={{ gap: 14 }}>
        <Field label="Page title" required error={errors.title} hint="Shown above the poster and in link previews.">
          <input className="input" maxLength={120} value={f.title || ""} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Weekend FIFA Cup" />
        </Field>
        <Field label="Description (optional)" error={errors.description} hint={`${(f.description || "").length} / 600`}>
          <textarea className="textarea" rows={3} maxLength={600} value={f.description || ""} onChange={(e) => set("description", e.target.value)} placeholder="Date, time, entry fee, prizes…" />
        </Field>
        <Field label="Button" error={errors.cta_kind}>
          <Segmented value={f.cta_kind || "none"} onChange={(v) => set("cta_kind", v)} options={CTA} layoutId="pe-cta" />
        </Field>
        {f.cta_kind && f.cta_kind !== "none" && (
          <div className="pe-pair">
            <Field label="Button text" error={errors.cta_label} hint="Leave empty for the default.">
              <input className="input" maxLength={40} value={f.cta_label || ""} onChange={(e) => set("cta_label", e.target.value)}
                placeholder={{ book: "Book now", whatsapp: "RSVP on WhatsApp", link: "Learn more" }[f.cta_kind]} />
            </Field>
            {f.cta_kind !== "whatsapp" && (
              <Field label={f.cta_kind === "book" ? "Booking page (optional)" : "Link"} required={f.cta_kind === "link"} error={errors.cta_url}
                hint={f.cta_kind === "book" ? "Default: the games page. Or a site path like /events." : "https://… or a site path like /events"}>
                <input className="input" maxLength={255} value={f.cta_url || ""} onChange={(e) => set("cta_url", e.target.value)} placeholder={f.cta_kind === "book" ? "/games" : "https://"} />
              </Field>
            )}
          </div>
        )}
        {errors.image && <p className="err">{errors.image}</p>}
        {live && (
          <div className="pe-share card">
            <div className="row between wrap" style={{ gap: 8 }}>
              <a href={poster.public_url} target="_blank" rel="noreferrer" className="pe-url">{poster.public_url}</a>
              <span className="pill">{poster.views} view{poster.views === 1 ? "" : "s"}</span>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <button type="button" className="btn sm" onClick={copy}><Copy size={14} /> Copy link</button>
              <a className="btn sm" href={poster.public_url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
              <a className="btn sm whatsapp" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>
              {can("notify") && <button type="button" className="btn sm" onClick={notify}><Megaphone size={14} /> Send to players</button>}
              <button type="button" className="btn sm" onClick={downloadPng}><Download size={14} /> PNG</button>
            </div>
            {poster.has_unpublished_changes && <p className="hint" style={{ margin: 0 }}>The design changed since it was published. Publish the update to show it.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
