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
| `src/lib/seo.js` | Per-page titles, meta, Open Graph and JSON-LD |
| `src/styles/app.css` | "Ice Glass" theme — light & dark tokens at the top |
| `src/components/SeasonArt.jsx` | Hand-drawn animated SVG art for every festival |
| `src/components/Season.jsx` | Season effects per audience (visitors / players / admins) |
| `src/booking/BookingFlow.jsx` | Step-by-step booking (guest WhatsApp, player, admin) |
| `src/arcade/` | Six free canvas games with drawn sprites (`art.js`), also shown when the API is unreachable |
| `public/manifest.webmanifest`, `public/sw.js`, `public/icons/`, `public/splash/` | Installable app: icons, launch screens, service worker |
| `netlify.toml` | Netlify build, SPA routing and API proxies (see the backend `DEPLOYMENT.md`) |
| `public/images/` | Stock photos (Unsplash licence — `CREDITS.md`) |
| `public/logo-dark.png`, `public/logo-light.png` | The DQD logo recoloured for dark and light themes |

Performance rules: animate only `transform`/`opacity`; keep `backdrop-filter` to small fixed bars and dialogs;
no blur filters on large or scrolling elements.
