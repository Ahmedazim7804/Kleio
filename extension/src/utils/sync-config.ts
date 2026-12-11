export type SyncState =
  | "syncing"
  | "synced"
  | "offline" // server not reachable
  | "error" // server reachable but refused the data
  | "unconfigured"; // no URL or token, or token rejected

export const failState = (httpStatus: number): SyncState =>
  httpStatus === 401 ? "unconfigured" : "error";

export interface SyncConfig {
  serverUrl: string;
  token: string;
}

export interface SyncPending {
  visits: number[];
  spans: number[];
  pages: number[];
  screenshots: number[];
}

export type SyncBucket = keyof SyncPending;

const DEFAULT_CONFIG: SyncConfig = { serverUrl: "", token: "" };
const DEFAULT_PENDING: SyncPending = {
  visits: [],
  spans: [],
  pages: [],
  screenshots: [],
};

export const syncConfig = storage.defineItem<SyncConfig>("local:syncConfig", {
  fallback: DEFAULT_CONFIG,
});

export const syncStatus = storage.defineItem<SyncState>("local:syncStatus", {
  fallback: "unconfigured",
});

export const syncPending = storage.defineItem<SyncPending>("local:syncPending", {
  fallback: DEFAULT_PENDING,
});

export const syncBackfilled = storage.defineItem<boolean>("local:syncBackfilled", {
  fallback: false,
});

let syncChain = Promise.resolve();

export function enqueueSync(fn: () => Promise<void>): Promise<void> {
  syncChain = syncChain.then(fn).catch((err) => console.error("[Sync]", err));
  return syncChain;
}

export function markDirty(bucket: SyncBucket, ids: number | number[]): void {
  const list = Array.isArray(ids) ? ids : [ids];
  if (list.length === 0) return;
  void enqueueSync(async () => {
    const pending = await syncPending.getValue();
    const next = new Set(pending[bucket]);
    let changed = false;
    for (const id of list) {
      if (!next.has(id)) {
        next.add(id);
        changed = true;
      }
    }
    if (changed) {
      await syncPending.setValue({ ...pending, [bucket]: [...next] });
    }
  });
}
