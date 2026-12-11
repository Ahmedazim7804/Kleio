import { useEffect, useState, type FormEvent } from "react";

import type { AuthFeedback } from "../hooks/useSyncConnection";

interface AuthCardProps {
  serverUrl: string;
  token: string;
  saving: boolean;
  feedback: AuthFeedback | null;
  onSave: (serverUrl: string, token: string) => Promise<void>;
  onClear: (serverUrl: string) => Promise<void>;
}

export function AuthCard({
  serverUrl,
  token,
  saving,
  feedback,
  onSave,
  onClear,
}: AuthCardProps) {
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [tokenInput, setTokenInput] = useState(token);

  useEffect(() => {
    setUrlInput(serverUrl);
    setTokenInput(token);
  }, [serverUrl, token]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(urlInput, tokenInput);
  };

  return (
    <section className="page-card" aria-label="Server connection">
      <h1 className="page-title">Server &amp; Pairing</h1>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field-label">Server URL</span>
          <input
            type="url"
            className="field-input"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            required
          />
        </label>

        <label className="field">
          <span className="field-label">Client Token</span>
          <input
            type="password"
            className="field-input"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="kl_..."
          />
        </label>

        {feedback && (
          <div className={`auth-message is-${feedback.kind}`}>
            {feedback.text}
          </div>
        )}

        <div className="auth-actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Checking…" : "Save & Verify"}
          </button>
          {tokenInput && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onClear(urlInput)}
            >
              Clear
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
