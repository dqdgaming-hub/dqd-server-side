/* Posters & invites: drafts list (create, rename, duplicate, delete) and the editor route.
 * The Konva editor is a separate lazy chunk; phones get a read-only preview instead (editing needs a tablet or computer). */
import { Copy, ExternalLink, Eye, FilePlus2, Globe, LayoutTemplate, Monitor, Pencil, Search, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BrandLoader } from "../../components/Loader";
import Select from "../../components/Select";
import { Button, Empty, Field, Modal, Segmented, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { useToast } from "../../lib/context";
import { fmtDateTime } from "../../lib/format";
import { useSeo } from "../../lib/seo";
import { blankScene, checkSize, SIZES } from "./posters/scene.js";
import TEMPLATES from "./posters/templates.js";
import { readPalettes } from "./posters/theme.js";

const PosterEditor = lazy(() => import("./posters/PosterEditor.jsx"));
const fieldErrors = (ex) => Object.fromEntries(Object.entries(ex.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));

function useWide(min = 768) {
  const q = `(min-width: ${min}px)`;
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setWide(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return wide;
}

function NewPoster({ open, onClose, onCreated }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", size: "igpt", w: 1080, h: 1350, template: "tournament" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const size = SIZES.find((s) => s.key === f.size);
    const W = size ? size.w : Number(f.w);
    const H = size ? size.h : Number(f.h);
    const errs = checkSize(W, H);
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setBusy(true);
    setErrors({});
    try {
      const P = readPalettes().dark;
      const t = TEMPLATES.find((x) => x.key === f.template);
      const scene = t ? t.build(W, H, P) : blankScene(P);
      const r = await api.post("/admin/posters", { name: f.name.trim() || (t ? t.label : "Untitled poster"), width: W, height: H, scene: { ...scene, width: W, height: H } });
      onCreated(r.data);
    } catch (ex) {
      setErrors(fieldErrors(ex));
      toast.error(ex.message);
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New poster or invite" icon={<FilePlus2 size={18} />} footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <Button className="primary" loading={busy} onClick={create}>Create and edit</Button>
    </>}>
      <div className="stack" style={{ gap: 14 }}>
        <Field label="Name" error={errors.name} hint="Only staff see this name. You set the public title when publishing.">
          <input className="input" maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. FIFA Cup — December" />
        </Field>
        <Field label="Size">
          <Select className="select" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}>
            {SIZES.map((s) => <option key={s.key} value={s.key}>{s.label} · {s.w}×{s.h} ({s.hint})</option>)}
            <option value="custom">Custom size</option>
          </Select>
        </Field>
        {f.size === "custom" && (
          <div className="form-grid">
            <Field label="Width (px)" error={errors.width}><input className="input" type="number" value={f.w} onChange={(e) => setF({ ...f, w: e.target.value })} /></Field>
            <Field label="Height (px)" error={errors.height}><input className="input" type="number" value={f.h} onChange={(e) => setF({ ...f, h: e.target.value })} /></Field>
          </div>
        )}
        <Field label="Start from">
          <div className="pe-templates">
            {[...TEMPLATES, { key: "", label: "Blank page", hint: "DQD background, nothing else" }].map((t) => (
              <button key={t.key || "blank"} type="button" className={`pe-template ${f.template === t.key ? "on" : ""}`} aria-pressed={f.template === t.key}
                onClick={() => setF({ ...f, template: t.key })}><b>{t.label}</b><small>{t.hint}</small></button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

/** /admin/posters */
export function AdminPosters() {
  useSeo({ title: "Posters & invites", noindex: true });
  const toast = useToast();
  const nav = useNavigate();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const load = useCallback(() => {
    setError("");
    return api.get("/admin/posters", { params: { q: q || undefined, status: status || undefined } })
      .then((r) => setRows(r.data.results)).catch((ex) => { setError(ex.message); setRows([]); });
  }, [q, status]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const duplicate = async (p) => {
    try { await api.post(`/admin/posters/${p.id}/duplicate`); toast.ok("Copy made"); load(); } catch (ex) { toast.error(ex.message); }
  };
  const rename = async () => {
    setBusy(true); setErrors({});
    try { await api.patch(`/admin/posters/${renaming.id}`, { name: renaming.name }); setRenaming(null); toast.ok("Renamed"); load(); }
    catch (ex) { setErrors(fieldErrors(ex)); toast.error(ex.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api.delete(`/admin/posters/${deleting.id}`); setDeleting(null); toast.ok("Deleted"); load(); }
    catch (ex) { toast.error(ex.message); } finally { setBusy(false); }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="row wrap" style={{ gap: 10 }}>
          <div className="input-wrap" style={{ width: 260, maxWidth: "100%" }}><Search size={17} /><input className="input" placeholder="Search posters…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search posters" /></div>
          <Segmented value={status} onChange={setStatus} layoutId="poster-status" options={[{ value: "", label: "All" }, { value: "draft", label: "Drafts" }, { value: "published", label: "Published" }]} />
        </div>
        <button type="button" className="btn primary" onClick={() => setCreating(true)}><FilePlus2 size={16} /> New poster</button>
      </div>

      {rows === null ? (
        <div className="card-grid">{[0, 1, 2].map((i) => <Skeleton key={i} h={300} />)}</div>
      ) : error ? (
        <Empty icon="Ghost" title="Couldn't load posters" action={<button type="button" className="btn" onClick={load}>Try again</button>}>{error}</Empty>
      ) : !rows.length ? (
        <Empty icon="Layers" title={q || status ? "No posters match" : "No posters yet"}
          action={<button type="button" className="btn primary" onClick={() => setCreating(true)}><LayoutTemplate size={16} /> Start from a template</button>}>
          Design tournament invites, party invitations, event posters and offer flyers, then publish them to a link with a QR code.
        </Empty>
      ) : (
        <div className="card-grid">
          {rows.map((p) => (
            <article key={p.id} className="card poster-card">
              <Link to={`/admin/posters/${p.id}`} className="poster-thumb" style={{ aspectRatio: `${p.width} / ${p.height}` }} aria-label={`Edit ${p.name}`}>
                {p.thumbnail_url ? <img src={p.thumbnail_url} alt="" loading="lazy" /> : <LayoutTemplate size={28} className="muted" />}
              </Link>
              <div className="stack" style={{ gap: 6, padding: "12px 14px 14px" }}>
                <div className="row between" style={{ gap: 8 }}>
                  <b className="poster-name" title={p.name}>{p.name}</b>
                  <span className={`pill ${p.status === "published" ? (p.has_unpublished_changes ? "warn" : "success") : ""}`}>{p.status === "published" ? "Published" : "Draft"}</span>
                </div>
                <div className="hint">{p.width}×{p.height} · edited {fmtDateTime(p.updated_at)}{p.status === "published" ? <> · <Eye size={12} style={{ verticalAlign: -2 }} /> {p.views}</> : null}</div>
                <div className="row wrap" style={{ gap: 4 }}>
                  <Link className="btn sm primary" to={`/admin/posters/${p.id}`}><Pencil size={14} /> Edit</Link>
                  {p.status === "published" && <a className="btn icon sm ghost" href={p.public_url} target="_blank" rel="noreferrer" title="Open public page" aria-label="Open public page"><ExternalLink size={15} /></a>}
                  <button type="button" className="btn icon sm ghost" onClick={() => setRenaming({ id: p.id, name: p.name })} title="Rename" aria-label="Rename"><Pencil size={15} /></button>
                  <button type="button" className="btn icon sm ghost" onClick={() => duplicate(p)} title="Duplicate" aria-label="Duplicate"><Copy size={15} /></button>
                  <button type="button" className="btn icon sm ghost" onClick={() => setDeleting(p)} title="Delete" aria-label="Delete"><Trash2 size={15} /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <NewPoster open={creating} onClose={() => setCreating(false)} onCreated={(p) => { setCreating(false); nav(`/admin/posters/${p.id}`); }} />
      <Modal open={!!renaming} onClose={() => setRenaming(null)} title="Rename poster" footer={<>
        <button type="button" className="btn" onClick={() => setRenaming(null)}>Cancel</button>
        <Button className="primary" loading={busy} onClick={rename}>Save name</Button>
      </>}>
        <Field label="Name" error={errors.name} hint="The public link stays the same, so printed QR codes keep working.">
          <input className="input" autoFocus maxLength={120} value={renaming?.name || ""} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && rename()} />
        </Field>
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete this poster?" footer={<>
        <button type="button" className="btn" onClick={() => setDeleting(null)}>Cancel</button>
        <Button className="danger" loading={busy} onClick={remove}><Trash2 size={15} /> Delete for good</Button>
      </>}>
        <p className="muted">“{deleting?.name}” and its pictures are deleted permanently.{deleting?.status === "published" ? " Its public page and QR code will stop working." : ""} This can't be undone.</p>
      </Modal>
    </div>
  );
}

/** /admin/posters/:id */
export function AdminPosterEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const wide = useWide();
  const [poster, setPoster] = useState(null);
  const [error, setError] = useState("");
  useSeo({ title: poster ? `Edit ${poster.name}`.slice(0, 40) : "Poster editor", noindex: true });
  useEffect(() => {
    api.get(`/admin/posters/${id}`).then((r) => setPoster(r.data)).catch((ex) => setError(ex.message));
  }, [id]);

  if (error) return <Empty icon="Ghost" title="Couldn't open this poster" action={<Link className="btn" to="/admin/posters">Back to posters</Link>}>{error}</Empty>;
  if (!poster) return <BrandLoader label="Opening the editor" />;
  if (!wide) {
    return (
      <div className="stack" style={{ gap: 14 }}>
        <div className="card pad row" style={{ gap: 12, alignItems: "flex-start" }}>
          <Monitor size={22} style={{ flex: "0 0 auto", color: "var(--primary-ink)" }} />
          <div><b>Editing needs a tablet or computer</b><p className="muted" style={{ marginTop: 4 }}>This is a read-only preview. Open this page on a screen at least 768 px wide to edit the design.</p></div>
        </div>
        <div className="card poster-card">
          <div className="poster-thumb" style={{ aspectRatio: `${poster.width} / ${poster.height}` }}>
            {poster.image_url || poster.thumbnail_url ? <img src={poster.status === "published" ? poster.image_url : poster.thumbnail_url} alt={poster.title || poster.name} /> : <LayoutTemplate size={28} className="muted" />}
          </div>
          <div className="stack" style={{ gap: 8, padding: 14 }}>
            <b>{poster.name}</b>
            <span className="hint">{poster.width}×{poster.height} · {poster.status === "published" ? `Published · ${poster.views} views` : "Draft"}</span>
            {poster.status === "published" && <a className="btn sm" href={poster.public_url} target="_blank" rel="noreferrer"><Globe size={14} /> Open public page</a>}
            <Link className="btn sm ghost" to="/admin/posters">Back to posters</Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <Suspense fallback={<BrandLoader label="Opening the editor" />}>
      <PosterEditor key={poster.id} poster={poster} onChange={(p) => setPoster((old) => ({ ...old, ...p, scene: old.scene }))} onBack={() => nav("/admin/posters")} />
    </Suspense>
  );
}
