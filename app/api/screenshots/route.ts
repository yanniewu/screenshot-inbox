import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { del } from "@vercel/blob";
import { getUser, unauthorized } from "@/lib/session";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 200;
const IN_PROGRESS = ["pending", "processing"];

// Cursor = "<createdAt ISO>_<id>". Keyset pagination keeps working even if
// the row the cursor points at gets deleted between page loads.
function encodeCursor(createdAt: Date, id: string) {
  return `${createdAt.toISOString()}_${id}`;
}

function decodeCursor(cursor: string) {
  const index = cursor.indexOf("_");
  if (index === -1) return null;

  const createdAt = new Date(cursor.slice(0, index));
  const id = cursor.slice(index + 1);

  if (Number.isNaN(createdAt.getTime()) || !id) return null;
  return { createdAt, id };
}

export async function GET(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return unauthorized();

    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      Math.max(Number(searchParams.get("limit")) || DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );
    const cursor = searchParams.get("cursor");
    const category = searchParams.get("category");

    const keyset = cursor ? decodeCursor(cursor) : null;
    if (cursor && !keyset) {
      return NextResponse.json({ error: "Invalid cursor." }, { status: 400 });
    }

    const baseWhere = {
      userId: user.id,
      ...(category && category !== "all" ? { category } : {}),
    };

    const [rows, total, inProgress] = await Promise.all([
      prisma.screenshot.findMany({
        where: {
          ...baseWhere,
          ...(keyset
            ? {
                OR: [
                  { createdAt: { lt: keyset.createdAt } },
                  { createdAt: keyset.createdAt, id: { lt: keyset.id } },
                ],
              }
            : {}),
        },
        // Fetch one extra row to learn whether another page exists.
        take: limit + 1,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          imageUrl: true,
          createdAt: true,
          category: true,
          intent: true,
          title: true,
          description: true,
          processingStatus: true,
        },
      }),
      // Totals are only computed for the first page (no cursor).
      cursor
        ? Promise.resolve(undefined)
        : prisma.screenshot.count({
            where: {
              ...baseWhere,
              processingStatus: { notIn: IN_PROGRESS },
            },
          }),
      cursor
        ? Promise.resolve(undefined)
        : prisma.screenshot.count({
            where: {
              userId: user.id,
              processingStatus: { in: IN_PROGRESS },
            },
          }),
    ]);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last ? encodeCursor(last.createdAt, last.id) : null;

    return NextResponse.json({ items, nextCursor, total, inProgress });
  } catch (error) {
    console.error("Fetching screenshots failed:", error);

    return NextResponse.json(
      { error: "Failed to fetch screenshots." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return unauthorized();

    const body = await request.json();
    const id = body?.id;

    if (typeof id !== "string" || !id) {
      return NextResponse.json(
        { error: "Screenshot ID is required." },
        { status: 400 }
      );
    }

    // Only find screenshots that belong to the signed-in user.
    const screenshot = await prisma.screenshot.findFirst({
      where: { id, userId: user.id },
    });

    if (!screenshot) {
      return NextResponse.json(
        { error: "Screenshot not found." },
        { status: 404 }
      );
    }

    // Remove the database record and the persistent Blob.
    // Legacy local /uploads URLs are not Vercel Blob URLs.
    await prisma.screenshot.deleteMany({
      where: { id, userId: user.id },
    });

    if (screenshot.imageUrl.startsWith("https://")) {
      try {
        await del(screenshot.imageUrl);
      } catch (blobError) {
        console.error("Blob deletion failed:", blobError);

        return NextResponse.json({
          success: true,
          warning:
            "Screenshot record was deleted, but its stored image could not be removed.",
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Screenshot deletion failed:", error);

    return NextResponse.json(
      { error: "Failed to delete screenshot." },
      { status: 500 }
    );
  }
}