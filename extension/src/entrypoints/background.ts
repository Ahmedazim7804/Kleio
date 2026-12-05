import {
  closeOrphanedVisits,
  createFocusSpan,
  createVisit,
  updateVisit,
} from "@/utils/db";
import { extractDomain, isIgnoredUrl } from "@/utils/utils";

const tabVisitMap = storage.defineItem<
  Record<string, { visitId: number; url: string }>
>("session:tabVisitMap", { fallback: {} });

const pendingParents = storage.defineItem<Record<string, number>>(
  "session:pendingParents",
  { fallback: {} },
);

const crashCheckpoint = storage.defineItem<{
  lastAlive: number;
  activeFocus: {
    visitId: number;
    domain: string;
    since: number;
  } | null;
} | null>("local:crashCheckpoint", { fallback: null });

const activeFocus = storage.defineItem<{
  tabId: number;
  visitId: number;
  domain: string;
  since: number;
} | null>("session:activeFocus", { fallback: null });

async function getTabReferrer(tabId: number): Promise<string> {
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId },
      func: () => document.referrer,
    });
    return results[0]?.result ?? "";
  } catch {
    return "";
  }
}

let queue = Promise.resolve();

const enqueue = (fn: () => Promise<void>) => {
  queue = queue.then(fn).catch((err) => console.error("[Tracker]", err));
  return queue;
};

