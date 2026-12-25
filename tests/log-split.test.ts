import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePlanBody } from "../src/lib/plan-body";
import { splitPlanForLog, type LogRegistryRow } from "../src/lib/log-split";

const registry: LogRegistryRow[] = [
  { id: 1, canonical_name: "Soleus raises", aliases: ["soleus raise"], accessory: false },
  { id: 2, canonical_name: "Pogo Jumps", aliases: ["pogo"], accessory: true },
  { id: 3, canonical_name: "High pull-ups", aliases: ["high pull"], accessory: false },
  { id: 4, canonical_name: "Goblet squat", aliases: [], accessory: false },
];

test("tracked A2 lifts stay cards; accessory and unmatched plyo go to the preface", () => {
  const raw = parsePlanBody(`W: Bird dog
A1: Pogo Jumps 3x10
A2: Soleus raises 3x12
B1: Goblet squat 22.5kg 3x8-10`);
  const { cards, plyo } = splitPlanForLog(raw, registry);
  assert.deepEqual(cards.map((c) => c.exercise), ["Soleus raises", "Goblet squat"]);
  assert.equal(plyo.length, 1);
  assert.match(plyo[0], /Pogo Jumps/);
  assert.ok(!plyo.some((line) => /Soleus/.test(line)));
});

test("an unmatched A-block drill is preface only, never a blank card", () => {
  const raw = parsePlanBody("A1: Cossack squat rocks 3x8\nB1: Goblet squat 3x8");
  const { cards, plyo } = splitPlanForLog(raw, registry);
  assert.deepEqual(cards.map((c) => c.exercise), ["Goblet squat"]);
  assert.match(plyo[0], /Cossack squat rocks/);
});

test("Upper A1 skill work that matches a tracked lift is a card, not preface", () => {
  const raw = parsePlanBody("A1: High pull-ups 3×1-2-3-4-5");
  const { cards, plyo } = splitPlanForLog(raw, registry);
  assert.equal(cards[0].exercise, "High pull-ups");
  assert.equal(cards[0].reps, "1-2-3-4-5");
  assert.deepEqual(plyo, []);
});
