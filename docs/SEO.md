# SEO — DQD Gaming Hub

How the site gets found for gaming searches around Kochi, and what the owner should do off-site.
Rule: relevant, honest content plus structured data. No keyword stuffing, hidden text, doorway pages or fake reviews.

## Where it lives

| What | File |
|---|---|
| Page titles, descriptions, FAQ, JSON-LD builders | `frontend/src/lib/seoData.js` (tests: `seoData.test.js`) |
| Hook that sets tags in the browser | `frontend/src/lib/seo.js` → `useSeo` |
| Build-time static meta per public page | `frontend/src/lib/staticMeta.js` + `frontend/scripts/prerender.mjs` |
| App routes / real 404s | `frontend/netlify.toml` |
| Sitemap | `backend/hub/views/public.py` → `sitemap_entries` (test: `SitemapTests`) |
| robots | `frontend/public/robots.txt` |

### Why build-time static meta (not full prerendering)
Netlify served the same `index.html` (same title) for every URL, so crawlers that don't run JavaScript saw the
home page's meta everywhere. `npm run build` now runs `scripts/prerender.mjs` after Vite: it writes
`dist/<page>.html` for every public page with its own title, description, canonical, Open Graph and JSON-LD,
keeps the untouched shell as `dist/spa.html` for app routes, and writes `dist/_redirects`. Unknown URLs get the
app's NotFound page with a real **404** status. No new dependency. Full prerendering (headless Chrome at build)
was rejected: heavy dependency, needs the API at build time, and catalogue changes after a deploy would go stale.
Detail pages (`/games/:id` etc.) get their meta from `useSeo` once JS runs (Google renders JS).
Possible follow-up: a Netlify Edge Function that injects detail-page meta from the API.

### Speed (LCP) and layout shift
- Home and listing pages: the largest element above the fold is the H1 text, not an image (the hero has no photo;
  the "Now showing" carousel is below the fold), so no hero image is preloaded: it would compete with the fonts.
- Fonts: `index.html` preconnects to Google Fonts and preloads the stylesheet (`display=swap`). Inter has a
  size-matched local fallback (`Inter Fallback` in `app.css`), so body text doesn't jump when it loads.
- Detail pages: the item photo is the LCP element; it loads eagerly with `fetchpriority="high"`. Catalogue images
  sit in fixed `aspect-ratio` boxes, so they don't shift the layout.
- Not done (needs a Lighthouse run on the live site to measure): a size-matched fallback for Barlow Condensed,
  the display font, to stop the headline reflowing when it swaps in.

## Keyword map

| Search theme (examples) | Page |
|---|---|
| gaming lounge / gaming café / gaming zone Kochi, Kadavanthra, Ernakulam; "near me" | `/` (H1 + "A gaming lounge in Kadavanthra, Kochi"), `/contact`, `/about` |
| PS5 gaming Kochi, PlayStation lounge | `/games`, `/games?category=ps5`, game pages |
| VR gaming / VR arcade Kochi | `/games` (VR category), game pages |
| racing simulator Kochi, sim racing | `/games` (Racing Simulator), game pages |
| esports / gaming tournaments Kochi | `/events`, event pages (Event JSON-LD) |
| birthday party, team outing, corporate gaming venue Kochi | `/combos`, FAQ "How many people can play together?" |
| private screening / movie room / watch match with friends Kochi | `/spaces`, space pages |
| gaming happy hours, cheap gaming Kochi | `/happy-hours` |
| gaming café food Kochi | `/menu` |
| opening hours, price, age limit, parking, booking | `/faq` (FAQPage JSON-LD) |
| live availability | `/live` |
| free online games, Kerala games | `/arcade` |

**Game names** (EA FC, GTA, Call of Duty, Tekken, Gran Turismo…): only games actually in the catalogue.
On 2026-12-20 the live API (`/api/catalog/game`) returned **no games, events or combos** — only categories and
one screening space — so no game names are targeted yet. Each game added in Admin → Games automatically gets its
own page with the name in the title ("GTA V in Kochi"), H1, description, Service JSON-LD and sitemap entry.
Add one item per major title, named the way people search it (e.g. "EA Sports FC 26", not "PS5 · Sports").

Malayalam: the site is English-only and people search in English/Manglish place names (Kochi, Ernakulam,
Kadavanthra), which the copy uses. No Malayalam script added and no `hreflang` (one language).

## Structured data (JSON-LD)
- `EntertainmentBusiness` (address, geo, hours from Settings incl. past midnight, phone, email, socials, price range): home, about, contact, reviews.
- `WebSite`: home. `BreadcrumbList`: every public page. `FAQPage`: `/faq`.
- `Event`: each upcoming event (on `/events` and its own page), IST times, offer, seats left.
- `Service` + `Offer`/`UnitPriceSpecification` (per hour): games, combos, screening space. Not `Product` — these are services.
- `ItemList`: games, combos, spaces listings. `Menu`: `/menu` when items exist.
- No self-written `aggregateRating`/reviews (Google ignores self-serving review markup; fake reviews get penalised).

Check after deploy: <https://search.google.com/test/rich-results> and <https://validator.schema.org>.

## Open questions for the owner
- **Parking**: not answered in the FAQ because we don't know. Tell us what's true and we'll add it.
- Confirm the Instagram / Facebook / YouTube URLs in `constants.js` are real (they're in `sameAs`).

## Off-site checklist (owner)
1. **Google Business Profile**: claim/verify "DQD Gaming Hub", category *Video game store*/*Amusement center* (pick the closest gaming category offered), exact address, pin, hours, phone, website, photos; post events and offers.
2. **Bing Places**: import from Google Business Profile.
3. **Local listings**: Justdial, Sulekha, Apple Business Connect, Facebook page, Instagram bio.
4. **Same name, address, phone everywhere** (NAP): "DQD Gaming Hub, Kadavanthra Jn, Opposite KR Bakers, Ernakulam, Kochi - 682020, +91 79471 05311".
5. **Reviews**: ask real customers (the `/reviews` QR poster helps). Never buy or write reviews; reply to every review.
6. **Search Console** (and Bing Webmaster Tools): verify `dqdgaming.com`, submit `https://dqdgaming.com/sitemap.xml`, watch Coverage and Enhancements (Events, FAQ, Breadcrumbs).
7. Local links: Kochi event pages, college clubs, esports communities linking to event pages.
