import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { logWorkout } from "../../../lib/log-workout";
import { addExercise } from "../../../lib/add-exercise";
import { deleteExercise } from "../../../lib/delete-exercise";
import { deleteEntry } from "../../../lib/delete-entry";
import { compactPrRowsForMcp, exerciseProgression, muscleUpLadder, prBoard, recentActuals } from "../../../lib/progress";
import { logPlan, recentPlans } from "../../../lib/plans";
import { compactMcp } from "../../../lib/mcp-compact";
import { isCalendarDate } from "../../../lib/calendar-date";
import { matchExercise, type ExerciseRow } from "../../../lib/exercises";
import { sql } from "../../../db/client";
import { safeEqual } from "../../../lib/auth";

const entrySchema = z.object({
  exercise: z.string(),
  metric: z.number(),
  metric_type: z.enum(["reps", "seconds", "meters"]).optional(),
  load_type: z.enum(["added", "assisted", "external", "bodyweight"]),
  load_value: z.number().nullable().optional(),
  load_unit: z.string().optional(),
  notes: z.string().optional(),
  sets: z.number().nullable().optional(),
  set_reps: z.array(z.number()).nullable().optional().describe(
    "What each set actually was, in order, e.g. [5,5,4]. Send it whenever the per-set numbers are known; metric and sets are then derived from it.",
  ),
  target_sets: z.number().nullable().optional().describe("Sets prescribed."),
  target_reps: z.string().nullable().optional().describe("Range prescribed, as written, e.g. '6-8'."),
  skipped: z.boolean().optional().describe(
    "Prescribed but deliberately not done. The row is kept as an adherence signal and excluded from all PR/progression maths.",
  ),
});

// The structured prescription that /log renders as a pre-filled form. Mirrors
// PlanItem in src/lib/types.ts.
const planItemSchema = z.object({
  block: z.string().optional().describe("Block letter, e.g. 'A', 'B'."),
  label: z.string().optional().describe("Slot label, e.g. 'A1' — preserves superset pairing."),
  exercise: z.string(),
  sets: z.number().nullable().optional(),
  reps: z.string().nullable().optional().describe("Prescribed range as written, e.g. '6-8'. String, not a number."),
  tempo: z.string().nullable().optional().describe("e.g. '3-0-1-1'. Display-only in the app."),
  load_type: z.enum(["added", "assisted", "external", "bodyweight"]).optional(),
  load_value: z.number().nullable().optional(),
  metric_type: z.enum(["reps", "seconds", "meters"]).optional(),
  cue: z.string().nullable().optional(),
});

