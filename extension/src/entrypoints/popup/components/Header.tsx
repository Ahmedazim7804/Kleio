import logoUrl from "@/assets/logo.svg";

import type { SyncState } from "../hooks/useSyncConnection";

const STATUS_LABELS: Record<SyncState, string> = {
  syncing: "Syncing",
  synced: "Synced",
  offline: "Offline",
  error: "Sync failed",
  unconfigured: "Not connected",
};

interface HeaderProps {
  syncState: SyncState;
  showAuth: boolean;
  onToggleAuth: () => void;
}

export function Header({ syncState, showAuth, onToggleAuth }: HeaderProps) {
  return (
    <header className="header">
      <div className="brand">
        <img
          src={logoUrl}
          alt="Kleio logo"
          className="brand-mark"
          width={20}
          height={20}
        />
        <span className="brand-name">Kleio</span>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="status-pill"
          onClick={onToggleAuth}
        >
          <span
            className={`status-dot ${syncState === "synced" ? "is-ok" : "is-warn"}`}
            aria-hidden="true"
          />
          <span>{STATUS_LABELS[syncState]}</span>
        </button>

        <button
          type="button"
          className={`icon-btn${showAuth ? " is-active" : ""}`}
          aria-label="Server and authentication settings"
          onClick={onToggleAuth}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="7.5" cy="15.5" r="4.5" />
            <path d="m21 2-9.6 9.6" />
            <path d="m15.5 7.5 3 3L22 7l-3-3" />
          </svg>
        </button>
      </div>
    </header>
  );
}
