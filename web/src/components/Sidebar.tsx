import type { ReactElement } from "react";
import { BarChart3, ChartGantt, GitBranch, LogOut, Search, Settings } from "lucide-react";

import { api } from "@/api";
import logoUrl from "@/assets/logo.svg";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKleio } from "@/context/KleioContext";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { id: "memory", label: "Memory", icon: Search },
  { id: "trails", label: "Trails", icon: GitBranch },
  { id: "timeline", label: "Timeline", icon: ChartGantt },
  { id: "stats", label: "Stats", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

// Label tooltip, only needed while the sidebar shows icons alone.
function Hint({ label, show, children }: { label: string; show: boolean; children: ReactElement }) {
  return (
    <Tooltip disabled={!show}>
      <TooltipTrigger render={children} />
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { activeView, setActiveView, refreshAuth } = useKleio();

  // Collapsing only applies on wide screens; below lg the sidebar is a top bar.
  // Labels fade rather than unmount, and icons never move, so the width can animate.
  const label = cn(
    "transition-opacity duration-200 motion-reduce:transition-none max-sm:hidden",
    collapsed && "lg:opacity-0",
  );
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <aside
      className="flex h-screen min-w-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar px-2.5 py-5 max-lg:h-auto max-lg:flex-row max-lg:items-center max-lg:justify-between max-lg:gap-2 max-lg:border-r-0 max-lg:border-b max-lg:px-4 max-lg:py-3"
    >
      <button
        type="button"
        className="flex cursor-pointer items-center gap-2.5 overflow-hidden rounded-lg px-2"
        aria-label={toggleLabel}
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        <img src={logoUrl} alt="" className="size-7 shrink-0 rounded-md" />
        <span className={cn("text-[17px] font-semibold tracking-tight", label)}>Kleio</span>
      </button>

      <nav className="mt-6 flex flex-1 flex-col gap-1 max-lg:mt-0 max-lg:flex-initial max-lg:flex-row">
        {NAV_ITEMS.map(({ id, label: text, icon: Icon }) => (
          <Hint key={id} label={text} show={collapsed}>
            <Button
              variant={activeView === id ? "secondary" : "ghost"}
              className="h-10 justify-start gap-3 overflow-hidden px-3 text-[15px] font-medium"
              aria-label={text}
              onClick={() => setActiveView(id)}
            >
              <Icon className={cn("size-[18px]", activeView === id ? "text-kleio" : "text-muted-foreground")} />
              <span className={label}>{text}</span>
            </Button>
          </Hint>
        ))}
      </nav>

      <div className="flex flex-col gap-2 pt-3 max-lg:pt-0">
        <Separator className="max-lg:hidden" />
        <Hint label="Sign out" show={collapsed}>
          <Button
            variant="ghost"
            className="h-9 justify-start gap-3 overflow-hidden px-3 text-muted-foreground hover:text-foreground"
            aria-label="Sign out"
            onClick={() => api.logout().then(refreshAuth)}
          >
            <LogOut className="size-4" />
            <span className={label}>Sign out</span>
          </Button>
        </Hint>
      </div>
    </aside>
  );
}
