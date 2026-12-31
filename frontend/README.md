# DQD Gaming Hub — website (v2)

React 19 + Vite + Framer Motion front end for the DQD Gaming Hub booking platform.
The API, full feature list and deployment guide live in the backend repository (`README.md`, `DEPLOYMENT.md`).

## Run

```bash
npm install
# .env: VITE_API_URL=http://localhost:8000/api   (.env.production is used by `npm run build`)
npm run dev                 # http://localhost:5173
npm run build               # production build in dist/
```

The website is not run in Docker: use `npm run dev` locally, and deploy to Netlify in production (`netlify.toml`,
API at `https://api.dqdgaming.com/api`). Only the backend runs in Docker.

## Where things are

| Path | What |
|---|---|
| `src/lib/constants.js` | All hard-coded details: brand, phone, WhatsApp, address, **map pin**, social links, nav, FAQ, keywords |
| `src/lib/api.js` | API client (JWT refresh, server-down detection) |
| `src/lib/shared.js`, `src/lib/home.js` | Answers that are the same for everybody: asked for without sign-in, so the server can give them from memory. Games and prices from the last visit are shown at once, then refreshed |
| `src/lib/seo.js` | Per-page titles, meta, Open Graph and JSON-LD |
| `src/styles/app.css` | "Ice Glass" theme — light & dark tokens at the top |
| `src/fx/` | Festival effects: painted art (`paint.js`), WebGL drawing (`gl.js`), what moves and how (`layers.js`), which festival gets what (`scenes.js`), the New Year's Eve waterfront (`night.js`). Runs in a worker (`mount.js`, `worker.js`) |
| `src/components/Season.jsx` | Festival greeting, on/off switch and where the effects show. Look at one early with `?season=onam` (any key), `?season=off` to go back |
| `src/pages/public/BookPage.jsx`, `src/booking/` | Booking: `/book` in three steps for guests and players (`QuickBook.jsx`), the staff form (`StaffBooking.jsx`), shared parts. Times come from Admin → Settings → Booking times (`src/lib/times.js`) |
| `src/components/Tour.jsx`, `src/lib/tour.js` | First-visit tours: one for the website (home page, guests only) and one for each dashboard. Anybody can start them again from the menu, the footer or the help button |
| `src/lib/view.js` | What is on the screen right now, without scroll listeners: entrances, pausing loops, the menu bar's background; long pages in stages, first screen first |
| `scripts/prerender.mjs`, `src/lib/staticMeta.js` | After the build: an HTML file for each public page, with its title and early requests for what it needs first (uses `VITE_API_URL`) |
| `src/live/` | The live café (`/live`): own three.js engine (`engine.js`), floor plan (`layout.js`), what the café looks like (`scene/`), the street (`scene/town.js`, `town.js`), light worked out in a worker (`light/`), people (`people/`), walking, sitting and using things (`walk/`), the four small games (`play/`), buttons on top (`WalkHud.jsx`) |
| `src/arcade/` | Six free canvas games with drawn sprites (`art.js`), also shown when the API is unreachable |
| `public/manifest.webmanifest`, `public/sw.js`, `public/icons/`, `public/splash/` | Installable app: icons, launch screens, service worker |
| `netlify.toml` | Netlify build, SPA routing and API proxies (see the backend `DEPLOYMENT.md`) |
| `public/images/` | Stock photos (Unsplash licence — `CREDITS.md`) |
| `public/logo-dark.png`, `public/logo-light.png` | The DQD logo recoloured for dark and light themes |

Performance rules: animate only `transform`/`opacity`; keep `backdrop-filter` to small fixed bars and dialogs;
no blur filters on large or scrolling elements; nothing of ours runs while somebody scrolls; what a page shows while it
loads is as tall as what comes, so nothing jumps.
