import { getDB } from "./db";
import {
  enqueueSync,
  failState,
  syncBackfilled,
  syncConfig,
  syncPending,
  syncStatus,
  type SyncPending,
} from "./sync-config";

const CHUNK_SIZE = 50;
let syncTimer: ReturnType<typeof setTimeout> | null = null;

function mergeUnique(a: number[], b: number[]): number[] {
  return [...new Set([...a, ...b])];
}

function removeIds(source: number[], done: Set<number>): number[] {
  return source.filter((id) => !done.has(id));
}

function chunksOf<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function backfillIfNeeded(): Promise<void> {
  if (await syncBackfilled.getValue()) return;
  const db = await getDB();
  const [visits, spans, pages, screenshots, pending] = await Promise.all([
    db.getAllKeys("visits"),
    db.getAllKeys("focusSpans"),
    db.getAllKeys("pages"),
    db.getAllKeys("screenshots"),
    syncPending.getValue(),
  ]);
  await syncPending.setValue({
    visits: mergeUnique(pending.visits, visits),
    spans: mergeUnique(pending.spans, spans),
    pages: mergeUnique(pending.pages, pages),
    screenshots: mergeUnique(pending.screenshots, screenshots),
  });
  await syncBackfilled.setValue(true);
}

async function dropHandled(done: Partial<Record<keyof SyncPending, Set<number>>>): Promise<void> {
  const cur = await syncPending.getValue();
  await syncPending.setValue({
    visits: done.visits ? removeIds(cur.visits, done.visits) : cur.visits,
    spans: done.spans ? removeIds(cur.spans, done.spans) : cur.spans,
    pages: done.pages ? removeIds(cur.pages, done.pages) : cur.pages,
    screenshots: done.screenshots
      ? removeIds(cur.screenshots, done.screenshots)
      : cur.screenshots,
  });
}

async function runSync(): Promise<void> {
  const cfg = await syncConfig.getValue();
  const base = cfg.serverUrl.trim().replace(/\/+$/, "");
  const token = cfg.token.trim();
  if (!base || !token) {
    await syncStatus.setValue("unconfigured");
    return;
  }

  await backfillIfNeeded();

  const snapshot = await syncPending.getValue();
  const hasPending =
    snapshot.visits.length > 0 ||
    snapshot.spans.length > 0 ||
    snapshot.pages.length > 0 ||
    snapshot.screenshots.length > 0;

  if (!hasPending) {
    await syncStatus.setValue("synced");
    return;
  }

  await syncStatus.setValue("syncing");
  const db = await getDB();
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  // Load records for the snapshot, pruning IDs that no longer exist in IndexedDB.
  const missingVisits = new Set<number>();
  const visits: Array<{
    local_id: number;
    domain: string;
    url: string;
    title: string;
    opened_at: number;
    closed_at: number | null;
    parent_local_id: number | null;
  }> = [];
  for (const id of snapshot.visits) {
    const v = await db.get("visits", id);
    if (!v) {
      missingVisits.add(id);
      continue;
    }
    visits.push({
      local_id: id,
      domain: v.domain,
      url: v.url,
      title: v.title,
      // webNavigation timestamps are fractional; server wants integer ms.
      opened_at: Math.round(v.openedAt),
      closed_at: v.closedAt === null ? null : Math.round(v.closedAt),
      parent_local_id: v.parentVisitId,
    });
  }

  const missingSpans = new Set<number>();
  const spans: Array<{
    local_id: number;
    visit_local_id: number;
    domain: string;
    started_at: number;
    ended_at: number;
  }> = [];
  for (const id of snapshot.spans) {
    const s = await db.get("focusSpans", id);
    if (!s) {
      missingSpans.add(id);
      continue;
    }
    spans.push({
      local_id: id,
      visit_local_id: s.visitId,
      domain: s.domain,
      started_at: s.startedAt,
      ended_at: s.endedAt,
    });
  }

  const missingPages = new Set<number>();
  const pages: Array<{
    visit_local_id: number;
    title: string;
    description: string;
    markdown: string;
    content: string;
    dom: string;
  }> = [];
  for (const id of snapshot.pages) {
    const p = await db.get("pages", id);
    if (!p) {
      missingPages.add(id);
      continue;
    }
    pages.push({
      visit_local_id: p.visitId,
      title: p.title,
      description: p.description,
      markdown: p.markdown,
      content: p.content,
      dom: p.dom,
    });
  }

  if (missingVisits.size > 0 || missingSpans.size > 0 || missingPages.size > 0) {
    await dropHandled({
      visits: missingVisits,
      spans: missingSpans,
      pages: missingPages,
    });
  }

  // Send visits first in chunks so all parents/visits exist before spans & pages.
  for (const chunk of chunksOf(visits, CHUNK_SIZE)) {
    try {
      const res = await fetch(`${base}/sync`, {
        method: "POST",
        headers,
        body: JSON.stringify({ visits: chunk, focus_spans: [], pages: [] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        await syncStatus.setValue(failState(res.status));
        return;
      }
      const data = (await res.json()) as { synced_visit_ids: number[] };
      await dropHandled({ visits: new Set(data.synced_visit_ids) });
    } catch {
      await syncStatus.setValue("offline");
      return;
    }
  }

  const spanChunks = chunksOf(spans, CHUNK_SIZE);
  const pageChunks = chunksOf(pages, CHUNK_SIZE);
  const totalBatches = Math.max(spanChunks.length, pageChunks.length);

  for (let i = 0; i < totalBatches; i++) {
    try {
      const res = await fetch(`${base}/sync`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          visits: [],
          focus_spans: spanChunks[i] ?? [],
          pages: pageChunks[i] ?? [],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        await syncStatus.setValue(failState(res.status));
        return;
      }
      const data = (await res.json()) as {
        synced_span_ids: number[];
        synced_page_visit_ids: number[];
      };
      await dropHandled({
        spans: new Set(data.synced_span_ids),
        pages: new Set(data.synced_page_visit_ids),
      });
    } catch {
      await syncStatus.setValue("offline");
      return;
    }
  }

  // Upload pending screenshots now that visits are synced.
  const afterBatch = await syncPending.getValue();
  const stillPendingVisits = new Set(afterBatch.visits);
  const doneShots = new Set<number>();

  for (const visitId of snapshot.screenshots) {
    if (stillPendingVisits.has(visitId)) continue;
    const shot = await db.get("screenshots", visitId);
    if (!shot) {
      doneShots.add(visitId);
      continue;
    }
    const form = new FormData();
    form.append("visit_local_id", String(visitId));
    form.append("file", shot.screenshot, `${visitId}.jpg`);

    try {
      const res = await fetch(`${base}/sync/screenshot`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        doneShots.add(visitId);
      } else if (res.status !== 404) {
        await dropHandled({ screenshots: doneShots });
        await syncStatus.setValue(failState(res.status));
        return;
      }
    } catch {
      await dropHandled({ screenshots: doneShots });
      await syncStatus.setValue("offline");
      return;
    }
  }

  if (doneShots.size > 0) {
    await dropHandled({ screenshots: doneShots });
  }

  await syncStatus.setValue("synced");
}

export function syncNow(): Promise<void> {
  return enqueueSync(runSync);
}

export function scheduleSync(delayMs = 1500): void {
  if (syncTimer !== null) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncNow();
  }, delayMs);
}
