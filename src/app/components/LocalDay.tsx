"use client";

import { fmtDayLong } from "../../lib/date-format";
import { useLocalCalendarDate } from "./useLocalCalendarDate";

export function LocalDay() {
  const today = useLocalCalendarDate();
  return <>{today ? fmtDayLong(today) : "\u00a0"}</>;
}
