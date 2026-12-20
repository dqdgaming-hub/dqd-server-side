/* Shared pieces for the admin dashboard, Website visitors and Vitals: the ⓘ popover text, usage meters,
 * trend badges, ranked lists and the view-count panels. Colours come from the theme tokens only. */
import { motion } from "framer-motion";
import { CalendarDays, Eye, Gamepad2, MousePointerClick, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Stat } from "../../components/DashShell";
import { Empty, Segmented, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { clean, fmtDate } from "../../lib/format";
import { Panel, tooltipStyle } from "./AdminCore";

export const SERIES = ["var(--primary)", "var(--success)", "var(--warn)", "var(--secondary)", "var(--danger)", "var(--muted)"];

/** Body of an ⓘ popover: what the card shows, its time window and where the numbers come from. */
export function InfoText({ what, when, source }) {
  return (
    <span className="info-text">
      <span>{what}</span>
      {when && <span><b>Time window:</b> {when}</span>}
      {source && <span><b>Data from:</b> {source}</span>}
    </span>
  );
}

/** Horizontal usage bar (disk, memory, conversion…). Turns amber at 75% and red at 90% unless a tone is given. */
export function Meter({ percent, label, tone }) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const t = tone || (p >= 90 ? "danger" : p >= 75 ? "warn" : "primary");
  return (
    <div className="meter" role="meter" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.span initial={{ width: 0 }} animate={{ width: `${p}%` }} transition={{ duration: 0.6 }} style={{ background: `var(--${t})` }} />
    </div>
  );
}

/** "+12%" / "−8%" compared with the previous period. */
export function Trend({ now = 0, prev = 0, label = "Compared with the 7 days before" }) {
  if (!now && !prev) return null;
  const up = now >= prev;
  const text = prev ? `${up ? "+" : "−"}${Math.abs(Math.round(((now - prev) / prev) * 100))}%` : "new";
  return (
    <span className={`trend ${up ? "up" : "down"}`} title={label} aria-label={`${text} ${label.toLowerCase()}`}>
      {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{text}
    </span>
  );
}

/** Ranked list with proportional bars. rows: [{ key, label, value, to? }] */
export function TopList({ rows, empty = "Nothing yet.", unit = "" }) {
  if (!rows?.length) return <p className="muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className="top-list">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="row between" style={{ fontSize: 13.5, gap: 8 }}>
            {r.to ? <Link to={r.to} className="top-list-label">{r.label}</Link> : <span className="top-list-label">{r.label}</span>}
            <b className="mono">{r.value.toLocaleString("en-IN")}{unit}</b>
          </div>
          <Meter percent={(r.value / max) * 100} tone={["primary", "success", "warn"][i % 3]} label={`${r.label}: ${r.value}`} />
        </li>
      ))}
    </ol>
  );
}

