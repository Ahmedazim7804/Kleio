import {
  closeOrphanedVisits,
  closeVisit,
  createPageContent,
  createScreenshot,
  createVisit,
  endSpan,
  startSpan,
  updateVisit,
  type Page,
} from "./db";
import { extractDomain, isIgnoredUrl } from "./utils";

export const IDLE_SECONDS = 60;
export const HEARTBEAT_MINUTES = 1;
const SCREENSHOT_DELAY_MS = 1000;
const MAX_GAP_MS = 3 * 60_000;

type State = {
  tabs: Record<number, { visitId: number; url: string }>;
  openedFrom: Record<number, number>;
  fresh: Record<number, boolean>; // last load was typed/bookmark, not a link
  focus: { visitId: number; spanId: number; extendedAt: number } | null;
  hidden: Record<number, boolean>;
};

export const state = storage.defineItem<State>("session:state", {
  fallback: { tabs: {}, openedFrom: {}, fresh: {}, focus: null, hidden: {} },
});
const lastAlive = storage.defineItem<number | null>("local:lastAlive", {
  fallback: null,
});

const FRESH_TRANSITIONS = new Set([
  "typed",
  "auto_bookmark",
  "generated",
  "keyword",
  "keyword_generated",
  "start_page",
]);

export async function noteTransition(tabId: number, transitionType: string) {
  const s = await state.getValue();
  s.fresh[tabId] = FRESH_TRANSITIONS.has(transitionType);
  await state.setValue(s);
}

async function takeScreenshot(tabId: number, url: string, visitId: number) {
  await new Promise((resolve) => setTimeout(resolve, SCREENSHOT_DELAY_MS));
  // skip screenshot if user changed tab.
  const tab = await browser.tabs.get(tabId).catch(() => null);
  if (!tab?.active || tab.url !== url) return;
  const dataUrl = await browser.tabs
    .captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 })
    .catch(() => null);
  if (dataUrl)
    await createScreenshot(visitId, await (await fetch(dataUrl)).blob());
}

export async function navigate(
  tabId: number,
  url: string,
  t: number,
  spa: boolean,
) {
  const s = await state.getValue();
  const old = s.tabs[tabId];
  if (old?.url === url) return;

  if (isIgnoredUrl(url)) {
    // Keep openedFrom: new tabs sometimes load about:blank before final page.
    if (!old) return;
    await closeVisit(old.visitId, t);
    delete s.tabs[tabId];
    await state.setValue(s);
    await syncFocus();
    return;
  }

  const linked = spa || !s.fresh[tabId];
  const parent = linked ? (old?.visitId ?? s.openedFrom[tabId] ?? null) : null;
  delete s.openedFrom[tabId];
  if (old) await closeVisit(old.visitId, t);

  const tab = await browser.tabs.get(tabId).catch(() => null);
  const visitId = await createVisit(url, tab?.title, t, parent);
  s.tabs[tabId] = { url, visitId };
  await state.setValue(s);
  await syncFocus();

  void takeScreenshot(tabId, url, visitId);
}

export async function linkNewTab(sourceTabId: number, tabId: number) {
  const s = await state.getValue();
  const source = s.tabs[sourceTabId];
  if (!source) return;
  s.openedFrom[tabId] = source.visitId;
  await state.setValue(s);
}

export async function closeTab(tabId: number) {
  const s = await state.getValue();
  const visit = s.tabs[tabId];
  if (visit) await closeVisit(visit.visitId, Date.now());
  delete s.tabs[tabId];
  delete s.openedFrom[tabId];
  delete s.fresh[tabId];
  delete s.hidden[tabId];
  await state.setValue(s);
  await syncFocus();
}

export async function setHidden(tabId: number, hidden: boolean) {
  const s = await state.getValue();
  s.hidden[tabId] = hidden;
  await state.setValue(s);
  await syncFocus();
}

export async function updateTitle(
  tabId: number,
  url: string | undefined,
  title: string,
) {
  const visit = (await state.getValue()).tabs[tabId];
  if (!visit || (url && url !== visit.url)) return;
  await updateVisit(visit.visitId, { title });
}

export type PageContentInput = Omit<Page, "visitId" | "markdown"> & {
  markdown?: string;
  url?: string;
};

export async function savePageContent(
  tabId: number,
  { url, ...page }: PageContentInput,
) {
  const visit = (await state.getValue()).tabs[tabId];
  if (!visit || (url && url !== visit.url)) return;
  await createPageContent({ visitId: visit.visitId, ...page });
}

const isMobile =
  /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) ||
  navigator.maxTouchPoints > 0;

async function viewedTab(s: State) {
  const win = await browser.windows?.getLastFocused().catch(() => null);
  if (!isMobile && !win?.focused) return null;
  const [tab] = await browser.tabs.query(
    win?.id !== undefined
      ? { active: true, windowId: win.id }
      : { active: true, currentWindow: true },
  );
  if (tab?.id === undefined) return null;
  const idle =
    (await browser.idle?.queryState(IDLE_SECONDS).catch(() => null)) ??
    "active";
  if (s.hidden[tab.id]) return null;
  if (idle === "locked" || (idle === "idle" && !tab.audible)) return null;
  return s.tabs[tab.id] ?? null;
}

async function stopFocus(s: State, now: number) {
  if (!s.focus) return;
  const slept = now - s.focus.extendedAt > MAX_GAP_MS;
  await endSpan(s.focus.spanId, slept ? s.focus.extendedAt : now);
  s.focus = null;
}

export async function syncFocus() {
  const now = Date.now();
  const s = await state.getValue();
  const viewed = await viewedTab(s);
  if ((s.focus?.visitId ?? null) === (viewed?.visitId ?? null)) return;

  await stopFocus(s, now);
  if (viewed) {
    const spanId = await startSpan(
      viewed.visitId,
      extractDomain(viewed.url),
      now,
    );
    s.focus = { visitId: viewed.visitId, spanId, extendedAt: now };
  }
  await state.setValue(s);
}

export async function heartbeat() {
  const now = Date.now();
  const s = await state.getValue();
  if (s.focus) {
    if (now - s.focus.extendedAt > MAX_GAP_MS) {
      await stopFocus(s, now);
    } else {
      await endSpan(s.focus.spanId, now);
      s.focus.extendedAt = now;
    }
    await state.setValue(s);
  }
  await lastAlive.setValue(now);
  await syncFocus(); // recovers from missed events
}

export async function recover(seedOpenTabs: boolean) {
  const s = await state.getValue();
  const known = new Set(Object.values(s.tabs).map((v) => v.visitId));
  const t = await lastAlive.getValue();
  if (t !== null) await closeOrphanedVisits(t, known);

  if (seedOpenTabs) {
    const now = Date.now();
    for (const tab of await browser.tabs.query({})) {
      if (tab.id === undefined || !tab.url || isIgnoredUrl(tab.url)) continue;
      if (s.tabs[tab.id]) continue;
      const visitId = await createVisit(tab.url, tab.title, now, null);
      s.tabs[tab.id] = { url: tab.url, visitId };
    }
    await state.setValue(s);
  }

  await lastAlive.setValue(Date.now());
  await syncFocus();
}
