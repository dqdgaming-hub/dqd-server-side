/**
 * Search metadata for every public page, the FAQ, and schema.org JSON-LD builders.
 *
 * Shared by the pages (through useSeo in lib/seo.js) and by the build step (scripts/prerender.mjs), which writes
 * each public page's title, description, canonical link and JSON-LD into its own HTML file so crawlers that don't
 * run JavaScript still see them. Pure functions only: no React, no window. Tested in seoData.test.js.
 *
 * Rules (AGENTS.md §6): titles under 60 characters ending "· DQD Gaming Hub", descriptions under 155 characters,
 * every indexable page unique. Write for people first: plain, honest sentences, no keyword lists.
 */
import { BOOKING_MAX_PLAYERS, BRAND, CONTACT, HOURS, LIMITS, SITE_URL } from "./constants.js";
import { clean, openHours } from "./format.js";

export const TITLE_SUFFIX = ` · ${BRAND.name}`;
export const HOME_TITLE = `Gaming Lounge in Kochi: PS5, VR & Sims${TITLE_SUFFIX}`;
export const DEFAULT_IMAGE = `${SITE_URL}/og-card.png`; // 1200×630
export const BUSINESS_ID = `${SITE_URL}/#business`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
const TZ = "+05:30"; // the venue's time zone (Asia/Kolkata)
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const fullTitle = (title) => (title ? `${title}${TITLE_SUFFIX}` : HOME_TITLE);

