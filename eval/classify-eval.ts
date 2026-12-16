import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import {
  VALID_CATEGORIES,
  VALID_INTENTS,
  classifyImage,
  fetchImage,
  type ClassifyOptions,
} from "@/lib/analyze";

const USAGE = `Usage: npx tsx --env-file=.env eval/classify-eval.ts --name=<run-name> [options]

  --name=<name>        required, results go to eval/results/classify-<name>.json
  --resume             keep saved predictions and only make the missing calls
                       (settings must match the saved run)
  --force              overwrite an existing results file with a fresh run
  --rescore            no API calls: re-score the saved predictions in that file
                       against the current eval/labels.json
  --rpm=8              max Gemini requests per minute (set below your free-tier limit)
  --runs=3             classifications per screenshot (measures consistency)
  --model=<model>      override the Gemini model
  --temp=<number>      override temperature (e.g. --temp=0)
  --prompt-file=<path> use a prompt from a file instead of the default
  --summary            add contentSummary to the schema (listed first)
  --enums              constrain category/intent to valid values in the schema
  --concurrency=1      screenshots processed in parallel (requests are still
                       spaced out by --rpm)`;

function arg(name: string): string | undefined {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=").slice(1).join("=") : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

const name = arg("name");
if (!name) {
  console.error(USAGE);
  process.exit(1);
}

const rescore = flag("rescore");
const resume = flag("resume");
const force = flag("force");
const resultsPath = `eval/results/classify-${name}.json`;

const concurrency = Number(arg("concurrency") ?? 1);
const rpm = Number(arg("rpm") ?? 8);
let runs = Number(arg("runs") ?? 3);
let opts: ClassifyOptions = {
  model: arg("model"),
  prompt: arg("prompt-file")
    ? readFileSync(arg("prompt-file")!, "utf8")
    : undefined,
  temperature: arg("temp") !== undefined ? Number(arg("temp")) : undefined,
  withSummary: flag("summary"),
  strictEnums: flag("enums"),
};

type Label = {
  category: string | null;
  intent: string | null;
  ambiguous: boolean;
};
type Pred = { category: string; intent: string };
type Saved = {
  createdAt: string;
  config: { runs: number } & ClassifyOptions;
  screenshots: {
    id: string;
    title: string | null;
    predictions: Pred[];
    errors: string[];
  }[];
};

const CATS: string[] = [...VALID_CATEGORIES];
const INTENTS: string[] = [...VALID_INTENTS];
const INVALID = "INVALID";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---- rate limiting ----
// Every Gemini call waits for its slot, so requests are spaced 60/rpm seconds
// apart no matter how many workers are running.
const minGap = 60000 / rpm;
let nextSlot = 0;
async function throttle() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + minGap;
  if (at > now) await sleep(at - now);
}

class DailyQuotaError extends Error { }
let abort = false;

function isQuotaError(e: unknown): boolean {
  const status =
    typeof e === "object" && e !== null && "status" in e
      ? (e as { status?: unknown }).status
      : undefined;
  return status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(errText(e));
}
const isDailyQuota = (e: unknown) => /per ?day/i.test(errText(e));

// Calls the API through the throttle. Per-minute quota errors pause for about
// a minute and retry; daily quota errors stop the whole run so it can resume later.
async function callApi<T>(fn: () => Promise<T>): Promise<T> {
  let quotaWaits = 0;
  let otherTries = 0;
  while (true) {
    if (abort) throw new DailyQuotaError("stopped");
    await throttle();
    try {
      return await fn();
    } catch (error) {
      if (isQuotaError(error)) {
        if (isDailyQuota(error)) {
          abort = true;
          throw new DailyQuotaError(errText(error));
        }
        if (++quotaWaits > 6) throw error;
        console.log(`  rate limited, pausing 65s (attempt ${quotaWaits}/6)...`);
        nextSlot = Math.max(nextSlot, Date.now() + 65000);
        continue;
      }
      if (++otherTries >= 3) throw error;
      await sleep(2000 * otherTries);
    }
  }
}

