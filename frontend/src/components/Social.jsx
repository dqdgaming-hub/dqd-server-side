import { Mail, MapPin, Phone } from "lucide-react";
import { CONTACT } from "../lib/constants";

/* Brand glyphs (simple, single-path SVGs) — the icon pack has no brand logos. */
const Instagram = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);
const Facebook = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3z" /></svg>
);
const YouTube = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8zM10 15V9l5.2 3L10 15z" /></svg>
);
export const WhatsApp = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3a2.6 2.6 0 0 0-.8 1.9 4.5 4.5 0 0 0 1 2.4 10.3 10.3 0 0 0 4 3.5c1.5.6 2 .7 2.8.6a2.3 2.3 0 0 0 1.5-1.1 1.9 1.9 0 0 0 .1-1.1c0-.1-.2-.2-.5-.3z" /></svg>
);

export function SocialLinks({ site }) {
  const phone = site?.phone || CONTACT.phone;
  const wa = site?.whatsapp || CONTACT.whatsapp;
  const links = [
    { label: "Instagram", href: CONTACT.instagram, icon: <Instagram /> },
    { label: "Facebook", href: CONTACT.facebook, icon: <Facebook /> },
    { label: "YouTube", href: CONTACT.youtube, icon: <YouTube /> },
    { label: "WhatsApp", href: `https://wa.me/${wa}`, icon: <WhatsApp /> },
    { label: `Call ${phone}`, href: `tel:${phone.replace(/\s/g, "")}`, icon: <Phone /> },
    { label: `Email ${CONTACT.email}`, href: `mailto:${CONTACT.email}`, icon: <Mail /> },
    { label: "Directions on Google Maps", href: CONTACT.mapsUrl, icon: <MapPin /> },
  ];
  return (
    <div className="socials">
      {links.map((l) => (
        <a key={l.label} className="social" href={l.href} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" aria-label={l.label} title={l.label}>{l.icon}</a>
      ))}
    </div>
  );
}
