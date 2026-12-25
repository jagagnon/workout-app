"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatLoad } from "../../lib/load";
import { useHydrated } from "../components/useHydrated";
import { applyLatest, doneSets, freshSets, swapCard, upgradeDraft, type Card } from "../../lib/log-card";
import { shortfalls } from "../../lib/set-reps";
import { SetResult } from "../components/SetResult";
import type { HistoryPoint } from "../../lib/progress";
import type { PlanRow } from "../../lib/plans";
import type { LoadType, MetricType, PlanItem } from "../../lib/types";
import { fmtDay } from "../../lib/date-format";
import { isRetired } from "../../lib/retired";

export interface RegistryRow {
  id: number;
  canonical_name: string;
  family: string | null;
  default_load_type: LoadType;
  primary_metric: MetricType;
  region: "U" | "L" | "core" | null;
  accessory: boolean;
}

// Three buttons, not four. `added` and `external` are the same thing to every
// query that reads them — the sign is what carries meaning: positive is load,
// negative is assistance. `external` survives in the DB and in what the
// generator prescribes, so it maps onto the same button rather than vanishing.
const LOAD_TYPES: Array<{ v: LoadType; l: string }> = [
  { v: "bodyweight", l: "BW" },
  { v: "added", l: "kg" },
  { v: "assisted", l: "assist" },
];
const loadButton = (t: LoadType): LoadType => (t === "external" ? "added" : t);

let seq = 0;
const nextKey = () => `c${seq++}`;

// Cheap, non-cryptographic content hash — just needs to change when `body`
// does, so a corrected plan gets a fresh draft key instead of the old draft
// silently winning over the correction on every future load.
function fingerprint(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function blankCard(exercise: string, reg?: RegistryRow): Card {
  const metric_type = reg?.primary_metric ?? "reps";
  return {
    key: nextKey(), block: null, label: null, exercise,
    presc: null, ...freshSets(null, metric_type),
    load_type: reg?.default_load_type ?? "bodyweight", load_value: "",
    metric_type,
    skipped: false, note: "",
  };
}

// `body` carries no loads and the older plans carry no items at all, so a lift's
// last logged load stands in — that is the number he is most likely to repeat or
// nudge, and the whole point is that he arrives at a form he only has to tweak.
// A load is always the total lifted, however many hands carry it.
function seedLoad(i: PlanItem, last?: HistoryPoint):
  { load_type: LoadType; load_value: string } {
  if (i.load_type && i.load_type !== "bodyweight") {
    return {
      load_type: i.load_type,
      load_value: i.load_value != null ? String(Math.abs(i.load_value)) : "",
    };
  }
  if (i.load_type === "bodyweight") return { load_type: "bodyweight", load_value: "" };
  if (last) {
    return {
      load_type: last.load_type as LoadType,
      load_value: last.load_value != null ? String(Math.abs(last.load_value)) : "",
    };
  }
  return { load_type: "bodyweight", load_value: "" };
}

function cardsFromPlan(items: PlanItem[], history: Record<string, HistoryPoint[]>): Card[] {
  return items.map((i) => {
    const presc = { sets: i.sets ?? null, reps: i.reps ?? null, tempo: i.tempo ?? null, cue: i.cue ?? null };
    const load = seedLoad(i, history[i.exercise]?.[0]);
    const metric_type = i.metric_type ?? "reps";
    return {
      key: nextKey(),
      block: i.block ?? null,
      label: i.label ?? null,
      exercise: i.exercise,
      presc,
      planned: { exercise: i.exercise, presc, ...load, metric_type },
      ...freshSets(presc, metric_type, history[i.exercise]?.[0]),
      ...load,
      metric_type,
      skipped: false,
      note: "",
    };
  });
}

// The generator's block letters, in the words he uses for them.
function blockName(block: string | null, region: "U" | "L"): string {
  if (!block) return "Extra";
  const names: Record<string, string> = { S: "Skill", P: "Primary", B: region === "U" ? "Superset" : "Main", C: "Accessory", F: "Core" };
  return names[block.toUpperCase()] ?? `Block ${block}`;
}

const setCount = (cs: Card[]) => {
  const live = cs.filter((c) => !c.skipped);
  return { done: live.reduce((n, c) => n + doneSets(c).length, 0), all: live.reduce((n, c) => n + c.setReps.length, 0) };
};

function signedLoad(c: Card): number | null {
  if (c.load_type === "bodyweight" || c.load_value === "") return null;
  const n = Math.abs(Number(c.load_value));
  return c.load_type === "assisted" ? -n : n;
}

// Empty kg on a loaded lift, or assist 0, is bodyweight — never write external/added with a null load.
function entryLoad(c: Card): { load_type: LoadType; load_value: number | null } {
  if (c.load_type === "assisted" && (c.load_value === "" || Number(c.load_value) === 0)) {
    return { load_type: "bodyweight", load_value: null };
  }
  if ((c.load_type === "added" || c.load_type === "external") && c.load_value === "") {
    return { load_type: "bodyweight", load_value: null };
  }
  return { load_type: c.load_type, load_value: signedLoad(c) };
}

const fmtDate = (d: string) => fmtDay(d);

type EntryResult = {
  canonical_name: string | null;
  resolution: string;
  written: boolean;
  is_pr: boolean;
  display: string;
  input: { exercise: string; notes?: string };
  candidates?: string[];
};

type Draft = { cards?: Card[]; type?: string; rpe?: string };

function readDraft(key: string): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null; // a corrupt draft must never block logging
  }
}

