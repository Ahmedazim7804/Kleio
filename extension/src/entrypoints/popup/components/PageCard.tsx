import type { Page, Visit } from "@/utils/db";

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function buildSnippet(page: Page | null): string {
  if (!page) return "";
  const body = page.markdown
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_`>]+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const desc = page.description.trim();
  if (desc && body && !body.startsWith(desc)) return `${desc}\n\n${body}`;
  return body || desc;
}

interface PageCardProps {
  loading: boolean;
  ignored: boolean;
  tabUrl: string;
  visit: Visit | null;
  page: Page | null;
  focusMs: number;
  shotUrl: string | null;
}

export function PageCard({
  loading,
  ignored,
  tabUrl,
  visit,
  page,
  focusMs,
  shotUrl,
}: PageCardProps) {
  if (loading) {
    return <section className="page-card" aria-label="Current page" />;
  }

  if (ignored || !visit) {
    return (
      <section className="page-card is-empty" aria-label="Ignored page">
        <div className="ignored-state">
          <svg
            className="ignored-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10.7 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a16.8 16.8 0 0 1-3.1 4.2" />
            <path d="M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 5.4-1.5" />
            <path d="M14.1 14.1a3 3 0 0 1-4.2-4.2" />
            <line x1="2" y1="2" x2="22" y2="22" />
          </svg>
          <span className="ignored-title">Page Excluded</span>
          {tabUrl && <span className="ignored-url">{tabUrl}</span>}
        </div>
      </section>
    );
  }

  const timeOnPage = formatDuration(
    (visit.closedAt ?? Date.now()) - visit.openedAt,
  );
  const focusTime = formatDuration(focusMs);
  const captureStatus =
    page && shotUrl ? "Captured" : page || shotUrl ? "Partial" : "Capturing…";
  const snippet = buildSnippet(page);

  return (
    <section className="page-card" aria-label="Current page">
      <div className="page-head">
        <h1 className="page-title">
          {page?.title || visit.title || visit.url}
        </h1>
        <span className="capture-pill" role="status" aria-live="polite">
          <span
            className={`captured-dot${page && shotUrl ? " is-ready" : ""}`}
            aria-hidden="true"
          />
          <span>{captureStatus}</span>
        </span>
      </div>
      <p className="page-domain">{visit.domain}</p>

      <div className="time-row">
        <div className="time-col">
          <span className="time-caption">Time on page</span>
          <span className="time-value">{timeOnPage}</span>
        </div>
        <div className="time-col">
          <span className="time-caption">Focus time</span>
          <span className="time-value">{focusTime}</span>
        </div>
      </div>

      <div
        className={`preview-frame${shotUrl ? " has-shot" : " shimmer"}`}
        aria-label="Page preview"
      >
        {shotUrl && (
          <a
            href={shotUrl}
            className="preview-shot-link"
            title="Open full screenshot in new tab"
            onClick={(e) => {
              e.preventDefault();
              browser.tabs.create({ url: shotUrl });
            }}
          >
            <img src={shotUrl} alt="Page screenshot" className="preview-shot" />
          </a>
        )}
      </div>

      <div className="snippet-block">
        <span className="snippet-label">Saved snippet</span>
        {!page ? (
          <div className="snippet-skeleton" aria-hidden="true">
            <span className="skeleton-line shimmer" style={{ width: "92%" }} />
            <span className="skeleton-line shimmer" style={{ width: "100%" }} />
            <span className="skeleton-line shimmer" style={{ width: "86%" }} />
            <span className="skeleton-line shimmer" style={{ width: "64%" }} />
          </div>
        ) : (
          snippet && <p className="snippet-copy">{snippet}</p>
        )}
      </div>
    </section>
  );
}
