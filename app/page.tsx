"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import NextImage from "next/image";
import { authClient } from "@/lib/auth-client";
import AuthScreen from "./components/AuthScreen";
import AccountMenu from "./components/AccountMenu";

type Screenshot = {
  id: string;
  imageUrl: string;
  createdAt: string;
  category: string | null;
  intent: string | null;
  title: string | null;
  description: string | null;
  similarity?: number | null;
  processingStatus: string;
};

type ScreenshotPage = {
  items: Screenshot[];
  nextCursor: string | null;
  total?: number;
  inProgress?: number;
};

type SearchPage = {
  items: Screenshot[];
  nextOffset: number | null;
  total?: number;
};

const PAGE_SIZE = 60;
const SEARCH_PAGE_SIZE = 30;
const MAX_REFRESH = 200;

async function fetchScreenshotPage(
  category: string,
  options: { limit?: number; cursor?: string } = {}
): Promise<ScreenshotPage> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? PAGE_SIZE),
  });

  if (category !== "all") params.set("category", category);
  if (options.cursor) params.set("cursor", options.cursor);

  const response = await fetch(`/api/screenshots?${params}`);

  if (!response.ok) {
    throw new Error("Failed to load screenshots");
  }

  return response.json();
}

async function fetchSearchPage(
  query: string,
  offset: number
): Promise<SearchPage> {
  const response = await fetch("/api/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, offset, limit: SEARCH_PAGE_SIZE }),
  });

  if (!response.ok) {
    throw new Error("Semantic search failed");
  }

  return response.json();
}

// Line icons: one set, 16px, 1.5 stroke, colored by their text role.
function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16V4" />
      <path d="m6 10 6-6 6 6" />
      <path d="M4 20h16" />
    </svg>
  );
}

function titleFor(screenshot: Screenshot) {
  if (screenshot.title) return screenshot.title;
  if (screenshot.processingStatus === "failed") return "Untitled screenshot";
  return "Analyzing…";
}

function descriptionFor(screenshot: Screenshot) {
  if (screenshot.description) return screenshot.description;
  if (screenshot.processingStatus === "failed") {
    return "Analysis failed. Delete this screenshot and upload it again.";
  }
  return "AI analysis in progress…";
}

function isInProgress(screenshot: Screenshot) {
  return (
    screenshot.processingStatus === "pending" ||
    screenshot.processingStatus === "processing"
  );
}

