import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Copy, ExternalLink, Trash2, X } from "lucide-react";

import { api, type TrailRef } from "@/api";
import { ConfirmDialog, Empty } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { formatDuration, formatTimestamp } from "@/utils/format";

const PANEL =
  "flex h-screen flex-col overflow-hidden border-l bg-sidebar max-lg:h-auto max-lg:overflow-visible max-lg:border-t max-lg:border-l-0";

function Missing({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent className="text-muted-foreground">{children}</CardContent>
    </Card>
  );
}

function TrailLinks({
  title,
  items,
  icon: Icon,
}: {
  title: string;
  items: TrailRef[];
  icon: typeof ChevronLeft;
}) {
  const { setSelectedId } = useKleio();
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-muted-foreground">{title}</span>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setSelectedId(item.id)}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border bg-card px-3.5 py-2.5 text-left transition-colors hover:bg-accent"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-medium">{item.title || item.url}</span>
            <span className="text-[13px] text-muted-foreground">
              {item.domain} · {formatDuration(item.focus_ms)}
            </span>
          </div>
          <Icon className="size-4 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

export function VisitDetailPanel() {
  const { selectedId, setSelectedId, bumpDataVersion, notify } = useKleio();
  const { data: detail, loading } = useFetch(
    async () => (selectedId === null ? null : api.getVisit(selectedId)),
    [selectedId],
  );

  if (!detail) {
    return (
      <aside className={PANEL} aria-label="Selected visit details">
        <Empty>{loading ? "Loading…" : "Select a visit."}</Empty>
      </aside>
    );
  }

  const name = detail.title || detail.url;
  const screenshot = `/visits/${detail.id}/screenshot`;
  const facts = [
    ["Focus time", formatDuration(detail.focus_ms)],
    ["Time on page", detail.closed_at === null ? "Open" : formatDuration(detail.closed_at - detail.opened_at)],
    ["Focus spans", detail.focus_spans.length],
  ];

  const copyLabel = detail.markdown ? "Copy Markdown" : "Copy URL";

  const deleteVisit = async () => {
    await api.deleteVisit(detail.id);
    setSelectedId(null);
    bumpDataVersion();
    notify("Visit deleted");
  };

  return (
    <aside className={PANEL} aria-label="Selected visit details">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-6 py-4">
        <a
          href={detail.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
        >
          Open URL
          <ExternalLink className="size-4" />
        </a>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="secondary"
                size="icon-lg"
                aria-label={copyLabel}
                onClick={async () => {
                  await navigator.clipboard.writeText(detail.markdown || detail.url);
                  notify("Copied");
                }}
              />
            }
          >
            <Copy className="size-4" />
          </TooltipTrigger>
          <TooltipContent side="bottom">{copyLabel}</TooltipContent>
        </Tooltip>
        <Tooltip>
          {/* The span takes the tooltip; the button inside already opens the dialog. */}
          <TooltipTrigger render={<span className="ml-auto" />}>
            <ConfirmDialog
              trigger={
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label="Delete visit"
                  className="text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              }
              title="Delete visit?"
              description="Removes this visit, captured text, screenshot, and snapshot."
              onConfirm={deleteVisit}
            />
          </TooltipTrigger>
          <TooltipContent side="bottom">Delete visit</TooltipContent>
        </Tooltip>
        <Button variant="ghost" size="icon-lg" aria-label="Close details" onClick={() => setSelectedId(null)}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl leading-snug font-semibold tracking-tight break-words">{name}</h2>
          <div className="text-sm text-muted-foreground">
            {detail.domain} · {detail.client_name} · {formatTimestamp(detail.opened_at)}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 rounded-lg border bg-secondary px-4 py-3.5">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">{label}</span>
              <span className="text-[14.5px] font-semibold tabular-nums">{value}</span>
            </div>
          ))}
        </div>

        <Tabs defaultValue="reader">
          <TabsList className="grid h-10 w-full grid-cols-3">
            <TabsTrigger value="reader">Reader</TabsTrigger>
            <TabsTrigger value="screenshot">Screenshot</TabsTrigger>
            <TabsTrigger value="snapshot">Snapshot</TabsTrigger>
          </TabsList>

          <TabsContent value="reader" className="mt-3">
            <Card>
              <CardContent className="flex flex-col gap-3.5">
                {detail.description && (
                  <blockquote className="border-l-2 border-kleio pl-3.5 text-[15px] leading-relaxed">
                    {detail.description}
                  </blockquote>
                )}
                {detail.markdown ? (
                  <div className="text-[14.5px] leading-relaxed whitespace-pre-wrap break-words text-foreground/85">
                    {detail.markdown}
                  </div>
                ) : (
                  <p className="text-muted-foreground">No content captured.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="screenshot" className="mt-3">
            {detail.has_screenshot ? (
              <a href={screenshot} target="_blank" rel="noopener noreferrer">
                <img
                  src={screenshot}
                  alt={name}
                  className="max-h-[420px] w-full rounded-xl border bg-secondary object-cover object-top"
                />
              </a>
            ) : (
              <Missing>No screenshot captured.</Missing>
            )}
          </TabsContent>

          <TabsContent value="snapshot" className="mt-3">
            {detail.has_dom ? (
              <iframe
                className="h-[420px] w-full rounded-xl border bg-white"
                sandbox=""
                src={`/visits/${detail.id}/dom`}
                title={name}
              />
            ) : (
              <Missing>No HTML snapshot archived.</Missing>
            )}
          </TabsContent>
        </Tabs>

        <TrailLinks title="Came from" items={detail.parent ? [detail.parent] : []} icon={ChevronLeft} />
        <TrailLinks title="Led to" items={detail.children} icon={ChevronRight} />
      </div>
    </aside>
  );
}
