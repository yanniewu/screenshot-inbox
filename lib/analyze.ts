import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const VALID_CATEGORIES = [
  "food",
  "shopping",
  "travel",
  "activity",
  "event",
  "media",
  "other",
] as const;

const VALID_INTENTS = ["try", "buy", "do", "visit", "watch", "read"] as const;

// Image types Gemini accepts for inline analysis.
const SUPPORTED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];

// Retrying will never help (bad input, bad credentials, missing image).
export class PermanentError extends Error { }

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
            You organize a person's saved screenshots so they can find them later.
            Decide what the screenshot is about and what the person most likely wants to do with it.

            First, in contentSummary, describe in one or two sentences what the screenshot shows: the app or website it came from, if recognizable, and the main subject.

            CATEGORY is what the screenshot is about. Choose exactly one:
            - food: restaurants, cafes, bars, recipes, dishes, menus. only when the person would eat, cook, or visit it; documentaries and articles about food or restaurants are media
            - shopping: anything to buy or consider buying: products, gear, gadgets, and clothing, whether it is a review or recommendation, a store or marketplace listing with a price, a cart, an order, a sale, or a coupon
            - travel: destinations, hotels, flights, itineraries, trip planning, sightseeing spots
            - activity: something to do on your own schedule: hikes, workouts, classes, hobbies, DIY projects, a skill to learn, local things to do
            - event: something that happens at a specific date and time: concerts, shows, festivals, meetups, ticketed events
            - media: movies, TV, music, games, videos, documentaries, podcasts, memes, also text meant to be read such as news, blog posts, essays, articles, threads, documentation
            - other: anything that fits none of the above (conversations, settings, receipts, personal information)

            INTENT is what the person most likely wants to do next. Choose exactly one:
            - visit: go to a place
            - buy: purchase something
            - try: sample or experience something, such as a dish to cook or eat, a product or app to test, or music to listen to
            - do: take part in an activity, event, or task
            - watch: watch a video, show, or film
            - read: read an article or text

            Rules:
            - Choose the category by the main subject, not by the app the screenshot came from.
            - Choose the intent by the person's likely next action, not by the category. A restaurant is usually "visit"; a recipe is usually "try".
            - If the screenshot shows a price and a clear way to purchase the item, the category is "shopping" and the intent is "buy".
            - Use "other" only when no other category plausibly fits.

            TITLE is the most specific thing worth remembering, in under 8 words: a place, dish, product, event, or headline. Use names that appear in the screenshot instead of a generic label.
            DESCRIPTION is one or two sentences saying what it is and why it might be worth coming back to. Include concrete details that appear in the screenshot, such as names, locations, prices, dates, or times.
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