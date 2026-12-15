import { mkdirSync, writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";

const email = process.argv[2];
if (!email) {
  console.error("Usage: npx tsx --env-file=.env eval/export-gallery.ts <your-email>");
  process.exit(1);
}

async function main() {
  const shots = await prisma.screenshot.findMany({
    where: { user: { email } },
    orderBy: { createdAt: "asc" },
    select: { id: true, imageUrl: true },
  });

  mkdirSync("eval", { recursive: true });
  writeFileSync(
    "eval/screenshot-ids.json",
    JSON.stringify(shots.map((s) => s.id), null, 2)
  );

  const cards = shots
    .map(
      (s, i) => `
    <div class="card">
      <img src="${s.imageUrl}" loading="lazy" />
      <button onclick="navigator.clipboard.writeText('${s.id}')">
        #${i + 1} · ${s.id} (click to copy)
      </button>
    </div>`
    )
    .join("");

  writeFileSync(
    "eval/gallery.html",
    `<!doctype html><meta charset="utf-8"><title>Eval gallery</title>
<style>
  body { font-family: system-ui; margin: 16px; background: #111; color: #eee; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .card img { width: 100%; border-radius: 8px; }
  button { width: 100%; margin-top: 4px; font-size: 11px; cursor: pointer; }
</style>
<h1>${shots.length} screenshots</h1>
<div class="grid">${cards}</div>`
  );

  console.log(`Exported ${shots.length} screenshots.`);
}

main().finally(() => prisma.$disconnect());