import axios from "axios";
import { isPlayer, isShared } from "./shared";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000/api").replace(/\/$/, "");
// Relative API URLs ("/api" behind the same domain in production) resolve against the current origin.
export const SITE_ORIGIN = API_URL.startsWith("http") ? API_URL.replace(/\/api$/, "") : window.location.origin;

const TOKENS = "dqd-tokens";

export const tokens = {
  get() {
    try { return JSON.parse(localStorage.getItem(TOKENS)) || null; } catch { return null; }
  },
  set(t) {
    try { t ? localStorage.setItem(TOKENS, JSON.stringify(t)) : localStorage.removeItem(TOKENS); } catch { /* private mode */ }
  },
};

export const api = axios.create({ baseURL: API_URL, timeout: 20000 });

/** "trouble": a request didn't get through (network error, timeout, 502-504). "up": one did. SiteProvider decides what it means. */
export const healthBus = new EventTarget();

/** Number of requests in flight — drives the top progress bar. */
export const activityBus = new EventTarget();
let inFlight = 0;
const track = (d) => { inFlight = Math.max(0, inFlight + d); activityBus.dispatchEvent(new CustomEvent("change", { detail: inFlight })); };

api.interceptors.request.use((config) => {
  if (!config.silent) { config._tracked = true; track(1); }
  const t = tokens.get();
  const shared = isShared(config.method, config.url);
  if (t?.access && !(shared && isPlayer(t.access))) config.headers.Authorization = `Bearer ${t.access}`;
  if (shared) return config;
  // Anonymous browser id (set by lib/visitor.js) so activity logs link a visitor's actions, signed in or not.
  try { const vid = localStorage.getItem("dqd-visitor"); if (vid) config.headers["X-Visitor-Id"] = vid; } catch { /* private mode */ }
  return config;
});

let refreshing = null;

const quotaHit = (headers) => {
  if (headers?.["x-email-quota"] === "exhausted") window.dispatchEvent(new CustomEvent("dqd-email-quota"));
};

api.interceptors.response.use(
  (r) => {
    quotaHit(r.headers);
    if (r.config._tracked) track(-1);
    healthBus.dispatchEvent(new CustomEvent("up"));
    return r;
  },
  async (error) => {
    const { config, response } = error;
    quotaHit(response?.headers);
    if (config?._tracked) { config._tracked = false; track(-1); }
    if (axios.isCancel(error)) return Promise.reject(error); // we stopped it ourselves: another day was picked, the page was left
    if (!config?.probe && (!response || [502, 503, 504].includes(response.status))) {
      healthBus.dispatchEvent(new CustomEvent("trouble"));
    }
    // Signed out in the meantime: renew the sign-in and ask again. Not for the sign-in calls themselves (/auth/login, /auth/refresh…).
    if (response?.status === 401 && !config._retry && !/\/auth\/(?!me)/.test(config.url)) {
      const t = tokens.get();
      if (t?.refresh) {
        config._retry = true;
        try {
          refreshing = refreshing || axios.post(`${API_URL}/auth/refresh`, { refresh: t.refresh });
          const { data } = await refreshing;
          tokens.set({ access: data.access, refresh: data.refresh });
          window.dispatchEvent(new CustomEvent("dqd-user", { detail: data.user }));
          return api(config);
        } catch {
          tokens.set(null);
          window.dispatchEvent(new CustomEvent("dqd-user", { detail: null }));
        } finally {
          refreshing = null;
        }
      }
    }
    const data = response?.data;
    let message = data?.message || data?.detail;
    if (!message && data instanceof Blob) {
      try { message = JSON.parse(await data.text()).message; } catch { /* binary */ }
    }
    error.message = message || (response ? "Something went wrong. Please try again." : "Can't reach the server. Check your connection.");
    error.fields = data?.errors || {};
    return Promise.reject(error);
  }
);

/** Download a file endpoint (PDF, backup) with auth. */
export async function download(url, fallbackName, options = {}) {
  const res = await api.request({ url, responseType: "blob", method: options.method || "get", data: options.data });
  const cd = res.headers["content-disposition"] || "";
  const name = /filename="?([^"]+)"?/.exec(cd)?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 4000);
  return name;
}

export function shareUrl(kind, id) {
  return `${SITE_ORIGIN}/share/${kind}/${id}`;
}