/** Absolute URL on the public site, without a trailing slash (except the home page). */
export function canonicalUrl(path = "/") {
  const p = String(path || "/").split(/[?#]/)[0];
  const trimmed = p.length > 1 ? p.replace(/\/+$/, "") : p;
  return `${SITE_URL}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

/** Cut text at a word boundary so it fits a meta description. */
export function clip(text, max = 154) {
  const s = clean(text).replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[\s,;:.–-]+$/, "")}…`;
}

const hours = (site) => openHours(site, HOURS);
const phoneOf = (site) => site?.phone || CONTACT.phone;

/* ───────────────────────── page titles and descriptions ───────────────────────── */

/**
 * One entry per indexable public page, in sitemap order. `title` is the part before "· DQD Gaming Hub";
 * `crumb` is the page's name in breadcrumbs. Descriptions can use the live site settings (hours, phone).
 */
export const PAGES = {
  "/": {
    crumb: "Home",
    title: null,
    description: (s) => `Gaming lounge at Kadavanthra, Kochi: PS5, VR, racing sims, PC eSports, board games and a private screening room. Open daily ${hours(s)}.`,
  },
  "/book": {
    crumb: "Book",
    title: "Book PS5, Sim & Theatre Slots in Kochi",
    description: (s) => `Pick a game, a day and a free start time at DQD Gaming Hub, Kadavanthra, Kochi. No account needed, pay at the venue. Open daily ${hours(s)}.`,
  },
  "/games": {
    crumb: "Games",
    title: "PS5, VR & Racing Sim Games in Kochi",
    description: () => "Every game and setup at DQD Gaming Hub, Kadavanthra: PS5, VR, racing sims, PC eSports and board games. Prices are per player, per hour.",
  },
  "/events": {
    crumb: "Events",
    title: "Gaming Tournaments & Events in Kochi",
    description: () => "Esports tournaments, game nights and community events at DQD Gaming Hub, Kadavanthra, Kochi. Limited seats and prizes for winners.",
  },
  "/combos": {
    crumb: "Combo packs",
    title: "Combo Packs for Groups & Birthdays",
    description: () => "Gaming hours bundled with snacks and perks at DQD Gaming Hub, Kochi. Good value for squads, birthday parties, dates and team outings.",
  },
  "/spaces": {
    crumb: "Private screening space",
    title: "Private Screening Room in Kochi",
    description: () => "Rent a private screening room in Kadavanthra, Kochi by the hour: big screen, sound and seats for your group. Bring your own sports, movies or shows.",
  },
  "/happy-hours": {
    crumb: "Happy hours",
    title: "Gaming Happy Hours & Discounts",
    description: () => "Cheaper gaming at DQD Gaming Hub, Kochi: book inside a happy-hour window and the discount is applied automatically, no code needed.",
  },
  "/live": {
    crumb: "Live café",
    title: "Live Café: Walk Inside in 3D",
    description: () => "Walk through DQD Gaming Hub, Kochi in 3D and see which PS5 stations, the racing sim, the pool table and the private theatre are free right now.",
  },
  "/menu": {
    crumb: "Menu",
    title: "Café Menu: Food & Drinks",
    description: () => "Burgers, loaded fries, mojitos, shakes and coffee served to your seat while you play at DQD Gaming Hub, Kadavanthra, Kochi.",
  },
  "/reviews": {
    crumb: "Reviews",
    title: "Player Reviews",
    description: () => "What players say about DQD Gaming Hub in Kadavanthra, Kochi. Read Google reviews and reviews from visitors, or leave your own.",
  },
  "/about": {
    crumb: "About us",
    title: "About Our Gaming Lounge in Kochi",
    description: () => "DQD Gaming Hub is a friendly gaming lounge at Kadavanthra Junction, Kochi, for friends, families and teams: PS5, VR, sims and board games.",
  },
  "/contact": {
    crumb: "Contact",
    title: "Contact & Directions, Kadavanthra",
    description: (s) => `Find DQD Gaming Hub at Kadavanthra Junction, opposite KR Bakers, Kochi 682020. Call or WhatsApp ${phoneOf(s)}. Open daily ${hours(s)}.`,
  },
  "/faq": {
    crumb: "FAQ",
    title: "FAQ: Prices, Hours & Booking",
    description: () => "Answers about prices, opening hours, age limits, group size, food, booking and cancelling at DQD Gaming Hub, Kadavanthra, Kochi.",
  },
  "/arcade": {
    crumb: "Free arcade",
    title: "Free Online Arcade Games",
    description: () => "13 free browser games from DQD Gaming Hub, like Vallam Vibe and Chaya Man. Parannu Adikkada! is a jet dogfight for up to 6 phones.",
  },
  "/feedback": {
    crumb: "Feedback",
    title: "Share Your Feedback",
    description: () => "Tell us how your visit to DQD Gaming Hub in Kochi went, or leave us a Google review. We read every message.",
  },
  "/rules": {
    crumb: "House rules",
    title: "House Rules",
    description: () => "DQD Gaming Hub house rules: fair play, safety, age ratings, the private screening space and zero tolerance for illegal activity.",
  },
  "/terms": {
    crumb: "Terms & conditions",
    title: "Terms & Conditions",
    description: () => "Terms and conditions for booking and using DQD Gaming Hub services in Kochi: bookings, payment, accounts, loyalty points and events.",
  },
  "/privacy": {
    crumb: "Privacy policy",
    title: "Privacy Policy",
    description: () => "What DQD Gaming Hub collects when you browse, sign up, sign in with Google, book or use loyalty points, and why.",
  },
  "/cancellation-policy": {
    crumb: "Cancellation & refunds",
    title: "Cancellation & Refund Policy",
    description: () => "Cancellation, rescheduling and refund policy for DQD Gaming Hub bookings, events and combo packs.",
  },
};

/** { title, description, path } for a public page, ready for useSeo. */
export function pageMeta(path, site) {
  const p = PAGES[path];
  if (!p) throw new Error(`No SEO entry for ${path}`);
  return { title: p.title, description: p.description(site), path };
}

/* ───────────────────────── detail pages (games, events, combos, spaces) ───────────────────────── */

export const KIND_LIST = { game: "/games", event: "/events", combo: "/combos", space: "/spaces" };

function fitTitle(...options) {
  return options.find((t) => t && t.length + TITLE_SUFFIX.length < 60) || options[options.length - 1].slice(0, 59 - TITLE_SUFFIX.length).trim();
}

const money = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function shortDate(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${d.toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}`;
}

/** Title and description for a game, event, combo or space page, built from the catalogue item. */
export function detailMeta(kind, item) {
  const name = clean(item.title || item.name);
  const blurb = clean(item.tagline || item.description);
  if (kind === "game") {
    const cat = item.category_name ? ` (${item.category_name})` : "";
    return {
      title: fitTitle(`${name} in Kochi`, name),
      description: clip(`Play ${name}${cat} at DQD Gaming Hub, Kadavanthra, Kochi. ${money(item.default_rate)} per player per hour. ${blurb}`),
    };
  }
  if (kind === "event") {
    const when = shortDate(item.date);
    return {
      title: fitTitle(`${name}, ${when}`, name),
      description: clip(`${name} at DQD Gaming Hub, Kochi on ${when}. Entry ${money(item.price)} per player, limited seats. ${blurb}`),
    };
  }
  if (kind === "combo") {
    return {
      title: fitTitle(`${name} Combo Pack`, name),
      description: clip(`${name}: ${item.duration_hours} hours for up to ${Math.min(item.max_players || BOOKING_MAX_PLAYERS, BOOKING_MAX_PLAYERS)} players for ${money(item.price)} at DQD Gaming Hub, Kochi. ${blurb}`),
    };
  }
  return {
    title: fitTitle(`${name}: Private Screening Room`, name),
    description: clip(`Book ${name}, a private screening room for up to ${item.capacity} people at DQD Gaming Hub, Kochi. ${money(item.hourly_rate)} per hour for the whole room. ${blurb}`),
  };
}

/* ───────────────────────── FAQ ───────────────────────── */

/** Questions and answers for the FAQ page and its FAQPage JSON-LD. Only facts the site itself states. */
export function faqItems(site) {
  const maxHours = site?.max_hours || LIMITS.maxBookingHours;
  const daysAhead = site?.max_days_ahead || LIMITS.maxDaysAhead;
  const group = site?.max_group || BOOKING_MAX_PLAYERS;
  return [
    ["Where is DQD Gaming Hub?", `At Kadavanthra Junction, opposite KR Bakers, Kochi (Ernakulam) 682020. The Contact page has a map and a Get directions link.`],
    ["What are your opening hours?", `We're open every day, ${hours(site)}. If we ever close for a day, the open/closed badge at the top of the site says so.`],
    ["How much does it cost?", "Games are priced per player, per hour, and every game page shows its price. Combo packs and the private screening space have their own prices. Book inside a happy hour and the discount is applied automatically."],
    ["Do I need an account to book?", "No. Tap “Book without sign in” and we'll confirm on WhatsApp. Members get instant e-tickets, loyalty points and better offers."],
    ["How far ahead, and for how long, can I book?", `You can book up to ${daysAhead} days ahead, for up to ${maxHours} hours per booking.`],
    ["How many people can play together?", `Up to ${group} people per booking. For a birthday party, college group or office team outing, look at our combo packs or message us on WhatsApp and we'll plan it with you.`],
    ["Can I just walk in?", "Yes, when a screen is free. The Live café page shows what's free right now. Booking ahead keeps your slot safe, especially on weekends."],
    ["How do I pay?", "Payment is collected at the venue (cash, UPI or card). After booking, please call us to confirm your slot."],
    ["Is there food? Can I bring my own?", "Yes, our café serves burgers, fries, mojitos, shakes and coffee to your seat. Outside food is not allowed. You're welcome to bring your own controller or game disc, and our team will help set it up."],
    ["Is there an age limit?", "Everyone's welcome. Under-13s need an adult with them; age-rated games follow PEGI/ESRB ratings. VR and motion simulators aren't recommended for children under 12."],
    ["Can I book the private screening space?", "Yes. Message us on WhatsApp with the date, time and group size. It's your private room by the hour to watch sports, movies or series on your own accounts. We do not provide OTT subscriptions, movies or shows."],
    ["How do I cancel?", "Cancel from your dashboard up to the start time, or call us. See the cancellation policy for details."],
  ];
}

/* ───────────────────────── JSON-LD ───────────────────────── */

const hhmm = (h) => `${String(((Number(h) % 24) + 24) % 24).padStart(2, "0")}:00`;

export function postalAddress(site) {
  const custom = site?.address && site.address !== CONTACT.address;
  return {
    "@type": "PostalAddress",
    streetAddress: custom ? site.address : CONTACT.postal.street,
    addressLocality: BRAND.city,
    addressRegion: BRAND.region,
    postalCode: custom ? (site.address.match(/\b\d{6}\b/) || [CONTACT.postal.postalCode])[0] : CONTACT.postal.postalCode,
    addressCountry: BRAND.country,
  };
}

export function openingHours(site) {
  // Open past midnight: one entry whose closing time is earlier than its opening time (schema.org/Google convention).
  return [{
    "@type": "OpeningHoursSpecification",
    dayOfWeek: DAYS,
    opens: hhmm(site?.open_hour ?? HOURS.open),
    closes: hhmm(site?.close_hour ?? HOURS.close),
  }];
}

const geo = () => ({ "@type": "GeoCoordinates", latitude: CONTACT.map.lat, longitude: CONTACT.map.lng });

/** The venue itself. Used on the home, about, contact and reviews pages. */
export function businessLd(site) {
  return {
    "@type": "EntertainmentBusiness",
    "@id": BUSINESS_ID,
    name: site?.venue || BRAND.name,
    alternateName: "DQD Gaming",
    description: BRAND.description,
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/logo.png`,
    image: DEFAULT_IMAGE,
    telephone: phoneOf(site),
    email: CONTACT.email,
    address: postalAddress(site),
    geo: geo(),
    hasMap: CONTACT.mapsUrl,
    openingHoursSpecification: openingHours(site),
    priceRange: "₹₹",
    currenciesAccepted: "INR",
    paymentAccepted: "Cash, UPI, Credit Card, Debit Card",
    areaServed: [{ "@type": "City", name: BRAND.city }, { "@type": "AdministrativeArea", name: `${CONTACT.postal.district}, ${BRAND.region}` }],
    sameAs: [CONTACT.instagram, CONTACT.facebook, CONTACT.youtube].filter(Boolean),
  };
}

export function websiteLd() {
  return { "@type": "WebSite", "@id": WEBSITE_ID, url: `${SITE_URL}/`, name: BRAND.name, inLanguage: "en-IN", publisher: { "@id": BUSINESS_ID } };
}

/** trail: [[name, path], ...] starting at Home. */
export function breadcrumbLd(trail) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name: clean(name), item: canonicalUrl(path) })),
  };
}

/** Breadcrumb trail for a page from PAGES, optionally with a detail item after it. */
export function trailFor(path, leaf) {
  const t = [["Home", "/"]];
  if (path !== "/") t.push([PAGES[path].crumb, path]);
  if (leaf) t.push(leaf);
  return t;
}

export function faqLd(items) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

function nextDay(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const hms = (t) => String(t || "00:00").slice(0, 5);
const price = (v) => String(Number(v || 0));
const itemImage = (item) => (item?.image_url ? (item.image_url.startsWith("http") ? item.image_url : `${SITE_URL}${item.image_url}`) : DEFAULT_IMAGE);

/** An upcoming event or tournament (events/:id). */
export function eventLd(e, site) {
  const start = hms(e.start_time);
  const end = hms(e.end_time);
  // No end date and the end time is earlier than the start: the event runs past midnight.
  const endDate = e.end_date || (end <= start ? nextDay(e.date) : e.date);
  const url = canonicalUrl(`/events/${e.id}`);
  return {
    "@type": "Event",
    "@id": `${url}#event`,
    name: clean(e.title),
    description: clean(e.tagline || e.description) || `${clean(e.title)} at ${BRAND.name}, ${BRAND.city}.`,
    url,
    image: [itemImage(e)],
    startDate: `${e.date}T${start}:00${TZ}`,
    endDate: `${endDate}T${end}:00${TZ}`,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: site?.venue || BRAND.name, address: postalAddress(site), geo: geo() },
    offers: {
      "@type": "Offer",
      price: price(e.price),
      priceCurrency: "INR",
      availability: Number(e.seats_left) > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
      url,
    },
    organizer: { "@type": "Organization", name: site?.venue || BRAND.name, url: `${SITE_URL}/` },
    ...(e.capacity ? { maximumAttendeeCapacity: Number(e.capacity) } : {}),
    ...(e.capacity && e.seats_left !== undefined ? { remainingAttendeeCapacity: Math.max(0, Number(e.seats_left)) } : {}),
  };
}

