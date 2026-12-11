import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { api, type TrailNode } from "@/api";
import { Empty, Page } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { cn } from "@/lib/utils";
import { formatDuration, formatTimestamp } from "@/utils/format";

function TrailBranch({ node, depth = 0 }: { node: TrailNode; depth?: number }) {
  const { selectedId, setSelectedId } = useKleio();
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children.length > 0;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        {hasChildren ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={expanded ? "Collapse" : "Expand"}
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
            "flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-2 text-left transition-colors hover:bg-accent",
            node.id === selectedId && "border-kleio/50 bg-accent",
          )}
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-medium">{node.title || node.url}</span>
            <span className="text-[13px] text-muted-foreground">
              {node.domain} · {formatDuration(node.focus_ms)}
              {hasChildren && ` (${formatDuration(node.total_focus_ms)} total)`}
            </span>
          </div>
          <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {formatTimestamp(node.opened_at)}
          </span>
        </button>
      </div>

      {hasChildren && expanded && (
        <div className="ml-4 flex flex-col gap-1.5 border-l pl-3.5">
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

  return (
    <Page title="Trails">
      {!trails?.length ? (
        <Empty>{loading ? "Loading…" : "No trails yet."}</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {trails.map((root) => (
            <Card key={root.id}>
              <CardContent>
                <TrailBranch node={root} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </Page>
  );
}
