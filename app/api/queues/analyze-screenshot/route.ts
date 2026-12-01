import { handleCallback } from "@vercel/queue";
import { prisma } from "@/lib/prisma";
import { PermanentError, analyzeScreenshot } from "@/lib/analyze";

export const runtime = "nodejs";
export const maxDuration = 300;

// Total delivery attempts before the screenshot is marked failed.
const MAX_DELIVERIES = 4;

async function markFailed(screenshotId: string) {
  await prisma.screenshot.updateMany({
    where: { id: screenshotId },
    data: { processingStatus: "failed" },
  });
}

// Delivery is at-least-once, so everything here must be safe to run twice.
export const POST = handleCallback(
  async (message, metadata) => {
    const screenshotId = (message as { screenshotId?: unknown } | null)
      ?.screenshotId;

    if (typeof screenshotId !== "string" || !screenshotId) {
      console.error("Dropping malformed analysis message:", metadata.messageId);
      return;
    }

    const screenshot = await prisma.screenshot.findUnique({
      where: { id: screenshotId },
      select: { id: true, imageUrl: true, processingStatus: true },
    });

    // Deleted while queued, or already finished (duplicate delivery).
    if (!screenshot) return;
    if (
      screenshot.processingStatus === "complete" ||
      screenshot.processingStatus === "failed"
    ) {
      return;
    }

    await prisma.screenshot.updateMany({
      where: { id: screenshotId },
      data: { processingStatus: "processing" },
    });

    try {
      const { analysis, embedding } = await analyzeScreenshot(
        screenshot.imageUrl
      );
      const vector = `[${embedding.join(",")}]`;

      // The embedding and the "complete" status are saved together or not at all.
      await prisma.$transaction(async (tx) => {
        const updated = await tx.$executeRaw`
          UPDATE "Screenshot"
          SET embedding = ${vector}::vector
          WHERE id = ${screenshotId}
        `;

        // The screenshot was deleted while we were analyzing it.
        if (updated === 0) return;

        await tx.screenshot.updateMany({
          where: { id: screenshotId },
          data: {
            category: analysis.category,
            intent: analysis.intent,
            title: analysis.title,
            description: analysis.description,
            processingStatus: "complete",
          },
        });
      });
    } catch (error) {
      const permanent = error instanceof PermanentError;
      const lastAttempt = metadata.deliveryCount >= MAX_DELIVERIES;

      console.error(
        `Analysis failed for ${screenshotId} (delivery ${metadata.deliveryCount}, ${
          permanent ? "permanent" : "transient"
        }):`,
        error
      );

      if (permanent || lastAttempt) {
        await markFailed(screenshotId);
        return; // acknowledge so the message is not redelivered
      }

      throw error; // let the queue retry with backoff
    }
  },
  {
    // 15s, 30s, 60s ... capped at 5 minutes.
    retry: (_error, metadata) => ({
      afterSeconds: Math.min(300, 15 * 2 ** (metadata.deliveryCount - 1)),
    }),
  }
);