/** Games, combo packs and the screening space are services sold by the hour or by the pack, not products. */
export function serviceLd(kind, item, site) {
  const path = `${KIND_LIST[kind]}/${item.id}`;
  const url = canonicalUrl(path);
  const name = clean(item.title || item.name);
  const base = {
    "@type": "Service",
    "@id": `${url}#service`,
    name,
    description: clean(item.tagline || item.description) || undefined,
    url,
    image: itemImage(item),
    provider: businessLd(site), // the full venue node (same @id everywhere), so it is valid on its own
    areaServed: { "@type": "City", name: BRAND.city },
  };
  const offer = { "@type": "Offer", priceCurrency: "INR", availability: "https://schema.org/InStock", url };
  if (kind === "game") {
    return {
      ...base,
      serviceType: item.category_name ? `${item.category_name} gaming session` : "Gaming session",
      offers: { ...offer, price: price(item.default_rate),
        priceSpecification: { "@type": "UnitPriceSpecification", price: price(item.default_rate), priceCurrency: "INR", unitCode: "HUR", unitText: "per player per hour" } },
    };
  }
  if (kind === "combo") {
    return { ...base, serviceType: "Gaming combo pack", offers: { ...offer, price: price(item.price) } };
  }
  return {
    ...base,
    serviceType: "Private screening room rental",
    offers: { ...offer, price: price(item.hourly_rate),
      priceSpecification: { "@type": "UnitPriceSpecification", price: price(item.hourly_rate), priceCurrency: "INR", unitCode: "HUR", unitText: "per hour, whole room" } },
  };
}

/** JSON-LD for a catalogue detail page. */
export const itemLd = (kind, item, site) => (kind === "event" ? eventLd(item, site) : serviceLd(kind, item, site));

/** A listing page's items (games, combos, spaces) as an ItemList of links to their pages. */
export function itemListLd(kind, items) {
  return {
    "@type": "ItemList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, url: canonicalUrl(`${KIND_LIST[kind]}/${it.id}`), name: clean(it.title || it.name) })),
  };
}

/** Wrap one or more nodes as a single JSON-LD document. */
export function ldDocument(nodes) {
  const list = (Array.isArray(nodes) ? nodes : [nodes]).filter(Boolean).map((n) => {
    const { "@context": _ctx, ...rest } = n; // eslint-disable-line no-unused-vars
    return rest;
  });
  if (!list.length) return null;
  return { "@context": "https://schema.org", "@graph": list };
}
