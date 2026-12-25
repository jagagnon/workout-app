import { test } from "node:test";
import assert from "node:assert/strict";
import { movementOf, type Movement } from "../src/lib/movement";

const UPPER: Partial<Record<Movement, string[]>> = {
  skills: ["Muscle-up", "Baby ring muscle-up", "Muscle-up negative", "Ring muscle-up row", "Front lever tuck row",
    "Front lever tuck hold", "Ring support hold (turned out)", "False-grip dead hang", "Wall handstand hold",
    "Planche lean", "Top-of-pull iso hold", "Transition isometric hold"],
  pull: ["Pull-ups", "Chin-ups", "High pull-ups", "Chest-to-bar pull-up", "Bottom quarter pull-ups", "Top quarter pull drills",
    "Inverted rows", "False-grip ring row", "Seated machine row", "Straight-arm pulldown", "Weighted pullover",
    "Single-arm scap pull (feet-assisted)", "Resistance band row", "Wrist curls / extensions"],
  push: ["Dips", "Bar dips", "Ring dip", "Paused dips", "Push-ups", "Parallette push-ups", "Scapular push-up",
    "Pike push-up", "Kneeling KB press", "Kettlebell Z press", "Single-arm landmine press"],
};

test("upper lifts split into skills, pull and push", () => {
  for (const [group, names] of Object.entries(UPPER)) {
    for (const n of names) for (const region of ["U", null]) assert.equal(movementOf(n, region), group, `${n} (${region})`);
  }
});

test("the region tag wins over words that look like another group", () => {
  assert.equal(movementOf("Contralateral single-leg glute bridge + band pull-down", "L"), "legs");
  assert.equal(movementOf("Landmine rotational press", "core"), "core");
  assert.equal(movementOf("Copenhagen plank dips", "core"), "core");
  assert.equal(movementOf("L-sit hold", "core"), "skills");
  assert.equal(movementOf("Long lever rocking planks", "core"), "core");
});

test("untagged legs and core are still found by name", () => {
  for (const n of ["Nordic curls", "Reverse nordic curl", "Bulgarian split squat", "Single leg RDL", "Soleus raises", "Pogo Jumps", "Depth Drops"]) {
    assert.equal(movementOf(n, null), "legs", n);
  }
  for (const n of ["Farmer's carry (single-arm)", "Hanging leg raise", "Copenhagen side planks", "Dead bugs", "Kettlebell pull through"]) {
    assert.equal(movementOf(n, null), "core", n);
  }
  assert.equal(movementOf("Something new", "U"), "other");
});

test("a drill tagged for upper days still finds its group", () => {
  assert.equal(movementOf("Bird dog", "U"), "core");
  assert.equal(movementOf("Couch stretch", "U"), "legs");
  assert.equal(movementOf("Dead hang", "U"), "pull");
  assert.equal(movementOf("Wall slides", "U"), "push");
});
