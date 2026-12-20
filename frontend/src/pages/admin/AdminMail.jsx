import {
  Archive, ArrowLeft, Forward, Inbox, Mail, MailOpen, Paperclip, PenSquare, Plus, RefreshCw, Reply, ReplyAll,
  Search, Send, ShieldAlert, Tag, Trash2, Undo2, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Select from "../../components/Select";
import { Button, Empty, Field, Modal, Skeleton } from "../../components/ui";
import { api, API_URL, tokens } from "../../lib/api";
import { useAuth, useToast } from "../../lib/context";
import { useConfirm } from "../../components/Dialogs";
import { bytes, fmtDateTime, timeAgo } from "../../lib/format";
import { useSeo } from "../../lib/seo";

const FOLDERS = [
  { key: "inbox", label: "Inbox", icon: Inbox },
  { key: "sent", label: "Sent", icon: Send },
  { key: "archive", label: "Archive", icon: Archive },
  { key: "spam", label: "Spam", icon: ShieldAlert },
  { key: "trash", label: "Trash", icon: Trash2 },
];
const LABEL_COLORS = ["#E93D82", "#F76B15", "#FFC53D", "#30A46C", "#0090FF", "#6E56CF", "#8D8D8D"];
const POLL_MS = 60000;

const mailSocketUrl = () => {
  const base = API_URL.startsWith("http") ? API_URL : `${window.location.origin}${API_URL}`;
  return `${base.replace(/^http/, "ws").replace(/\/$/, "")}/ws/mail`;
};
const who = (s = "") => (s.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] || s).trim();
const fd = (obj, files) => {
  const f = new FormData();
  Object.entries(obj).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && f.append(k, v));
  (files || []).forEach((x) => f.append("files", x));
  return f;
};

/**
 * Staff-only live pings from /api/ws/mail (Resend webhook → server → here). Falls back to polling every
 * minute while the socket is down. conn: "connecting" | "live" | "polling".
 */
function useMailSocket(onPing) {
  const [conn, setConn] = useState("connecting");
  const ref = useRef(onPing);
  ref.current = onPing;
  useEffect(() => {
    let ws = null, stopped = false, retry = 0, ping = null, again = null, poll = null;
    const startPoll = () => { setConn("polling"); if (!poll) poll = setInterval(() => !document.hidden && ref.current({ event: "poll" }), POLL_MS); };
    const stopPoll = () => { clearInterval(poll); poll = null; };
    const reconnect = () => { clearTimeout(again); again = setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++) + Math.random() * 500); };
    async function connect() {
      if (stopped) return;
      // A cheap authed call first: if the access token expired, the api client refreshes it.
      await api.get("/auth/me", { silent: true }).catch(() => {});
      const token = tokens.get()?.access;
      if (!token || typeof WebSocket === "undefined") { startPoll(); return; }
      try { ws = new WebSocket(mailSocketUrl()); } catch { startPoll(); reconnect(); return; }
      ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }));
      ws.onmessage = (e) => {
        let d; try { d = JSON.parse(e.data); } catch { return; }
        if (d.type === "ready") {
          retry = 0; stopPoll(); setConn("live");
          clearInterval(ping); ping = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: "ping" })), 25000);
          ref.current({ event: "reconnected" });
        } else if (d.type === "mail") ref.current(d);
      };
      ws.onclose = () => { clearInterval(ping); if (!stopped) { startPoll(); reconnect(); } };
    }
    connect();
    return () => { stopped = true; clearInterval(ping); clearTimeout(again); stopPoll(); ws?.close(); };
  }, []);
  return conn;
}

function LabelDot({ color, size = 9 }) {
  return <span style={{ width: size, height: size, borderRadius: 99, background: color, display: "inline-block", flex: "none" }} />;
}

