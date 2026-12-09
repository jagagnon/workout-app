"use client";

import { useEffect, useState } from "react";
import { UPPER_WARMUP } from "../../lib/warmup";
import { useLocalCalendarDate } from "./useLocalCalendarDate";

// Upper's warm-up is a standing routine, shown when today's local calendar
// date has an Upper plan — even if that date also has a Lower plan.
export function TodaysUpperWarmup() {
  const today = useLocalCalendarDate();
  const [upper, setUpper] = useState(false);

  useEffect(() => {
    if (!today) return;
    let cancelled = false;
    fetch(`/api/plan?date=${today}&region=U`)
      .then((r) => (r.ok ? r.json() : null))
      .then((plan) => {
        if (!cancelled) setUpper(plan?.region === "U");
      })
      .catch(() => {
        if (!cancelled) setUpper(false);
      });
    return () => {
      cancelled = true;
    };
  }, [today]);

  if (!upper) return null;
  return (
    <section className="card rise" style={{ animationDelay: "175ms" }}>
      <div className="card-title">Warm-up · Upper</div>
      <p className="log-plan-body">{UPPER_WARMUP.join(" · ")}</p>
    </section>
  );
}
