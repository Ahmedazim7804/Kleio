const DAY_MS = 86_400_000;

export function todayStartMs() {
  return new Date().setHours(0, 0, 0, 0);
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function formatTimestamp(ms: number) {
  const date = new Date(ms);
  const today = todayStartMs();
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (ms >= today) return `Today, ${time}`;
  if (ms >= today - DAY_MS) return `Yesterday, ${time}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

export function formatDateGroup(ms: number) {
  const today = todayStartMs();
  if (ms >= today) return "Today";
  if (ms >= today - DAY_MS) return "Yesterday";
  if (ms >= today - 6 * DAY_MS) return "Earlier this week";
  return new Date(ms).toLocaleDateString([], { month: "long", year: "numeric" });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
