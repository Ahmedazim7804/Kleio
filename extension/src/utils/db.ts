import { openDB, type DBSchema, type IDBPDatabase } from "idb";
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

interface TrackerDB extends DBSchema {
  visits: {
    key: number;
    value: Visit;
    indexes: {
      "by-domain": string;
      "by-openedAt": number;
      "by-domain-time": [string, number];
      "by-time": number;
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
  return db.add("visits", {
    domain: extractDomain(url),
    url,
    title,
    openedAt,
    closedAt: null,
    parentVisitId: parentVisitId,
  });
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
}

export async function createFocusSpan(
  visitId: number,
  domain: string,
  startedAt: number,
  endedAt: number,
): Promise<number> {
  const db = await getDB();
  return db.add("focusSpans", {
    visitId,
    domain,
    startedAt,
    endedAt,
  });
}

export async function closeOrphanedVisits(
  heartbeatTimestamp: number,
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction("visits", "readwrite");

  let cursor = await tx.store.openCursor();
  while (cursor) {
    const visit = cursor.value;
    if (visit.closedAt === null && visit.openedAt <= heartbeatTimestamp) {
      await cursor.update({
        ...visit,
        closedAt: heartbeatTimestamp,
      });
    }
    cursor = await cursor.continue();
  }

  await tx.done;
}
