# Screenshot Inbox

**Turn screenshots into structured, searchable memories.**

[**Try Screenshot Inbox →**](https://screenshot-inbox-zeta.vercel.app/)


Screenshot Inbox is an AI-powered visual inbox that helps you save, organize, and rediscover screenshots. Upload images, let AI understand their contents, and find what you need later with natural-language semantic search.

## Features

- 🔐 **Accounts** — Sign in with Google or create an account with an email and password. Screenshots, uploads, duplicate detection, and search are private to each user.
- 📸 **Single and multiple uploads** — Upload PNG, JPEG, and WebP images up to 10 MB each. A batch appears in your inbox together once all of its screenshots have been processed.
- ⚙️ **Background AI processing** — Analysis runs in a queue-backed background job, so it finishes even if you close the browser, with automatic retries when Gemini fails.
- 🤖 **AI-powered image understanding** — Analyze screenshots using Google Gemini.
- 🏷️ **Automatic categorization** — Organize screenshots by their content.
- 🎯 **Intent detection** — Infer whether a screenshot represents something to try, buy, do, visit, watch, or read.
- 📝 **AI-generated metadata** — Generate a descriptive title and summary for each screenshot.
- 🔎 **Semantic search** — Find screenshots by meaning, not just exact keyword matches.
- 🚫 **Duplicate detection** — Detect exact duplicate files using SHA-256 hashes.
- 🗂️ **Category filtering** — Browse screenshots by category.
- 🖼️ **Image previews** — Open screenshots in a larger view.
- 🗑️ **Screenshot deletion** — Remove screenshots and attempt to delete their stored images.

## AI-Powered Screenshot Understanding

Each screenshot is analyzed using Google's Gemini models. The application attempts to identify the screenshot's main subject and generate useful metadata.

## Semantic Search

Screenshot Inbox uses vector embeddings to make screenshots searchable by meaning.

1. Gemini analyzes a screenshot and generates descriptive metadata.
2. The metadata is converted into a vector embedding.
3. The embedding is stored in PostgreSQL using `pgvector`.
4. When you search, the query is embedded in the same vector space.
5. The application retrieves screenshots with similar semantic meaning.


## Architecture

Screenshot Inbox uses direct browser-to-Blob uploads so the original image does not need to pass through a serverless function's request body, and a queue-backed worker so AI processing does not depend on the browser.

```text
                       Browser / React UI
                               |
          +--------------------+--------------------+
          |                    |                    |
          v                    v                    v
     /api/auth/*        /api/blob-upload        /api/search
    (Better Auth)               |                    |
                                v                    v
                           Vercel Blob        Gemini Embeddings
                                |
                                v
                    /api/screenshots/register
                        |                |
                        v                v
                   PostgreSQL       Vercel Queues
                   + pgvector            |
                        ^                v
                        |     /api/queues/analyze-screenshot
                        |          (background worker)
                        |                |
                        |                v
                        |           Gemini AI
                        |      Image understanding
                        |      Metadata generation
                        |      Embedding generation
                        |                |
                        +----------------+
                    Embedding + status saved
                    in one transaction
```


### Upload and processing flow

1. The user signs in with Google or email and password.
2. The browser requests upload authorization from `/api/blob-upload`, which only allows uploads into the signed-in user's own folder.
3. The image is uploaded directly to Vercel Blob.
4. `/api/screenshots/register` verifies the image belongs to the user, rejects duplicates, records the Blob URL and SHA-256 file hash in PostgreSQL, and enqueues an analysis job.
5. The queue worker at `/api/queues/analyze-screenshot` fetches the image and asks Gemini for the category, intent, title, and description, then generates the embedding.
6. The worker saves the metadata, embedding, and `complete` status in a single transaction. Transient failures are retried with backoff, and permanent failures are marked `failed`.
7. The interface polls until processing finishes, then shows the batch together. Semantic search uses `/api/search` to find relevant screenshots.


## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Backend | Next.js Route Handlers, Node.js |
| Authentication | Better Auth (Google OAuth and email/password) |
| Background jobs | Vercel Queues (`@vercel/queue`) |
| Database | PostgreSQL |
| ORM | Prisma |
| Vector search | pgvector |
| Image storage | Vercel Blob |
| AI integration | Google Gemini via `@google/genai` |
| Testing | Vitest |
| Deployment | Vercel |

### AI models

- `gemini-3.5-flash-lite` — Screenshot image analysis and metadata generation.
- `gemini-embedding-2` — Semantic embeddings.

## Database

Each screenshot is represented by a `Screenshot` record in PostgreSQL.

The record fields include:

```text
id
userId
imageUrl
createdAt
category
intent
title
description
embedding
processingStatus
fileHash
```

- **`userId`** links the screenshot to its owner.
- **`imageUrl`** stores the screenshot's image URL, typically pointing to Vercel Blob.
- **`fileHash`** stores the SHA-256 hash of the original file for exact duplicate detection.
- **`embedding`** stores a 768-dimensional vector used for semantic search.
- **`processingStatus`** tracks the screenshot's processing state.

Better Auth adds `User`, `Session`, `Account`, and `Verification` tables. Prisma manages database access, while `pgvector` enables vector similarity search.


## API Routes

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET`, `POST` | `/api/auth/*` | Better Auth endpoints: sign-in, sign-up, sessions, and the Google OAuth callback |
| `POST` | `/api/blob-upload` | Authorize and validate direct image uploads to Vercel Blob |
| `POST` | `/api/screenshots/register` | Register an uploaded image, reject duplicates, and enqueue analysis |
| `GET` | `/api/screenshots` | Retrieve the signed-in user's screenshots, newest first |
| `DELETE` | `/api/screenshots` | Delete a screenshot record and attempt to remove its Blob |
| `POST` | `/api/search` | Search the signed-in user's screenshots using semantic similarity |
| `POST` | `/api/queues/analyze-screenshot` | Queue consumer that analyzes a screenshot and saves its metadata and embedding. Called by Vercel Queues, not by the browser |

## Roadmap

### User Accounts

Provide authentication so that screenshots belong to individual users.

### Smarter Screenshot Understanding

Extract structured details such as:

- Restaurant and business names
- Addresses and locations
- Product names, brands, and prices
- Dates and event details
- URLs and other useful references

### Better Duplicate Detection

Add perceptual hashing to identify visually identical or near-identical screenshots even when their file contents differ.

### Improved Search

Combine semantic search with keyword matching, metadata filters, structured entities, and recency-based ranking.

### More Organization Tools

Add favorites, trash, collections, and additional ways to organize saved screenshots.

### Agentic Workflows

Explore workflows that turn screenshots into useful actions, such as:

- Finding restaurants and places on a map
- Organizing travel ideas into itineraries
- Grouping saved products into shopping lists
- Identifying upcoming events
- Generating personalized recommendation lists

---
