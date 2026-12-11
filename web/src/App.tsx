import { AuthView } from "@/components/AuthView";
import { MemoryView } from "@/components/MemoryView";
import { SettingsView } from "@/components/SettingsView";
import { Sidebar } from "@/components/Sidebar";
import { StatsView } from "@/components/StatsView";
import { TrailsView } from "@/components/TrailsView";
import { VisitDetailPanel } from "@/components/VisitDetailPanel";
import { KleioProvider, useKleio } from "@/context/KleioContext";
import { cn } from "@/lib/utils";

function Shell() {
  const { auth, activeView } = useKleio();

  if (!auth) return null;
  if (!auth.authenticated) return <AuthView />;

  const showInspector = activeView === "memory" || activeView === "trails";

  return (
    <div
      className={cn(
        "grid h-screen overflow-hidden bg-background max-lg:h-auto max-lg:grid-cols-1 max-lg:overflow-visible",
        showInspector
          ? "grid-cols-[224px_minmax(0,1fr)_460px] max-xl:grid-cols-[200px_minmax(0,1fr)_390px]"
          : "grid-cols-[224px_minmax(0,1fr)] max-xl:grid-cols-[200px_minmax(0,1fr)]",
      )}
    >
      <Sidebar />

      <main className="flex h-screen min-w-0 flex-col overflow-hidden max-lg:h-auto max-lg:overflow-visible">
        <MemoryView />
        {activeView === "trails" && <TrailsView />}
        {activeView === "stats" && <StatsView />}
        {activeView === "settings" && <SettingsView />}
      </main>

      {showInspector && <VisitDetailPanel />}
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
