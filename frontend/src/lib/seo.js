import { useEffect } from "react";

import { BRAND } from "./constants";
import { canonicalUrl, DEFAULT_IMAGE, fullTitle, ldDocument } from "./seoData";

// JSON-LD builders live in seoData.js (pure, shared with the build-time prerender); re-exported for the pages.
export { breadcrumbLd, businessLd, eventLd, faqLd, itemLd, itemListLd, pageMeta, trailFor, websiteLd } from "./seoData";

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

/**
 * Per-page title, description, Open Graph, Twitter, canonical and JSON-LD.
 * `title` is the part before "· DQD Gaming Hub" (null = the home page title). `path` overrides the canonical path.
 * `jsonLd` is one node or a list of nodes (see seoData.js); they're written as one @graph document.
 * The build step writes the same tags into each public page's HTML (scripts/prerender.mjs); this keeps them right
 * as people move around the app.
 */
export function useSeo({ title, description, image, jsonLd, noindex, path } = {}) {
  const ld = jsonLd ? JSON.stringify(ldDocument(jsonLd)) : "";
  useEffect(() => {
    const full = fullTitle(title);
    const desc = description || BRAND.description;
    const url = canonicalUrl(path ?? window.location.pathname);
    const img = image || DEFAULT_IMAGE;
    document.title = full;
    setMeta("name", "description", desc);
    document.head.querySelector('meta[name="keywords"]')?.remove();
    setMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large");
    setMeta("property", "og:title", full);
    setMeta("property", "og:description", desc);
    setMeta("property", "og:url", url);
    setMeta("property", "og:image", img);
    // The size tags describe the default card only; an item photo has its own size.
    if (image) document.head.querySelectorAll('meta[property^="og:image:"]').forEach((el) => el.remove());
    else { setMeta("property", "og:image:width", "1200"); setMeta("property", "og:image:height", "630"); }
    setMeta("property", "og:type", "website");
    setMeta("property", "og:site_name", BRAND.name);
    setMeta("property", "og:locale", "en_IN");
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", full);
    setMeta("name", "twitter:description", desc);
    setMeta("name", "twitter:image", img);
    setLink("canonical", url);
    let script = document.getElementById("ld-page");
    if (ld && ld !== "null") {
      if (!script) {
        script = document.createElement("script");
        script.type = "application/ld+json";
        script.id = "ld-page";
        document.head.appendChild(script);
      }
      script.textContent = ld;
    } else if (script) script.remove();
  }, [title, description, image, noindex, path, ld]);
}
