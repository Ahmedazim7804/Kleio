import { BarChart3, GitBranch, LogOut, Search, Settings } from "lucide-react";

import { api } from "@/api";
import logoUrl from "@/assets/logo.svg";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useKleio } from "@/context/KleioContext";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { id: "memory", label: "Memory", icon: Search },
  { id: "trails", label: "Trails", icon: GitBranch },
  { id: "stats", label: "Stats", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

export function Sidebar() {
  const { activeView, setActiveView, refreshAuth } = useKleio();

  return (
    <aside className="flex h-screen w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3.5 py-5 max-lg:h-auto max-lg:w-full max-lg:flex-row max-lg:items-center max-lg:justify-between max-lg:border-r-0 max-lg:border-b max-lg:px-4 max-lg:py-3">
      <div className="flex items-center gap-2.5 px-2.5">
        <img src={logoUrl} alt="Kleio" className="size-7 rounded-md" />
        <span className="text-[17px] font-semibold tracking-tight">Kleio</span>
      </div>

      <nav className="mt-6 flex flex-1 flex-col gap-1 max-lg:mt-0 max-lg:flex-initial max-lg:flex-row">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            variant={activeView === id ? "secondary" : "ghost"}
            className="h-10 justify-start gap-3 px-3 text-[15px] font-medium"
            onClick={() => setActiveView(id)}
          >
            <Icon className={cn("size-[18px]", activeView === id ? "text-kleio" : "text-muted-foreground")} />
            {label}
          </Button>
        ))}
      </nav>

      <div className="flex flex-col gap-2 pt-3 max-lg:hidden">
        <Separator />
        <Button
          variant="ghost"
          className="h-9 justify-start gap-2.5 px-2.5 text-muted-foreground hover:text-foreground"
          onClick={() => api.logout().then(refreshAuth)}
        >
          <LogOut className="size-4" />
          Sign out
        </Button>
      </div>
    </aside>
  );
}
