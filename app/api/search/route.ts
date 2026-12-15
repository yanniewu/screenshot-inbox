import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { getUser, unauthorized } from "@/lib/session";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const MIN_SIMILARITY = 0.6;

type SearchRow = {
  id: string;
  imageUrl: string;
  createdAt: Date;
  category: string | null;
  intent: string | null;
  title: string | null;
  description: string | null;
  processingStatus: string;
  similarity: number;
};

// Infinite scroll calls this route once per page with the same query, so
// remember recent query embeddings instead of paying for Gemini every time.
const embeddingCache = new Map<string, number[]>();

async function getQueryEmbedding(query: string) {
  const key = query.trim().toLowerCase();
  const cached = embeddingCache.get(key);
  if (cached) return cached;

  const embeddingResponse = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: query,
    config: {
      outputDimensionality: 768,
    },
  });

  const values = embeddingResponse.embeddings?.[0]?.values;

  if (!values) {
    throw new Error("Gemini returned no query embedding");
  }

  embeddingCache.set(key, values);
  if (embeddingCache.size > 100) {
    const oldest = embeddingCache.keys().next().value;
    if (oldest !== undefined) embeddingCache.delete(oldest);
  }

  return values;
}

export async function POST(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return unauthorized();

    const body = await request.json();
    const query = body?.query;

    if (!query || typeof query !== "string") {
      return NextResponse.json(
        { error: "Search query is required" },
        { status: 400 }
      );
    }

    const offset = Math.max(Math.floor(Number(body?.offset)) || 0, 0);
    const limit = Math.min(
      Math.max(Math.floor(Number(body?.limit)) || DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );

    const queryEmbedding = await getQueryEmbedding(query);
    const vectorString = `[${queryEmbedding.join(",")}]`;

    const [rows, countRows] = await Promise.all([
      // Fetch one extra row to learn whether another page exists.
      prisma.$queryRaw<SearchRow[]>`
        SELECT
          id,
          "imageUrl",
          "createdAt",
          category,
          intent,
          title,
          description,
          "processingStatus",
          1 - (embedding <=> ${vectorString}::vector) AS similarity
        FROM "Screenshot"
        WHERE embedding IS NOT NULL
          AND "userId" = ${user.id}
          AND 1 - (embedding <=> ${vectorString}::vector) >= ${MIN_SIMILARITY}
        ORDER BY embedding <=> ${vectorString}::vector, id
        LIMIT ${limit + 1}
        OFFSET ${offset}
      `,
      // Total matches, only needed for the first page.
      offset === 0
        ? prisma.$queryRaw<{ count: number }[]>`
            SELECT COUNT(*)::int AS count
            FROM "Screenshot"
            WHERE embedding IS NOT NULL
              AND "userId" = ${user.id}
              AND 1 - (embedding <=> ${vectorString}::vector) >= ${MIN_SIMILARITY}
          `
        : Promise.resolve(undefined),
    ]);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;

    return NextResponse.json({
      items,
      nextOffset: hasMore ? offset + limit : null,
      total: countRows?.[0]?.count,
    });
  } catch (error) {
    console.error("Semantic search error:", error);

    return NextResponse.json(
      { error: "Failed to perform semantic search" },
      { status: 500 }
    );
  }
}