/**
 * Build-time static meta for the public pages (used by scripts/prerender.mjs, tested in staticMeta.test.js).
 *
 * The site is a single-page app, so without this every URL would serve the same index.html and crawlers that don't
 * run JavaScript (Bing at times, WhatsApp/Facebook previews, many AI and SEO tools) would see the home page's title
 * on every page. After `vite build` the script writes one HTML file per public page with its own title,
 * description, canonical link, Open Graph/Twitter tags and JSON-LD. The page content itself still renders in the
 * browser; useSeo keeps the same tags right while people move around.
 */
import { BRAND } from "./constants.js";
import { breadcrumbLd, businessLd, canonicalUrl, DEFAULT_IMAGE, faqItems, faqLd, fullTitle, ldDocument, PAGES, pageMeta, trailFor, websiteLd } from "./seoData.js";

export const SEO_START = "<!-- seo:start -->";
export const SEO_END = "<!-- seo:end -->";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** JSON-LD known without the API: the venue, breadcrumbs and the FAQ. Catalogue lists are added in the browser. */
export function staticLd(path, site) {
  const nodes = [path === "/" ? null : breadcrumbLd(trailFor(path))];
  if (["/", "/about", "/contact", "/reviews"].includes(path)) nodes.push(businessLd(site));
  if (path === "/") nodes.push(websiteLd());
  if (path === "/faq") nodes.push(faqLd(faqItems(site)));
  return ldDocument(nodes);
}

/** The <head> tags for one public page. */
export function headFor(path, site) {
  const { title, description } = pageMeta(path, site);
  const full = fullTitle(title);
  const url = canonicalUrl(path);
  const ld = JSON.stringify(staticLd(path, site)).replace(/</g, "\\u003c");
  return [
    SEO_START,
    `<title>${esc(full)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(BRAND.name)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:title" content="${esc(full)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${DEFAULT_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(full)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${DEFAULT_IMAGE}" />`,
    `<script type="application/ld+json" id="ld-page">${ld}</script>`,
    SEO_END,
  ].join("\n    ");
}

/** Replace the marked SEO block of the built index.html with a page's own tags. */
export function injectHead(html, head) {
  const a = html.indexOf(SEO_START);
  const b = html.indexOf(SEO_END);
  if (a < 0 || b < a) throw new Error("index.html has no <!-- seo:start --> … <!-- seo:end --> block");
  return html.slice(0, a) + head + html.slice(b + SEO_END.length);
}

/** Output file for a page: "/" → index.html, "/games" → games.html (Netlify serves it at /games). */
export const fileFor = (path) => (path === "/" ? "index.html" : `${path.slice(1)}.html`);

/** Netlify rewrites so each page's own file answers its clean URL (with or without a trailing slash). */
export function redirectsFile() {
  const lines = ["# Written by scripts/prerender.mjs: each public page has its own HTML with its own meta tags."];
  for (const path of Object.keys(PAGES)) if (path !== "/") lines.push(`${path}  /${fileFor(path)}  200`);
  return `${lines.join("\n")}\n`;
}

export const PRERENDERED = Object.keys(PAGES);
