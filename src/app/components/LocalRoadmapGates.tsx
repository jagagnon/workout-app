"use client";

import type { Achieved } from "../../lib/roadmap";
import { RoadmapGates } from "./RoadmapGates";
import { useLocalCalendarDate } from "./useLocalCalendarDate";

export function LocalRoadmapGates({ achieved }: { achieved: Achieved }) {
  const today = useLocalCalendarDate();
  if (!today) return null;
  return <RoadmapGates achieved={achieved} today={today} />;
}