export default defineBackground(async () => {
  browser.runtime.onStartup.addListener(() => {
    enqueue(async () => {
      const checkpoint = await crashCheckpoint.getValue();
      const fallbackTime = checkpoint?.lastAlive ?? Date.now();

      // 1. Recover any in-flight FocusSpan that wasn't flushed before a crash
      if (
        checkpoint?.activeFocus &&
        checkpoint.lastAlive > checkpoint.activeFocus.since
      ) {
        await createFocusSpan(
          checkpoint.activeFocus.visitId,
          checkpoint.activeFocus.domain,
          checkpoint.activeFocus.since,
          checkpoint.lastAlive,
        );
      }

      // 2. Close any tabs that remained open when the browser closed/crashed
      await closeOrphanedVisits(fallbackTime);

      // 3. Reset checkpoint for the new browser session
      await crashCheckpoint.setValue(null);
    });
  });

  async function closeVisit(visitId: number, timestamp: number) {
    await updateVisit(visitId, { closedAt: timestamp });
  }

  async function flushFocus(timestamp: number) {
    const focus = await activeFocus.getValue();
    if (!focus) return;

    if (timestamp > focus.since) {
      await createFocusSpan(
        focus.visitId,
        focus.domain,
        focus.since,
        timestamp,
      );
    }

    await activeFocus.setValue(null);
    await crashCheckpoint.setValue({
      lastAlive: timestamp,
      activeFocus: null,
    });
  }

  async function startFocusForTab(tabId: number, timestamp: number) {
    await flushFocus(timestamp);

    const idleState = await browser.idle.queryState(60);
    if (idleState !== "active") return;

    const tab = await browser.tabs.get(tabId).catch(() => null);
    if (!tab || !tab.active) return;

    const win = await browser.windows.get(tab.windowId).catch(() => null);
    if (!win || !win.focused) return;

    const map = await tabVisitMap.getValue();
    const visit = map[tabId];
    if (!visit) return;

    await activeFocus.setValue({
      tabId,
      visitId: visit.visitId,
      domain: extractDomain(visit.url),
      since: timestamp,
    });

    await crashCheckpoint.setValue({
      lastAlive: timestamp,
      activeFocus: {
        visitId: visit.visitId,
        domain: extractDomain(visit.url),
        since: timestamp,
      },
    });
  }

  browser.webNavigation.onCompleted.addListener((details) => {
    if (details.frameId !== 0) return;
    if (isIgnoredUrl(details.url)) return;
    console.log(`[Standard Navigation] ${details.url}`);

    enqueue(async () => {
      const map = await tabVisitMap.getValue();
      const pending = await pendingParents.getValue();
      const tab = await browser.tabs.get(details.tabId).catch(() => null);
      const oldVisit = map[details.tabId];

      if (oldVisit?.url === details.url) return;
      let parentVisitId: number | null = null;

      if (oldVisit) {
        // Same-tab navigation: link only if there is a referrer
        const referrer = await getTabReferrer(details.tabId);
        parentVisitId = referrer ? oldVisit.visitId : null;
        await closeVisit(oldVisit.visitId, details.timeStamp);
      } else if (pending[details.tabId] !== undefined) {
        // TODO: A -> B, stopped load, then manually typed in url bar => incorrectly marked parent. Should check the referrer in this case also.
        // Brand-new tab opened from another tab
        parentVisitId = pending[details.tabId] ?? null;
        delete pending[details.tabId];
        await pendingParents.setValue(pending);
      }

      const newVisitId = await createVisit(
        details.url,
        tab?.title,
        details.timeStamp,
        parentVisitId,
      );

      map[details.tabId] = { url: details.url, visitId: newVisitId };
      await tabVisitMap.setValue(map);

      const focus = await activeFocus.getValue();
      if (focus?.tabId === details.tabId || tab?.active) {
        await startFocusForTab(details.tabId, details.timeStamp);
      }
    });
  });

  browser.webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (details.frameId !== 0) return;
    if (isIgnoredUrl(details.url)) return;
    console.log(`[SPA Navigation] ${details.url}`);

    enqueue(async () => {
      const map = await tabVisitMap.getValue();
      const tab = await browser.tabs.get(details.tabId).catch(() => null);
      const oldVisit = map[details.tabId];

      // page goes to the same url
      if (oldVisit?.url === details.url) return;

      if (oldVisit !== undefined)
        await closeVisit(oldVisit.visitId, details.timeStamp);

      const referrer = oldVisit && oldVisit?.url;
      const parentVisitId = referrer ? oldVisit.visitId : null;

      const newVisitId = await createVisit(
        details.url,
        tab?.title,
        details.timeStamp,
        parentVisitId,
      );

      map[details.tabId] = { url: details.url, visitId: newVisitId };
      await tabVisitMap.setValue(map);
      const focus = await activeFocus.getValue();
      if (focus?.tabId === details.tabId || tab?.active) {
        await startFocusForTab(details.tabId, details.timeStamp);
      }
    });
  });

  browser.webNavigation.onCreatedNavigationTarget.addListener((details) => {
    if (isIgnoredUrl(details.url) && details.url !== "about:blank") return;
    enqueue(async () => {
      const map = await tabVisitMap.getValue();
      const sourceVisit = map[details.sourceTabId];
      if (!sourceVisit) return;

      const pending = await pendingParents.getValue();
      pending[details.tabId] = sourceVisit.visitId;
      await pendingParents.setValue(pending);
    });
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    enqueue(async () => {
      const now = Date.now();

      // 1. Flush active focus if this closed tab was being viewed
      const focus = await activeFocus.getValue();
      if (focus?.tabId === tabId) {
        await flushFocus(now);
      }

      // 2. Close the visit in db and remove from map
      const map = await tabVisitMap.getValue();
      const existing = map[tabId];
      if (existing) {
        await closeVisit(existing.visitId, now);
        delete map[tabId];
        await tabVisitMap.setValue(map);
      }

      // 3. Clean up in pendingParent map
      const pending = await pendingParents.getValue();
      if (pending[tabId] !== undefined) {
        delete pending[tabId];
        await pendingParents.setValue(pending);
      }
    });
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!changeInfo.title) return;
    enqueue(async () => {
      const map = await tabVisitMap.getValue();
      const current = map[tabId];
      if (!current) return;
      if (tab.url && tab.url !== current.url) return;
      await updateVisit(current.visitId, { title: changeInfo.title });
    });
  });

  // --- Active Focus Listeners ---

  browser.tabs.onActivated.addListener(({ tabId }) => {
    enqueue(async () => {
      await startFocusForTab(tabId, Date.now());
    });
  });

  browser.windows.onFocusChanged.addListener((windowId) => {
    enqueue(async () => {
      const now = Date.now();
      if (windowId === browser.windows.WINDOW_ID_NONE) {
        await flushFocus(now);
        return;
      }

      const [activeTab] = await browser.tabs.query({
        active: true,
        windowId,
      });
      if (activeTab?.id !== undefined) {
        await startFocusForTab(activeTab.id, now);
      } else {
        await flushFocus(now);
      }
    });
  });

  browser.idle.setDetectionInterval(60);
  browser.idle.onStateChanged.addListener((newState) => {
    enqueue(async () => {
      const now = Date.now();
      if (newState === "active") {
        const [activeTab] = await browser.tabs.query({
          active: true,
          lastFocusedWindow: true,
        });
        if (activeTab?.id !== undefined) {
          await startFocusForTab(activeTab.id, now);
        }
      } else {
        await flushFocus(now);
      }
    });
  });

  browser.alarms.get("heartbeat").then((existing) => {
    if (!existing) {
      browser.alarms.create("heartbeat", { periodInMinutes: 1 });
    }
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== "heartbeat") return;
    enqueue(async () => {
      const now = Date.now();
      const focus = await activeFocus.getValue();

      await crashCheckpoint.setValue({
        lastAlive: now,
        activeFocus: focus
          ? { visitId: focus.visitId, domain: focus.domain, since: focus.since }
          : null,
      });
    });
  });
});
