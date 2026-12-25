/**
 * Calendar date (YYYY-MM-DD) of an instant in an IANA time zone.
 * Omit `timeZone` to use the runtime's own zone — the browser's, on the client.
 *
 * Stored plan and session dates are already calendar keys ("2026-12-08" means
 * 8 Dec everywhere). Do not pass those through here; this is only for "what
 * day is it right now for this person?"
 */
export function calendarDate(instant: Date = new Date(), timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };
  if (timeZone) options.timeZone = timeZone;
  const parts = new Intl.DateTimeFormat("en-US", options).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real YYYY-MM-DD calendar key, not an instant ("...T00:00:00.000Z"). */
export function isCalendarDate(value: string | undefined | null): value is string {
  if (!value) return false;
  const m = CALENDAR_DATE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * Date written on a logged session. An explicit `date` is stored as given —
 * it is a calendar key, not a moment — so a browser in another zone cannot
 * shift it. When the caller omits it (the generator, over MCP), `timeZone`
 * picks the day, and the Zurich calendar remains the headless default.
 * The /log page always sends the device-local calendar date.
 */
export function resolveSessionDate(
  input: { date?: string | null; timeZone?: string | null },
  now = new Date(),
): string {
  if (input.date) return input.date;
  return calendarDate(now, input.timeZone || "Europe/Zurich");
}

// Session dates are calendar keys (a date column, or midnight UTC). Read that
// day back. Do not reinterpret it in the browser's zone.
export function storedKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const s = String(value);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m) return m[1];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
}
