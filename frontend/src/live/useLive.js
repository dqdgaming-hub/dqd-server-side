import { useEffect, useRef, useState } from "react";
import { api, API_URL } from "../lib/api";
import { liveSocketUrl } from "./logic";

const POLL_MS = 15000;

/**
 * Live café data: WebSocket (/api/ws/live) with automatic reconnect + exponential backoff.
 * While the socket is down it polls GET /api/live every 15 s; after every reconnect the server sends a fresh snapshot.
 *
 * conn: "connecting" | "live" (socket open) | "polling" (socket unavailable, refreshing every 15 s)
 */
export function useLive({ onEvent } = {}) {
  const [data, setData] = useState({ stations: [], summary: null, cafe: null, updated_at: null, received_at: null });
  const [conn, setConn] = useState("connecting");
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    let ws = null;
    let stopped = false;
    let retry = 0;
    let pollTimer = null;
    let pingTimer = null;
    let retryTimer = null;

    const apply = (d) => setData((prev) => ({
      stations: d.stations || prev.stations, summary: d.summary || prev.summary, cafe: d.cafe || prev.cafe,
      updated_at: d.updated_at ?? prev.updated_at, received_at: Date.now(),
    }));
    const fetchSnapshot = () => api.get("/live", { silent: true }).then((r) => !stopped && apply(r.data)).catch(() => {});
    const startPolling = () => {
      if (pollTimer) return;
      setConn("polling");
      pollTimer = setInterval(() => { if (!document.hidden) fetchSnapshot(); }, POLL_MS);
    };
    const stopPolling = () => { clearInterval(pollTimer); pollTimer = null; };
    const scheduleReconnect = () => {
      clearTimeout(retryTimer);
      const delay = Math.min(30000, 1000 * 2 ** retry) + Math.random() * 600;
      retry += 1;
      retryTimer = setTimeout(connect, delay);
    };

    function connect() {
      if (stopped) return;
      if (typeof WebSocket === "undefined") { startPolling(); return; }
      try {
        ws = new WebSocket(liveSocketUrl(API_URL, window.location.origin));
      } catch {
        startPolling(); scheduleReconnect(); return;
      }
      ws.onopen = () => {
        retry = 0;
        stopPolling();
        setConn("live");
        clearInterval(pingTimer);
        pingTimer = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: "ping" })), 25000);
      };
      ws.onmessage = (e) => {
        let d;
        try { d = JSON.parse(e.data); } catch { return; }
        if (d.type === "snapshot" || d.type === "event") apply(d);
        if (d.type === "event") onEventRef.current?.(d);
      };
      ws.onclose = () => {
        clearInterval(pingTimer);
        if (stopped) return;
        startPolling();
        scheduleReconnect();
      };
      ws.onerror = () => ws?.close();
    }

    fetchSnapshot();
    connect();
    // Coming back to the tab: catch up immediately if the socket isn't open.
    const onVisible = () => { if (!document.hidden && ws?.readyState !== 1) fetchSnapshot(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(pingTimer); clearTimeout(retryTimer); stopPolling();
      document.removeEventListener("visibilitychange", onVisible);
      if (ws) { ws.onclose = null; ws.close(); }
    };
  }, []);

  return { ...data, conn };
}
