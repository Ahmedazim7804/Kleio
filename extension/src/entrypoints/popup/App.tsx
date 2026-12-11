import { useEffect, useRef, useState } from "react";

import { getDB, type Page, type Visit } from "@/utils/db";
import { state } from "@/utils/tracker";

function App() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [shotUrl, setShotUrl] = useState<string | null>(null);
  const shotFor = useRef<number | null>(null);

  useEffect(() => {
    const load = async () => {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      const visitId =
        tab?.id === undefined
          ? undefined
          : (await state.getValue()).tabs[tab.id]?.visitId;
      if (visitId === undefined) {
        setVisit(null);
        setPage(null);
        setShotUrl(null);
        shotFor.current = null;
        return;
      }

      const db = await getDB();
      setVisit((await db.get("visits", visitId)) ?? null);
      setPage((await db.get("pages", visitId)) ?? null);

      const shot = await db.get("screenshots", visitId);
      if (!shot) {
        setShotUrl(null);
        shotFor.current = null;
      } else if (shotFor.current !== visitId) {
        shotFor.current = visitId;
        setShotUrl(URL.createObjectURL(shot.screenshot));
      }
    };
    load();
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, []);

  if (!visit) return <div className="w-[480px] p-3 text-xs">No tracked page</div>;

  return (
    <div className="w-[480px] p-3 text-xs">
      <div className="mb-2">
        <div className="truncate font-bold">{page?.title || visit.title}</div>
        <div className="truncate text-gray-500">{visit.url}</div>
        <div>visit {visit.id}</div>
        {page?.description && <div className="mt-1">{page.description}</div>}
      </div>

      <div className="mb-1 font-bold">Screenshot</div>
      {shotUrl ? (
        <img src={shotUrl} className="mb-2 w-full border" />
      ) : (
        <div className="mb-2 text-gray-500">none</div>
      )}

      <div className="mb-1 font-bold">Content (markdown)</div>
      {page ? (
        <pre className="max-h-[300px] overflow-auto border p-2 whitespace-pre-wrap">
          {page.markdown}
        </pre>
      ) : (
        <div className="text-gray-500">not captured yet</div>
      )}
    </div>
  );
}

export default App;
