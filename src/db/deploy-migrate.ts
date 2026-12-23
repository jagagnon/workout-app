// Runs before `next build`. Only a production deploy has the live database, so
// everywhere else this does nothing. A failure here fails the build, which leaves
// the previous version serving rather than code that expects missing columns.
import { backfillSets } from "./backfill-sets";
import { sql } from "./client";

async function main() {
  if (process.env.VERCEL_ENV !== "production") {
    console.log("deploy-migrate: not a production deploy, skipping");
    return;
  }

  // Same statements as the end of schema.sql. Additive, and safe to repeat.
  await sql`set lock_timeout = '10s'`;
  await sql`alter table entry
    add column if not exists set_reps    numeric[],
    add column if not exists target_sets smallint,
    add column if not exists target_reps text`;
  const cols = await sql`
    select column_name from information_schema.columns
    where table_schema = current_schema() and table_name = 'entry'
      and column_name in ('set_reps', 'target_sets', 'target_reps')`;
  if (cols.length !== 3) throw new Error(`expected 3 set columns on entry, found ${cols.length}`);
  console.log("deploy-migrate: set columns present");

  await backfillSets(sql);

  // Read-only: older session-level notes that may also list sets.
  const notes = await sql`
    select id, date::text as date, notes, feel, mu_note from session
    where concat_ws(' ', notes, feel, mu_note) ~ '[0-9]+ ?[-/,] ?[0-9]+ ?[-/,] ?[0-9]+|[0-9] ?[x×] ?[0-9]' order by date`;
  for (const r of notes) console.log(`SESSION ${JSON.stringify(r)}`);
  await sql.end();
}

main().catch((e) => {
  console.error("deploy-migrate failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
