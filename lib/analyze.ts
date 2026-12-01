import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const VALID_CATEGORIES = [
  "food",
  "product",
  "shopping",
  "travel",
  "activity",
  "event",
  "article",
  "entertainment",
  "other",
] as const;

const VALID_INTENTS = ["try", "buy", "do", "visit", "watch", "read"] as const;

// Image types Gemini accepts for inline analysis.
const SUPPORTED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];

// Retrying will never help (bad input, bad credentials, missing image).
export class PermanentError extends Error {}

export type Analysis = {
  category: string;
  intent: string;
  title: string;
  description: string;
};

function normalizeMimeType(contentType: string | null): string {
  const mime = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return mime === "image/jpg" ? "image/jpeg" : mime;
}

// 4xx responses from Gemini (except 408/429) are not worth retrying.
function isPermanentApiError(error: unknown): boolean {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? (error as { status?: unknown }).status
      : undefined;

  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
}

async function fetchImage(url: string) {
  const response = await fetch(url);

  if (response.status === 404) {
    throw new PermanentError("Image not found in storage.");
  }
  if (!response.ok) {
    throw new Error(`Image fetch failed (HTTP ${response.status})`);
  }

  const mimeType = normalizeMimeType(response.headers.get("content-type"));
  if (!SUPPORTED_MIME_TYPES.includes(mimeType)) {
    throw new PermanentError(
      `Unsupported image type for analysis: ${mimeType || "unknown"}`
    );
  }

  const data = Buffer.from(await response.arrayBuffer());
  return { data, mimeType };
}

// Fetches the stored image and runs analysis + embedding.
// Throws PermanentError for failures that should not be retried; any other
// error is treated as transient.
export async function analyzeScreenshot(
  imageUrl: string
): Promise<{ analysis: Analysis; embedding: number[] }> {
  const image = await fetchImage(imageUrl);

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          inlineData: {
            data: image.data.toString("base64"),
            mimeType: image.mimeType,
          },
        },
        {
          text: `
            Analyze this screenshot for a personal screenshot organizer.

            Determine:
            - category: what type of thing this screenshot is about
            - intent: what the person likely wants to do with it
            - title: the main thing the person would want to remember
            - description: a short description of why this screenshot might be useful

            Category must be one of:
            food, product, shopping, travel, activity, event, article, entertainment, other

            Intent must be one of:
            try, buy, do, visit, watch, read
          `,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            intent: { type: Type.STRING },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          required: ["category", "intent", "title", "description"],
        },
      },
    });

    if (!response.text) {
      throw new Error("Gemini returned an empty response");
    }

    const analysis = JSON.parse(response.text) as Analysis;

    // The model can return an off-list value on one attempt and a valid one
    // on the next, so these stay retryable.
    if (!(VALID_CATEGORIES as readonly string[]).includes(analysis.category)) {
      throw new Error(`Invalid category returned by Gemini: ${analysis.category}`);
    }
    if (!(VALID_INTENTS as readonly string[]).includes(analysis.intent)) {
      throw new Error(`Invalid intent returned by Gemini: ${analysis.intent}`);
    }

    const embeddingResponse = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: `
            Title: ${analysis.title}
            Description: ${analysis.description}
            Category: ${analysis.category}
            Intent: ${analysis.intent}
            `,
      config: {
        outputDimensionality: 768,
      },
    });

    const embedding = embeddingResponse.embeddings?.[0]?.values;

    if (!embedding) {
      throw new Error("Gemini returned no embedding");
    }

    return { analysis, embedding };
  } catch (error) {
    if (isPermanentApiError(error)) {
      throw new PermanentError(
        error instanceof Error ? error.message : "Gemini rejected the request."
      );
    }
    throw error;
  }
}