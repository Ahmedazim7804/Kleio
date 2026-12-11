import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";

import { api, type TimelineVisit } from "@/api";
import { displayTitle, domainHue, Empty, Page } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { cn } from "@/lib/utils";
import { formatDuration, todayStartMs } from "@/utils/format";

type Mode = "open" | "focus";
type Segment = { visit: TimelineVisit; start: number; end: number };

const HOUR = 3_600_000;
const LANE_HEIGHT = 34;
const PADDING = 16; // empty space left of the first box
const LABEL_INSIDE = 70; // narrower boxes put their label to the right
const LABEL_OUTSIDE = 130;
const MAX_ZOOM = 64;

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function addDays(ms: number, days: number) {
  const date = new Date(ms);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

// Bars to draw, cut to the selected day.
function toSegments(visits: TimelineVisit[], mode: Mode, from: number, to: number): Segment[] {
  const now = Date.now();
  return visits
    .flatMap((visit) => {
      const spans =
        mode === "focus"
          ? visit.focus_spans
          : [{ started_at: visit.opened_at, ended_at: visit.closed_at ?? now }];
      return spans.map((s) => ({ visit, start: Math.max(s.started_at, from), end: Math.min(s.ended_at, to) }));
    })
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
}

// Greedy stacking: each box takes the highest lane that is free, so tabs open
// at the same time pile up. A narrow box also reserves room for its label.
function toLanes(segments: Segment[], x: (ms: number) => number) {
  const laneEnds: number[] = [];
  const boxes = segments.map((segment) => {
    const left = x(segment.start);
    const width = Math.max(6, x(segment.end) - left);
    const labelInside = width >= LABEL_INSIDE;
    let lane = laneEnds.findIndex((end) => end <= left);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = left + width + (labelInside ? 4 : LABEL_OUTSIDE);
    return { ...segment, left, width, labelInside, lane };
  });
  return { boxes, lanes: laneEnds.length };
}

// "google.com/a/1", without protocol, www or query.
function shortUrl(url: string) {
  try {
    const { host, pathname } = new URL(url);
    return host.replace(/^www\./, "") + (pathname === "/" ? "" : pathname);
  } catch {
    return url;
  }
}

// Hour marks, thinning out as the range gets longer; finer when zoomed in.
function toTicks(start: number, end: number, zoom: number) {
  const steps = [5 / 60, 10 / 60, 0.25, 0.5, 1, 2, 3, 6];
  const ideal = (end - start) / HOUR / (6 * zoom);
  const step = (steps.find((s) => s >= ideal) ?? 6) * HOUR;
  return Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => start + i * step);
}

export function TimelineView() {
  const { dataVersion, selectedId, setSelectedId } = useKleio();
  const [day, setDay] = useState(todayStartMs);
  const [mode, setMode] = useState<Mode>("open");
  const [zoom, setZoom] = useState(1);
  const nextDay = addDays(day, 1);
  const { data: visits, loading } = useFetch(() => api.getTimeline(day, nextDay), [day, dataVersion]);

  const segments = toSegments(visits ?? [], mode, day, nextDay);

  // Boxes are laid out in pixels, so the visible width has to be measured.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [viewWidth, setViewWidth] = useState(800);
  useEffect(() => {
    if (!scroller) return;
    const observer = new ResizeObserver(([entry]) => setViewWidth(entry.contentRect.width));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scroller]);

  // The axis covers only the active hours, so a short session still fills the width.
  const first = segments[0]?.start ?? day;
  const last = Math.max(first, ...segments.map((s) => s.end));
  const start = day + Math.floor((first - day) / HOUR) * HOUR;
  const end = Math.max(start + HOUR, day + Math.ceil((last - day) / HOUR) * HOUR);
  const width = Math.max(480, viewWidth) * zoom;
  const x = (ms: number) => PADDING + ((ms - start) / (end - start)) * (width - PADDING - LABEL_OUTSIDE); // room for the last label
  const ticks = toTicks(start, end, zoom);
  const { boxes, lanes } = toLanes(segments, x);

  const dayName =
    day === todayStartMs()
      ? "Today"
      : new Date(day).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  return (
    <Page
      title="Timeline"
      action={
        <Tabs value={mode} onValueChange={setMode}>
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="focus">Focused</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
            <ChevronLeft />
          </Button>
          <span className="min-w-28 text-center text-sm font-medium">{dayName}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next day"
            disabled={day >= todayStartMs()}
            onClick={() => setDay(nextDay)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
          <Button variant="ghost" size="icon-sm" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(zoom / 2)}>
            <ZoomOut />
          </Button>
          <span className="w-8 text-center">{zoom}×</span>
          <Button variant="ghost" size="icon-sm" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom * 2)}>
            <ZoomIn />
          </Button>
        </div>
      </div>

      {!boxes.length ? (
        <Empty>{loading ? "Loading…" : "Nothing on this day."}</Empty>
      ) : (
        <div ref={setScroller} className="shrink-0 overflow-x-auto rounded-xl border bg-card">
          <div className="relative" style={{ width }}>
            <div className="relative" style={{ height: Math.max(320, lanes * LANE_HEIGHT + 24) }}>
              {ticks.map((t) => (
                <span key={t} className="absolute inset-y-0 border-l border-dashed" style={{ left: x(t) }} />
              ))}
              {boxes.map((box) => {
                const hue = domainHue(box.visit.domain);
                const label = shortUrl(box.visit.url);
                return (
                  <Tooltip key={`${box.visit.id}-${box.start}`}>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`${label}, ${clock(box.start)} to ${clock(box.end)}`}
                          onClick={() => setSelectedId(box.visit.id)}
                          className="group absolute flex h-7 cursor-pointer items-center text-xs"
                          style={{ left: box.left, top: 12 + box.lane * LANE_HEIGHT }}
                        >
                          <span
                            className={cn(
                              "flex h-full items-center justify-center rounded-md border transition-[filter] group-hover:brightness-130",
                              box.visit.id === selectedId && "ring-2 ring-foreground",
                            )}
                            style={{
                              width: box.width,
                              backgroundColor: `hsl(${hue} 45% 25%)`,
                              borderColor: `hsl(${hue} 55% 55%)`,
                            }}
                          >
                            {box.labelInside && <span className="truncate px-2">{label}</span>}
                          </span>
                          {!box.labelInside && (
                            <span
                              className="truncate pl-1.5 text-left text-muted-foreground"
                              style={{ width: LABEL_OUTSIDE - 4 }}
                            >
                              {label}
                            </span>
                          )}
                        </button>
                      }
                    />
                    <TooltipContent className="flex-col items-start">
                      <span className="max-w-64 truncate font-medium">{displayTitle(box.visit)}</span>
                      <span className="max-w-64 truncate opacity-70">{label}</span>
                      <span className="tabular-nums opacity-70">
                        {clock(box.start)} – {clock(box.end)} · {formatDuration(box.end - box.start)}
                        {mode === "open" && box.visit.closed_at === null && " · still open"}
                      </span>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>

            <div className="relative h-8 border-t-2 border-foreground/30 text-[11px] text-muted-foreground tabular-nums">
              {ticks.map((t, i) => (
                <span
                  key={t}
                  className={cn(
                    "absolute top-1.5 whitespace-nowrap",
                    i > 0 && "-translate-x-1/2",
                  )}
                  style={{ left: x(t) }}
                >
                  {clock(t)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
