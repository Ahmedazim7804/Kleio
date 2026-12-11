import { useEffect, useRef, useState } from "react";

import { getDB, type Page, type Visit } from "@/utils/db";
import { state } from "@/utils/tracker";
import { isIgnoredUrl } from "@/utils/utils";

export interface ActiveVisitState {
  loading: boolean;
  ignored: boolean;
  tabUrl: string;
  visit: Visit | null;
  page: Page | null;
  focusMs: number;
  shotUrl: string | null;
}

export function useActiveVisit(): ActiveVisitState {
  const [loading, setLoading] = useState(true);
  const [ignored, setIgnored] = useState(false);
  const [tabUrl, setTabUrl] = useState("");
  const [visit, setVisit] = useState<Visit | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [focusMs, setFocusMs] = useState(0);
  const [shotUrl, setShotUrl] = useState<string | null>(null);

  const shotFor = useRef<number | null>(null);
  const shotUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const revokeShot = () => {
      if (shotUrlRef.current) {
        URL.revokeObjectURL(shotUrlRef.current);
        shotUrlRef.current = null;
      }
    };

    const clear = () => {
      setVisit(null);
      setPage(null);
      setFocusMs(0);
      revokeShot();
      setShotUrl(null);
      shotFor.current = null;
    };

    const load = async () => {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      const currentUrl = tab?.url ?? "";
      setTabUrl(currentUrl);

      if (isIgnoredUrl(currentUrl)) {
        setIgnored(true);
        clear();
        setLoading(false);
        return;
      }

      setIgnored(false);
      const visitId =
        tab?.id === undefined
          ? undefined
          : (await state.getValue()).tabs[tab.id]?.visitId;

      if (visitId === undefined) {
        clear();
        setLoading(false);
        return;
      }

      const db = await getDB();
      const [v, p, spans, shot] = await Promise.all([
        db.get("visits", visitId),
        db.get("pages", visitId),
        db.getAllFromIndex("focusSpans", "by-visitId", visitId),
        db.get("screenshots", visitId),
      ]);

      setVisit(v ?? null);
      setPage(p ?? null);
      setFocusMs(
        spans.reduce((acc, s) => acc + Math.max(0, s.endedAt - s.startedAt), 0),
      );

      if (!shot) {
        revokeShot();
        setShotUrl(null);
        shotFor.current = null;
      } else if (shotFor.current !== visitId) {
        revokeShot();
        const url = URL.createObjectURL(shot.screenshot);
        shotUrlRef.current = url;
        shotFor.current = visitId;
        setShotUrl(url);
      }

      setLoading(false);
    };

    load();
    const id = setInterval(load, 2000);
    return () => {
      clearInterval(id);
      revokeShot();
    };
  }, []);

  return { loading, ignored, tabUrl, visit, page, focusMs, shotUrl };
}
