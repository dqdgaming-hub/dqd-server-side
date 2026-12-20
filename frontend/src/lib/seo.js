import { useEffect } from "react";

import { BRAND, CONTACT, HOURS, SEO_KEYWORDS } from "./constants";

const SITE = BRAND.name;
const BASE_KEYWORDS = SEO_KEYWORDS;

function setMeta(attr, key, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/** Per-page title, description, keywords, Open Graph, Twitter, canonical and optional JSON-LD. */
export function useSeo({ title, description, keywords = [], image, jsonLd, noindex } = {}) {
  useEffect(() => {
    // Titles stay under 60 characters with the brand at the end ("Page · DQD Gaming Hub").
    const full = title ? `${title} · ${SITE}` : `Gaming Lounge in Kochi: PS5, VR & Sims · ${SITE}`;
    const desc = description || BRAND.description;
    const url = window.location.origin + window.location.pathname;
    const img = image || `${window.location.origin}/og-card.png`;
    document.title = full;
    setMeta("name", "description", desc);
    setMeta("name", "keywords", [...keywords, ...BASE_KEYWORDS].join(", "));
    setMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large");
    setMeta("property", "og:title", full);
    setMeta("property", "og:description", desc);
    setMeta("property", "og:url", url);
    setMeta("property", "og:image", img);
    setMeta("property", "og:type", "website");
    setMeta("property", "og:site_name", SITE);
    setMeta("property", "og:locale", "en_IN");
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", full);
    setMeta("name", "twitter:description", desc);
    setMeta("name", "twitter:image", img);
    setLink("canonical", url);
    let script = document.getElementById("ld-page");
    if (jsonLd) {
      if (!script) {
        script = document.createElement("script");
        script.type = "application/ld+json";
        script.id = "ld-page";
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(jsonLd);
    } else if (script) script.remove();
  }, [title, description, image, noindex, JSON.stringify(keywords), JSON.stringify(jsonLd)]); // eslint-disable-line
}

export function businessLd(site) {
  return {
    "@context": "https://schema.org",
    "@type": "EntertainmentBusiness",
    "@id": window.location.origin + "/#business",
    name: site?.venue || SITE,
    alternateName: ["DQD Gaming", "DQD Gaming Hub Kochi"],
    url: window.location.origin,
    logo: window.location.origin + "/logo.png",
    image: window.location.origin + "/og-card.png",
    telephone: site?.phone || CONTACT.phone,
    address: { "@type": "PostalAddress", streetAddress: site?.address || CONTACT.address, addressLocality: BRAND.city, addressRegion: BRAND.region, addressCountry: BRAND.country },
    priceRange: "₹₹",
    openingHoursSpecification: [{
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      opens: `${String(site?.open_hour ?? HOURS.open).padStart(2, "0")}:00`,
      closes: `${String((site?.close_hour ?? HOURS.close) % 24).padStart(2, "0")}:00`,
    }],
    sameAs: [`https://wa.me/${site?.whatsapp || CONTACT.whatsapp}`, CONTACT.instagram],
  };
}

export function eventLd(e, site) {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    description: e.tagline || e.description,
    startDate: `${e.date}T${e.start_time}`,
    endDate: `${e.end_date || e.date}T${e.end_time}`,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    image: e.image_url ? [e.image_url] : undefined,
    location: { "@type": "Place", name: site?.venue || SITE, address: site?.address || CONTACT.address },
    offers: { "@type": "Offer", price: e.price, priceCurrency: "INR", availability: e.seats_left > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut", url: window.location.href },
    organizer: { "@type": "Organization", name: SITE, url: window.location.origin },
  };
}
