/** Promise-based queue behind the themed confirm / alert / prompt dialogs (components/Dialogs.jsx).
 *  One dialog shows at a time; later requests wait their turn. Plain JS so it can be unit-tested with node --test. */

const DEFAULTS = {
  confirm: { title: "Are you sure?", confirmLabel: "Confirm", cancelLabel: "Cancel" },
  alert: { title: "Heads up", confirmLabel: "OK" },
  prompt: { title: "Enter a value", confirmLabel: "OK", cancelLabel: "Cancel", defaultValue: "" },
};

/** Turn `confirm("Delete it?")` or `confirm({ title, message, … })` into one options object. */
export function normalise(kind, opts) {
  const o = typeof opts === "string" ? { message: opts } : { ...(opts || {}) };
  return { ...DEFAULTS[kind], ...o, kind };
}

/** What a dialog resolves to when it is dismissed (Escape, backdrop, close button). */
export const dismissValue = (kind) => (kind === "confirm" ? false : kind === "prompt" ? null : undefined);

export function createDialogQueue() {
  const waiting = [];
  let current = null;
  const subs = new Set();
  const emit = () => subs.forEach((fn) => fn(current));
  const next = () => { current = waiting.shift() || null; emit(); };

  return {
    /** Ask a question; resolves with true/false (confirm), undefined (alert) or the text / null (prompt). */
    open(kind, opts) {
      return new Promise((resolve) => {
        waiting.push({ id: Math.random().toString(36).slice(2), ...normalise(kind, opts), resolve });
        if (!current) next();
      });
    },
    /** Close the dialog on screen with a value and show the next one, if any. */
    settle(value) {
      if (!current) return;
      const { resolve, kind } = current;
      resolve(value === undefined ? dismissValue(kind) : value);
      next();
    },
    dismiss() { if (current) this.settle(dismissValue(current.kind)); },
    current: () => current,
    pending: () => waiting.length,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
