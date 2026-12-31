import assert from "node:assert/strict";
import { test } from "node:test";
import { businessToday, endTime, groupSlots, nextDays, ownTimeLabel, startsAt, startTimes, timeProblem } from "./times.js";

const LATE = { open_hour: 15, close_hour: 3 }; // 3 PM – 3 AM, like the venue
const DAYTIME = { open_hour: 10, close_hour: 23 };
const THU = "2026-12-31";
const site = (booking, hours = LATE) => ({ ...hours, booking: { slot_minutes: 60, times: [], any_time: true, ...booking } });

test("start times follow the gap and run past midnight", () => {
  assert.deepEqual(startTimes(site({}), THU), ["15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00", "02:00"]);
  assert.equal(startTimes(site({ slot_minutes: 30 }), THU).length, 24);
  assert.equal(startTimes(site({ slot_minutes: 15 }), THU).length, 48);
  assert.deepEqual(startTimes(site({}, DAYTIME), THU).at(-1), "22:00");
  assert.equal(startTimes(undefined, THU).length, 12); // before the settings have loaded: the usual hours
});

test("own times join the list on their weekday or date only", () => {
  const times = [{ time: "16:20", days: [3] }, { time: "17:10", days: [4] }, { time: "23:45", date: THU }, { time: "00:45", days: [] }, { time: "11:00", days: [] }];
  const list = startTimes(site({ times }), THU);
  assert.deepEqual(list.filter((t) => !t.endsWith(":00")), ["16:20", "23:45", "00:45"]); // Thursday; 11 AM is outside opening hours
  assert.ok(!startTimes(site({ times }), "2027-01-07").includes("23:45")); // next Thursday
  assert.deepEqual(startTimes(site({ slot_minutes: 0, times }), "2027-01-01"), ["17:10", "00:45"]);
});

test("typed times explain what is wrong", () => {
  const now = new Date("2026-12-31T18:30:00");
  const s = site({});
  assert.equal(timeProblem(s, THU, "19:25", 2, now), "");
  assert.equal(timeProblem(s, THU, "01:00", 2, now), "");
  assert.match(timeProblem(s, THU, "11:00", 1, now), /We're open/);
  assert.match(timeProblem(s, THU, "02:00", 2, now), /closing time/);
  assert.match(timeProblem(s, THU, "18:00", 1, now), /already passed/);
  assert.match(timeProblem(s, THU, "", 1, now), /Pick a time/);
});

test("after-midnight times are the next calendar day of the same night", () => {
  assert.equal(startsAt(THU, "01:00", LATE).toDateString(), "Fri Jan 01 2027");
  assert.equal(startsAt(THU, "22:00", LATE).toDateString(), "Thu Dec 31 2026");
  assert.equal(startsAt(THU, "10:00", DAYTIME).toDateString(), "Thu Dec 31 2026");
  assert.equal(businessToday(LATE, new Date("2027-01-01T01:30:00")), THU); // still open from last night
  assert.equal(businessToday(LATE, new Date("2027-01-01T03:30:00")), "2027-01-01");
  assert.equal(businessToday(DAYTIME, new Date("2027-01-01T01:30:00")), "2027-01-01");
  assert.equal(endTime("23:30", 1.5), "01:00");
});

test("times are grouped by part of the day", () => {
  const groups = groupSlots(startTimes(site({}), THU).map((time) => ({ time })), LATE);
  assert.deepEqual(groups.map((g) => [g.label, g.slots.length]), [["Afternoon", 2], ["Evening", 4], ["Late night", 3], ["After midnight", 3]]);
  assert.deepEqual(groupSlots([], LATE), []);
});

test("days and labels", () => {
  assert.deepEqual(nextDays(3, new Date("2026-12-30T23:50:00")), ["2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.equal(ownTimeLabel({ days: [] }), "Every day");
  assert.equal(ownTimeLabel({ days: [5, 6] }), "Weekends");
  assert.equal(ownTimeLabel({ days: [0, 1, 2, 3, 4] }), "Weekdays");
  assert.equal(ownTimeLabel({ days: [1, 5] }), "Tue, Sat");
  assert.match(ownTimeLabel({ date: THU }), /31 Dec/);
});
