/**
 * Runs after `vite build` (see package.json). Gives every public page its own HTML file with the right title,
 * description, canonical link, Open Graph tags and JSON-LD, so crawlers that don't run JavaScript see them too.
 *
 *   dist/spa.html       the untouched app shell: Netlify serves it for app routes (detail pages, dashboard, admin)
 *                       and, with a 404 status, for unknown URLs (netlify.toml)
 *   dist/index.html     the home page
 *   dist/<page>.html    every other public page in src/lib/seoData.js → PAGES
 *   dist/_redirects     /<page> → /<page>.html rewrites
 *
 * No new dependency: it only edits the HTML Vite already built. Uses the fallback hours/phone from constants.js;
 * the live values replace them in the browser.
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { fileFor, headFor, injectHead, PRERENDERED, redirectsFile } from "../src/lib/staticMeta.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const shell = await readFile(`${dist}index.html`, "utf8");

await copyFile(`${dist}index.html`, `${dist}spa.html`);
for (const path of PRERENDERED) {
  await writeFile(`${dist}${fileFor(path)}`, injectHead(shell, headFor(path)));
}
await writeFile(`${dist}_redirects`, redirectsFile());
console.log(`prerender: wrote meta for ${PRERENDERED.length} public pages, spa.html and _redirects`);
