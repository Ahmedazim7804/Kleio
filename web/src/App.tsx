import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";

import { AuthView } from "@/components/AuthView";
import { MemoryView } from "@/components/MemoryView";
import { SettingsView } from "@/components/SettingsView";
import { Sidebar } from "@/components/Sidebar";
import { StatsView } from "@/components/StatsView";
import { TimelineView } from "@/components/TimelineView";
import { TrailsView } from "@/components/TrailsView";
import { VisitDetailPanel } from "@/components/VisitDetailPanel";
import { KleioProvider, useKleio } from "@/context/KleioContext";
import { useStored } from "@/hooks/useStored";

const PANEL_MIN = 320;
const PANEL_DEFAULT = 460;
const MAIN_MIN = 360;

function Shell() {
  const { auth, activeView, selectedId } = useKleio();
  const [collapsed, setCollapsed] = useStored("kleio:sidebarCollapsed", false);
  const [panelWidth, setPanelWidth] = useStored("kleio:panelWidth", PANEL_DEFAULT);

  if (!auth) return null;
  if (!auth.authenticated) return <AuthView />;

  const showInspector =
    selectedId !== null && (activeView === "memory" || activeView === "trails" || activeView === "timeline");

  const sidebarWidth = collapsed ? 64 : 224;
  const maxPanelWidth = () => Math.max(PANEL_MIN, window.innerWidth - sidebarWidth - MAIN_MIN);
  const resize = (width: number) => setPanelWidth(Math.round(Math.min(maxPanelWidth(), Math.max(PANEL_MIN, width))));

  const columns = `${sidebarWidth}px minmax(0,1fr)`;
  // CSS clamp keeps a saved width from crushing the list after the window shrinks.
  const panelColumn = `clamp(${PANEL_MIN}px, ${panelWidth}px, calc(100vw - ${sidebarWidth + MAIN_MIN}px))`;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault(); // no text selection while dragging
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(window.innerWidth - e.clientX);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    resize(Math.min(panelWidth, maxPanelWidth()) + (e.key === "ArrowLeft" ? 24 : -24));
  };

  return (
    <div
      className="grid h-screen grid-cols-(--columns) overflow-hidden bg-background transition-[grid-template-columns] duration-200 ease-out has-[[role=separator]:active]:transition-none motion-reduce:transition-none max-lg:h-auto max-lg:grid-cols-1 max-lg:overflow-visible"
      // A closed panel keeps a 0px column, so opening and closing can animate.
      style={{ "--columns": `${columns} ${showInspector ? panelColumn : "0px"}` } as CSSProperties}
    >
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

      <main className="@container flex h-screen min-w-0 flex-col overflow-hidden max-lg:h-auto max-lg:overflow-visible">
        <MemoryView />
        {activeView === "trails" && <TrailsView />}
        {activeView === "timeline" && <TimelineView />}
        {activeView === "stats" && <StatsView />}
        {activeView === "settings" && <SettingsView />}
      </main>

      {showInspector && (
        <div className="relative min-w-0">
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize details panel"
            aria-valuenow={panelWidth}
            aria-valuemin={PANEL_MIN}
            tabIndex={0}
            className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none transition-colors outline-none hover:bg-kleio/40 focus-visible:bg-kleio/60 active:bg-kleio/60 max-lg:hidden"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onKeyDown={onKeyDown}
            onDoubleClick={() => setPanelWidth(PANEL_DEFAULT)}
          />
          <VisitDetailPanel />
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <KleioProvider>
      <Shell />
    </KleioProvider>
  );
}

export default App;
