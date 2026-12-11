import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { markDirty } from "./sync-config";
import { extractDomain } from "./utils";

const DB_NAME = "tracker";
const DB_VERSION = 1;

export interface Visit {
  id?: number;
  domain: string;
  url: string;
  title: string;
  openedAt: number;
  closedAt: number | null;
  parentVisitId: number | null; // FK -> Visit.id
}

export interface FocusSpan {
  id?: number;
  visitId: number; // FK -> WebsiteVisit.id
  domain: string; // Denormalized for fast queries
  startedAt: number;
  endedAt: number;
}

export interface Page {
  visitId: number;
  dom: string;
  markdown: string;
  content: string;
  title: string;
  description: string;
}

export interface Screenshot {
  visitId: number;
  screenshot: Blob;
}

interface TrackerDB extends DBSchema {
  visits: {
    key: number;
    value: Visit;
    indexes: {
      "by-domain": string;
      "by-openedAt": number;
      "by-domain-time": [string, number];
    };
  };
  focusSpans: {
    key: number;
    value: FocusSpan;
    indexes: {
      "by-visitId": number;
      "by-domain": string;
      "by-startedAt": number;
    };
  };
  pages: {
    key: number;
    value: Page;
  };
  screenshots: {
    key: number;
    value: Screenshot;
  };
}

let dbInstance: Promise<IDBPDatabase<TrackerDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<TrackerDB>> {
  if (!dbInstance) {
    dbInstance = openDB<TrackerDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const visitStore = db.createObjectStore("visits", {
          keyPath: "id",
          autoIncrement: true,
        });
        visitStore.createIndex("by-domain", "domain");
        visitStore.createIndex("by-openedAt", "openedAt");
        visitStore.createIndex("by-domain-time", ["domain", "openedAt"]);

        const spanStore = db.createObjectStore("focusSpans", {
          keyPath: "id",
          autoIncrement: true,
        });
        spanStore.createIndex("by-visitId", "visitId");
        spanStore.createIndex("by-domain", "domain");
        spanStore.createIndex("by-startedAt", "startedAt");

        db.createObjectStore("pages", { keyPath: "visitId" });
        db.createObjectStore("screenshots", { keyPath: "visitId" });
      },
      terminated() {
        dbInstance = null;
      },
    });
  }
  return dbInstance;
}

export async function createVisit(
  url: string,
  title = "",
  openedAt = Date.now(),
  parentVisitId: number | null,
): Promise<number> {
  const db = await getDB();
  const id = await db.add("visits", {
    domain: extractDomain(url),
    url,
    title,
    openedAt,
    closedAt: null,
    parentVisitId: parentVisitId,
  });
  markDirty("visits", id);
  return id;
}

export async function updateVisit(
  visitId: number,
  updates: Partial<Omit<Visit, "id">>,
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction("visits", "readwrite");
  const existing = await tx.store.get(visitId);

  if (existing) {
    await tx.store.put({
      ...existing,
      ...updates,
    });
  }

  await tx.done;
  if (existing) markDirty("visits", visitId);
}

export async function closeVisit(visitId: number, closedAt: number) {
  await updateVisit(visitId, { closedAt });
}

export async function startSpan(
  visitId: number,
  domain: string,
  startedAt: number,
): Promise<number> {
  const db = await getDB();
  const id = await db.add("focusSpans", {
    visitId,
    domain,
    startedAt,
    endedAt: startedAt,
  });
  markDirty("spans", id);
  return id;
}

export async function endSpan(spanId: number, endedAt: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction("focusSpans", "readwrite");
  const span = await tx.store.get(spanId);
  if (span) {
    if (endedAt > span.startedAt) await tx.store.put({ ...span, endedAt });
    else await tx.store.delete(spanId);
  }
  await tx.done;
  if (span) markDirty("spans", spanId);
}

export async function closeOrphanedVisits(
  lastAlive: number,
  keep: Set<number>,
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction("visits", "readwrite");
  const closedIds: number[] = [];

  let cursor = await tx.store.openCursor();
  while (cursor) {
    const visit = cursor.value;
    if (visit.closedAt === null && !keep.has(visit.id!)) {
      await cursor.update({
        ...visit,
        closedAt: Math.max(visit.openedAt, lastAlive),
      });
      if (visit.id !== undefined) closedIds.push(visit.id);
    }
    cursor = await cursor.continue();
  }

  await tx.done;
  markDirty("visits", closedIds);
}

export async function createPageContent(
  page: Omit<Page, "markdown"> & { markdown?: string },
): Promise<number> {
  const db = await getDB();
  const visitId = await db.put("pages", {
    ...page,
    markdown: page.markdown ?? "",
  });
  markDirty("pages", visitId);
  return visitId;
}

export async function createScreenshot(visitId: number, screenshot: Blob) {
  const db = await getDB();
  await db.put("screenshots", { visitId, screenshot });
  markDirty("screenshots", visitId);
}
