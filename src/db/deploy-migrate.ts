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

  // Read-only: the notes that may spell out sets, to write the conversion against.
  const rows = await sql`
    select e.id, s.date::text as date, x.canonical_name as ex, e.metric_type as mt,
           e.metric_value::float as mv, e.sets, e.notes, i.item->>'sets' as ps, i.item->>'reps' as pr
    from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    left join plan p on p.date = s.date and p.region = s.region
    left join lateral (
      select item from jsonb_array_elements(
        case when jsonb_typeof(p.items) = 'array' then p.items else '[]'::jsonb end) item
      where item->>'exercise' = x.canonical_name limit 1
    ) i on true
    where e.set_reps is null and not e.skipped and e.notes ~ '[0-9]'
    order by s.date, e.id`;
  const [{ total }] = await sql`select count(*)::int as total from entry where not skipped`;
  console.log(`deploy-migrate: ${rows.length} of ${total} entries have numbers in their note`);
  for (const r of rows) console.log(`NOTE ${JSON.stringify(r)}`);
  await sql.end();
}

main().catch((e) => {
  console.error("deploy-migrate failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
