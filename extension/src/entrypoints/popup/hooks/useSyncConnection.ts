import { useCallback, useEffect, useState } from "react";

import {
  failState,
  syncConfig,
  syncStatus,
  type SyncState,
} from "@/utils/sync-config";

export type { SyncState };

export interface AuthFeedback {
  kind: "ok" | "error";
  text: string;
}

function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

async function checkConnection(
  url: string,
  token: string,
): Promise<{ state: SyncState; error?: string }> {
  const base = normalizeServerUrl(url);
  if (!base) return { state: "unconfigured", error: "Server URL is empty." };
  if (!token.trim()) return { state: "unconfigured", error: "Token is empty." };

  try {
    const res = await fetch(`${base}/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) return { state: "synced" };
    return {
      state: failState(res.status),
      error:
        res.status === 401
          ? "Invalid token (401)."
          : `Server error (${res.status}).`,
    };
  } catch {
    return { state: "offline", error: "Server unreachable." };
  }
}

export function useSyncConnection() {
  const [syncState, setSyncState] = useState<SyncState>("syncing");
  const [serverUrl, setServerUrl] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);

  useEffect(() => {
    syncConfig.getValue().then(async (cfg) => {
      setServerUrl(cfg.serverUrl);
      setToken(cfg.token);
      const { state } = await checkConnection(cfg.serverUrl, cfg.token);
      setSyncState(state);
    });
    return syncStatus.watch((next) => {
      setSyncState(next);
    });
  }, []);

  const save = useCallback(async (rawUrl: string, rawToken: string) => {
    setSaving(true);
    setSyncState("syncing");
    setFeedback(null);

    const nextUrl = normalizeServerUrl(rawUrl);
    const nextToken = rawToken.trim();
    await syncConfig.setValue({ serverUrl: nextUrl, token: nextToken });
    setServerUrl(nextUrl);
    setToken(nextToken);

    const { state, error } = await checkConnection(nextUrl, nextToken);
    setSyncState(state);
    setSaving(false);

    setFeedback(
      state === "synced"
        ? { kind: "ok", text: "Synced." }
        : { kind: "error", text: error ?? "Offline." },
    );
  }, []);

  const clear = useCallback(async (rawUrl: string) => {
    const nextUrl = normalizeServerUrl(rawUrl);
    await syncConfig.setValue({ serverUrl: nextUrl, token: "" });
    setToken("");
    setSyncState("unconfigured");
    setFeedback(null);
  }, []);

  return {
    syncState,
    serverUrl,
    token,
    saving,
    feedback,
    save,
    clear,
  };
}
