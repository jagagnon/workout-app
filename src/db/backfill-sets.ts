// One-time move of results written in entry notes into the set columns. Read by
// hand from the live notes on 2026-12-23, so each row is keyed by entry id and
// guarded by the best set it had then. Notes themselves are left as written.
import type { Sql } from "postgres";

// [entry id, metric_value at the time, sets as noted, target sets, target reps]
export const SETS: Array<[number, number, number[], number | null, string | null]> = [
  [225, 11, [11, 6, 7], null, null],
  [372, 10, [10, 8, 8, 8], null, null],
  [402, 4, [4, 4, 4, 4], null, null],
  [474, 8, [8, 8, 8, 8], null, null],
  [1281, 8, [8, 8, 6, 6], 4, "6"],
  [1390, 10, [10, 8, 6], 3, "10-12"],
  [1394, 8, [8, 7, 6, 6], 4, "6-8"],
  [1421, 8, [8, 7, 6, 7], 4, "6-8"],
  [1473, 8, [8, 8, 7, 6], 4, "6-8"],
  [1497, 5, [5, 5, 4, 3], 3, "3-5"],
  [1516, 8, [8, 6, 6, 6], 4, "6-8"],
  [1558, 8, [8, 8, 8], 3, "6"],
  [1563, 3, [3, 2, 3, 3], 4, "3"],
  [1583, 4, [4, 4, 4, 4], 4, "4"],
  [1585, 8, [6, 8, 8], 3, "10"],
  [1607, 4, [4, 4, 3], 3, "4"],
  [1643, 4, [4, 4, 4], null, null],
  [1644, 5, [5, 5, 5, 4], null, null],
  [1658, 3, [2, 3, 2, 2], 4, "4-6"],
  [1659, 8, [8, 8, 8], 3, "12"],
  [1665, 25, [25, 15, 15], null, null],
  [1710, 3, [3, 2, 3, 2], 4, "4-6"],
  [1741, 5, [4, 4, 4, 4], 4, "4-5"],
  [1742, 6, [6, 6, 5], 4, "5-6"],
  [1755, 5, [4, 4, 3], 4, "4-5"],
  [1756, 6, [6, 4, 6], 4, "5-6"],
  [1763, 10, [10, 6, 7], 4, "8-10"],
  [1764, 8, [8, 6, 3], 4, "8-10"],
  [1771, 6, [5, 5, 4], 3, "5-6"],
  [1783, 5, [4, 4, 4], 3, "4-5"],
  [1784, 5, [5, 5, 5, 5], 4, "5-6"],
];

// "3x8" says how many sets, not that each one reached 8: only the count moves.
// Notes with different counts per side are left out.
export const COUNTS: Record<number, number[]> = {
  1: [362, 370],
  2: [313, 371, 377, 391, 407],
  3: [107, 152, 153, 154, 155, 157, 158, 159, 160, 161, 163, 164, 176, 177, 178, 179, 193, 236, 247,
      327, 368, 375, 376, 378, 389, 403, 405, 408, 430, 461, 462, 463, 465, 466, 468, 469, 470, 471,
      472, 475, 476, 1627, 1628],
  4: [150, 156, 169, 191, 192, 194, 195, 223, 226, 227, 311, 323, 328, 329, 366, 367, 369, 374, 406,
      1630, 1631, 1632],
  5: [455],
};

export async function backfillSets(sql: Sql) {
  await sql.begin(async (tx) => {
    let sets = 0;
    for (const [id, was, reps, targetSets, targetReps] of SETS) {
      const best = Math.max(...reps);
      const done = await tx`
        update entry set set_reps = ${reps}::numeric[], sets = ${reps.length}, metric_value = ${best},
                         target_sets = ${targetSets}, target_reps = ${targetReps}
        where id = ${id} and set_reps is null and not skipped and metric_value = ${was}
        returning id`;
      sets += done.length;
      if (done.length && best !== was) console.log(`backfill: entry ${id} best set ${was} -> ${best}`);
    }
    let counts = 0;
    for (const [n, ids] of Object.entries(COUNTS)) {
      const done = await tx`
        update entry set sets = ${Number(n)}
        where id = any(${ids}::int[]) and sets is null and set_reps is null and not skipped
        returning id`;
      counts += done.length;
    }
    console.log(`backfill: ${sets} of ${SETS.length} entries given sets, ${counts} of ${Object.values(COUNTS).flat().length} given a set count`);
  });
}
