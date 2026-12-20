import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../lib/context";
import { Button, Field } from "./ui";

/**
 * Open a new tab inside the click (so popup blockers allow it), then point it at WhatsApp once the server
 * has built the message. Call `go(url)` with the wa.me link, or `cancel()` if the request failed.
 */
export function whatsAppTab() {
  const w = window.open("", "_blank");
  return {
    go(url) {
      if (!url) { w?.close(); return; }
      if (w) { w.opener = null; w.location.href = url; } else window.location.href = url;
    },
    cancel() { w?.close(); },
  };
}

/**
 * "Send on WhatsApp" (admin only). Opens a chat with the customer, pre-filled with a message the server builds.
 * Default: a booking confirmation + e-ticket link (`code`). Pass `endpoint` for other messages (e.g. loyalty points).
 * If the customer has no number on file, asks for their WhatsApp number first (saved to their account).
 */
export default function WhatsAppSend({ code, endpoint, phone, url: readyUrl, label = "Send on WhatsApp", title, className = "whatsapp", size, onPhoneSaved }) {
  const toast = useToast();
  const [num, setNum] = useState("");
  const [busy, setBusy] = useState(false);
  const missing = !phone;

  async function send() {
    if (readyUrl && !missing) { window.open(readyUrl, "_blank", "noopener"); return; }
    if (missing && num.replace(/\D/g, "").length < 10) { toast.error("Enter the customer's WhatsApp number."); return; }
    const tab = whatsAppTab();
    setBusy(true);
    try {
      const r = await api.post(endpoint || `/admin/bookings/${code}/whatsapp`, missing ? { whatsapp_phone: num } : {});
      tab.go(r.data.whatsapp_url);
      if (missing) onPhoneSaved?.(r.data.whatsapp_phone);
    } catch (e) {
      tab.cancel();
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      {missing && (
        <Field label="Customer's WhatsApp number" info="No mobile number on this account yet — it will be saved to their profile.">
          <input className="input" inputMode="tel" placeholder="98765 43210" value={num} onChange={(e) => setNum(e.target.value)} />
        </Field>
      )}
      <Button className={`${className}${size ? ` ${size}` : ""}`} loading={busy} onClick={send} title={title} aria-label={title}><MessageCircle size={size === "sm" ? 14 : 16} /> {label}</Button>
    </div>
  );
}

/**
 * Optional "Also send on WhatsApp" switch for forms that add or redeem loyalty points.
 * Shows a number field when the player has no mobile on file. Value: { on, phone }.
 */
export function WhatsAppOption({ value, onChange, phone, name }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      <label className="check">
        <input type="checkbox" checked={value.on} onChange={(e) => onChange({ ...value, on: e.target.checked })} />
        <MessageCircle size={15} style={{ color: "#25D366" }} /> Also send on WhatsApp <span className="hint">(optional)</span>
      </label>
      {value.on && (phone
        ? <p className="hint" style={{ margin: 0 }}>WhatsApp opens with a message to {name || "the player"} ({phone}) after saving.</p>
        : (
          <Field label="Player's WhatsApp number" info="No mobile number on this account yet — it will be saved to their profile.">
            <input className="input" inputMode="tel" placeholder="98765 43210" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
          </Field>
        ))}
    </div>
  );
}
