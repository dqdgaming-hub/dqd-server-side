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

/**
 * What each page asks the API for first (after /site, which every page needs). With these tags in its HTML the browser fetches
 * the answers while the app itself is still downloading, so games and prices are there when the page appears.
 * Only answers that are the same for every visitor (lib/shared.js), without parameters.
 */
export const FIRST_ANSWERS = {
  "/": ["home"], "/book": ["home"], "/happy-hours": ["home"], "/games": ["catalog/game", "categories"], "/events": ["catalog/event"],
  "/combos": ["catalog/combo"], "/spaces": ["catalog/space"], "/menu": ["menu"], "/live": ["live"], "/reviews": ["reviews"],
};

/** The big picture on a page's first screen, by screen width (the same limits as in the page itself). */
export const FIRST_PICTURES = { "/": [["/images/live-walk-m.webp", "(max-width: 720px)"], ["/images/live-walk.webp", "(min-width: 721px)"]] };

/** Where the code of the pages is that people often open directly, from Google or a WhatsApp link. The start page is in the main file. */
export const FIRST_CODE = {
  "/book": "src/pages/public/BookPage.jsx", "/live": "src/pages/public/LivePage.jsx", "/menu": "src/pages/public/MenuReviews.jsx", "/reviews": "src/pages/public/MenuReviews.jsx",
  ...Object.fromEntries(["/games", "/events", "/combos", "/spaces", "/happy-hours"].map((p) => [p, "src/pages/public/Catalog.jsx"])),
  ...Object.fromEntries(["/about", "/contact", "/faq"].map((p) => [p, "src/pages/public/InfoPages.jsx"])),
};

/** The files a page needs besides those in the app shell, from Vite's manifest. */
export function filesFor(path, manifest) {
  const add = (key, seen) => { if (manifest[key] && !seen.has(key)) { seen.add(key); (manifest[key].imports || []).forEach((k) => add(k, seen)); } return seen; };
  const shell = add("index.html", new Set());
  return FIRST_CODE[path] ? [...add(FIRST_CODE[path], new Set())].filter((k) => !shell.has(k)).map((k) => `/${manifest[k].file}`) : [];
}

/**
 * The tags that let the browser start on all this before the app runs.
 * `api`: the address the app was built with (VITE_API_URL). Without a path: the app shell for all other routes.
 */
export function earlyFor(path, api, manifest = {}) {
  const answers = api ? [...(FIRST_ANSWERS[path] || []), "site"] : [];
  return [
    ...filesFor(path, manifest).map((file) => `<link rel="modulepreload" crossorigin href="${file}" />`),
    ...answers.map((name) => `<link rel="preload" as="fetch" crossorigin="anonymous" href="${esc(`${api.replace(/\/$/, "")}/${name}`)}" />`),
    ...(FIRST_PICTURES[path] || []).map(([src, media]) => `<link rel="preload" as="image" href="${src}" media="${media}" />`),
  ].map((tag) => `${tag}\n    `).join("");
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
