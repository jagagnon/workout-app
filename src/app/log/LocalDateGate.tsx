"use client";

import { useEffect } from "react";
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
    <main className="wrap log-page">
      <header className="topbar">
        <div>
          <h1 className="wordmark" style={{ fontSize: "clamp(28px, 6vw, 44px)" }}>Log</h1>
        </div>
      </header>
      <p className="empty center">Loading today&rsquo;s session…</p>
    </main>
  );
}
