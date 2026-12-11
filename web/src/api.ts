interface PageRef {
  id: number;
  title: string;
  domain: string;
  url: string;
  opened_at: number;
  focus_ms: number;
}

export type TrailRef = PageRef;

export interface TrailNode extends PageRef {
  total_focus_ms: number;
  children: TrailNode[];
}

export interface VisitSummary extends PageRef {
  has_screenshot: boolean;
  snippet: string;
}

export interface VisitDetail extends PageRef {
  client_name: string;
  closed_at: number | null;
  focus_spans: unknown[];
  has_screenshot: boolean;
  has_dom: boolean;
  description: string;
  markdown: string;
  parent: TrailRef | null;
  children: TrailRef[];
}

export interface TimelineVisit {
  id: number;
  title: string;
  domain: string;
  url: string;
  opened_at: number;
  closed_at: number | null;
  focus_spans: { started_at: number; ended_at: number }[];
}

export interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
}

export interface Client {
  id: string;
  name: string;
  created_at: number;
  last_seen_at: number | null;
  revoked_at: number | null;
}

export type StatsRange = "today" | "7d" | "30d" | "all";

export interface Stats {
  total_focus_ms: number;
  visits_count: number;
  deep_reads_count: number;
  avg_focus_ms: number;
  top_domains: { domain: string; focus_ms: number; visit_count: number }[];
  daily_focus: { day: string; focus_ms: number; visit_count: number }[];
  hourly_focus: { hour: number; focus_ms: number }[];
  clients: { id: string; name: string; focus_ms: number; visit_count: number }[];
}

export interface StorageStats {
  visits_count: number;
  screenshots_count: number;
  dom_count: number;
  db_bytes: number;
  screenshots_bytes: number;
  dom_bytes: number;
}

let onUnauthorized = () => {};

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

async function request<T>(path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: body && { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });

  if (res.status === 401 && path !== "/auth/login") onUnauthorized();

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }

  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  authStatus: () => request<AuthStatus>("/auth/status"),
  setup: (password: string) => request("/auth/setup", "POST", { password }),
  login: (password: string) => request("/auth/login", "POST", { password }),
  logout: () => request("/auth/logout", "POST"),

  listClients: () => request<Client[]>("/auth/clients"),
  createClient: (name: string) => request<{ token: string }>("/auth/clients", "POST", { name }),
  revokeClient: (id: string, purge: boolean) =>
    request(`/auth/clients/${id}?purge=${purge}`, "DELETE"),

  // Empty and zero filters are left out of the query string.
  listVisits: (params: Record<string, string | number | undefined>) => {
    const used = Object.entries(params).filter(([, value]) => value);
    const query = new URLSearchParams(used.map(([key, value]) => [key, String(value)]));
    return request<{ items: VisitSummary[]; total: number; domains: string[] }>(`/visits?${query}`);
  },
  getVisit: (id: number) => request<VisitDetail>(`/visits/${id}`),
  deleteVisit: (id: number) => request(`/visits/${id}`, "DELETE"),
  listTrails: () => request<TrailNode[]>("/trails"),
  getTimeline: (from: number, to: number) => request<TimelineVisit[]>(`/timeline?from_ms=${from}&to_ms=${to}`),
  getStats: (range: StatsRange) => request<Stats>(`/stats?range=${range}`),

  getStorageStats: () => request<StorageStats>("/settings/storage"),
  changePassword: (current_password: string, new_password: string) =>
    request("/settings/password", "POST", { current_password, new_password }),
  pruneMedia: (older_than_days: number) =>
    request<{ deleted_screenshots: number; deleted_doms: number }>("/settings/prune", "POST", {
      older_than_days,
      media_only: true,
    }),
};
