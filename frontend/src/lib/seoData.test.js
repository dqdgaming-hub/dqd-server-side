import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  breadcrumbLd, businessLd, canonicalUrl, clip, detailMeta, eventLd, faqItems, faqLd, fullTitle, itemListLd, ldDocument,
  PAGES, pageMeta, serviceLd, trailFor, websiteLd,
} from "./seoData.js";
import { isShared } from "./shared.js";
import { earlyFor, fileFor, filesFor, FIRST_ANSWERS, FIRST_CODE, FIRST_PICTURES, headFor, injectHead, redirectsFile, SEO_END, SEO_START, staticLd } from "./staticMeta.js";

const SITE = { venue: "DQD Gaming Hub", phone: "+91 79471 05311", address: "Kadavanthra Jn, Opposite KR Bakers, Ernakulam, Kochi - 682020", open_hour: 15, close_hour: 3, max_hours: 6, max_days_ahead: 30, max_group: 10 };
const OTHER_SITE = { ...SITE, phone: "+91 98765 43210", open_hour: 10, close_hour: 23, address: "12 MG Road, Ernakulam, Kochi 682016" };

const GAME = { id: "6f1c2b9e-0000-4000-8000-000000000001", title: "EA Sports FC 26 Ultimate Team Weekend Special Edition", category_name: "PlayStation 5", category_slug: "ps5", description: "Kick off on PS5 [demo]", default_rate: "150.00", image_url: null };
const EVENT = { id: "6f1c2b9e-0000-4000-8000-000000000002", title: "Weekend Cup", tagline: "1v1 knockout", description: "", date: "2026-12-26", end_date: null, start_time: "21:00:00", end_time: "01:00:00", price: "199.00", capacity: 32, seats_left: 5, image_url: "https://api.dqdgaming.com/api/files/abc" };
const COMBO = { id: "6f1c2b9e-0000-4000-8000-000000000003", title: "Squad Night", description: "2 hours of PS5 for 4 + snacks", price: "999.00", duration_hours: 2, max_players: 4 };
const SPACE = { id: "6f1c2b9e-0000-4000-8000-000000000004", name: "Space 11", description: "Streaming space for movies and live sports.", capacity: 8, hourly_rate: "300.00", space_type: "streaming" };

/* ───────── titles and descriptions (AGENTS.md §6, items 1–2) ───────── */

test("every public page: title under 60 chars ending with the brand, description under 155, all unique", () => {
  for (const site of [undefined, SITE, OTHER_SITE]) {
    const titles = new Set();
    const descs = new Set();
    for (const path of Object.keys(PAGES)) {
      const { title, description } = pageMeta(path, site);
      const full = fullTitle(title);
      assert.ok(full.length < 60, `${path} title is ${full.length} chars: ${full}`);
      assert.ok(full.endsWith("· DQD Gaming Hub"), `${path} title must end with the brand`);
      assert.ok(description.length < 155, `${path} description is ${description.length} chars`);
      assert.ok(description.length > 60, `${path} description is too short to be useful`);
      titles.add(full);
      descs.add(description);
    }
    assert.equal(titles.size, Object.keys(PAGES).length, "titles must be unique");
    assert.equal(descs.size, Object.keys(PAGES).length, "descriptions must be unique");
  }
});

test("detail pages fit the limits even with long names", () => {
  for (const [kind, item] of [["game", GAME], ["event", EVENT], ["combo", COMBO], ["space", SPACE], ["game", { ...GAME, title: "GTA V" }]]) {
    const { title, description } = detailMeta(kind, item);
    assert.ok(fullTitle(title).length < 60, `${kind}: ${fullTitle(title)}`);
    assert.ok(description.length < 155, `${kind} description ${description.length}`);
    assert.ok(!description.includes("[demo]"));
  }
  assert.equal(detailMeta("game", { ...GAME, title: "GTA V" }).title, "GTA V in Kochi");
  assert.equal(detailMeta("event", EVENT).title, "Weekend Cup, 26 Dec");
});

test("clip cuts at a word boundary", () => {
  const s = clip("word ".repeat(60), 50);
  assert.ok(s.length <= 50);
  assert.ok(s.endsWith("word…"));
  assert.equal(clip("short"), "short");
});

test("canonical URLs: site origin, no query, no trailing slash except home", () => {
  assert.equal(canonicalUrl("/"), "https://dqdgaming.com/");
  assert.equal(canonicalUrl("/games/"), "https://dqdgaming.com/games");
  assert.equal(canonicalUrl("/games?category=ps5"), "https://dqdgaming.com/games");
});

/* ───────── schema.org shapes ─────────
 * Properties each type may carry (from schema.org, including inherited ones) and what Google's rich results need.
 * Every node is checked: unknown properties, missing required ones, and value formats. */
