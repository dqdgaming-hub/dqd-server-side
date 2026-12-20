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

export const CONTACT = {
  phone: "+91 79471 05311",
  whatsapp: "917947105311",
  email: "dqdgaminghub.web@gmail.com",
  address: "Kadavanthra Jn, Opposite KR Bakers, Ernakulam, Kochi - 682020",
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
  { h: "Play", links: [["/games", "All games"], ["/events", "Events & tournaments"], ["/combos", "Combo packs"], ["/#theatre", "Private mini theatre"], ["/happy-hours", "Happy hours"], ["/menu", "Food & drinks"], ["/arcade", "Free arcade"]] },
  { h: "Company", links: [["/about", "About us"], ["/contact", "Contact us"], ["/faq", "FAQ"], ["/reviews", "Reviews"], ["/feedback", "Leave feedback"], ["/signup", "Create account"]] },
  { h: "Policies", links: [["/rules", "House rules"], ["/terms", "Terms & conditions"], ["/privacy", "Privacy policy"], ["/cancellation-policy", "Cancellation & refunds"]] },
];

export const SEO_KEYWORDS = [
  "DQD Gaming", "DQD Gaming Hub", "gaming cafe Kochi", "gaming lounge Ernakulam", "PS5 gaming centre Kochi",
  "VR gaming Kochi", "racing simulator Kochi", "esports arena Kerala", "board game cafe Kochi", "game zone near me",
  "gaming zone Kadavanthra", "birthday party gaming Kochi", "private screening room Kochi", "watch IPL with friends Kochi", "private movie room rental",
  "PlayStation 5 hourly rental", "book gaming slot online", "gaming events Kochi",
  "EA FC tournament Kerala", "happy hour gaming", "group gaming combo offers", "couple date ideas Kochi",
];

export const MEMBER_PERKS = [
  { icon: "Coins", title: "Loyalty points", text: "Earn points on every game and combo — claim them on your next booking once you reach 100." },
  { icon: "Ticket", title: "Instant e-tickets", text: "PDF ticket with QR straight to your inbox — walk in, scan, play." },
  { icon: "BadgePercent", title: "Members-only offers", text: "First dibs on combo drops, event seats and birthday treats." },
  { icon: "History", title: "Booking history", text: "Rebook your favourite setup in two taps." },
];

export const FAQ = [
  ["Do I need an account to book?", "No. Tap “Book without sign in” and we'll confirm on WhatsApp. Members get instant e-tickets, loyalty points and better offers."],
  ["How do I pay?", "Payment is collected at the venue (cash, UPI or card). After booking, please call us to confirm your slot."],
  ["Can I bring my own game or snacks?", "Outside food is not allowed. You're welcome to bring your own controller or game disc — our team will help set it up."],
  ["Is there an age limit?", "Everyone's welcome. Under-13s need an adult with them; age-rated games follow PEGI/ESRB ratings."],
  ["Can I book the private screening space?", "Yes — message us on WhatsApp with the date, time and group size. It is your private room by the hour to watch sports, movies or series on your own accounts. We do not provide OTT subscriptions, movies or shows."],
  ["How do I cancel?", "Cancel from your dashboard up to the start time, or call us. See the cancellation policy for details."],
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