// Image downloads come from your own storage, not Gemini, so no throttle.
async function fetchWithRetry(url: string, tries = 3) {
  let lastError: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fetchImage(url);
    } catch (error) {
      lastError = error;
      await sleep(1000 * 2 ** i);
    }
  }
  throw lastError;
}

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const item = items[next++];
        await fn(item);
      }
    })
  );
}

const pct = (num: number, den: number) =>
  den === 0 ? "n/a" : `${((100 * num) / den).toFixed(1)}%`;

async function main() {
  const labels: Record<string, Label> = JSON.parse(
    readFileSync("eval/labels.json", "utf8")
  );
  let ids = Object.keys(labels);

  const unlabeled = ids.filter(
    (id) => !labels[id].category || !labels[id].intent
  );
  if (unlabeled.length > 0) {
    console.error(
      `${unlabeled.length} screenshot(s) in labels.json have a null category or intent. Fill these in first:\n` +
        unlabeled.join("\n")
    );
    process.exit(1);
  }

  const badLabels = ids.filter(
    (id) =>
      !CATS.includes(labels[id].category!) ||
      !INTENTS.includes(labels[id].intent!)
  );
  if (badLabels.length > 0) {
    console.error(
      `${badLabels.length} label(s) have a category or intent that is not in the valid lists:\n` +
        badLabels.map((id) => `${id}  ${JSON.stringify(labels[id])}`).join("\n")
    );
    process.exit(1);
  }

  // preds[id] holds one entry per successful run; errors holds API failures.
  const preds: Record<string, Pred[]> = {};
  const errors: Record<string, string[]> = {};
  const titles: Record<string, string | null> = {};
  let createdAt = new Date().toISOString();

  // ---- scoring, reporting, saving (also used for checkpoints) ----
  const scoreAndSave = (quiet: boolean) => {
    const log = quiet ? () => { } : console.log;

    const normCat = (c: string) => (CATS.includes(c) ? c : INVALID);
    const normIntent = (i: string) => (INTENTS.includes(i) ? i : INVALID);

    function score(filter: (id: string) => boolean) {
      let n = 0, cat = 0, intent = 0, joint = 0, invalid = 0;
      for (const id of ids.filter(filter)) {
        const t = labels[id];
        for (const p of preds[id]) {
          n++;
          const okCat = p.category === t.category;
          const okIntent = p.intent === t.intent;
          if (okCat) cat++;
          if (okIntent) intent++;
          if (okCat && okIntent) joint++;
          if (normCat(p.category) === INVALID || normIntent(p.intent) === INVALID) invalid++;
        }
      }
      return { runs: n, cat, intent, joint, invalid };
    }

    const all = score(() => true);
    const clear = score((id) => !labels[id].ambiguous);
    const amb = score((id) => labels[id].ambiguous);

    const cols = [...CATS, INVALID];
    const matrix: Record<string, Record<string, number>> = {};
    for (const t of CATS) {
      matrix[t] = Object.fromEntries(cols.map((c) => [c, 0]));
    }
    for (const id of ids) {
      const t = labels[id].category!;
      for (const p of preds[id]) matrix[t][normCat(p.category)]++;
    }

    const perClass = CATS.map((c) => {
      const tp = matrix[c][c];
      const support = cols.reduce((s, col) => s + matrix[c][col], 0);
      const predicted = CATS.reduce((s, t) => s + matrix[t][c], 0);
      return {
        category: c,
        support,
        precision: predicted ? tp / predicted : null,
        recall: support ? tp / support : null,
      };
    });

    const multi = ids.filter((id) => preds[id].length >= 2);
    const flipped = multi.filter(
      (id) => new Set(preds[id].map((p) => `${p.category}|${p.intent}`)).size > 1
    );

    const wrong = ids
      .map((id) => {
        const t = labels[id];
        const bad = preds[id].filter(
          (p) => p.category !== t.category || p.intent !== t.intent
        );
        return { id, bad, t };
      })
      .filter((w) => w.bad.length > 0)
      .sort((a, b) => b.bad.length - a.bad.length);

    const apiErrors = ids.reduce((s, id) => s + errors[id].length, 0);

    log(`\n=== ${name}${rescore ? " (rescored)" : ""} ===`);
    const line = (label: string, s: ReturnType<typeof score>) =>
      log(
        `${label.padEnd(22)} category ${pct(s.cat, s.runs).padEnd(7)} intent ${pct(s.intent, s.runs).padEnd(7)} joint ${pct(s.joint, s.runs).padEnd(7)} (${s.runs} runs, ${s.invalid} off-list)`
      );
    line("All", all);
    line("Non-ambiguous", clear);
    line("Ambiguous only", amb);
    log(
      `Flip rate: ${pct(flipped.length, multi.length)} (${flipped.length}/${multi.length} screenshots changed answer between runs)`
    );
    const expected = ids.length * runs;
    if (all.runs < expected) {
      log(`Completed runs: ${all.runs}/${expected}`);
    }
    if (apiErrors > 0) log(`API errors (excluded from scores): ${apiErrors}`);

    log("\nConfusion matrix (rows = true category, columns = predicted):");
    log("".padEnd(10) + cols.map((c) => c.slice(0, 8).padEnd(9)).join(""));
    for (const t of CATS) {
      log(t.padEnd(10) + cols.map((c) => String(matrix[t][c]).padEnd(9)).join(""));
    }

    log("\nPer-class (category):");
    for (const c of perClass) {
      log(
        `${c.category.padEnd(10)} n=${String(c.support).padEnd(4)} precision ${
          c.precision === null ? "n/a" : (100 * c.precision).toFixed(0) + "%"
        }  recall ${c.recall === null ? "n/a" : (100 * c.recall).toFixed(0) + "%"}`
      );
    }

    log(`\nScreenshots with a wrong run (${wrong.length}):`);
    for (const w of wrong.slice(0, 40)) {
      const title = titles[w.id] ?? "";
      const got = [...new Set(w.bad.map((p) => `${p.category}/${p.intent}`))].join(", ");
      log(
        `${w.id}  ${title.slice(0, 34).padEnd(34)} true ${w.t.category}/${w.t.intent}${
          w.t.ambiguous ? " (amb)" : ""
        }  got ${got}  [${w.bad.length}/${preds[w.id].length} runs wrong]`
      );
    }

    mkdirSync("eval/results", { recursive: true });
    writeFileSync(
      resultsPath,
      JSON.stringify(
        {
          name,
          createdAt,
          ...(rescore ? { rescoredAt: new Date().toISOString() } : {}),
          config: { runs, ...opts },
          summary: { all, nonAmbiguous: clear, ambiguous: amb },
          flipRate: { flipped: flipped.length, screenshots: multi.length },
          apiErrors,
          confusion: matrix,
          perClass,
          screenshots: ids.map((id) => ({
            id,
            title: titles[id] ?? null,
            true: labels[id],
            predictions: preds[id],
            errors: errors[id],
          })),
        },
        null,
        2
      )
    );
    log(`\nSaved ${resultsPath}`);
  };

  if (rescore) {
    // ---- reuse saved predictions, no API or database calls ----
    if (!existsSync(resultsPath)) {
      console.error(`Cannot rescore: ${resultsPath} does not exist.`);
      process.exit(1);
    }
    const saved = JSON.parse(readFileSync(resultsPath, "utf8")) as Saved;
    for (const s of saved.screenshots) {
      preds[s.id] = s.predictions;
      errors[s.id] = s.errors;
      titles[s.id] = s.title;
    }
    createdAt = saved.createdAt;
    runs = saved.config.runs;
    const { runs: _runs, ...savedOpts } = saved.config;
    opts = savedOpts;

    const noPreds = ids.filter((id) => !preds[id]);
    const notLabeled = Object.keys(preds).filter((id) => !labels[id]);
    if (noPreds.length > 0) {
      console.warn(
        `${noPreds.length} screenshot(s) in labels.json have no saved predictions and are skipped (new screenshots need a fresh run).`
      );
    }
    if (notLabeled.length > 0) {
      console.warn(
        `${notLabeled.length} saved screenshot(s) are no longer in labels.json and are ignored.`
      );
    }
    ids = ids.filter((id) => preds[id]);
    console.log(`Rescoring ${ids.length} screenshots from ${resultsPath} (no API calls)`);
    scoreAndSave(false);
    return;
  }

  // ---- run the classifier ----
  if (existsSync(resultsPath) && !resume && !force) {
    console.error(
      `${resultsPath} already exists. Use --resume to fill in missing runs, --force to overwrite it, or pick a different --name.`
    );
    process.exit(1);
  }

  const rows = await prisma.screenshot.findMany({
    where: { id: { in: ids } },
    select: { id: true, imageUrl: true, title: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    console.error(
      `labels.json has ids not found in the database:\n${missing.join("\n")}`
    );
    process.exit(1);
  }

  for (const id of ids) {
    preds[id] = [];
    errors[id] = [];
    titles[id] = byId.get(id)!.title ?? null;
  }

  if (resume && existsSync(resultsPath)) {
    const saved = JSON.parse(readFileSync(resultsPath, "utf8")) as Saved;
    const s = saved.config;
    const same =
      (s.model ?? undefined) === (opts.model ?? undefined) &&
      (s.temperature ?? undefined) === (opts.temperature ?? undefined) &&
      !!s.withSummary === !!opts.withSummary &&
      !!s.strictEnums === !!opts.strictEnums &&
      (s.prompt ?? undefined) === (opts.prompt ?? undefined);
    if (!same) {
      console.error(
        "Cannot resume: the settings differ from the saved run. Use the same flags as the original run, or choose a new --name."
      );
      process.exit(1);
    }
    let kept = 0;
    for (const shot of saved.screenshots) {
      if (preds[shot.id]) {
        preds[shot.id] = shot.predictions;
        kept += shot.predictions.length;
      }
    }
    createdAt = saved.createdAt;
    console.log(`Resuming ${name}: ${kept} saved runs kept, errors from the last attempt cleared.`);
  }

  const todo = ids.reduce((s, id) => s + Math.max(0, runs - preds[id].length), 0);
  console.log(
    `${todo} API calls to make at ${rpm} requests/min (about ${Math.ceil(todo / rpm)} min). ` +
      `Settings: ${JSON.stringify({ ...opts, prompt: opts.prompt ? "(custom prompt file)" : undefined })}`
  );

  // Save progress if you press Ctrl+C.
  process.on("SIGINT", () => {
    console.log("\nInterrupted, saving progress...");
    scoreAndSave(true);
    console.log(`Saved ${resultsPath}. Continue with: --name=${name} --resume`);
    process.exit(130);
  });

  let done = 0;
  await pool(ids, concurrency, async (id) => {
    const need = runs - preds[id].length;
    if (need > 0 && !abort) {
      try {
        const image = await fetchWithRetry(byId.get(id)!.imageUrl);
        for (let r = 0; r < need; r++) {
          try {
            const a = await callApi(() => classifyImage(image, opts));
            preds[id].push({ category: a.category, intent: a.intent });
          } catch (error) {
            if (error instanceof DailyQuotaError) return;
            errors[id].push(errText(error));
          }
        }
      } catch (error) {
        errors[id].push(errText(error));
      }
    }
    done++;
    if (done % 5 === 0 || done === ids.length) {
      console.log(`  ${done}/${ids.length} screenshots`);
      scoreAndSave(true); // checkpoint
    }
  });

  scoreAndSave(false);

  if (abort) {
    console.log(
      `\nStopped early: the daily free-tier quota is used up. Progress is saved. Run again later with --name=${name} --resume`
    );
  } else {
    const completed = ids.reduce((s, id) => s + preds[id].length, 0);
    if (completed < ids.length * runs) {
      console.log(
        `\n${ids.length * runs - completed} run(s) failed. Re-run with --name=${name} --resume to retry only those.`
      );
    }
  }
}

main().finally(() => prisma.$disconnect());