// Every lift asked for is in the result; null when the request failed.
async function fetchHistory(names: string[]): Promise<Record<string, HistoryPoint[]> | null> {
  try {
    const res = await fetch(`/api/history?exercises=${encodeURIComponent(names.join(","))}`, { cache: "no-store" });
    if (!res.ok) return null;
    const rows: Array<{ canonical_name: string; points: HistoryPoint[] }> = await res.json();
    // Lifts with no results are missing from the response, so start each at [].
    return {
      ...Object.fromEntries(names.map((n) => [n, []])),
      ...Object.fromEntries(rows.map((r) => [r.canonical_name, r.points])),
    };
  } catch {
    return null;
  }
}

export function LogForm({ date, region: initialRegion, planRegions = [], plan, items, prep = [], registry, history, alreadyLogged = false }: {
  date: string;
  region: "U" | "L";
  // Regions that have a plan on this date. Picking one reloads that plan's items.
  planRegions?: Array<"U" | "L">;
  plan: PlanRow | null;
  items: PlanItem[];
  // Read, not logged: warm-up and plyo.
  prep?: Array<{ title: string; lines: string[] }>;
  registry: RegistryRow[];
  history: Record<string, HistoryPoint[]>;
  alreadyLogged?: boolean;
}) {
  const router = useRouter();
  const [cards, setCards] = useState<Card[]>(() => cardsFromPlan(items, history));
  const [region, setRegion] = useState<"U" | "L">(initialRegion);
  const [type, setType] = useState<string>(plan?.stimulus ?? "");
  const [rpe, setRpe] = useState("");
  const [hist, setHist] = useState(history);
  const [histStatus, setHistStatus] = useState<Record<string, "loading" | "failed" | "ok">>({});
  const [results, setResults] = useState<EntryResult[] | null>(null);
  // Set once every entry is written. The form is torn down at that point so a
  // second tap can't re-submit a session that is already in the database.
  const [logged, setLogged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askUnmarked, setAskUnmarked] = useState(false);
  const [askOverwrite, setAskOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  // Region and stimulus rarely change, so they expand on demand.
  const [showSession, setShowSession] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  // The lift he opened by hand; otherwise the first one with sets to do is open.
  const [picked, setPicked] = useState<string | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const [passcode, setPasscode] = useState("");
  const hydrated = useHydrated();
  const [restored, setRestored] = useState(false);
  // Lifts in the restored draft that the page sent no history for.
  const [draftLifts, setDraftLifts] = useState<string[]>([]);

  // Keying on the plan's own content means a corrected plan (a re-push with a
  // different body) gets a fresh key automatically — the old draft is simply
  // orphaned rather than silently overriding the correction.
  const draftKey = `wa-log-draft:${date}:${region}:${fingerprint(plan?.body ?? "")}`;

  const markHistory = useCallback((names: string[], v: "loading" | "failed" | "ok") => {
    setHistStatus((s) => ({ ...s, ...Object.fromEntries(names.map((n) => [n, v])) }));
  }, []);

  const storeHistory = useCallback((names: string[], fresh: Record<string, HistoryPoint[]> | null) => {
    if (fresh) setHist((h) => ({ ...h, ...fresh }));
    markHistory(names, fresh ? "ok" : "failed"); // never block logging on it
  }, [markHistory]);

  // Always asks the server, even for a lift already on screen: a session logged
  // since the page opened has to show. Returns null when the request failed.
  const loadHistory = useCallback(async (names: string[]) => {
    markHistory(names, "loading");
    const fresh = await fetchHistory(names);
    storeHistory(names, fresh);
    return fresh;
  }, [markHistory, storeHistory]);

  // Draft survives a phone lock or an accidental reload mid-workout. The server
  // can't see it, so hydration renders the plan and the draft goes in right after.
  if (hydrated && !restored) {
    setRestored(true);
    const d = readDraft(draftKey);
    if (d?.cards?.length) {
      const draft = d.cards.map(upgradeDraft);
      setCards(draft);
      // Reopening mid-workout lands on the first block with sets still to do.
      const open = draft.find((c) => !c.skipped && c.setReps.includes(null));
      if (open) setTab(open.block ?? EXTRA);
      // The page only sent history for the planned lifts, not swapped-in ones.
      const missing = [...new Set(d.cards.map((c) => c.exercise))].filter((n) => n && !history[n]);
      if (missing.length) {
        markHistory(missing, "loading");
        setDraftLifts(missing);
      }
    }
    if (d?.type) setType(d.type);
    if (d?.rpe) setRpe(d.rpe);
  }

  useEffect(() => {
    if (!draftLifts.length) return;
    void fetchHistory(draftLifts).then((fresh) => storeHistory(draftLifts, fresh));
  }, [draftLifts, storeHistory]);

  useEffect(() => {
    // Until the draft has been read, saving would overwrite it with the plan.
    if (!restored) return;
    // Clearing the form after a successful log would otherwise persist an empty
    // draft, and a reload would come back blank instead of re-rendering the plan.
    if (logged) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ cards, type, rpe }));
    } catch { /* private mode / quota — not worth failing over */ }
  }, [draftKey, cards, type, rpe, logged, restored]);

  // Flat and alphabetical, not grouped by family — the dropdown is easier to
  // scan when it's a straight list. Filtered to today's day (region) plus
  // 'core', which shows on both; an untagged region is a fallback that never
  // hides an exercise outright.
  const visibleExercises = useMemo(() => {
    return registry
      .filter((r) => !r.accessory && !isRetired(r.canonical_name))
      .filter((r) => r.region == null || r.region === "core" || r.region === region)
      .slice()
      .sort((a, b) => a.canonical_name.localeCompare(b.canonical_name));
  }, [registry, region]);

  // A card's already-selected lift must stay visible even if it doesn't match
  // the current day filter (e.g. the region toggle changed after the plan
  // populated the cards) — otherwise the select would silently show blank.
  const optionsFor = useCallback((current: string) => {
    if (current && !visibleExercises.some((r) => r.canonical_name === current)) {
      const cur = registry.find((r) => r.canonical_name === current);
      if (cur) {
        return [...visibleExercises, cur].sort((a, b) => a.canonical_name.localeCompare(b.canonical_name));
      }
    }
    return visibleExercises;
  }, [visibleExercises, registry]);

  const patch = useCallback((key: string, p: Partial<Card>) => {
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...p } : c)));
  }, []);

  // A region that has its own plan has to load that plan. Flipping the label
  // in place would keep the other session's exercises on screen.
  const selectRegion = useCallback((v: "U" | "L") => {
    if (v === region) return;
    if (planRegions.includes(v)) {
      const params = new URLSearchParams(window.location.search);
      params.set("date", date);
      params.set("region", v);
      router.push(`/log?${params.toString()}`);
      return;
    }
    setRegion(v);
  }, [date, planRegions, region, router]);

  const swapExercise = useCallback(async (card: Card, name: string) => {
    const swapped = swapCard(card, name, registry.find((r) => r.canonical_name === name));
    setCards((cs) => cs.map((c) => (c.key === card.key ? swapped : c)));
    const fresh = await loadHistory([name]);
    const last = (fresh ?? hist)[name]?.[0];
    setCards((cs) => cs.map((c) => (c.key === card.key ? applyLatest(c, swapped, last) : c)));
  }, [hist, loadHistory, registry]);

  const sections = useMemo(() => {
    const out: Section[] = prep.length ? [{ key: PREP, name: prep[0].title, block: null, cards: [] }] : [];
    for (const c of cards) {
      const key = c.block ?? EXTRA;
      const s = out.find((x) => x.key === key);
      if (s) s.cards.push(c);
      else out.push({ key, name: blockName(c.block, region), block: c.block, cards: [c] });
    }
    // Nothing planned still needs somewhere to add the first lift.
    if (!cards.length) out.push({ key: EXTRA, name: "Exercises", block: null, cards: [] });
    return out;
  }, [cards, prep, region]);
  const found = sections.findIndex((s) => s.key === tab);
  // Opens on the first lifts; the warm-up is a tab away.
  const at = found >= 0 ? found : Math.min(prep.length ? 1 : 0, sections.length - 1);
  const active = sections[at];

  // A pair stays open, because he alternates between them. From three up, one is open
  // and the rest are rows, so the whole block fits on a screen.
  const openKey = active.cards.find((c) => c.key === picked)?.key
    ?? active.cards.find((c) => !c.skipped && c.setReps.includes(null))?.key;
  const isOpen = (c: Card) => active.cards.length <= 2 || c.key === openKey;

  function goTo(i: number) {
    if (!sections[i]) return;
    setTab(sections[i].key);
    setPicked(null);
    setAskUnmarked(false);
    window.scrollTo({ top: 0 });
  }

  useEffect(() => {
    const bar = tabsRef.current, el = bar?.children[at] as HTMLElement | undefined;
    if (bar && el) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2;
  }, [at]);

  function onTouchEnd(e: React.TouchEvent) {
    const from = swipe.current, t = e.changedTouches[0];
    swipe.current = null;
    if (!from) return;
    const dx = t.clientX - from.x, dy = t.clientY - from.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) goTo(at + (dx < 0 ? 1 : -1));
  }

  function addCard() {
    const first = visibleExercises[0];
    const card = { ...blankCard(first?.canonical_name ?? "", first), block: active.block };
    setCards((cs) => {
      const end = cs.findLastIndex((c) => c.block === card.block) + 1;
      return end ? [...cs.slice(0, end), card, ...cs.slice(end)] : [...cs, card];
    });
    setPicked(card.key);
    if (!first) return;
    void loadHistory([first.canonical_name]).then((fresh) => {
      const last = fresh?.[first.canonical_name]?.[0];
      setCards((cs) => cs.map((c) => (c.key === card.key ? applyLatest(c, card, last) : c)));
    });
  }

  // A lift with nothing marked is either skipped or forgotten, and only he knows
  // which, so submit stops and asks.
  const unmarked = cards.filter((c) => c.exercise && !c.skipped && !doneSets(c).length);

  function skipUnmarked() {
    const keys = new Set(unmarked.map((c) => c.key));
    // Not doing a prescribed lift is worth recording; an extra one he added isn't.
    const next = cards
      .filter((c) => c.presc || !keys.has(c.key))
      .map((c) => (keys.has(c.key) ? { ...c, skipped: true } : c));
    setAskUnmarked(false);
    setCards(next);
    if (alreadyLogged) { setAskOverwrite(true); return; }
    void submit(next);
  }

  async function submit(toLog: Card[]) {
    setBusy(true);
    setError(null);
    const payload = {
      date, region,
      type: type || undefined,
      rpe: rpe === "" ? undefined : Number(rpe),
      entries: toLog
        .filter((c) => c.exercise && (c.skipped || doneSets(c).length))
        .map((c) => ({
          exercise: c.exercise,
          metric: c.skipped ? 0 : Math.max(...doneSets(c)),
          metric_type: c.metric_type,
          ...entryLoad(c),
          set_reps: c.skipped ? null : doneSets(c),
          target_sets: c.presc?.sets ?? null,
          target_reps: c.presc?.reps ?? null,
          skipped: c.skipped,
          notes: c.note.trim() || undefined,
        })),
    };
    try {
      const res = await fetch("/api/log", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) { setNeedsPasscode(true); setBusy(false); return; }
      if (!res.ok) { setError((await res.json())?.error ?? `failed (${res.status})`); setBusy(false); return; }
      const json = await res.json();
      setResults(json.results as EntryResult[]);
      // The other tabs are prefetched; drop those copies so they show this session.
      if (json.results.some((r: EntryResult) => r.written)) router.refresh();
      // Only a clean sweep clears the form; if anything needs confirmation the
      // cards have to stay put so it can be fixed and re-sent.
      if (json.results.every((r: EntryResult) => r.written)) {
        try { localStorage.removeItem(draftKey); } catch { /* nothing to clear */ }
        setLogged(true);
        setCards([]);
        setRpe("");
      }
    } catch {
      setError("network error — nothing was written");
    }
    setBusy(false);
  }

  async function unlock() {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (res.ok) { setNeedsPasscode(false); setPasscode(""); await submit(cards); return; }
    const j = await res.json().catch(() => ({}));
    setError(res.status === 429 ? `locked out — retry in ${j.retry_after_minutes ?? 15} min` : "wrong passcode");
  }

  return (
    <>
      {!plan && (
        <p className="empty center">
          Nothing planned. Add exercises below.
        </p>
      )}
      {alreadyLogged && !logged && (
        <p className="log-already" role="status">
          This {region === "U" ? "Upper" : "Lower"} session is already logged. Saving again overwrites it.
        </p>
      )}
      {/* Only when nothing could be parsed out of the body — otherwise the cards
          are the prescription and repeating it as text is noise. */}
      {plan && !items.length && (
        <section className="card" style={{ marginBottom: 18 }}>
          <h2>Prescribed</h2>
          <pre className="log-plan-body">{plan.body}</pre>
        </section>
      )}

      {!logged && (
        <div
          // The first few pixels belong to the phone's own back swipe.
          onTouchStart={(e) => {
            const t = e.touches[0];
            swipe.current = e.touches.length === 1 && t.clientX > 24 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={onTouchEnd}
        >
          {sections.length > 1 && (
            <nav className="log-tabs" aria-label="Sections" ref={tabsRef} onTouchStart={(e) => e.stopPropagation()}>
              {sections.map((s, i) => {
                const n = setCount(s.cards);
                const done = s.cards.length > 0 && n.done === n.all;
                return (
                  <button key={s.key} type="button" aria-current={i === at || undefined} className={done ? "done" : ""} onClick={() => goTo(i)}>
                    {s.name}
                    <small>{!s.cards.length ? "Read" : done ? "Done" : `${n.done} of ${n.all}`}</small>
                  </button>
                );
              })}
            </nav>
          )}

          <section className="log-group" aria-label={active.name}>
            {active.key === PREP && (
              <div className="log-prep">
                {prep.map((p) => (
                  <div key={p.title}>
                    <h2>{p.title}</h2>
                    <ul>{p.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
                  </div>
                ))}
              </div>
            )}
            {active.cards.map((c) => (
              <LogCard
                key={c.key}
                card={c}
                options={optionsFor(c.exercise)}
                points={hist[c.exercise] ?? []}
                historyStatus={histStatus[c.exercise]}
                result={results?.find((r) => r.input.exercise === c.exercise)}
                open={isOpen(c)}
                onOpen={() => setPicked(c.key)}
                onPatch={(p) => {
                  patch(c.key, p);
                  // Finished or skipped: hand over to the next lift.
                  if (p.skipped || (p.setReps && !p.setReps.includes(null))) setPicked(null);
                }}
                onSwap={(name) => swapExercise(c, name)}
                onRemove={() => setCards((cs) => cs.filter((x) => x.key !== c.key))}
              />
            ))}
          </section>

          {at < sections.length - 1 && (
            <button type="button" className="log-next" onClick={() => goTo(at + 1)}>Next: {sections[at + 1].name}</button>
          )}
          {active.key !== PREP && <button type="button" className="log-add" onClick={addCard}>Add exercise</button>}
        </div>
      )}

      {results && (
        <section className="card log-results">
          <h2>Logged {date}</h2>
          {results.map((r, i) => (
            <div key={i} className={`log-result${r.written ? "" : " warn"}`}>
              {r.written ? r.display : `${r.input.exercise} — needs confirmation${r.candidates?.length ? ` (did you mean ${r.candidates[0]}?)` : ""}`}
              {r.is_pr && <span className="log-pr">⬆ PR</span>}
              {/* The cards are gone by the time this shows, so the note has to be
                  echoed here or what you just typed leaves the screen with them. */}
              {r.input.notes && <span className="log-result-note">{r.input.notes}</span>}
            </div>
          ))}
          {logged && (
            <div className="log-done">
              <span>Saved. The form is cleared so this session can&rsquo;t be logged twice.</span>
              {/* A full load, not a client-side one: that would keep this page cached,
                  and Back would show history without the session just logged. */}
              <Link
                className="log-done-link" href="/"
                onNavigate={(e) => {
                  e.preventDefault();
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign("/");
                }}
              >
                Home &rarr;
              </Link>
            </div>
          )}
        </section>
      )}

      {!logged && at === sections.length - 1 && (
      <div className="log-footer">
        {showSession && (
          <>
            <div className="log-footer-row">
              <Segmented
                value={region}
                options={[{ v: "U", l: "Upper" }, { v: "L", l: "Lower" }]}
                onChange={(v) => selectRegion(v as "U" | "L")}
              />
              <Segmented
                value={type}
                options={[{ v: "Strength", l: "Str" }, { v: "Hypertrophy", l: "Hyp" }, { v: "Volume", l: "Vol" }]}
                onChange={setType}
              />
            </div>
          </>
        )}
        <div className="log-footer-row">
          <label className={`log-field rpe${rpe === "" ? " required" : ""}`}>
            <span>RPE</span>
            <input
              inputMode="numeric" value={rpe} placeholder="1-10"
              onChange={(e) => setRpe(e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
            />
          </label>
          <button type="button" className="log-details" onClick={() => setShowSession((v) => !v)}>
            {showSession ? "hide" : `${region === "U" ? "Upper" : "Lower"}${type ? ` · ${type}` : ""} ▾`}
          </button>
        </div>
        {error && <div className="log-error">{error}</div>}
        {askUnmarked && unmarked.length > 0 && (
          <div className="log-unmarked" role="alert">
            <span>No sets marked on {unmarked.map((c) => c.exercise).join(", ")}.</span>
            <button type="button" className="log-skip" disabled={busy} onClick={skipUnmarked}>
              {unmarked.length === 1 ? "Skip it" : "Skip them"} &amp; log
            </button>
          </div>
        )}
        {askOverwrite && (
          <div className="log-unmarked" role="alert">
            <span>This session is already logged. Overwrite it?</span>
            <button type="button" className="log-skip" disabled={busy} onClick={() => { setAskOverwrite(false); void submit(cards); }}>
              Overwrite
            </button>
          </div>
        )}
        <button
          type="button" className="log-submit" disabled={busy}
          onClick={() => {
            if (unmarked.length) { setAskUnmarked(true); return; }
            if (alreadyLogged) { setAskOverwrite(true); return; }
            void submit(cards);
          }}
        >
          {busy ? "Logging…" : "Log session"}
        </button>
      </div>
      )}

      {needsPasscode && (
        <div className="log-overlay">
          <div className="card">
            <h2>Passcode</h2>
            <input
              className="log-passcode" autoFocus inputMode="numeric" type="password"
              value={passcode} placeholder="······"
              onChange={(e) => setPasscode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
              onKeyDown={(e) => { if (e.key === "Enter") unlock(); }}
            />
            {error && <div className="log-error">{error}</div>}
            <button type="button" className="log-submit" onClick={unlock}>Unlock &amp; log</button>
          </div>
        </div>
      )}
    </>
  );
}

function Segmented({ value, options, onChange }: {
  value: string;
  options: Array<{ v: string; l: string }>;
  onChange: (v: string) => void;
}) {
  return (
    <div className="log-seg">
      {options.map((o) => (
        <button
          key={o.v} type="button"
          className={value === o.v ? "active" : ""}
          onClick={() => onChange(o.v)}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

type Section = { key: string; name: string; block: string | null; cards: Card[] };
const PREP = "prep";
const EXTRA = "extra";

const UNIT: Record<MetricType, string> = { reps: "", seconds: "s", meters: "m" };

// One set at a time, one touch each: the target is the big button because it's the
// likeliest answer, with the usual shortfalls beside it. Tapping a logged set
// brings the same buttons back for that set.
function SetLogger({ card: c, onPatch }: { card: Card; onPatch: (p: Partial<Card>) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const next = c.setReps.indexOf(null);
  const at = picked ?? next;
  const unit = UNIT[c.metric_type];

  const put = (v: number | null) => {
    onPatch({ setReps: c.setReps.map((r, i) => (i === at ? v : r)) });
    setPicked(null);
    setTyped(null);
  };

  return (
    <div className="set-log">
      <div className="set-done">
        {c.setReps.map((r, i) => (
          <button
            key={i} type="button" aria-pressed={i === at}
            className={`${r == null ? "" : r < c.aim ? "short" : "hit"}${i === at ? " at" : ""}`}
            aria-label={`Set ${i + 1}: ${r == null ? "not logged" : `${r}${unit}`}`}
            onClick={() => { setPicked(picked === i ? null : i); setTyped(null); }}
          >
            {r}
          </button>
        ))}
      </div>
      {at >= 0 && (typed == null ? (
        <div className="set-pick">
          <button type="button" className="main" aria-label={`Set ${at + 1}: got ${c.aim}${unit}`} onClick={() => put(c.aim)}>Got {c.aim}{unit}</button>
          {shortfalls(c.aim, c.metric_type).map((n) => (
            <button key={n} type="button" aria-label={`Set ${at + 1}: ${n}${unit}`} onClick={() => put(n)}>{n}</button>
          ))}
          <button type="button" aria-label="Another number" onClick={() => setTyped("")}>…</button>
          {picked != null && c.setReps[picked] != null && (
            <button type="button" className="clear" onClick={() => put(null)}>Clear</button>
          )}
        </div>
      ) : (
        <form
          className="set-pick"
          onSubmit={(e) => { e.preventDefault(); if (Number(typed)) put(Number(typed)); else setTyped(null); }}
        >
          <input
            autoFocus inputMode="numeric" value={typed} aria-label={`Set ${at + 1} result`}
            onChange={(e) => setTyped(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          />
          <button type="submit" className="main">Save set {at + 1}</button>
        </form>
      ))}
    </div>
  );
}

function LogCard({ card: c, open, onOpen, options, points, historyStatus, result, onPatch, onSwap, onRemove }: {
  card: Card;
  open: boolean;
  onOpen: () => void;
  options: RegistryRow[];
  points: HistoryPoint[];
  historyStatus?: "loading" | "failed" | "ok";
  result?: EntryResult;
  onPatch: (p: Partial<Card>) => void;
  onSwap: (name: string) => void;
  onRemove: () => void;
}) {
  const [showNote, setShowNote] = useState(false);
  const [showLoad, setShowLoad] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const noLoad = c.load_type !== "bodyweight" && c.load_value === "";
  const p = c.presc;
  const timed = c.metric_type !== "reps";
  const reps = p?.reps && timed && /\d$/.test(p.reps) ? `${p.reps}${UNIT[c.metric_type]}` : p?.reps;
  const last = points[0];
  const load = noLoad ? "Add kg" : formatLoad(c.load_type, signedLoad(c), "kg");
  const target = p?.sets != null && reps ? `${p.sets} × ${reps}` : reps ?? (p?.sets != null ? `${p.sets} sets` : null);

  if (!open) {
    const done = doneSets(c);
    return (
      <div className="log-card row">
        <button type="button" className="log-row" onClick={onOpen}>
          <span className="log-row-name">{c.exercise || "Pick a lift"}</span>
          <span className="log-row-done">
            {c.skipped ? "Skipped" : done.length ? done.join(" ") : `0 of ${c.setReps.length}`}
          </span>
          <span className="log-row-aim">
            {target && <b>{target}</b>}{p?.tempo && <b>{p.tempo}</b>}<b>{load}</b>
          </span>
        </button>
        {result && !result.written && <div className="log-error">Not matched. Tap to fix.</div>}
      </div>
    );
  }

  return (
    <div className={`log-card${c.skipped ? " skipped" : ""}`}>
      {/* The native picker sits invisibly over the name, so the name can read as
          text and still open the phone's own list. */}
      <div className="log-name">
        <span aria-hidden>{c.exercise || "Pick a lift"}</span>
        <i aria-hidden>Swap</i>
        <select aria-label="Exercise" value={c.exercise} onChange={(e) => onSwap(e.target.value)}>
          {!c.exercise && <option value="">— pick a lift —</option>}
          {options.map((r) => <option key={r.id} value={r.canonical_name}>{r.canonical_name}</option>)}
        </select>
      </div>

      {!c.skipped && (
        <>
          <div className="log-aim">
            {(p?.sets != null || reps) && (
              <div>
                <strong>{p?.sets != null && reps ? target : reps ?? p?.sets}</strong>
                <span>{[p?.sets != null && "sets", reps && (c.metric_type === "reps" ? "reps" : c.metric_type === "seconds" ? "time" : "distance")].filter(Boolean).join(" × ")}</span>
              </div>
            )}
            {p?.tempo && <div><strong>{p.tempo}</strong><span>tempo</span></div>}
            <button type="button" className={noLoad ? "missing" : ""} aria-expanded={showLoad} onClick={() => setShowLoad((v) => !v)}>
              <strong>{load}</strong>
              <span>{c.load_type === "assisted" ? "assist" : "load"}</span>
            </button>
          </div>
          {p?.cue && <p className="log-cue">{p.cue}</p>}

          {showLoad && (
            <div className="log-fields">
              <Segmented
                value={loadButton(c.load_type)}
                options={LOAD_TYPES.map((t) => ({ v: t.v, l: t.l }))}
                // Tapping "kg" on a lift the generator prescribed as external leaves
                // it external — same button, no need to rewrite what it asked for.
                onChange={(v) => onPatch({
                  load_type: v === "added" && c.load_type === "external" ? "external" : (v as LoadType),
                })}
              />
              {c.load_type !== "bodyweight" && (
                <label className="log-field">
                  <span>{c.load_type === "assisted" ? "Assist kg" : "Load kg"}</span>
                  <input inputMode="decimal" value={c.load_value}
                    onChange={(e) => onPatch({ load_value: e.target.value.replace(/[^\d.]/g, "") })} />
                </label>
              )}
            </div>
          )}

          <SetLogger key={c.exercise} card={c} onPatch={onPatch} />

          {(showNote || c.note) && (
            <input
              className="log-note" value={c.note} placeholder="note" autoFocus={showNote && !c.note}
              onChange={(e) => onPatch({ note: e.target.value })}
            />
          )}

          {last ? (
            <button type="button" className="log-last" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
              <span>
                Last time{" "}
                <SetResult
                  setReps={last.set_reps} targetSets={last.target_sets} targetReps={last.target_reps}
                  sets={last.sets} metric={last.metric_value} metricType={last.metric_type} showTarget={false}
                />{" "}
                at {formatLoad(last.load_type as LoadType, last.load_value, "kg")}
              </span>
              <span>{showHistory ? "Hide" : "History"}</span>
            </button>
          ) : (
            <p className="log-last">
              {historyStatus === "loading" ? "Loading history…"
                : historyStatus === "failed" ? "Couldn’t load history" : "No history yet"}
            </p>
          )}
          {showHistory && last && (
            <div className="log-hist">
              <div className="log-hist-rows">
                {points.map((h, i) => (
                  <div key={i} className="log-hist-row">
                    <span>{fmtDate(h.date)}</span>
                    <span>{formatLoad(h.load_type as LoadType, h.load_value, "kg")}</span>
                    <SetResult
                      setReps={h.set_reps} targetSets={h.target_sets} targetReps={h.target_reps}
                      sets={h.sets} metric={h.metric_value} metricType={h.metric_type} showTarget={false}
                    />
                  </div>
                ))}
              </div>
              {points.some((h) => !h.set_reps?.length) && (
                <div className="log-hist-note">* sets not recorded one by one</div>
              )}
              {/* Only for the lift the plan prescribed: a swapped-in lift shows numbers, not old notes. */}
              {c.planned?.exercise === c.exercise && last.notes && <div className="log-hist-note">{last.notes}</div>}
            </div>
          )}
        </>
      )}

      <div className="log-links">
        {c.skipped ? (
          <button type="button" onClick={() => onPatch({ skipped: false })}>Skipped. Undo</button>
        ) : (
          <>
            <button type="button" onClick={() => onPatch({ setReps: [...c.setReps, null] })}>Add set</button>
            {!showNote && !c.note && <button type="button" onClick={() => setShowNote(true)}>Note</button>}
            {c.presc
              ? <button type="button" className="end" onClick={() => onPatch({ skipped: true })}>Skip</button>
              : <button type="button" className="end" onClick={onRemove}>Remove</button>}
          </>
        )}
      </div>

      {result && !result.written && (
        <div className="log-error">
          unmatched{result.candidates?.length ? ` — did you mean ${result.candidates[0]}?` : ""}
        </div>
      )}
    </div>
  );
}
