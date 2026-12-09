import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarDate, isCalendarDate, resolveSessionDate } from "../src/lib/calendar-date";

// 21:30 in Boston on Tue 8 Dec 2026. Already Wednesday in Zurich and in UTC.
const BOSTON_EVENING = new Date("2026-12-09T02:30:00.000Z");

test("21:30 in America/New_York is still 8 Dec", () => {
  assert.equal(calendarDate(BOSTON_EVENING, "America/New_York"), "2026-12-08");
});

test("the same instant is 9 Dec in Zurich and in UTC", () => {
  assert.equal(calendarDate(BOSTON_EVENING, "Europe/Zurich"), "2026-12-09");
  assert.equal(calendarDate(BOSTON_EVENING, "UTC"), "2026-12-09");
  assert.equal(BOSTON_EVENING.toISOString().slice(0, 10), "2026-12-09");
});

test("a midday instant is the same calendar date in both zones", () => {
  const midday = new Date("2026-12-08T16:00:00.000Z");
  assert.equal(calendarDate(midday, "America/New_York"), "2026-12-08");
  assert.equal(calendarDate(midday, "Europe/Zurich"), "2026-12-08");
});

test("omitted zone follows the runtime zone", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.equal(calendarDate(BOSTON_EVENING), calendarDate(BOSTON_EVENING, zone));
});

test("calendar keys are dates, not instants", () => {
  assert.equal(isCalendarDate("2026-12-08"), true);
  assert.equal(isCalendarDate("2026-12-08T00:00:00.000Z"), false);
  assert.equal(isCalendarDate("2026-02-29"), false);
  assert.equal(isCalendarDate("2028-02-29"), true);
  assert.equal(isCalendarDate("08-12-2026"), false);
  assert.equal(isCalendarDate(""), false);
});

test("an explicit session date is stored unchanged", () => {
  assert.equal(resolveSessionDate({ date: "2026-12-08" }, BOSTON_EVENING), "2026-12-08");
});

test("a caller that names a zone and no date gets that zone's day", () => {
  assert.equal(
    resolveSessionDate({ timeZone: "America/New_York" }, BOSTON_EVENING),
    "2026-12-08",
  );
});

test("a headless caller that names neither stays on the Zurich day", () => {
  assert.equal(resolveSessionDate({}, BOSTON_EVENING), "2026-12-09");
});
