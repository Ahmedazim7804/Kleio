import {
  closeTab,
  heartbeat,
  HEARTBEAT_MINUTES,
  IDLE_SECONDS,
  linkNewTab,
  navigate,
  noteTransition,
  recover,
  syncFocus,
  updateTitle,
} from "@/utils/tracker";

import { savePageContent } from "@/utils/page-content";

let queue = Promise.resolve();
const enqueue = (fn: () => Promise<void>) => {
  queue = queue.then(fn).catch((err) => console.error("[Tracker]", err));
};

export default defineBackground(() => {
  const onNav =
    (spa: boolean) =>
    (d: { frameId: number; tabId: number; url: string; timeStamp: number }) => {
      if (d.frameId !== 0) return;
      enqueue(() => navigate(d.tabId, d.url, d.timeStamp, spa));
    };
  const sync = () => enqueue(syncFocus);

  browser.webNavigation.onDOMContentLoaded.addListener(onNav(false));
  // for trakcing page transition type
  browser.webNavigation.onCommitted.addListener((d) => {
    if (d.frameId === 0)
      enqueue(() => noteTransition(d.tabId, d.transitionType));
  });
  // for spa
  browser.webNavigation.onHistoryStateUpdated.addListener(onNav(true));
  // for open in new tab
  browser.webNavigation.onCreatedNavigationTarget.addListener((d) =>
    enqueue(() => linkNewTab(d.sourceTabId, d.tabId)),
  );

  browser.tabs.onRemoved.addListener((tabId) => enqueue(() => closeTab(tabId)));
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.title) enqueue(() => updateTitle(tabId, tab.url, info.title!));
    if (info.audible !== undefined) sync();
  });

  browser.tabs.onActivated.addListener(sync);
  browser.windows.onFocusChanged.addListener(sync);
  browser.idle.setDetectionInterval(IDLE_SECONDS);
  browser.idle.onStateChanged.addListener(sync);

  browser.runtime.onStartup.addListener(() => enqueue(() => recover(false)));
  browser.runtime.onInstalled.addListener(() => enqueue(() => recover(true)));

  browser.alarms.get("heartbeat").then((existing) => {
    if (!existing)
      browser.alarms.create("heartbeat", {
        periodInMinutes: HEARTBEAT_MINUTES,
      });
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "heartbeat") enqueue(heartbeat);
  });

  // COMMUNICATION
  browser.runtime.onMessage.addListener(async (msg, sender) => {
    const tabId = sender.tab?.id;
    if (tabId === undefined) {
      console.error(`[Background] Message '${msg.type}' ignored: No tabId`);
      return;
    }

    if (msg.type === "pagecontent")
      enqueue(() => savePageContent({ tabId, data: msg.data }));
  });
});
