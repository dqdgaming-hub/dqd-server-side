import { AlertTriangle, HelpCircle, Info as InfoIcon, PenLine } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createDialogQueue } from "../lib/dialogQueue";
import { Field, Modal } from "./ui";

/* Themed replacements for window.alert / confirm / prompt, built on Modal (a bottom sheet on phones).
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: "Delete booking?", message: "This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
 *   await useAlert()("Saved");                       // resolves when closed
 *   const name = await usePrompt()({ title: "Rename", label: "Name", defaultValue: "x" });  // text, or null if cancelled
 * Provided once near the app root (main.jsx). */

const DialogCtx = createContext(null);

function DialogView({ d, onSettle }) {
  const [value, setValue] = useState(d?.defaultValue ?? "");
  const [error, setError] = useState("");
  const restore = useRef(null);
  useEffect(() => {
    setValue(d?.defaultValue ?? ""); setError("");
    // Put focus back where it was (the button that opened the dialog) once it closes.
    if (d) { if (!restore.current) restore.current = document.activeElement; }
    else if (restore.current?.isConnected) { restore.current.focus?.({ preventScroll: true }); restore.current = null; }
  }, [d]);
  const kind = d?.kind;
  const icon = !d ? null : d.danger ? <AlertTriangle size={18} /> : kind === "prompt" ? <PenLine size={18} /> : kind === "alert" ? <InfoIcon size={18} /> : <HelpCircle size={18} />;
  const ok = () => {
    if (kind !== "prompt") return onSettle(kind === "confirm" ? true : undefined);
    const v = String(value ?? "").trim();
    if (d.required && !v) { setError(d.requiredMessage || `Enter ${String(d.label || "a value").toLowerCase()} to continue.`); return; }
    onSettle(v);
  };
  return (
    <Modal open={!!d} onClose={() => onSettle(undefined)} title={d?.title} icon={icon} className={`dialog-layer ${d?.danger ? "is-danger" : ""}`} role="alertdialog"
      footer={d && <>
        {kind !== "alert" && <button type="button" className="btn ghost" onClick={() => onSettle(undefined)} autoFocus={!!d.danger}>{d.cancelLabel}</button>}
        <button type="button" className={`btn ${d.danger ? "danger solid" : "primary"}`} onClick={ok} autoFocus={!d.danger && kind !== "prompt"}>{d.confirmLabel}</button>
      </>}>
      {d?.message && <p className="dialog-msg">{d.message}</p>}
      {kind === "prompt" && (
        <form onSubmit={(e) => { e.preventDefault(); ok(); }} style={{ marginTop: d.message ? 14 : 0 }}>
          <Field label={d.label} error={error} hint={d.hint}>
            {d.multiline
              ? <textarea className="input" rows={4} autoFocus value={value} placeholder={d.placeholder} onChange={(e) => { setValue(e.target.value); setError(""); }} />
              : <input className="input" autoFocus value={value} placeholder={d.placeholder} type={d.inputType || "text"} onChange={(e) => { setValue(e.target.value); setError(""); }} />}
          </Field>
        </form>
      )}
    </Modal>
  );
}

export function DialogProvider({ children }) {
  const queue = useMemo(() => createDialogQueue(), []);
  const [current, setCurrent] = useState(null);
  useEffect(() => queue.subscribe(setCurrent), [queue]);
  const api = useMemo(() => ({
    confirm: (o) => queue.open("confirm", o),
    alert: (o) => queue.open("alert", o),
    prompt: (o) => queue.open("prompt", o),
  }), [queue]);
  return (
    <DialogCtx.Provider value={api}>
      {children}
      <DialogView d={current} onSettle={(v) => queue.settle(v)} />
    </DialogCtx.Provider>
  );
}

const useDialogs = () => {
  const ctx = useContext(DialogCtx);
  if (!ctx) throw new Error("Dialog hooks need <DialogProvider> near the app root.");
  return ctx;
};
/** `await confirm(text | { title, message, confirmLabel, cancelLabel, danger })` → true / false. */
export const useConfirm = () => useDialogs().confirm;
/** `await alert(text | { title, message, confirmLabel })` → resolves when closed. */
export const useAlert = () => useDialogs().alert;
/** `await prompt({ title, message, label, defaultValue, placeholder, required, multiline })` → text, or null when cancelled. */
export const usePrompt = () => useDialogs().prompt;
