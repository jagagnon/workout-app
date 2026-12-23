// Runs before `next build`. Only a production deploy has the live database, so
// everywhere else this does nothing. A failure here fails the build, which leaves
// the previous version serving rather than code that expects missing columns.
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
  await sql.end();
}

main().catch((e) => {
  console.error("deploy-migrate failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