/** Small area chart for a daily series. */
export function DailyArea({ data, keys, height = 200, format }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: -18, right: 6 }}>
          <defs>
            {keys.map((k, i) => (
              <linearGradient key={k.key} id={`ins-${k.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={SERIES[i]} stopOpacity={0.4} /><stop offset="1" stopColor={SERIES[i]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(v) => v.slice(8)} stroke="var(--muted)" fontSize={11} tickLine={false} minTickGap={12} />
          <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} allowDecimals={false} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => fmtDate(v)} formatter={(v, n) => [format ? format(v) : v, keys.find((k) => k.key === n)?.label || n]} />
          {keys.map((k, i) => <Area key={k.key} type="monotone" dataKey={k.key} stroke={SERIES[i]} fill={`url(#ins-${k.key})`} strokeWidth={2.2} />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const VIEWS_SOURCE = "Daily counters on our server, counted only for visitors who accepted tracking on the cookie banner. Admin and player-dashboard pages are never counted.";

/** Totals + 30-day trend + top pages / games / events, from GET /admin/view-counts (or the dashboard's `views`). */
export function ViewCounts({ v }) {
  if (!v) return null;
  const t = v.totals;
  const days = v.days || 30;
  return (
    <>
      <div className="stat-row" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <Stat icon={MousePointerClick} label="Page views today" value={t.page.today} hint={`${t.page.all.toLocaleString("en-IN")} all time`}
          info={<InfoText what="Website pages opened today." when="Today (since midnight)" source={VIEWS_SOURCE} />} />
        <Stat icon={Eye} label="Page views, 7 days" value={t.page.d7} hint={<Trend now={t.page.d7} prev={t.page.prev_d7} />} i={1}
          info={<InfoText what="Website pages opened in the last 7 days, compared with the 7 days before." when="Last 7 days, including today" source={VIEWS_SOURCE} />} />
        <Stat icon={Gamepad2} label={`Game opens, ${days} days`} value={t.game.period} hint={`${t.game.d7} in 7 days`} tone="success" i={2}
          info={<InfoText what="How often a game's page or booking pop-up was opened. The same visitor opening the same game again within 30 minutes counts once." when={`Last ${days} days`} source={VIEWS_SOURCE} />} />
        <Stat icon={Trophy} label={`Event opens, ${days} days`} value={t.event.period} hint={`${t.event.d7} in 7 days`} tone="warn" i={3}
          info={<InfoText what="How often an event's page or booking pop-up was opened. Repeat opens by the same visitor within 30 minutes count once." when={`Last ${days} days`} source={VIEWS_SOURCE} />} />
      </div>
      <Panel title={`Views per day — last ${days} days`} info={<InfoText what="Page views, game opens and event opens per day." when={`Last ${days} days`} source={VIEWS_SOURCE} />}>
        <DailyArea data={v.daily} keys={[{ key: "pages", label: "Page views" }, { key: "games", label: "Game opens" }, { key: "events", label: "Event opens" }]} />
      </Panel>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>
        <Panel title="Top pages" info={<InfoText what="The most-viewed public pages. Game and event pages show their title; unknown addresses are grouped as “(other)”." when={`Last ${days} days`} source={VIEWS_SOURCE} />}>
          <TopList rows={v.top_pages.map((p) => ({ key: p.path, label: clean(p.label), value: p.views }))} empty="No page views yet." />
        </Panel>
        <Panel title="Top games" info={<InfoText what="Games whose page or booking pop-up was opened most." when={`Last ${days} days`} source={VIEWS_SOURCE} />}>
          <TopList rows={v.top_games.map((g) => ({ key: g.id, label: clean(g.title), value: g.views, to: `/games/${g.id}` }))} empty="No game opens yet." />
        </Panel>
        <Panel title={<><CalendarDays size={16} /> Top events</>} info={<InfoText what="Events whose page or booking pop-up was opened most." when={`Last ${days} days`} source={VIEWS_SOURCE} />}>
          <TopList rows={v.top_events.map((e) => ({ key: e.id, label: clean(e.title), value: e.views, to: `/events/${e.id}` }))} empty="No event opens yet." />
        </Panel>
      </div>
    </>
  );
}

/** Page views per path and opens per game / event (daily counters, counted only after cookie consent). */
export function ViewCountsSection() {
  const [days, setDays] = useState(30);
  const [v, setV] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => api.get("/admin/view-counts", { silent: true, params: { days } }).then((r) => { setV(r.data); setFailed(false); }).catch(() => setFailed(true)), [days]);
  useEffect(() => { load(); }, [load]);
  return (
    <section className="stack" style={{ gap: 12 }} aria-label="Page and item views">
      <div className="row between wrap" style={{ gap: 8 }}>
        <h2 style={{ fontSize: 20 }}>Page, game & event views</h2>
        <Segmented value={days} onChange={setDays} layoutId="vc-days" options={[{ value: 7, label: "7 days" }, { value: 30, label: "30 days" }, { value: 90, label: "90 days" }]} />
      </div>
      {v ? <ViewCounts v={v} /> : failed ? <Empty icon="Inbox" title="Couldn't load view counts" action={<button className="btn" onClick={load}>Try again</button>} /> : <Skeleton h={260} />}
    </section>
  );
}
