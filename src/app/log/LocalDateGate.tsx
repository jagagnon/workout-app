"use client";

import { useEffect } from "react";
import { PageHead } from "../components/PageHead";
import { calendarDate } from "../../lib/calendar-date";

// The server does not know the browser's zone. Until the URL carries a
// calendar date, render nothing that could be the wrong day's plan, then
// reload with the device-local date. Other params (region) stay put.
export function LocalDateGate() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("date", calendarDate());
    window.location.replace(`/log?${params.toString()}`);
  }, []);

  return (
    <main className="page">
      <PageHead title="Log">Loading today&rsquo;s session…</PageHead>
    </main>
  );
}
