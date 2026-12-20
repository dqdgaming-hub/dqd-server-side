/**
 * Every hard-coded detail of the site lives here.
 * Live values from the API (/site) override phone/address/hours when available.
 */
export const BRAND = {
  name: "DQD Gaming Hub",
  short: "DQD",
  tagline: "Kochi's friendliest gaming lounge",
  description:
    "Book PS5, VR, racing sims, PC eSports, board games and a private mini theatre at DQD Gaming Hub, Kochi. Events, happy hours and loyalty rewards.",
  city: "Kochi",
  region: "Kerala",
  country: "IN",
  foundedYear: 2025,
};

/** The public site address. Canonical URLs, the sitemap and link previews all use it (set VITE_SITE_URL to change it). */
export const SITE_URL = String(import.meta.env?.VITE_SITE_URL || "https://dqdgaming.com").replace(/\/+$/, "");

export const CONTACT = {
  phone: "+91 79471 05311",
  whatsapp: "917947105311",
  email: "dqdgaminghub.web@gmail.com",
  address: "Kadavanthra Jn, Opposite KR Bakers, Ernakulam, Kochi - 682020",
  // The same address in parts, for search engines (schema.org PostalAddress). Keep it in step with `address`.
  postal: { street: "Kadavanthra Jn, Opposite KR Bakers", area: "Kadavanthra", locality: "Kochi", district: "Ernakulam", postalCode: "682020" },
  // Pin: Kadavanthra Junction, opposite KR Bakers, Kochi 682020. Adjust lat/lng if you move the pin in Google Maps.
  map: { lat: 9.96655, lng: 76.29861, zoom: 18, label: "DQD Gaming Hub, Kadavanthra Junction, Kochi" },
  mapsUrl: "https://www.google.com/maps/dir/?api=1&destination=9.96655,76.29861",
  mapsEmbed: "https://maps.google.com/maps?q=9.96655,76.29861&z=18&output=embed",
  instagram: "https://www.instagram.com/dqdgaminghub",
  facebook: "https://www.facebook.com/dqdgaminghub",
  youtube: "https://www.youtube.com/@dqdgaminghub",
  // Fallback only — set the real link in Admin → Settings ("Google review link").
  googleReview: "https://search.google.com/local/writereview?placeid=",
};

/** Fallback only — the real hours come from Admin → Settings (served by /api/site). */
export const HOURS = { open: 15, close: 3 };

export const LIMITS = {
  minPasswordLength: 8,
  maxBookingHours: 6,
  maxDaysAhead: 30,
  vitalsRefreshMs: 10000,
  serverRetryMs: 15000,
};

export const NAV_LINKS = [
  { to: "/live", label: "Live café", live: true },
  { to: "/games", label: "Games" },
  { to: "/events", label: "Events" },
  { to: "/combos", label: "Combos" },
  { to: "/happy-hours", label: "Happy Hours" },
  { to: "/menu", label: "Menu" },
  { to: "/reviews", label: "Reviews" },
  { to: "/arcade", label: "Arcade" },
];

export const FOOTER_COLUMNS = [
  { h: "Play", links: [["/games", "All games"], ["/events", "Events & tournaments"], ["/combos", "Combo packs"], ["/spaces", "Private screening space"], ["/happy-hours", "Happy hours"], ["/menu", "Food & drinks"], ["/arcade", "Free arcade"]] },
  { h: "Company", links: [["/about", "About us"], ["/contact", "Contact us"], ["/faq", "FAQ"], ["/reviews", "Reviews"], ["/feedback", "Leave feedback"], ["/signup", "Create account"]] },
  { h: "Policies", links: [["/rules", "House rules"], ["/terms", "Terms & conditions"], ["/privacy", "Privacy policy"], ["/cancellation-policy", "Cancellation & refunds"]] },
];

export const MEMBER_PERKS = [
  { icon: "Coins", title: "Loyalty points", text: "Earn points on every game and combo — claim them on your next booking once you reach 100." },
  { icon: "Ticket", title: "Instant e-tickets", text: "PDF ticket with QR straight to your inbox — walk in, scan, play." },
  { icon: "BadgePercent", title: "Members-only offers", text: "First dibs on combo drops, event seats and birthday treats." },
  { icon: "History", title: "Booking history", text: "Rebook your favourite setup in two taps." },
];

export const SHARE_TEXT = {
  event: "join the event",
  default: "let's play",
};

/** Private screening space: booked only on WhatsApp; we never supply content. */
export const THEATRE = {
  title: "Private screening space",
  pitch: "Your own big screen, sound and recliners for your group — watch live sports, your favourite movies, series or anything you like.",
  disclaimer:
    "We only rent the space and equipment. DQD Gaming Hub does not provide, stream or sell any movies, shows, OTT subscriptions or broadcasts. Please bring your own legitimate accounts or content; public or ticketed screenings are not allowed.",
  whatsappText: (name) => `Hi DQD Gaming Hub! I'd like to book the ${name} (private screening space).\nDate: \nTime: \nHow many people: \nWhat we'll watch (sports / movie / series): `,
};

export const whatsappLink = (text, number = CONTACT.whatsapp) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

/** Most people a WhatsApp booking request can be for (popup limit, also enforced by the API). */
/** Largest group for one booking (games, events, the theatre). Combo packs keep their own size, never above this. */
export const BOOKING_MAX_PLAYERS = 10;
export const WHATSAPP_MAX_PEOPLE = BOOKING_MAX_PLAYERS;
