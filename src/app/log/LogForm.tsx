"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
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

function prescriptionLine(p: Card["presc"]): string | null {
  if (!p) return null;
  const bits: string[] = [];
  if (p.sets != null && p.reps) bits.push(`${p.sets} × ${p.reps}`);
  else if (p.sets != null) bits.push(`${p.sets} sets`);
  else if (p.reps) bits.push(p.reps);
  if (p.tempo) bits.push(`@ ${p.tempo}`);
  return bits.length ? bits.join(" ") : null;
}

function signedLoad(c: Card): number | null {
  if (c.load_type === "bodyweight" || c.load_value === "") return null;
  const n = Math.abs(Number(c.load_value));
  return c.load_type === "assisted" ? -n : n;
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

export function LogForm({ date, region: initialRegion, planRegions = [], plan, items, registry, history }: {
  date: string;
  region: "U" | "L";
  // Regions that have a plan on this date. Picking one reloads that plan's items.
  planRegions?: Array<"U" | "L">;
  plan: PlanRow | null;
  items: PlanItem[];
  registry: RegistryRow[];
  history: Record<string, HistoryPoint[]>;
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
  const [busy, setBusy] = useState(false);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  // The footer is sticky, so it must stay thumb-sized: RPE and the submit button
  // are always up; the rest of the session fields expand on demand.
  const [showSession, setShowSession] = useState(false);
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
      setCards(d.cards.map(upgradeDraft));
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
      .filter((r) => !r.accessory)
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

  function addCard() {
    const first = visibleExercises[0];
    const card = blankCard(first?.canonical_name ?? "", first);
    setCards((cs) => [...cs, card]);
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
          load_type: c.load_type,
          load_value: signedLoad(c),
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

  const blocks = useMemo(() => {
    const out: Array<{ block: string | null; cards: Card[] }> = [];
    for (const c of cards) {
      const last = out[out.length - 1];
      if (last && last.block === c.block) last.cards.push(c);
      else out.push({ block: c.block, cards: [c] });
    }
    return out;
  }, [cards]);

  return (
    <>
      {!plan && (
        <p className="empty center rise" style={{ marginBottom: 18 }}>
          No plan logged for {date}. Add exercises below.
        </p>
      )}
      {/* Only when nothing could be parsed out of the body — otherwise the cards
          are the prescription and repeating it as text is noise. */}
      {plan && !items.length && (
        <section className="card rise" style={{ marginBottom: 18 }}>
          <div className="card-title">Prescribed</div>
          <pre className="log-plan-body">{plan.body}</pre>
        </section>
      )}

      {!logged && blocks.map((b, bi) => (
        <section key={`${b.block ?? "x"}-${bi}`}>
          {b.block && <div className="log-block-title">Block {b.block}</div>}
          {b.cards.map((c) => (
            <LogCard
              key={c.key}
              card={c}
              options={optionsFor(c.exercise)}
              points={hist[c.exercise] ?? []}
              historyStatus={histStatus[c.exercise]}
              result={results?.find((r) => r.input.exercise === c.exercise)}
              onPatch={(p) => patch(c.key, p)}
              onSwap={(name) => swapExercise(c, name)}
              onRemove={() => setCards((cs) => cs.filter((x) => x.key !== c.key))}
            />
          ))}
        </section>
      ))}

      {!logged && (
        <button
          type="button"
          className="log-add"
          onClick={addCard}
        >
          ＋ add exercise
        </button>
      )}

      {results && (
        <section className="card rise log-results">
          <div className="card-title">Logged {date}</div>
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
                Dashboard &rarr;
              </Link>
            </div>
          )}
        </section>
      )}

      {!logged && (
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
        <button
          type="button" className="log-submit" disabled={busy}
          onClick={() => (unmarked.length ? setAskUnmarked(true) : void submit(cards))}
        >
          {busy ? "Logging…" : "Log session"}
        </button>
      </div>
      )}

      {needsPasscode && (
        <div className="log-overlay">
          <div className="card">
            <div className="card-title">Passcode</div>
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
            {r ?? "·"}
          </button>
        ))}
        {picked != null && c.setReps[picked] != null && (
          <button type="button" className="clear" onClick={() => put(null)}>clear</button>
        )}
      </div>
      {at >= 0 && (typed == null ? (
        <div className="set-pick">
          <button type="button" className="main" onClick={() => put(c.aim)}>Set {at + 1}: got {c.aim}{unit}</button>
          {shortfalls(c.aim, c.metric_type).map((n) => (
            <button key={n} type="button" aria-label={`Set ${at + 1}: ${n}${unit}`} onClick={() => put(n)}>{n}</button>
          ))}
          <button type="button" aria-label="Another number" onClick={() => setTyped("")}>…</button>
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

const HISTORY_ROWS = 3;

function LogCard({ card: c, options, points, historyStatus, result, onPatch, onSwap, onRemove }: {
  card: Card;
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
  const [allHistory, setAllHistory] = useState(false);
  const presc = prescriptionLine(c.presc);
  const noLoad = c.load_type !== "bodyweight" && c.load_value === "";
  const shown = allHistory ? points : points.slice(0, HISTORY_ROWS);

  return (
    <div className={`log-card${c.skipped ? " skipped" : ""}`}>
      <div className="log-card-head">
        {c.label && <span className="log-slot">{c.label}</span>}
        {/* The native picker sits invisibly over the name, so the name can read as
            text and still open the phone's own list. */}
        <span className="log-name">
          <span aria-hidden>{c.exercise || "Pick a lift"}<i>▾</i></span>
          <select aria-label="Exercise" value={c.exercise} onChange={(e) => onSwap(e.target.value)}>
            {!c.exercise && <option value="">— pick a lift —</option>}
            {options.map((r) => <option key={r.id} value={r.canonical_name}>{r.canonical_name}</option>)}
          </select>
        </span>
        {!c.skipped && (
          <button
            type="button" className={`log-load${noLoad ? " missing" : ""}`} aria-expanded={showLoad}
            onClick={() => setShowLoad((v) => !v)}
          >
            {noLoad ? (c.load_type === "assisted" ? "add assist" : "add kg") : formatLoad(c.load_type, signedLoad(c), "kg")}
          </button>
        )}
      </div>

      {(presc || c.presc?.cue) && (
        <div className="log-target">
          {presc && <span>Target {presc}</span>}
          {c.presc?.cue && <span className="cue">{c.presc.cue}</span>}
        </div>
      )}

      {!c.skipped && (
        <>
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

          <div className="log-hist">
            {points.length ? (
              <>
                <div className="log-hist-rows">
                  {shown.map((p, i) => (
                    <div key={i} className="log-hist-row">
                      <span>{fmtDate(p.date)}</span>
                      <span>{formatLoad(p.load_type as LoadType, p.load_value, "kg")}</span>
                      <SetResult
                        setReps={p.set_reps} targetSets={p.target_sets} targetReps={p.target_reps}
                        sets={p.sets} metric={p.metric_value} metricType={p.metric_type} showTarget={false}
                      />
                    </div>
                  ))}
                </div>
                {shown.some((p) => !p.set_reps?.length) && (
                  <div className="log-hist-note">* sets not recorded one by one</div>
                )}
                {/* Only for the lift the plan prescribed: a swapped-in lift shows numbers, not old notes. */}
                {c.planned?.exercise === c.exercise && points[0]?.notes && <div className="log-hist-note">{points[0].notes}</div>}
              </>
            ) : (
              <div className="log-hist-empty">
                {historyStatus === "loading" ? "loading history…"
                  : historyStatus === "failed" ? "couldn’t load history" : "no history yet"}
              </div>
            )}
          </div>
        </>
      )}

      <div className="log-links">
        {c.skipped ? (
          <button type="button" onClick={() => onPatch({ skipped: false })}>Skipped. Undo</button>
        ) : (
          <>
            <button type="button" onClick={() => onPatch({ setReps: [...c.setReps, null] })}>Add set</button>
            {!showNote && !c.note && <button type="button" onClick={() => setShowNote(true)}>Note</button>}
            {points.length > HISTORY_ROWS && (
              <button type="button" onClick={() => setAllHistory((v) => !v)}>{allHistory ? "Less history" : "More history"}</button>
            )}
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
