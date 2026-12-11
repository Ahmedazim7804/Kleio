import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { api, type TrailNode } from "@/api";
import { displayTitle, Empty, LetterIcon, Page } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { useStored } from "@/hooks/useStored";
import { cn } from "@/lib/utils";
import { formatDateGroup, formatDuration } from "@/utils/format";

const countPages = (node: TrailNode): number => node.children.reduce((sum, c) => sum + countPages(c), 1);

function TrailBranch({ node, depth = 0 }: { node: TrailNode; depth?: number }) {
  const { selectedId, setSelectedId } = useKleio();
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const collapsed = hasChildren && !expanded;
  const focusMs = collapsed ? node.total_focus_ms : node.focus_ms;
  const meta = [collapsed && `${countPages(node)} pages`, focusMs >= 1000 && formatDuration(focusMs)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div>
      <div className="flex items-center gap-1">
        {depth === 0 && (
          <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
            {new Date(node.opened_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </span>
        )}
        {hasChildren ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={expanded ? "Collapse" : "Expand"}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} />
          </Button>
        ) : (
          <span className="size-6 shrink-0" />
        )}

        <button
          type="button"
          onClick={() => setSelectedId(node.id)}
          className={cn(
            "flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-2 text-left transition-colors hover:bg-accent",
            node.id === selectedId && "bg-accent ring-1 ring-kleio/50",
          )}
        >
          <LetterIcon domain={node.domain} />
          <span className="truncate text-sm">{displayTitle(node)}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{meta}</span>
        </button>
      </div>

      {hasChildren && expanded && (
        // line drops from the middle of the parent's chevron
        <div className={cn("border-l pl-2", depth === 0 ? "ml-[80px]" : "ml-3")}>
          {node.children.map((child) => (
            <TrailBranch key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TrailsView() {
  const { dataVersion } = useKleio();
  const { data: trails, loading } = useFetch(api.listTrails, [dataVersion]);
  const [showSingles, setShowSingles] = useStored("kleio:showSinglePages", false);

  const visible = (trails ?? []).filter((t) => showSingles || t.children.length > 0);
  const groups = Map.groupBy(visible, (t) => formatDateGroup(t.opened_at));

  return (
    <Page
      title="Trails"
      action={
        <Button variant="secondary" size="sm" aria-pressed={showSingles} onClick={() => setShowSingles(!showSingles)}>
          {showSingles ? "Hide single pages" : "Show single pages"}
        </Button>
      }
    >
      {!visible.length && <Empty>{loading ? "Loading…" : "No trails yet."}</Empty>}

      {[...groups].map(([label, items]) => (
        <div key={label} className="flex flex-col">
          <h2 className="border-b pb-2 text-[13px] font-semibold text-muted-foreground">{label}</h2>
          <div className="divide-y">
            {items.map((root) => (
              <div key={root.id} className="py-1.5">
                <TrailBranch node={root} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </Page>
  );
}
