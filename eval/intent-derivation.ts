import { readFileSync } from "node:fs";

// Tests whether intent can be derived from category instead of asked separately.
// Usage: npx tsx eval/intent-derivation.ts <results-name>
// Reads eval/labels.json and eval/results/classify-<results-name>.json.
//
// The category -> intent rule is "most common intent for that category among
// the OTHER screenshots" (leave-one-out), so the rule is never scored on the
// screenshot it was learned from.

const name = process.argv[2];
if (!name) {
  console.error("Usage: npx tsx eval/intent-derivation.ts <results-name>");
  process.exit(1);
}

type Label = { category: string; intent: string; ambiguous: boolean };
const labels: Record<string, Label> = JSON.parse(
  readFileSync("eval/labels.json", "utf8")
);
const result = JSON.parse(
  readFileSync(`eval/results/classify-${name}.json`, "utf8")
) as {
  screenshots: {
    id: string;
    true: Label;
    predictions: { category: string; intent: string }[];
  }[];
};

const ids = Object.keys(labels);
const pct = (n: number, d: number) =>
  d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`;

function majorityIntent(category: string, excludeId: string): string | null {
  const counts: Record<string, number> = {};
  for (const id of ids) {
    if (id === excludeId || labels[id].category !== category) continue;
    counts[labels[id].intent] = (counts[labels[id].intent] ?? 0) + 1;
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}

// How consistent is intent within each true category?
console.log("Intent distribution per true category:");
const cats = [...new Set(ids.map((id) => labels[id].category))].sort();
for (const c of cats) {
  const counts: Record<string, number> = {};
  for (const id of ids) {
    if (labels[id].category === c) {
      counts[labels[id].intent] = (counts[labels[id].intent] ?? 0) + 1;
    }
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const dist = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([i, n]) => `${i} ${n}`)
    .join(", ");
  console.log(`  ${c.padEnd(10)} n=${String(total).padEnd(4)} ${dist}`);
}

// Ceiling: derive intent from the TRUE category.
let ceilOk = 0;
for (const id of ids) {
  if (majorityIntent(labels[id].category, id) === labels[id].intent) ceilOk++;
}
console.log(
  `\nCeiling (rule applied to true category): intent accuracy ${pct(ceilOk, ids.length)}`
);

// Real: derive intent from the model's PREDICTED category, compare to asking the model.
let runs = 0, modelIntentOk = 0, derivedIntentOk = 0;
let modelJointOk = 0, derivedJointOk = 0;
for (const s of result.screenshots) {
  for (const p of s.predictions) {
    runs++;
    const catOk = p.category === s.true.category;
    const modelOk = p.intent === s.true.intent;
    const derived = majorityIntent(p.category, s.id);
    const derivedOk = derived === s.true.intent;
    if (modelOk) modelIntentOk++;
    if (derivedOk) derivedIntentOk++;
    if (catOk && modelOk) modelJointOk++;
    if (catOk && derivedOk) derivedJointOk++;
  }
}
console.log(`\nOn run "${name}" (${runs} runs):`);
console.log(
  `  Intent from model:   ${pct(modelIntentOk, runs)}   joint ${pct(modelJointOk, runs)}`
);
console.log(
  `  Intent from rule:    ${pct(derivedIntentOk, runs)}   joint ${pct(derivedJointOk, runs)}`
);
console.log(
  "\nIf the rule beats the model for some categories but not others, derive only for those (e.g. event, travel) and keep asking the model for the rest."
);