export default function Home() {
  const [screenshots, setScreenshots] = useState<Screenshot[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  // Screenshots still being analyzed anywhere in the account (not just the
  // loaded ones). Drives polling.
  const [serverInProgress, setServerInProgress] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");

  const [searchQuery, setSearchQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Screenshot[] | null>(null);
  const [searchTotal, setSearchTotal] = useState<number | null>(null);
  const [searchNextOffset, setSearchNextOffset] = useState<number | null>(null);

  const [processingIndex, setProcessingIndex] = useState(0);
  const [totalPhotos, setTotalPhotos] = useState(0);
  const [selectedScreenshot, setSelectedScreenshot] = useState<Screenshot | null>(null);
  const [failedUploads, setFailedUploads] = useState<string[]>([]);
  const [deleteScreenshotId, setDeleteScreenshotId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  // IDs of the photos in the current upload batch. They're held back
  // until the whole batch has finished uploading and analyzing.
  const [batchIds, setBatchIds] = useState<string[]>([]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const screenshotsRef = useRef<Screenshot[]>([]);
  const loadingMoreRef = useRef(false);
  // Bumped whenever the list view or search changes, so responses that
  // arrive late for an old view are ignored.
  const listVersionRef = useRef(0);
  const searchVersionRef = useRef(0);

  const { data: session, isPending } = authClient.useSession();
  const userId = session?.user.id;

  const categories = [
    "all",
    "food",
    "shopping",
    "travel",
    "activity",
    "event",
    "article",
    "entertainment",
    "other",
  ];

  const isSearching = searchResults !== null;
  const canLoadMore = isSearching
    ? searchNextOffset !== null
    : nextCursor !== null;

  // Photos from the current batch stay hidden until the whole batch is done.
  const batchRows = screenshots.filter((screenshot) =>
    batchIds.includes(screenshot.id)
  );
  const batchHolding = uploading || batchRows.some(isInProgress);
  const batchReady = batchRows.filter(
    (screenshot) => !isInProgress(screenshot)
  ).length;

  const filteredScreenshots = (
    searchResults ?? screenshots
  ).filter((screenshot) => {
    if (isInProgress(screenshot)) return false;
    if (batchHolding && batchIds.includes(screenshot.id)) return false;

    return (
      selectedCategory === "all" ||
      screenshot.category === selectedCategory
    );
  });

  // Screenshots still waiting on background analysis (drives polling).
  const inProgressCount = screenshots.filter(isInProgress).length;
  const hasInProgress = inProgressCount > 0 || serverInProgress > 0;

  // Result count shown under the heading.
  let resultCount: number;
  let resultSuffix = "";

  if (isSearching) {
    if (selectedCategory === "all") {
      resultCount = searchTotal ?? filteredScreenshots.length;
    } else {
      // The search endpoint doesn't filter by category, so only the
      // loaded matches in this category can be counted.
      resultCount = filteredScreenshots.length;
      if (canLoadMore) resultSuffix = "+";
    }
  } else {
    resultCount = total ?? filteredScreenshots.length;
  }

  useEffect(() => {
    screenshotsRef.current = screenshots;
  }, [screenshots]);

  function applyFirstPage(page: ScreenshotPage) {
    setScreenshots(page.items);
    setNextCursor(page.nextCursor);
    if (typeof page.total === "number") setTotal(page.total);
    if (typeof page.inProgress === "number") setServerInProgress(page.inProgress);
  }

  function clearSearch() {
    setSearchResults(null);
    setSearchTotal(null);
    setSearchNextOffset(null);
    setActiveQuery("");
  }

  // Re-fetch as many screenshots as are currently loaded (up to 200), so a
  // refresh never throws away pages the user has already scrolled through.
  async function refreshScreenshots() {
    const version = listVersionRef.current;

    try {
      const count = Math.min(
        Math.max(screenshotsRef.current.length, PAGE_SIZE),
        MAX_REFRESH
      );
      const page = await fetchScreenshotPage(selectedCategory, {
        limit: count,
      });

      if (version !== listVersionRef.current) return;
      applyFirstPage(page);
    } catch (error) {
      console.error(error);
    }
  }

  async function loadMore() {
    if (loadingMoreRef.current) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreFailed(false);

    try {
      if (searchResults !== null) {
        if (searchNextOffset === null) return;

        const version = searchVersionRef.current;
        const page = await fetchSearchPage(activeQuery, searchNextOffset);

        if (version !== searchVersionRef.current) return;

        setSearchResults((current) => {
          const seen = new Set((current ?? []).map((s) => s.id));
          return [
            ...(current ?? []),
            ...page.items.filter((s) => !seen.has(s.id)),
          ];
        });
        setSearchNextOffset(page.nextOffset);
      } else {
        if (!nextCursor) return;

        const version = listVersionRef.current;
        const page = await fetchScreenshotPage(selectedCategory, {
          cursor: nextCursor,
        });

        if (version !== listVersionRef.current) return;

        setScreenshots((current) => {
          const seen = new Set(current.map((s) => s.id));
          return [...current, ...page.items.filter((s) => !seen.has(s.id))];
        });
        setNextCursor(page.nextCursor);
      }
    } catch (error) {
      console.error(error);
      setLoadMoreFailed(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  // Initial load, and reload whenever the category changes.
  useEffect(() => {
    if (isPending) return;

    if (!userId) {
      listVersionRef.current += 1;
      setScreenshots([]);
      setTotal(null);
      setNextCursor(null);
      setServerInProgress(0);
      setIsLoading(false);
      return;
    }

    listVersionRef.current += 1;
    const version = listVersionRef.current;

    setIsLoading(true);
    setScreenshots([]);
    setNextCursor(null);
    setLoadMoreFailed(false);

    (async () => {
      try {
        const page = await fetchScreenshotPage(selectedCategory);
        if (version === listVersionRef.current) applyFirstPage(page);
      } catch (error) {
        console.error(error);
      } finally {
        if (version === listVersionRef.current) setIsLoading(false);
      }
    })();
  }, [userId, isPending, selectedCategory]);

  // Analysis runs in the background, so poll while anything is in progress.
  // Stops on its own once everything is complete or failed, and gives up
  // after 10 minutes in case a row is stuck.
  useEffect(() => {
    if (!userId || !hasInProgress) return;

    const startedAt = Date.now();

    const timer = setInterval(async () => {
      if (Date.now() - startedAt > 10 * 60 * 1000) {
        clearInterval(timer);
        return;
      }

      await refreshScreenshots();
    }, 4000);

    return () => clearInterval(timer);
  }, [userId, hasInProgress, selectedCategory]);

  // Infinite scroll: load the next page when the sentinel nears the
  // viewport. Re-observing after every render also covers the case where a
  // freshly loaded page still doesn't fill the screen.
  useEffect(() => {
    const node = sentinelRef.current;

    if (!node || !canLoadMore || loadMoreFailed || loadingMore || isLoading) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "800px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  });

  async function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setTotalPhotos(files.length);
    setUploading(true);
    setFailedUploads([]);
    setBatchIds([]);

    const failures: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        setProcessingIndex(i + 1);

        try {
          const fileBuffer = await file.arrayBuffer();
          const hashBuffer = await crypto.subtle.digest(
            "SHA-256",
            fileBuffer
          );

          const fileHash = Array.from(new Uint8Array(hashBuffer))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");

          // Upload the original image directly to Vercel Blob.
          const blob = await upload(
            `screenshots/${userId}/${file.name}`,
            file,
            { access: "public", handleUploadUrl: "/api/blob-upload", contentType: file.type }
          );

          // Register the image. The server saves the row and queues the
          // AI analysis, which then runs in the background.
          const registerResponse = await fetch("/api/screenshots/register", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              imageUrl: blob.url,
              fileHash,
            }),
          });

          if (!registerResponse.ok) {
            let reason = `Registration failed (HTTP ${registerResponse.status})`;

            try {
              const data = await registerResponse.json();
              reason = data.error || reason;
            } catch {
              // Use the HTTP status if no JSON response is available.
            }

            throw new Error(reason);
          }

          const saved = await registerResponse.json();

          if (typeof saved?.id === "string") {
            setBatchIds((current) => [...current, saved.id]);
          }
        } catch (error) {
          console.error(`Failed to upload ${file.name}:`, error);

          const reason =
            error instanceof Error ? error.message : "Unknown error";

          failures.push(`${file.name} — ${reason}`);
        }
      }
    } finally {
      setUploading(false);
      event.target.value = "";

      // Save the complete failure list for the popup.
      setFailedUploads(failures);

      // Refresh the inbox after the entire batch. Polling takes over from
      // here while the background analysis finishes.
      await refreshScreenshots();
    }
  }

  async function handleDelete() {
    if (!deleteScreenshotId) return;

    setDeleteError("");

    try {
      const response = await fetch("/api/screenshots", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: deleteScreenshotId }),
      });

      if (!response.ok) {
        throw new Error("Failed to delete screenshot.");
      }

      const wasInSearch = searchResults?.some(
        (screenshot) => screenshot.id === deleteScreenshotId
      );

      setScreenshots((current) =>
        current.filter(
          (screenshot) => screenshot.id !== deleteScreenshotId
        )
      );
      setSearchResults((current) =>
        current
          ? current.filter(
              (screenshot) => screenshot.id !== deleteScreenshotId
            )
          : current
      );
      setTotal((current) =>
        current === null ? current : Math.max(current - 1, 0)
      );
      if (wasInSearch) {
        setSearchTotal((current) =>
          current === null ? current : Math.max(current - 1, 0)
        );
      }

      // Close the popup after a successful deletion.
      setDeleteScreenshotId(null);
    } catch (error) {
      console.error(error);

      setDeleteError("Could not delete screenshot. Please try again.");
    }
  }

  async function handleSemanticSearch() {
    const query = searchQuery.trim();

    searchVersionRef.current += 1;
    const version = searchVersionRef.current;

    if (!query) {
      clearSearch();
      return;
    }

    try {
      const page = await fetchSearchPage(query, 0);

      if (version !== searchVersionRef.current) return;

      setSearchResults(page.items);
      setSearchTotal(page.total ?? page.items.length);
      setSearchNextOffset(page.nextOffset);
      setActiveQuery(query);
      setLoadMoreFailed(false);
    } catch (error) {
      console.error(error);
      alert("Could not search screenshots.");
    }
  }

  if (isPending) {
    return (
      <main className="dashboard">
        <div className="dashboard-container">
          <div className="empty-state">Loading…</div>
        </div>
      </main>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  return (
    <main className="dashboard">
      <div className="dashboard-container">

        {/* Top header */}
        <header className="dashboard-header">

          <div className="header-left">
            <AccountMenu
              name={session.user.name}
              email={session.user.email}
              onSignOut={async () => {
                await authClient.signOut();
                setScreenshots([]);
                clearSearch();
                setSearchQuery("");
                setSelectedCategory("all");
              }}
            />

            <div className="search-wrapper">
              <span className="search-icon">
                <SearchIcon />
              </span>

              <input
                type="text"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);

                  if (!event.target.value.trim()) {
                    searchVersionRef.current += 1;
                    clearSearch();
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    handleSemanticSearch();
                  }
                }}
                placeholder='Search screenshots, like "restaurants in NYC"'
                className="search-input"
              />
            </div>
          </div>

          <label
            className={`upload-button ${uploading ? "opacity-60 cursor-not-allowed" : ""
              }`}
          >
            <UploadIcon />
            {uploading ? "Uploading…" : "Upload screenshots"}

            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </header>

        {/* Page heading */}
        <section className="page-heading">
          <h1>Screenshot Inbox</h1>

          <p className="results-amount">
            {isLoading
              ? "Loading…"
              : `${resultCount}${resultSuffix} ${resultCount === 1 && !resultSuffix ? "result" : "results"}`}
          </p>
        </section>

        {/* Filters */}
        <div className="toolbar">

          <div className="category-list">
            {categories.map((category) => (
              <button
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`category-button ${selectedCategory === category ? "active" : ""
                  }`}
              >
                {category === "all"
                  ? "All"
                  : category.charAt(0).toUpperCase() +
                  category.slice(1)}
              </button>
            ))}
          </div>

        </div>

        {/* Screenshots */}
        <section>

          {isLoading ? (
            <div className="empty-state">Loading your screenshots…</div>
          ) : filteredScreenshots.length === 0 && !canLoadMore ? (
            <div className="empty-state">
              {searchQuery || selectedCategory !== "all"
                ? "No screenshots match your search."
                : "No screenshots yet."}
            </div>
          ) : (
            <div className="screenshot-grid">

              {filteredScreenshots.map((screenshot) => (
                <div
                  key={screenshot.id}
                  onClick={() => setSelectedScreenshot(screenshot)}
                  className="screenshot-card"
                >

                  {/* Image */}
                  <div className="screenshot-image-wrapper">

                    <NextImage
                      src={screenshot.imageUrl}
                      alt={screenshot.title ?? "Screenshot"}
                      className="screenshot-image"
                      width={400}
                      height={600}
                      sizes="(max-width: 768px) 50vw, 300px"
                    />

                    {screenshot.category && (
                      <span
                        className={`category-badge ${screenshot.category}`}
                      >
                        {screenshot.category}
                      </span>
                    )}

                  </div>

                  {/* Content */}
                  <div className="screenshot-content">

                    <h3 className="screenshot-title">
                      {titleFor(screenshot)}
                    </h3>

                    <p className="screenshot-description">
                      {descriptionFor(screenshot)}
                    </p>

                    <div className="screenshot-footer">

                      {screenshot.intent && (
                        <span className="intent-badge">
                          {screenshot.intent}
                        </span>
                      )}

                      <span className="screenshot-date">
                        {new Date(
                          screenshot.createdAt
                        ).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>

                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          setDeleteError("");
                          setDeleteScreenshotId(screenshot.id);
                        }}
                        className="delete-button"
                        aria-label="Delete screenshot"
                      >
                        Delete
                      </button>

                    </div>

                  </div>

                </div>
              ))}

            </div>
          )}

          {/* Infinite scroll sentinel */}
          {!isLoading && canLoadMore && (
            <div
              ref={sentinelRef}
              style={{ minHeight: 48, padding: "16px 0", textAlign: "center" }}
            >
              {loadMoreFailed ? (
                <button
                  type="button"
                  className="category-button"
                  onClick={loadMore}
                >
                  Couldn&apos;t load more. Retry
                </button>
              ) : loadingMore ? (
                "Loading more…"
              ) : null}
            </div>
          )}

        </section>

      </div>

      {/* Upload status */}
      {uploading ? (
        <div className="upload-status">
          Uploading {processingIndex} of {totalPhotos} screenshots…
        </div>
      ) : batchHolding && batchIds.length > 0 ? (
        <div className="upload-status">
          Processing {batchReady} of {batchIds.length} screenshots…
        </div>
      ) : null}


      {/* Upload failures popup */}
      {failedUploads.length > 0 && (
        <div
          className="upload-failures-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-failures-title"
          onClick={() => setFailedUploads([])}
        >
          <div
            className="upload-failures-popup"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="upload-failures-title"
              className="upload-failures-title"
            >
              {failedUploads.length} file
              {failedUploads.length === 1 ? "" : "s"} failed
            </h2>


            <ul className="upload-failures-list">
              {failedUploads.map((failure, index) => (
                <li key={`${index}-${failure}`}>
                  {failure}
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="upload-failures-close"
              onClick={() => setFailedUploads([])}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Delete confirmation popup */}
      {deleteScreenshotId !== null && (
        <div
          className="upload-failures-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirmation-title"
          onClick={() => {
            setDeleteScreenshotId(null);
            setDeleteError("");
          }}
        >
          <div
            className="delete-confirmation-popup"
            onClick={(event) => event.stopPropagation()}
          >
            <p
              className="upload-failures-message"
            >
              Are you sure you want to delete this screenshot?
            </p>

            {deleteError && (
              <p className="delete-error" role="alert">
                {deleteError}
              </p>
            )}

            <div className="delete-confirmation-actions">
              <button
                type="button"
                className="delete-cancel-button"
                onClick={() => {
                  setDeleteScreenshotId(null);
                  setDeleteError("");
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                className="delete-confirm-button"
                onClick={handleDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Screenshot preview */}
      {selectedScreenshot && (
        <div
          className="preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-title"
          onClick={() => setSelectedScreenshot(null)}
        >
          <div
            className="preview-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="preview-close"
              aria-label="Close screenshot preview"
              onClick={() => setSelectedScreenshot(null)}
            >
              ×
            </button>

            <div className="preview-image-panel">
              <img
                src={selectedScreenshot.imageUrl}
                alt={selectedScreenshot.title ?? "Screenshot"}
                className="preview-image"
              />
            </div>

            <aside className="preview-details">

              <h2 id="preview-title" className="preview-title">
                {titleFor(selectedScreenshot)}
              </h2>

              <p className="preview-description">
                {descriptionFor(selectedScreenshot)}
              </p>

              {selectedScreenshot.intent && (
                <div className="preview-metadata">
                  <span className="intent-badge">
                    {selectedScreenshot.intent}
                  </span>
                  <span className="intent-badge">
                    {selectedScreenshot.category}
                  </span>
                </div>
              )}

              <div className="preview-metadata">
                <span className="preview-metadata-label">
                  Saved
                </span>
                <span>
                  {new Date(
                    selectedScreenshot.createdAt
                  ).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>
            </aside>
          </div>
        </div>
      )}

    </main>
  );
}