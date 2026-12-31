/**
 * Booking start times (Admin → Settings → Booking times). Same rules as backend/hub/services/timings.py.
 *
 * A "day" is a business day: with 3 PM – 3 AM hours, 1:00 AM on the 5th is the night of the 5th. Inside this file a time is
 * the number of minutes after that day's midnight, so 1:00 AM that night is 1500.
 */
import { DAYS, fmtDate, fmtTime, isoDate, pad } from "./format.js";

const DAY = 1440;

const minutesOf = (time) => { const [h, m] = String(time).split(":").map(Number); return h * 60 + m; };
const clockOf = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const dateOf = (iso) => new Date(`${iso}T00:00:00`);

/** Opening hours in minutes. `close` is past 1440 when the venue runs after midnight. */
export function openWindow(site) {
  const open = (site?.open_hour ?? 15) * 60;
  const close = (site?.close_hour ?? 3) * 60;
  return { open, close: close > open ? close : close + DAY };
}

/** "01:00" → 1500 when that is after midnight of the same night. */
export function nightMinutes(time, { open, close }) {
  const m = minutesOf(time);
  return close > DAY && m < open ? m + DAY : m;
}

export const isNextDay = (time, site) => nightMinutes(time, openWindow(site)) >= DAY;

const runsOn = (row, iso) => (row.date ? row.date === iso : !row.days?.length || row.days.includes((dateOf(iso).getDay() + 6) % 7));

/** Every start time offered on a day, in order. Whether one is free is the server's answer (/slots). */
export function startTimes(site, iso) {
  const w = openWindow(site);
  const { slot_minutes: gap = 60, times = [] } = site?.booking || {};
  const out = new Set();
  if (gap) for (let m = w.open; m < w.close; m += gap) out.add(m);
  for (const row of times) {
    const m = nightMinutes(row.time, w);
    if (runsOn(row, iso) && m >= w.open && m < w.close) out.add(m);
  }
  return [...out].sort((a, b) => a - b).map(clockOf);
}

/** Why a typed start time can't be booked ("" when it can). The server checks again. */
export function timeProblem(site, iso, time, hours, now = new Date()) {
  if (!/^\d{2}:\d{2}$/.test(time || "")) return "Pick a time.";
  const w = openWindow(site);
  const m = nightMinutes(time, w);
  if (m < w.open || m >= w.close) return `We're open ${fmtTime(clockOf(w.open))} to ${fmtTime(clockOf(w.close))}.`;
  if (m + hours * 60 > w.close) return `That runs past closing time (${fmtTime(clockOf(w.close))}). Start earlier or play a shorter session.`;
  if (startsAt(iso, time, site) <= now) return "That time has already passed.";
  return "";
}

/** The real date and time a booking starts: after-midnight times are the next calendar day. */
export function startsAt(iso, time, site) {
  const d = dateOf(iso);
  d.setMinutes(nightMinutes(time, openWindow(site)));
  return d;
}

/** "02:00" → "04:00" for a two-hour session. */
export const endTime = (time, hours) => clockOf(minutesOf(time) + Math.round(hours * 60));

const PARTS = [["Morning", 0], ["Afternoon", 12 * 60], ["Evening", 17 * 60], ["Late night", 21 * 60], ["After midnight", DAY]];

/** Slots grouped the way people think of a day out: afternoon, evening, late night, after midnight. */
export function groupSlots(slots, site) {
  const w = openWindow(site);
  const groups = PARTS.map(([label, from], i) => ({ label, from, to: PARTS[i + 1]?.[1] ?? Infinity, slots: [] }));
  for (const s of slots || []) {
    const m = nightMinutes(s.time, w);
    groups.find((g) => m >= g.from && m < g.to).slots.push(s);
  }
  return groups.filter((g) => g.slots.length);
}

/** The next `n` days as ISO dates, starting today. */
export function nextDays(n, now = new Date()) {
  return Array.from({ length: n }, (_, i) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));
}

/** The business day it is right now: at 1 AM the venue is still on last night's date. */
export function businessToday(site, now = new Date()) {
  const { close } = openWindow(site);
  const d = new Date(now);
  if (close > DAY && now.getHours() * 60 + now.getMinutes() < close - DAY) d.setDate(d.getDate() - 1);
  return isoDate(d);
}

/** When one of the admin's own times applies: "Every day", "Fri, Sat" or "Thu, 31 Dec". */
export function ownTimeLabel(row) {
  if (row.date) return fmtDate(row.date);
  const days = row.days || [];
  if (!days.length || days.length === 7) return "Every day";
  const key = days.join("");
  return key === "01234" ? "Weekdays" : key === "56" ? "Weekends" : days.map((d) => DAYS[d]).join(", ");
}
