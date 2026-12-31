import { api } from "../lib/api";
import { looksLikeEmail, mobileNumber, openWhatsApp, PHONE_HELP, prepareWhatsAppTab, rememberWhatsAppRequest } from "../lib/phone";
import { visitorContext } from "../lib/visitor";

/** Server field errors → { field: "first message" }. */
export function fieldErrors(e) {
  return Object.fromEntries(Object.entries(e?.fields || {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}

/** Check the contact fields before sending (the server checks again). */
export function contactErrors({ phone, email }) {
  const fe = {};
  if (!String(phone || "").trim()) fe.phone = "Add your mobile number so we can confirm your slot on WhatsApp.";
  else if (!mobileNumber(phone)) fe.phone = PHONE_HELP;
  if (String(email || "").trim() && !looksLikeEmail(email)) fe.email = "That email doesn't look right. Check it, or leave it empty.";
  return fe;
}

/**
 * Save the request as a lead, go to the confirmation page and open WhatsApp with the message filled in.
 * Call it straight from the click: on a computer it opens the WhatsApp tab before the request so popup blockers allow it.
 */
export async function sendWhatsAppRequest(body, itemTitle, nav) {
  const tab = prepareWhatsAppTab();
  try {
    const r = await api.post("/track/guest-booking", { ...visitorContext(), ...body });
    const req = { ...r.data, item: itemTitle };
    rememberWhatsAppRequest(req);
    nav("/booking/requested", { state: req });
    openWhatsApp(r.data, tab);
    return r.data;
  } catch (e) {
    tab?.cancel();
    throw e;
  }
}
