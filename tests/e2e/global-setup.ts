import path from "node:path";
import postgres from "postgres";
import { e2eDatabaseUrl } from "./database";

type Entry = { exercise: string; metric: number; load_type: "assisted" | "added" | "bodyweight"; load?: number };

// Made-up numbers. Dates are relative to today so the sessions stay inside the
// calendar and the 90-day best-set window whenever the tests run.
const EXERCISES = ["Muscle-up", "Pull-ups", "Dips", "Push-ups"];
const SESSIONS: Array<{ daysAgo: number; type: string; entries: Entry[] }> = [
  {
    daysAgo: 16, type: "Strength",
    entries: [
      { exercise: "Muscle-up", metric: 3, load_type: "assisted", load: -30 },
      { exercise: "Pull-ups", metric: 5, load_type: "added", load: 5 },
      { exercise: "Push-ups", metric: 15, load_type: "bodyweight" },
    ],
  },
  {
    daysAgo: 9, type: "Hypertrophy",
    entries: [
      { exercise: "Muscle-up", metric: 3, load_type: "assisted", load: -25 },
      { exercise: "Dips", metric: 6, load_type: "added", load: 10 },
      { exercise: "Push-ups", metric: 18, load_type: "bodyweight" },
    ],
  },
  {
    daysAgo: 2, type: "Strength",
    entries: [{ exercise: "Pull-ups", metric: 4, load_type: "added", load: 10 }],
  },
];

export default async function globalSetup() {
  const db = postgres(e2eDatabaseUrl(), { ssl: "require", max: 1, onnotice: () => {} });
  try {
    await db.file(path.join(__dirname, "../../src/db/schema.sql"));
    await db.begin(async (tx) => {
      await tx`truncate entry, session, plan, exercise, auth_attempt restart identity cascade`;
      for (const name of EXERCISES) {
        await tx`insert into exercise (canonical_name, is_key, region) values (${name}, true, 'U')`;
      }
      for (const s of SESSIONS) {
        const [session] = await tx`
          insert into session (date, region, type)
          values (current_date - ${s.daysAgo}::int, 'U', ${s.type}) returning id
        `;
        for (const e of s.entries) {
          await tx`
            insert into entry (session_id, exercise_id, metric_value, load_type, load_value)
            select ${session.id}, id, ${e.metric}, ${e.load_type}, ${e.load ?? null}
            from exercise where canonical_name = ${e.exercise}
          `;
        }
      }
    });
  } finally {
    await db.end();
  }
}