/** Email HTML from strangers: rendered in a sandboxed frame (no scripts, no access to the portal). */
function MailBody({ email }) {
  const frame = useRef(null);
  const [h, setH] = useState(120);
  const doc = useMemo(() => {
    if (!email.html) return null;
    return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
      html,body{margin:0;padding:0;font:14px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;color:#1c1c1c;background:#fff;word-wrap:break-word}
      img{max-width:100%;height:auto} table{max-width:100%} blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #ddd;color:#555}
    </style></head><body>${email.html}</body></html>`;
  }, [email.html]);
  if (!doc) return <pre className="mail-text">{email.text || "(no content)"}</pre>;
  const fit = () => { try { setH(Math.min(4000, frame.current.contentDocument.documentElement.scrollHeight + 8)); } catch { /* sandboxed */ } };
  return <iframe ref={frame} title={email.subject || "Email"} className="mail-frame" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" srcDoc={doc} style={{ height: h }} onLoad={fit} />;
}

function Composer({ mode, email, onSend, onCancel, busy }) {
  const [form, setForm] = useState({ to: "", cc: "", bcc: "", subject: "", text: "" });
  const [files, setFiles] = useState([]);
  const [showCc, setShowCc] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const isNew = mode === "new";
  const needsTo = isNew || mode === "forward";
  return (
    <div className="mail-composer stack" style={{ gap: 10 }}>
      {!isNew && <div className="hint">{mode === "forward" ? "Forwarding" : mode === "reply_all" ? "Replying to everyone on" : "Replying to"} <b>{who(email?.from)}</b></div>}
      {needsTo && <input className="input" placeholder="To — e.g. guest@gmail.com, team@dqdgaming.com" value={form.to} onChange={set("to")} />}
      {showCc ? (
        <div className="row" style={{ gap: 8 }}>
          <input className="input" placeholder="Cc" value={form.cc} onChange={set("cc")} />
          <input className="input" placeholder="Bcc" value={form.bcc} onChange={set("bcc")} />
        </div>
      ) : <button type="button" className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setShowCc(true)}>Add Cc / Bcc</button>}
      {isNew && <input className="input" placeholder="Subject" maxLength={300} value={form.subject} onChange={set("subject")} />}
      <textarea className="textarea" rows={isNew ? 10 : 6} placeholder={mode === "forward" ? "Add a note (optional)…" : "Write your message…"} value={form.text} onChange={set("text")} autoFocus={!isNew} />
      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ""; }} />
          <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}><Paperclip size={14} /> Attach</button>
          {files.map((f, i) => <span key={i} className="pill">{f.name} · {bytes(f.size)} <button type="button" className="pill-x" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove"><X size={12} /></button></span>)}
        </div>
        <div className="row" style={{ gap: 8 }}>
          {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Discard</button>}
          <Button className="primary" loading={busy} onClick={() => onSend(form, files)}
            disabled={(needsTo && !form.to.trim()) || (isNew && !form.subject.trim()) || (mode !== "forward" && !form.text.trim())}>
            <Send size={15} /> Send
          </Button>
        </div>
      </div>
    </div>
  );
}

function ThreadView({ inbox, threadId, labels, onBack, onChanged, reloadRef }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [t, setT] = useState(null);
  const [mode, setMode] = useState(null); // reply | reply_all | forward
  const [busy, setBusy] = useState(false);
  const [labelMenu, setLabelMenu] = useState(false);
  const base = `/admin/mail/inboxes/${inbox.id}/threads/${threadId}`;
  const load = useCallback(() => api.get(base, { silent: true }).then((r) => setT(r.data)).catch((e) => toast.error(e.message)), [base, toast]);
  useEffect(() => { setT(null); setMode(null); load(); }, [load]);
  useEffect(() => { reloadRef.current = load; return () => { reloadRef.current = null; }; }, [load, reloadRef]);

  const patch = async (body, msg) => {
    try { await api.patch(base, body); msg && toast.ok(msg); onChanged(); if (body.folder) onBack(); else load(); } catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    if (!(await confirm({ title: "Delete this conversation?", message: "It is deleted for good. This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    try { await api.delete(base); toast.ok("Deleted"); onChanged(); onBack(); } catch (e) { toast.error(e.message); }
  };
  const last = t?.emails?.[t.emails.length - 1];
  const lastInbound = [...(t?.emails || [])].reverse().find((e) => e.direction === "inbound") || last;
  const send = async (form, files) => {
    const target = mode === "forward" ? last : lastInbound;
    setBusy(true);
    try {
      const path = `${base}/emails/${target.id}/${mode === "forward" ? "forward" : "reply"}`;
      await api.post(path, fd({ ...form, reply_all: mode === "reply_all" ? "true" : undefined }, files));
      toast.ok(mode === "forward" ? "Forwarded" : "Reply sent");
      setMode(null); load(); onChanged();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const toggleLabel = (id) => {
    const cur = (t.labels || []).map((l) => l.id);
    patch({ labels: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  if (!t) return <div className="mail-read"><Skeleton h={60} /><Skeleton h={260} /></div>;
  return (
    <div className="mail-read">
      <div className="mail-read-head">
        <button className="btn icon ghost sm mail-back" onClick={onBack} aria-label="Back to list"><ArrowLeft size={18} /></button>
        <h2>{t.subject || "(no subject)"}</h2>
        <div className="row wrap" style={{ gap: 6 }}>
          {t.folder === "inbox"
            ? <button className="btn sm" onClick={() => patch({ folder: "archive" }, "Archived")}><Archive size={14} /> Archive</button>
            : <button className="btn sm" onClick={() => patch({ folder: "inbox" }, "Moved to Inbox")}><Undo2 size={14} /> To inbox</button>}
          {t.folder !== "spam" && t.folder !== "sent" && <button className="btn sm" onClick={() => patch({ folder: "spam" }, "Marked as spam")}><ShieldAlert size={14} /> Spam</button>}
          <button className="btn sm" onClick={() => patch({ read: false }, "Marked unread")}><Mail size={14} /> Unread</button>
          <div style={{ position: "relative" }}>
            <button className="btn sm" onClick={() => setLabelMenu(!labelMenu)}><Tag size={14} /> Label</button>
            {labelMenu && (
              <div className="mail-menu" onMouseLeave={() => setLabelMenu(false)}>
                {!labels.length && <p className="hint" style={{ padding: 8 }}>No labels yet — add one in the sidebar.</p>}
                {labels.map((l) => (
                  <label key={l.id} className="mail-menu-row"><input type="checkbox" checked={(t.labels || []).some((x) => x.id === l.id)} onChange={() => toggleLabel(l.id)} /> <LabelDot color={l.color} /> {l.name}</label>
                ))}
              </div>
            )}
          </div>
          {t.folder === "trash"
            ? <button className="btn sm danger" onClick={remove}><Trash2 size={14} /> Delete forever</button>
            : <button className="btn sm" onClick={() => patch({ folder: "trash" }, "Moved to Trash")}><Trash2 size={14} /> Trash</button>}
        </div>
        {t.labels?.length > 0 && <div className="row wrap" style={{ gap: 6 }}>{t.labels.map((l) => <span key={l.id} className="pill"><LabelDot color={l.color} /> {l.name}</span>)}</div>}
      </div>

      <div className="mail-msgs">
        {t.emails.map((e) => (
          <article key={e.id} className={`mail-msg ${e.direction}`}>
            <header>
              <div><b>{who(e.from)}</b> <span className="hint">&lt;{(e.from || "").match(/<([^>]+)>/)?.[1] || e.from}&gt;</span>
                <div className="hint">to {(e.to || []).join(", ")}{e.cc?.length ? ` · cc ${e.cc.join(", ")}` : ""}</div></div>
              <span className="hint" title={fmtDateTime(e.received_at)}>{timeAgo(e.received_at)}</span>
            </header>
            <MailBody email={e} />
            {e.attachments?.length > 0 && (
              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                {e.attachments.map((a) => <span key={a.id} className="pill"><Paperclip size={12} /> {a.filename || "file"}{a.size ? ` · ${bytes(a.size)}` : ""}</span>)}
              </div>
            )}
          </article>
        ))}
      </div>

      {mode ? <Composer mode={mode} email={mode === "forward" ? last : lastInbound} busy={busy} onSend={send} onCancel={() => setMode(null)} /> : (
        <div className="row wrap" style={{ gap: 8, padding: "4px 0 12px" }}>
          <button className="btn" onClick={() => setMode("reply")}><Reply size={15} /> Reply</button>
          {((lastInbound?.to?.length || 0) + (lastInbound?.cc?.length || 0)) > 1 && <button className="btn" onClick={() => setMode("reply_all")}><ReplyAll size={15} /> Reply all</button>}
          <button className="btn" onClick={() => setMode("forward")}><Forward size={15} /> Forward</button>
        </div>
      )}
    </div>
  );
}

/** Admin → Mail: the Resend inboxes (receive, read, reply, forward, compose, organise), updated live. */
export function AdminMail() {
  const confirm = useConfirm();
  useSeo({ title: "Mail", noindex: true });
  const toast = useToast();
  const { user } = useAuth();
  const isSuper = user?.role === "super_admin";
  const [inboxes, setInboxes] = useState(null);
  const [inboxId, setInboxId] = useState(() => localStorage.getItem("dqd.mail.inbox") || "");
  const [folder, setFolder] = useState("inbox");
  const [labelFilter, setLabelFilter] = useState("");
  const [labels, setLabels] = useState([]);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [newInbox, setNewInbox] = useState(null);
  const [newLabel, setNewLabel] = useState(null);
  const [busy, setBusy] = useState(false);
  const inbox = inboxes?.find((i) => i.id === inboxId) || inboxes?.[0];

  const loadInboxes = useCallback(() => api.get("/admin/mail/inboxes", { silent: true }).then((r) => setInboxes(r.data)).catch((e) => { setInboxes([]); toast.error(e.message); }), [toast]);
  const loadLabels = useCallback(() => inbox && api.get(`/admin/mail/inboxes/${inbox.id}/labels`, { silent: true }).then((r) => setLabels(r.data)).catch(() => setLabels([])), [inbox?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadList = useCallback(async (after) => {
    if (!inbox) return;
    try {
      const r = await api.get(`/admin/mail/inboxes/${inbox.id}/threads`, { silent: true, params: { folder, q: search || undefined, label: labelFilter || undefined, after } });
      setList((prev) => (after ? [...(prev || []), ...r.data.results] : r.data.results));
      setHasMore(r.data.has_more);
    } catch (e) { setList((p) => p || []); toast.error(e.message); }
  }, [inbox?.id, folder, search, labelFilter, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadInboxes(); }, [loadInboxes]);
  useEffect(() => { if (inbox) localStorage.setItem("dqd.mail.inbox", inbox.id); }, [inbox?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadLabels(); }, [loadLabels]);
  useEffect(() => { setList(null); loadList(); }, [loadList]);
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  // Live: webhook pings arrive in bursts (received → thread.created …), so fold them into one refresh.
  const threadReload = useRef(null);
  const live = useRef({ list: false, thread: false, labels: false, timer: null });
  const cur = useRef({});
  cur.current = { inbox, openId, loadList, loadInboxes, loadLabels };
  const conn = useMailSocket((p) => {
    const c = cur.current, L = live.current;
    const here = !p.inbox_id || p.inbox_id === c.inbox?.id || p.inbox_id === c.inbox?.email_address;
    if (p.event === "inbox.email.received" && here) toast.ok("New email received");
    if (here) L.list = true;
    if (p.event === "reconnected" || p.event === "poll" || (p.thread_id && p.thread_id === c.openId)) L.thread = true;
    if (p.event === "labels.updated" && here) L.labels = true;
    clearTimeout(L.timer);
    L.timer = setTimeout(() => {
      const c2 = cur.current;
      c2.loadInboxes(); // unread counts for every inbox
      if (L.list) c2.loadList();
      if (L.labels) c2.loadLabels();
      if (L.thread && c2.openId) threadReload.current?.();
      live.current = { list: false, thread: false, labels: false, timer: null };
    }, 400);
  });

  const refreshAll = () => { loadList(); loadInboxes(); };
  const compose = async (form, files) => {
    setBusy(true);
    try { await api.post(`/admin/mail/inboxes/${inbox.id}/send`, fd(form, files)); toast.ok("Email sent"); setComposeOpen(false); if (folder === "sent") loadList(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const addInbox = async () => {
    setBusy(true);
    try { const r = await api.post("/admin/mail/inboxes", newInbox); toast.ok("Inbox created"); setNewInbox(null); await loadInboxes(); setInboxId(r.data.id); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const addLabel = async () => {
    setBusy(true);
    try { await api.post(`/admin/mail/inboxes/${inbox.id}/labels`, newLabel); setNewLabel(null); loadLabels(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const removeLabel = async (l) => {
    if (!(await confirm({ title: `Delete the label “${l.name}”?`, message: "Conversations keep their mail.", confirmLabel: "Delete label", danger: true }))) return;
    try { await api.delete(`/admin/mail/inboxes/${inbox.id}/labels/${l.id}`); if (labelFilter === l.id) setLabelFilter(""); loadLabels(); } catch (e) { toast.error(e.message); }
  };

  if (!inboxes) return <Skeleton h={480} />;
  if (!inboxes.length) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <Empty icon="Mail" title="No inboxes yet" action={isSuper && <button className="btn primary" onClick={() => setNewInbox({ email_address: "", name: "", from_name: "" })}><Plus size={15} /> Add an inbox</button>}>
          Inboxes live in Resend. Add one on your verified domain (e.g. support@dqdgaming.com) to start receiving mail here.
        </Empty>
        <InboxModal value={newInbox} onChange={setNewInbox} onSave={addInbox} busy={busy} />
      </div>
    );
  }

  return (
    <div className={`mail-app ${openId ? "reading" : ""}`}>
      <aside className="mail-side card">
        <Button className="primary block" onClick={() => setComposeOpen(true)}><PenSquare size={16} /> Compose</Button>
        <label className="hint" style={{ marginTop: 6 }}>Inbox</label>
        <Select className="select mail-inbox-pick" value={inbox?.id} onChange={(e) => { setInboxId(e.target.value); setOpenId(null); setLabelFilter(""); }}>
          {inboxes.map((i) => <option key={i.id} value={i.id}>{i.name && i.name !== i.email_address ? `${i.name} — ` : ""}{i.email_address}{i.unread ? ` (${i.unread})` : ""}</option>)}
        </Select>
        {isSuper && <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setNewInbox({ email_address: "", name: "", from_name: "" })}><Plus size={13} /> New inbox</button>}
        <nav className="mail-folders">
          {FOLDERS.map(({ key, label, icon: I }) => (
            <button key={key} className={folder === key && !labelFilter ? "on" : ""} onClick={() => { setFolder(key); setLabelFilter(""); setOpenId(null); }}>
              <I size={16} /> <span>{label}</span>{key === "inbox" && inbox?.unread > 0 && <em>{inbox.unread}</em>}
            </button>
          ))}
        </nav>
        <div className="row between" style={{ marginTop: 8 }}><span className="hint">Labels</span><button className="btn icon ghost sm" onClick={() => setNewLabel({ name: "", color: LABEL_COLORS[0] })} aria-label="New label"><Plus size={14} /></button></div>
        <nav className="mail-folders">
          {labels.map((l) => (
            <button key={l.id} className={labelFilter === l.id ? "on" : ""} onClick={() => { setLabelFilter(labelFilter === l.id ? "" : l.id); setOpenId(null); }}>
              <LabelDot color={l.color} /> <span>{l.name}</span>
              <X size={13} className="mail-x" onClick={(e) => { e.stopPropagation(); removeLabel(l); }} />
            </button>
          ))}
        </nav>
        <div className={`mail-conn ${conn}`} title={conn === "live" ? "New mail appears instantly" : "Live updates unavailable — checking every minute"}>
          <span /> {conn === "live" ? "Live" : conn === "polling" ? "Checking every minute" : "Connecting…"}
        </div>
      </aside>

      <section className="mail-list card">
        <div className="row" style={{ gap: 8, padding: 10 }}>
          <div className="input-wrap" style={{ flex: 1 }}><Search size={16} /><input className="input" placeholder={`Search ${labelFilter ? "label" : folder}…`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <button className="btn icon ghost" onClick={refreshAll} aria-label="Refresh"><RefreshCw size={16} /></button>
        </div>
        {!list ? <div style={{ padding: 10 }}><Skeleton h={300} /></div> : !list.length ? (
          <Empty icon={folder === "inbox" ? "Inbox" : "MailOpen"} title={search ? "Nothing matches" : `No mail in ${labelFilter ? "this label" : FOLDERS.find((f) => f.key === folder).label}`}>
            {folder === "inbox" && !search ? `Mail sent to ${inbox.email_address} shows up here as it arrives.` : null}
          </Empty>
        ) : (
          <div className="mail-rows">
            {list.map((t) => (
              <button key={t.id} className={`mail-row ${t.read ? "" : "unread"} ${openId === t.id ? "on" : ""}`} onClick={() => setOpenId(t.id)}>
                <div className="row between" style={{ gap: 8 }}>
                  <b className="mail-from">{folder === "sent" ? `To: ${(t.to || []).join(", ")}` : who(t.from)}{t.email_count > 1 && <small> {t.email_count}</small>}</b>
                  <span className="hint" style={{ whiteSpace: "nowrap" }}>{timeAgo(t.received_at)}</span>
                </div>
                <div className="mail-subj">{t.has_attachment && <Paperclip size={12} />} {t.subject || "(no subject)"}</div>
                {t.labels?.length > 0 && <div className="row wrap" style={{ gap: 4 }}>{t.labels.map((l) => <span key={l.id} className="mail-tag"><LabelDot color={l.color} size={7} /> {l.name}</span>)}</div>}
              </button>
            ))}
            {hasMore && <button className="btn ghost block" onClick={() => loadList(list[list.length - 1].id)}>Load more</button>}
          </div>
        )}
      </section>

      <section className="mail-pane card">
        {openId ? <ThreadView key={openId} inbox={inbox} threadId={openId} labels={labels} onBack={() => setOpenId(null)} onChanged={refreshAll} reloadRef={threadReload} />
          : <Empty icon="MailOpen" title="Pick a conversation">Choose an email on the left to read and reply.</Empty>}
      </section>

      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="New email" subtitle={`From ${inbox?.from_name ? `${inbox.from_name} <${inbox.email_address}>` : inbox?.email_address}`} icon={<PenSquare size={18} />} wide>
        <Composer mode="new" busy={busy} onSend={compose} />
      </Modal>
      <InboxModal value={newInbox} onChange={setNewInbox} onSave={addInbox} busy={busy} />
      <Modal open={!!newLabel} onClose={() => setNewLabel(null)} title="New label" icon={<Tag size={18} />}
        footer={<Button className="primary" loading={busy} disabled={!newLabel?.name?.trim()} onClick={addLabel}>Create label</Button>}>
        {newLabel && (
          <div className="stack" style={{ gap: 12 }}>
            <Field label="Name"><input className="input" maxLength={40} value={newLabel.name} onChange={(e) => setNewLabel({ ...newLabel, name: e.target.value })} placeholder="e.g. Bookings, Urgent" autoFocus /></Field>
            <Field label="Colour"><div className="row" style={{ gap: 8 }}>{LABEL_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setNewLabel({ ...newLabel, color: c })} aria-label={c}
                style={{ width: 26, height: 26, borderRadius: 99, background: c, border: newLabel.color === c ? "3px solid var(--text)" : "2px solid transparent", cursor: "pointer" }} />
            ))}</div></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

function InboxModal({ value, onChange, onSave, busy }) {
  return (
    <Modal open={!!value} onClose={() => onChange(null)} title="New inbox" subtitle="The address must be on a domain verified in Resend." icon={<Mail size={18} />}
      footer={<Button className="primary" loading={busy} disabled={!value?.email_address?.includes("@")} onClick={onSave}>Create inbox</Button>}>
      {value && (
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Email address" required><input className="input" type="email" value={value.email_address} onChange={(e) => onChange({ ...value, email_address: e.target.value })} placeholder="support@dqdgaming.com" autoFocus /></Field>
          <Field label="Inbox name"><input className="input" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="Customer support" /></Field>
          <Field label="Sender name" hint="What people see as the sender when you reply."><input className="input" value={value.from_name} onChange={(e) => onChange({ ...value, from_name: e.target.value })} placeholder="DQD Gaming Hub" /></Field>
        </div>
      )}
    </Modal>
  );
}
