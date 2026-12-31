/**
 * Runs after `vite build` (see package.json). Gives every public page its own HTML file with the right title,
 * description, canonical link, Open Graph tags and JSON-LD, so crawlers that don't run JavaScript see them too.
 * Each page also names what it needs first (code, answers of the API, the big picture), so the browser fetches that right away
 * instead of finding out once the app runs (staticMeta.js → earlyFor).
 *
 *   dist/spa.html       the plain app shell: Netlify serves it for app routes (detail pages, dashboard, admin)
 *                       and, with a 404 status, for unknown URLs (netlify.toml)
 *   dist/index.html     the home page
 *   dist/<page>.html    every other public page in src/lib/seoData.js → PAGES
 *   dist/_redirects     /<page> → /<page>.html rewrites
 *
 * No new dependency: it only edits the HTML Vite already built. Uses the fallback hours/phone from constants.js;
 * the live values replace them in the browser.
 */
import { readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

import { earlyFor, fileFor, headFor, injectHead, PRERENDERED, redirectsFile } from "../src/lib/staticMeta.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const shell = await readFile(`${dist}index.html`, "utf8");
const api = loadEnv("production", root, "VITE_").VITE_API_URL; // the same value `vite build` just used
const manifest = JSON.parse(await readFile(`${dist}.vite/manifest.json`, "utf8"));

await writeFile(`${dist}spa.html`, shell.replace("<title>", () => `${earlyFor(null, api)}<title>`));
for (const path of PRERENDERED) {
  await writeFile(`${dist}${fileFor(path)}`, injectHead(shell, earlyFor(path, api, manifest) + headFor(path)));
}
await rm(`${dist}.vite`, { recursive: true });
await writeFile(`${dist}_redirects`, redirectsFile());
console.log(`prerender: wrote meta for ${PRERENDERED.length} public pages, spa.html and _redirects`);
