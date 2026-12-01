import { NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { send } from "@vercel/queue";
import { prisma } from "@/lib/prisma";
import { getUser, unauthorized } from "@/lib/session";

export const runtime = "nodejs";

// The client uploads to Blob before registering, so if this is a duplicate
// the newly uploaded copy is redundant and should not be left behind.
async function discardBlob(url: string) {
  try {
    await del(url);
  } catch (blobError) {
    console.error("Failed to delete duplicate blob:", blobError);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return unauthorized();

    const body = await request.json();
    const imageUrl = body?.imageUrl;
    const fileHash = body?.fileHash;

    if (
      typeof imageUrl !== "string" ||
      typeof fileHash !== "string" ||
      !/^https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\//.test(imageUrl) ||
      !/^[a-f0-9]{64}$/.test(fileHash)
    ) {
      return NextResponse.json(
        { error: "Invalid image URL or file hash." },
        { status: 400 }
      );
    }

    if (!new URL(imageUrl).pathname.startsWith(`/screenshots/${user.id}/`)) {
      return NextResponse.json({ error: "Invalid image URL." }, { status: 400 });
    }

    const existingScreenshot = await prisma.screenshot.findUnique({
      where: { userId_fileHash: { userId: user.id, fileHash } },
    });

    if (existingScreenshot) {
      await discardBlob(imageUrl);

      return NextResponse.json(
        {
          error: "This screenshot already exists.",
          duplicate: true,
          screenshot: existingScreenshot,
        },
        { status: 409 }
      );
    }

    let screenshot;

    try {
      screenshot = await prisma.screenshot.create({
        data: {
          imageUrl,
          fileHash,
          userId: user.id,
        },
      });
    } catch (createError) {
      // Two uploads of the same file at once can both pass the check above;
      // the database's unique constraint (P2002) catches the second one.
      if (
        typeof createError === "object" &&
        createError !== null &&
        "code" in createError &&
        createError.code === "P2002"
      ) {
        await discardBlob(imageUrl);

        return NextResponse.json(
          { error: "This screenshot already exists.", duplicate: true },
          { status: 409 }
        );
      }

      throw createError;
    }

    // Hand the AI work to the background worker. From here on, nothing
    // depends on the browser staying open.
    try {
      await send(
        "screenshot-analysis", // must match the topic in vercel.json
        { screenshotId: screenshot.id },
        { idempotencyKey: `analyze-${screenshot.id}` }
      );
    } catch (queueError) {
      console.error("Failed to enqueue analysis:", queueError);

      const failed = await prisma.screenshot.update({
        where: { id: screenshot.id },
        data: { processingStatus: "failed" },
      });

      return NextResponse.json(failed);
    }

    return NextResponse.json(screenshot);
  } catch (error) {
    console.error("Screenshot registration failed:", error);

    return NextResponse.json(
      { error: "Failed to register screenshot." },
      { status: 500 }
    );
  }
}