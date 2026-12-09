"use client";

import { useSyncExternalStore } from "react";
import { calendarDate } from "../../lib/calendar-date";

function subscribe(): () => void {
  return () => {};
}

/** The browser's calendar date, or null during server render and hydration. */
export function useLocalCalendarDate(): string | null {
  return useSyncExternalStore(subscribe, () => calendarDate(), () => null);
}