const mcpHandler = createMcpHandler(
  (server) => {
    server.registerTool(
      "log_workout",
      {
        description: "Log a training session's actuals per exercise: each set in set_reps when known, otherwise the best set in metric.",
        inputSchema: z.object({
          date: z.string().optional(),
          region: z.enum(["U", "L"]).optional(),
          type: z.enum(["Strength", "Hypertrophy", "Volume"]).optional(),
          rpe: z.number().optional(),
          entries: z.array(entrySchema),
        }),
      },
      async (args) => {
        const res = await logWorkout(args);
        const lines = res.results.map((r) =>
          r.written
            ? `• ${r.display}${r.is_pr ? "  ⬆ PR" : ""}`
            : `⚠ '${r.input.exercise}' unmatched — candidates: ${(r.candidates ?? []).join(", ")}`,
        );
        return { content: [{ type: "text", text: `Logged ${res.date}\n${lines.join("\n")}` }] };
      },
    );

    server.registerTool(
      "add_exercise",
      {
        description: "Create a new canonical exercise. Only call this after the user confirms the exercise is genuinely new — not a typo or variant of one that already exists. Returns a collision error if the name (or an alias) already exists, and a warning if it merely resembles an existing exercise.",
        inputSchema: z.object({
          canonical_name: z.string(),
          aliases: z.array(z.string()).optional(),
          primary_metric: z.enum(["reps", "seconds", "meters"]).optional(),
          default_load_type: z.enum(["added", "assisted", "external", "bodyweight"]).optional(),
          family: z.string().optional().describe(
            "Movement-variant group (e.g. 'Row', 'Push-up', 'Pull-up', 'Dip') — only set if this is a variation of an existing tracked movement pattern. Stored for reference; the Records page groups by movement from the name and region.",
          ),
          region: z.enum(["U", "L", "core"]).optional().describe(
            "Which day's /log dropdown this shows up in — 'U' (Upper), 'L' (Lower), or 'core' to appear on both. Leave unset only if genuinely unclear; an unset exercise still shows on every day as a fallback.",
          ),
          accessory: z.boolean().optional().describe(
            "True for filler/warmup movements (e.g. plyometrics) that shouldn't clutter the /log dropdown — they're tracked in history but never offered as a pick. Defaults false.",
          ),
        }),
      },
      async (args) => {
        const res = await addExercise(args);
        const text = res.created
          ? `✓ Created '${res.canonical_name}'${res.warning ? `  (note: similar to '${res.warning}')` : ""}`
          : `⚠ Not created — '${res.collision}' already exists. Use that, or re-send log_workout with the corrected name.`;
        return { content: [{ type: "text", text }] };
      },
    );

    server.registerTool(
      "delete_exercise",
      {
        description: "Permanently delete a canonical exercise and all its logged entries — e.g. to remove a duplicate created by a mis-matched log (two names for the same movement). Matches by exact canonical name or alias only, never fuzzy. This is destructive and cannot be undone; confirm with the user before calling, especially if entries_removed would be > 0.",
        inputSchema: z.object({ canonical_name: z.string() }),
      },
      async ({ canonical_name }) => {
        const res = await deleteExercise(canonical_name);
        const text = res.deleted
          ? `✓ Deleted '${res.canonical_name}' and ${res.entries_removed} logged ${res.entries_removed === 1 ? "entry" : "entries"}.`
          : `⚠ No exercise found matching '${canonical_name}'.`;
        return { content: [{ type: "text", text }] };
      },
    );

    server.registerTool(
      "delete_entry",
      {
        description: "Delete a single logged entry — one exercise's result within one session — without touching the canonical exercise or its other history. Use this instead of delete_exercise to undo a single mis-matched log (e.g. a session got logged under the wrong exercise) while keeping the rest of that exercise's history intact. Matches by exact canonical name or alias only, never fuzzy. Destructive and cannot be undone; confirm with the user before calling.",
        inputSchema: z.object({ date: z.string(), exercise: z.string(), region: z.enum(["U", "L"]).optional() }),
      },
      async ({ date, exercise, region }) => {
        const res = await deleteEntry(date, exercise, region);
        const text = res.deleted
          ? `✓ Deleted ${res.canonical_name} (${res.metric_value}) logged on ${date}.`
          : `⚠ ${res.error}`;
        return { content: [{ type: "text", text }] };
      },
    );

    server.registerTool(
      "get_progress",
      {
        description: "Get progression for one exercise (with set_reps per session and the target, where recorded), or the muscle-up ladder.",
        inputSchema: z.object({ exercise: z.string().optional(), ladder: z.boolean().optional() }),
      },
      async ({ exercise, ladder }) => {
        try {
          if (ladder) {
            return { content: [{ type: "text", text: JSON.stringify(compactMcp(await muscleUpLadder())) }] };
          }
          const name = exercise?.trim() ?? "";
          if (!name) {
            return { content: [{ type: "text", text: "get_progress failed: specify exercise or ladder:true" }], isError: true };
          }
          const registry = (await sql`
            select id, canonical_name, aliases from exercise
          `) as unknown as ExerciseRow[];
          const m = matchExercise(name, registry);
          if (m.canonical_name == null || m.resolution === "fuzzy" || m.resolution === "needs_confirmation") {
            const hint = m.candidates?.length ? ` Candidates: ${m.candidates.join(", ")}.` : "";
            return { content: [{ type: "text", text: `get_progress failed: no exercise matching '${name}'.${hint}` }], isError: true };
          }
          const data = compactMcp(await exerciseProgression(m.canonical_name));
          return { content: [{ type: "text", text: JSON.stringify(data) }] };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return { content: [{ type: "text", text: `get_progress failed: ${message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "get_prs",
      {
        description: "Get the PR board (key calisthenics only). Pass all:true to include every tracked lift — needed to autoregulate lower-body days, which aren't on the visual board. Pass region:'U' or region:'L' to keep that day's lifts plus core and untagged lifts. Null fields are omitted. last_date is YYYY-MM-DD. best_* covers the last 90 days and is omitted for a lift not trained since. last_* is the most recent session however old: when prescribing a lift, anchor its load to that (with max_added_load / min_assist_load as the all-time best), and allow for the gap since. retired: true marks a lift the user has stopped using: never prescribe it.",
        inputSchema: z.object({
          all: z.boolean().optional(),
          region: z.enum(["U", "L"]).optional(),
        }),
      },
      async ({ all, region }) => {
        try {
          const rows = compactPrRowsForMcp(await prBoard(all ?? false, region));
          return { content: [{ type: "text", text: JSON.stringify(rows) }] };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return { content: [{ type: "text", text: `get_prs failed: ${message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "log_plan",
      {
        description: "Save the prescribed plan for a session (the programmed exercise blocks) so future generations can rotate variety and read stimulus history. body = the verbatim W/A1/…/F block. Also pass items — the same session serialised per-exercise, including the load and tempo body drops — so the /log page can render it as a pre-filled form.",
        inputSchema: z.object({
          date: z.string().optional(),
          region: z.enum(["U", "L"]),
          stimulus: z.enum(["Strength", "Hypertrophy", "Volume"]).optional(),
          body: z.string(),
          items: z.array(planItemSchema).optional(),
        }),
      },
      async (args) => {
        const row = await logPlan(args);
        return {
          content: [{
            type: "text",
            text: `Plan saved ${row.date} ${row.region}${row.stimulus ? " · " + row.stimulus : ""}${row.items ? ` · ${row.items.length} items` : " · body only"}`,
          }],
        };
      },
    );

    server.registerTool(
      "get_recent_plans",
      {
        description: "Get the last N prescribed plans for a region (U or L), newest first, regardless of stimulus — for stimulus rotation, variety checks, and MU-progression.",
        inputSchema: z.object({ region: z.enum(["U", "L"]), limit: z.number().optional() }),
      },
      async ({ region, limit }) => {
        const rows = await recentPlans(region, limit ?? 4);
        return { content: [{ type: "text", text: JSON.stringify(compactMcp(rows)) }] };
      },
    );

    server.registerTool(
      "get_recent_sessions",
      {
        description: "Get the last N actual sessions for a region (U or L), newest first — per-exercise results, skipped flags, rpe, and each exercise's own notes. Optional since/until (YYYY-MM-DD) keep only sessions in that inclusive range. set_reps is what each set was, in order; target_sets and target_reps are what was prescribed. Where set_reps is null the entry predates per-set logging and metric is often the target rather than a result, so don't read it as the range having been hit. Null fields are omitted; dates are YYYY-MM-DD.",
        inputSchema: z.object({
          region: z.enum(["U", "L"]),
          limit: z.number().optional(),
          since: z.string().optional().describe("Inclusive start date, YYYY-MM-DD."),
          until: z.string().optional().describe("Inclusive end date, YYYY-MM-DD."),
        }),
      },
      async ({ region, limit, since, until }) => {
        if (since && !isCalendarDate(since)) {
          return { content: [{ type: "text", text: "get_recent_sessions failed: since must be YYYY-MM-DD" }], isError: true };
        }
        if (until && !isCalendarDate(until)) {
          return { content: [{ type: "text", text: "get_recent_sessions failed: until must be YYYY-MM-DD" }], isError: true };
        }
        const cap = limit ?? (since || until ? 31 : 4);
        const rows = await recentActuals(region, cap, since, until);
        return { content: [{ type: "text", text: JSON.stringify(compactMcp(rows)) }] };
      },
    );
  },
);

async function authed(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const secret = process.env.MCP_SECRET;
  if (!secret || !safeEqual(url.searchParams.get("key") ?? "", secret)) {
    return new Response("unauthorized", { status: 401 });
  }
  const res = await mcpHandler(req);
  // mcp-handler answers Streamable HTTP with an SSE ReadableStream. On a
  // serverless host that stream can be cut off for the larger all:true board
  // while the small default board still arrives intact, which shows up as an
  // empty tool result. Buffer the full body here so the client always gets
  // the complete payload.
  const body = await res.arrayBuffer();
  const headers = new Headers();
  for (const name of ["content-type", "cache-control", "mcp-session-id"]) {
    const value = res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

export { authed as GET, authed as POST };
