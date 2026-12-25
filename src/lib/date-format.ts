// en-GB abbreviates September to "Sept" — four letters where every other month
// is three, which ragged-edges every dated column in the app. Trim the month
// part rather than switching locale, which would flip the day/month order.
function trimMonth(fmt: Intl.DateTimeFormat, d: Date): string {
  return fmt
    .formatToParts(d)
    .map((p) => (p.type === "month" ? p.value.slice(0, 3) : p.value))
    .join("");
}

// UTC, not the viewer's zone. Plan and session dates are calendar keys stored
// at UTC midnight ("2026-12-08" / "...T00:00:00.000Z"). Formatting them in a
// US browser would otherwise paint the previous evening.
const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", timeZone: "UTC",
});
const DAY_WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "2-digit", month: "short", timeZone: "UTC",
});

/** "02 Sep" — the app's standard short date. */
export function fmtDay(d: string | number | Date): string {
  return trimMonth(DAY, new Date(d));
}

/** "Wed 02 Sep" — for the calendar tooltip. */
export function fmtDayWeekday(d: string | number | Date): string {
  return trimMonth(DAY_WEEKDAY, new Date(d));
}

const DAY_LONG = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
});

/** "Wednesday 2 September" — for page headers. */
export function fmtDayLong(d: string | number | Date): string {
  return DAY_LONG.format(new Date(d)).replace(",", "");
}
