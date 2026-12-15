import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";

const email = process.argv[2];
if (!email) {
  console.error("Usage: npx tsx --env-file=.env eval/export-gallery.ts <your-email>");
  process.exit(1);
}

type Label = { category: string | null; intent: string | null; ambiguous: boolean };

const LABELS_PATH = "eval/labels.json";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

async function main() {
  const shots = await prisma.screenshot.findMany({
    where: { user: { email } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      imageUrl: true,
      title: true,
      category: true,
      intent: true,
    },
  });

  mkdirSync("eval", { recursive: true });

  writeFileSync(
    "eval/screenshot-ids.json",
    JSON.stringify(shots.map((s) => s.id), null, 2)
  );

  // Pre-fill labels from the existing analysis. Entries already in
  // labels.json are kept as-is, so re-running never overwrites your edits.
  const existing: Record<string, Label> = existsSync(LABELS_PATH)
    ? JSON.parse(readFileSync(LABELS_PATH, "utf8"))
    : {};

  const labels: Record<string, Label> = {};
  let kept = 0;
  let added = 0;
  let incomplete = 0;

  for (const s of shots) {
    if (existing[s.id]) {
      labels[s.id] = existing[s.id];
      kept++;
      continue;
    }
    labels[s.id] = {
      category: s.category,
      intent: s.intent,
      ambiguous: false,
    };
    added++;
    if (!s.category || !s.intent) incomplete++;
  }

  // One entry per line so it is easy to scan and edit.
  const body = Object.entries(labels)
    .map(([id, l]) => `  ${JSON.stringify(id)}: ${JSON.stringify(l)}`)
    .join(",\n");
  writeFileSync(LABELS_PATH, `{\n${body}\n}\n`);

  const cards = shots
    .map((s, i) => {
      const l = labels[s.id];
      return `
    <div class="card">
      <img src="${s.imageUrl}" loading="lazy" />
      <div class="label">#${i + 1} · ${esc(l.category ?? "?")} · ${esc(l.intent ?? "?")}${
        l.ambiguous ? " · ambiguous" : ""
      }</div>
      <div class="title">${esc(s.title ?? "")}</div>
      <button onclick="navigator.clipboard.writeText('${s.id}')">
        ${s.id} (click to copy)
      </button>
    </div>`;
    })
    .join("");

  writeFileSync(
    "eval/gallery.html",
    `<!doctype html><meta charset="utf-8"><title>Eval gallery</title>
<style>
  body { font-family: system-ui; margin: 16px; background: #111; color: #eee; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .card img { width: 100%; border-radius: 8px; }
  .label { margin-top: 4px; font-size: 12px; font-weight: 600; }
  .title { font-size: 11px; color: #aaa; margin-bottom: 2px; }
  button { width: 100%; margin-top: 4px; font-size: 11px; cursor: pointer; }
</style>
<h1>${shots.length} screenshots</h1>
<div class="grid">${cards}</div>`
  );

  console.log(
    `Exported ${shots.length} screenshots to eval/gallery.html and ${LABELS_PATH} ` +
      `(${added} new, ${kept} kept).`
  );
  if (incomplete > 0) {
    console.warn(
      `${incomplete} screenshot(s) have no category or intent yet (null). Fill these in by hand.`
    );
  }
}

main().finally(() => prisma.$disconnect());