const PROPS = {
  EntertainmentBusiness: ["@id", "name", "alternateName", "description", "url", "logo", "image", "telephone", "email", "address", "geo", "hasMap", "openingHoursSpecification", "priceRange", "currenciesAccepted", "paymentAccepted", "areaServed", "sameAs"],
  PostalAddress: ["streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"],
  GeoCoordinates: ["latitude", "longitude"],
  OpeningHoursSpecification: ["dayOfWeek", "opens", "closes"],
  City: ["name"],
  AdministrativeArea: ["name"],
  WebSite: ["@id", "url", "name", "inLanguage", "publisher"],
  BreadcrumbList: ["itemListElement"],
  ListItem: ["position", "name", "item", "url"],
  ItemList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Answer: ["text"],
  Event: ["@id", "name", "description", "url", "image", "startDate", "endDate", "eventStatus", "eventAttendanceMode", "location", "offers", "organizer", "maximumAttendeeCapacity", "remainingAttendeeCapacity"],
  Place: ["name", "address", "geo"],
  Offer: ["price", "priceCurrency", "availability", "url", "priceSpecification"],
  UnitPriceSpecification: ["price", "priceCurrency", "unitCode", "unitText"],
  Organization: ["name", "url"],
  Service: ["@id", "name", "description", "url", "image", "provider", "areaServed", "serviceType", "offers"],
};
const REQUIRED = {
  EntertainmentBusiness: ["name", "address", "telephone", "url", "openingHoursSpecification", "geo"],
  PostalAddress: ["streetAddress", "addressLocality", "postalCode", "addressCountry"],
  Event: ["name", "startDate", "location", "offers", "image", "eventStatus"],
  Place: ["address"],
  Offer: ["price", "priceCurrency"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Answer: ["text"],
  Service: ["name", "provider", "offers"],
  WebSite: ["url", "name"],
};
const DAYS = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
const ABS = /^https:\/\/[^\s]+$/;
const ISO_WITH_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/;

function check(node, where = "root") {
  if (Array.isArray(node)) return node.forEach((n, i) => check(n, `${where}[${i}]`));
  if (!node || typeof node !== "object") return;
  const type = node["@type"];
  if (type) {
    const allowed = PROPS[type];
    assert.ok(allowed, `${where}: unexpected @type ${type}`);
    for (const k of Object.keys(node)) {
      if (k === "@type" || k === "@context") continue;
      assert.ok(allowed.includes(k), `${where}: ${type} has no property "${k}"`);
      assert.notEqual(node[k], undefined, `${where}.${k} is undefined`);
      assert.notEqual(node[k], "", `${where}.${k} is empty`);
    }
    for (const k of REQUIRED[type] || []) assert.ok(node[k] !== undefined, `${where}: ${type} needs "${k}"`);
    if (type === "OpeningHoursSpecification") {
      node.dayOfWeek.forEach((d) => assert.ok(DAYS.has(d), d));
      assert.match(node.opens, /^\d{2}:\d{2}$/);
      assert.match(node.closes, /^\d{2}:\d{2}$/);
    }
    if (type === "GeoCoordinates") { assert.equal(typeof node.latitude, "number"); assert.equal(typeof node.longitude, "number"); }
    if (type === "Offer" || type === "UnitPriceSpecification") {
      assert.match(node.price, /^\d+(\.\d+)?$/, `${where}: price must be a plain number`);
      assert.equal(node.priceCurrency, "INR");
    }
    if (type === "Offer" && node.availability) assert.match(node.availability, /^https:\/\/schema\.org\/(InStock|SoldOut)$/);
    if (type === "Event") {
      assert.match(node.startDate, ISO_WITH_TZ);
      assert.match(node.endDate, ISO_WITH_TZ);
      assert.ok(Date.parse(node.endDate) > Date.parse(node.startDate), "event must end after it starts");
      assert.match(node.eventStatus, /^https:\/\/schema\.org\//);
      node.image.forEach((u) => assert.match(u, ABS));
    }
    if (type === "BreadcrumbList" || type === "ItemList") {
      node.itemListElement.forEach((li, i) => {
        assert.equal(li.position, i + 1);
        assert.match(li.item || li.url, ABS);
      });
    }
    for (const k of ["url", "logo", "hasMap"]) if (typeof node[k] === "string") assert.match(node[k], ABS, `${where}.${k}`);
    if (node.sameAs) node.sameAs.forEach((u) => assert.match(u, ABS));
  }
  for (const [k, v] of Object.entries(node)) if (typeof v === "object") check(v, `${where}.${k}`);
}

const roundTrip = (x) => JSON.parse(JSON.stringify(x));

test("business JSON-LD: address, geo, hours past midnight, phone, socials", () => {
  const b = roundTrip(businessLd(SITE));
  check(b);
  assert.equal(b.address.postalCode, "682020");
  assert.equal(b.openingHoursSpecification[0].opens, "15:00");
  assert.equal(b.openingHoursSpecification[0].closes, "03:00");
  assert.equal(b.openingHoursSpecification[0].dayOfWeek.length, 7);
  assert.ok(!b.sameAs.some((u) => u.includes("wa.me")), "sameAs lists profiles, not chat links");
  const other = roundTrip(businessLd(OTHER_SITE));
  check(other);
  assert.equal(other.address.streetAddress, OTHER_SITE.address);
  assert.equal(other.address.postalCode, "682016");
  assert.equal(other.openingHoursSpecification[0].closes, "23:00");
  check(roundTrip(businessLd(undefined)));
});

test("event JSON-LD: times in IST, past-midnight end rolls to the next day, offer and seats", () => {
  const e = roundTrip(eventLd(EVENT, SITE));
  check(e);
  assert.equal(e.startDate, "2026-12-26T21:00:00+05:30");
  assert.equal(e.endDate, "2026-12-27T01:00:00+05:30");
  assert.equal(e.offers.price, "199");
  assert.equal(e.offers.availability, "https://schema.org/InStock");
  assert.equal(e.remainingAttendeeCapacity, 5);
  const soldOut = roundTrip(eventLd({ ...EVENT, seats_left: 0, end_date: "2026-12-28", end_time: "18:00:00" }, SITE));
  check(soldOut);
  assert.equal(soldOut.offers.availability, "https://schema.org/SoldOut");
  assert.equal(soldOut.endDate, "2026-12-28T18:00:00+05:30");
  assert.ok(soldOut.image[0].startsWith("https://"));
});

test("games, combos and the screening space are Services with priced Offers", () => {
  const g = roundTrip(serviceLd("game", GAME, SITE));
  check(g);
  assert.equal(g.offers.priceSpecification.unitCode, "HUR");
  assert.equal(g.url, `https://dqdgaming.com/games/${GAME.id}`);
  assert.ok(!g.description.includes("[demo]"));
  check(roundTrip(serviceLd("combo", COMBO, SITE)));
  const s = roundTrip(serviceLd("space", SPACE, SITE));
  check(s);
  assert.equal(s.offers.price, "300");
});

test("FAQ, breadcrumbs, item lists and the website node", () => {
  const faq = faqItems(SITE);
  assert.ok(faq.length >= 10);
  const topics = faq.map(([q]) => q.toLowerCase()).join(" ");
  for (const t of ["where", "hours", "cost", "age", "people", "cancel", "food"]) assert.ok(topics.includes(t), `FAQ should cover ${t}`);
  assert.ok(faq.some(([, a]) => a.includes("3 PM – 3 AM")), "FAQ uses the live opening hours");
  check(roundTrip(faqLd(faq)));
  const crumbs = roundTrip(breadcrumbLd(trailFor("/games", ["GTA V", "/games/abc"])));
  check(crumbs);
  assert.deepEqual(crumbs.itemListElement.map((x) => x.name), ["Home", "Games", "GTA V"]);
  check(roundTrip(itemListLd("combo", [COMBO])));
  check(roundTrip(websiteLd()));
});

test("ldDocument wraps nodes in one @graph and drops empty ones", () => {
  const doc = ldDocument([businessLd(SITE), null, { "@context": "https://schema.org", ...websiteLd() }]);
  assert.equal(doc["@context"], "https://schema.org");
  assert.equal(doc["@graph"].length, 2);
  assert.ok(doc["@graph"].every((n) => !n["@context"]));
  assert.equal(ldDocument([null]), null);
});

/* ───────── build-time static meta (scripts/prerender.mjs) ───────── */

const SHELL = `<!doctype html><html><head><meta charset="UTF-8" />\n    ${SEO_START}\n    <title>Default</title>\n    ${SEO_END}\n</head><body><div id="root"></div></body></html>`;

test("each public page gets its own title, description, canonical and JSON-LD", () => {
  const seen = new Set();
  for (const path of Object.keys(PAGES)) {
    const html = injectHead(SHELL, headFor(path));
    const { title, description } = pageMeta(path);
    assert.ok(!html.includes("<title>Default</title>"));
    assert.equal((html.match(/<title>/g) || []).length, 1);
    assert.ok(html.includes(`<link rel="canonical" href="${canonicalUrl(path)}" />`));
    assert.ok(html.includes(`content="${description.replace(/&/g, "&amp;")}"`), path);
    assert.ok(html.includes(fullTitle(title).replace(/&/g, "&amp;")), path);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json" id="ld-page">(.*?)<\/script>/)[1]);
    check(ld);
    seen.add(fileFor(path));
  }
  assert.equal(seen.size, Object.keys(PAGES).length);
  assert.equal(fileFor("/"), "index.html");
  assert.equal(fileFor("/cancellation-policy"), "cancellation-policy.html");
  assert.ok(staticLd("/faq")["@graph"].some((n) => n["@type"] === "FAQPage"));
  assert.ok(staticLd("/")["@graph"].some((n) => n["@type"] === "EntertainmentBusiness"));
  assert.ok(redirectsFile().includes("/games  /games.html  200"));
  assert.ok(!redirectsFile().includes("/  /index.html"));
});

test("a page's HTML names the answers it needs first: public pages, shared answers, the API it was built for", () => {
  for (const [path, names] of Object.entries(FIRST_ANSWERS)) {
    assert.ok(PAGES[path], path);
    for (const name of names) assert.ok(isShared("get", `/${name}`), name);
  }
  const html = injectHead(SHELL, earlyFor("/games", "https://api.example.com/api/") + headFor("/games"));
  const asked = [...html.matchAll(/<link rel="preload" as="fetch" crossorigin="anonymous" href="([^"]+)" \/>/g)].map((m) => m[1]);
  assert.deepEqual(asked, ["catalog/game", "categories", "site"].map((n) => `https://api.example.com/api/${n}`));
  assert.ok(!earlyFor("/faq", "/api").includes("home") && earlyFor("/faq", "/api").includes('href="/api/site"'));
  assert.ok(!earlyFor("/", "").includes('as="fetch"')); // no address known: ask as usual, from the app
});

test("a page's HTML names its own code, without what the app shell already loads", () => {
  const app = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  for (const [path, file] of Object.entries(FIRST_CODE)) {
    assert.ok(PAGES[path], path);
    assert.ok(app.includes(`import("./${file.slice(4, -4)}")`), `${file} is a lazy page in App.jsx`);
  }
  const manifest = {
    "index.html": { file: "assets/index.js", imports: ["_react.js"] }, "_react.js": { file: "assets/react.js" },
    "src/pages/public/BookPage.jsx": { file: "assets/BookPage.js", imports: ["index.html", "_react.js", "_parts.js"] }, "_parts.js": { file: "assets/parts.js", imports: ["_react.js", "_phone.js"] }, "_phone.js": { file: "assets/phone.js" },
  };
  assert.deepEqual(filesFor("/book", manifest), ["/assets/BookPage.js", "/assets/parts.js", "/assets/phone.js"]);
  assert.deepEqual(filesFor("/", manifest), []);
  assert.ok(earlyFor("/book", "/api", manifest).startsWith('<link rel="modulepreload" crossorigin href="/assets/BookPage.js" />'));
});

test("pictures fetched early exist and are really on that page", () => {
  const home = readFileSync(new URL("../pages/public/Home.jsx", import.meta.url), "utf8");
  for (const [src] of FIRST_PICTURES["/"]) {
    assert.ok(home.includes(src), src);
    assert.ok(readFileSync(new URL(`../../public${src}`, import.meta.url)).length > 1000, src);
    assert.ok(earlyFor("/", "/api").includes(`as="image" href="${src}"`));
  }
});

test("injectHead refuses a shell without the SEO markers", () => {
  assert.throws(() => injectHead("<html><head></head></html>", "x"));
});

test("the real index.html has the SEO block, and every app route is served (netlify.toml)", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.ok(html.includes(SEO_START) && html.includes(SEO_END));
  const toml = readFileSync(new URL("../../netlify.toml", import.meta.url), "utf8");
  const froms = new Set([...toml.matchAll(/from = "([^"]+)"/g)].map((m) => m[1]));
  const app = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  // Public routes and the stand-alone ones (live, sign-in) sit between the public layout and the role-guarded areas.
  const block = app.slice(app.indexOf("<PublicLayout />"), app.indexOf("<RequireRole"));
  const paths = [...block.matchAll(/path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== "*");
  assert.ok(paths.length > 20, "found the routes in App.jsx");
  for (const p of paths) {
    const full = `/${p}`;
    const covered = p.includes("/") ? froms.has(`/${p.split("/")[0]}/*`) : PAGES[full] || froms.has(full);
    assert.ok(covered, `${full} needs a prerendered page (seoData PAGES) or a rewrite in netlify.toml`);
  }
  for (const area of ["/dashboard", "/dashboard/*", "/admin", "/admin/*"]) assert.ok(froms.has(area), `netlify.toml must serve ${area}`);
  assert.ok(/from = "\/\*"\s+to = "\/spa\.html"\s+status = 404/.test(toml), "unknown URLs get a real 404");
});
