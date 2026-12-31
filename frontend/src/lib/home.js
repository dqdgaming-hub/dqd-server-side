/**
 * Games, events, combos, happy hours and menu in one answer (/home): the start page, the booking page and the happy-hour page use it.
 * What we already know is on screen at once, from a moment ago or from a visit in the past week; the current answer follows.
 */
import { useEffect, useState } from "react";
import { api } from "./api";
import { isoDate } from "./format";
import { forNextVisit, fromLastVisit } from "./shared";

const KEY = "dqd-home";
const NOTHING = { games: [], events: [], combos: [], happy_hours: [], spaces: [], categories: [], menu: [], site: {} };

let last; // { at, data }; undefined until somebody asks
let asking = null;

/** What we know without asking, or null on a first visit. */
export function lastHome() {
  if (last === undefined) {
    last = null;
    try {
      const data = fromLastVisit(localStorage.getItem(KEY), isoDate(new Date()));
      if (data) last = { at: 0, data };
    } catch { /* storage blocked, or not ours */ }
  }
  return last?.data || null;
}

/** The games, events, combos or spaces in it (kind: "game", "event"…): the same as in /catalog/<kind>, only of the events there may be more. */
export const knownItems = (kind) => lastHome()?.[`${kind}s`] || null;

/** The current answer; or the last one, if it is less than `maxAge` milliseconds old. */
export function loadHome(maxAge = 0) {
  const known = lastHome();
  if (known && Date.now() - last.at < maxAge) return Promise.resolve(known);
  asking ??= api.get("/home").then((r) => {
    // Nothing new: hand out the same object, so nothing is drawn again.
    const same = known && JSON.stringify(known) === JSON.stringify(r.data);
    last = { at: Date.now(), data: same ? known : r.data };
    try { localStorage.setItem(KEY, forNextVisit(r.data)); } catch { /* private mode */ }
    return last.data;
  }).finally(() => { asking = null; });
  return asking;
}

/** The answer for a page: null only while nothing is known yet; empty lists when the server can't be reached. */
export function useHome() {
  const [data, setData] = useState(lastHome);
  useEffect(() => {
    let here = true;
    loadHome().then((d) => here && setData(d)).catch(() => here && setData((d) => d || NOTHING));
    return () => { here = false; };
  }, []);
  return data;
}
