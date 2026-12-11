export interface SyncConfig {
  serverUrl: string;
  token: string;
}

export const syncConfig = storage.defineItem<SyncConfig>("local:syncConfig", {
  fallback: {
    serverUrl: "",
    token: "",
  },
});
