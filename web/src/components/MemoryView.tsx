import { useEffect, useState } from "react";
import { Clock, Search, X } from "lucide-react";

import { api, type VisitSummary } from "@/api";
import { displayTitle, Empty, LetterIcon } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useKleio } from "@/context/KleioContext";
import { cn } from "@/lib/utils";
import {
  formatDateGroup,
  formatDuration,
  formatTimestamp,
  todayStartMs,
} from "@/utils/format";

const FOCUS_OPTIONS = [
  { value: "0", label: "Focus time: Any" },
  { value: "30", label: "Focus time: 30s+" },
  { value: "60", label: "Focus time: 1m+" },
  { value: "180", label: "Focus time: 3m+" },
  { value: "300", label: "Focus time: 5m+" },
];

const DATE_OPTIONS = [
  { value: "0", label: "Date: All time" },
  { value: "1", label: "Date: Today" },
  { value: "7", label: "Date: Last 7 days" },
  { value: "30", label: "Date: Last 30 days" },
];

const NO_FILTERS = { minFocus: "0", days: "0", domain: "all" };

function FilterSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(v) => v && onChange(v)}
    >
      <SelectTrigger className="h-9 max-w-[220px] bg-secondary/70 text-[13.5px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const cleanSnippet = (text: string) =>
  text
    .replace(/(==)?\\?\[Highlight (start|end)\\?\](==)?|\*\*|#{1,6} /g, "")
    .replace(/\s+/g, " ")
    .trim();

function VisitCard({
  visit,
  selected,
  onClick,
}: {
  visit: VisitSummary;
  selected: boolean;
  onClick: () => void;
}) {
  const time = formatTimestamp(visit.opened_at).replace(
    /^(Today|Yesterday), /,
    "",
  );
  const snippet = cleanSnippet(visit.snippet);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer gap-4 rounded-xl border bg-card px-4 py-3.5 text-left transition-colors hover:border-foreground/20 hover:bg-accent/70 @max-md:flex-col",
        selected && "border-kleio/60 bg-accent ring-1 ring-kleio/25",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <LetterIcon domain={visit.domain} />
          <span className="truncate">{visit.domain}</span>
          <span className="ml-auto flex shrink-0 items-center gap-2.5 tabular-nums">
            {visit.focus_ms >= 1000 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-kleio/15 px-2 py-0.5 text-kleio">
                <Clock className="size-3" />
                {formatDuration(visit.focus_ms)}
              </span>
            )}
            {time}
          </span>
        </div>
        <div className="truncate text-[15px] font-semibold tracking-tight">
          {displayTitle(visit)}
        </div>
        {snippet && (
          <p className="line-clamp-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {snippet}
          </p>
        )}
      </div>
      {visit.has_screenshot && (
        <img
          src={`/visits/${visit.id}/screenshot`}
          alt=""
          loading="lazy"
          className="h-[84px] w-[132px] shrink-0 self-center rounded-lg border bg-secondary object-cover object-top @max-md:h-36 @max-md:w-full"
        />
      )}
    </button>
  );
}

export function MemoryView() {
  const { activeView, selectedId, setSelectedId, dataVersion } = useKleio();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [visits, setVisits] = useState<VisitSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [domains, setDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = async (offset: number) => {
    setLoading(true);
    try {
      const days = Number(filters.days);
      const res = await api.listVisits({
        q: search,
        domain: filters.domain === "all" ? "" : filters.domain,
        min_focus_ms: Number(filters.minFocus) * 1000,
        from_ms: days ? todayStartMs() - (days - 1) * 86_400_000 : 0,
        limit: 50,
        offset,
      });
      setVisits((prev) => (offset ? [...prev, ...res.items] : res.items));
      setTotal(res.total);
      setDomains(res.domains);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(0);
  }, [search, filters, dataVersion]);

  const setFilter = (key: keyof typeof NO_FILTERS) => (value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const hasFilters =
    query.trim() !== "" ||
    Object.values(filters).join() !== Object.values(NO_FILTERS).join();

  const domainOptions = [
    { value: "all", label: "Domain: All" },
    ...domains.map((d) => ({ value: d, label: d })),
  ];

  const groups = Map.groupBy(visits, (v) => formatDateGroup(v.opened_at));

  return (
    <section
      className={cn(
        "flex h-full flex-col overflow-hidden",
        activeView !== "memory" && "hidden",
      )}
      aria-label="Memory"
    >
      <header className="flex shrink-0 flex-col gap-3.5 border-b px-7 pt-5 pb-4 @max-md:px-4">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 size-[18px] text-muted-foreground" />
          <Input
            className="h-11 rounded-xl bg-secondary/80 pr-10 pl-10 text-[15px]"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, snippets, or domains…"
            aria-label="Search memory"
          />
          {query && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute right-1.5 text-muted-foreground"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X className="size-4" />
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <FilterSelect
            value={filters.minFocus}
            options={FOCUS_OPTIONS}
            onChange={setFilter("minFocus")}
          />
          <FilterSelect
            value={filters.days}
            options={DATE_OPTIONS}
            onChange={setFilter("days")}
          />
          <FilterSelect
            value={filters.domain}
            options={domainOptions}
            onChange={setFilter("domain")}
          />
          {hasFilters && (
            <Button
              variant="ghost"
              className="h-9 px-3 text-kleio hover:bg-kleio/15 hover:text-kleio"
              onClick={() => {
                setQuery("");
                setFilters(NO_FILTERS);
              }}
            >
              Reset
            </Button>
          )}
          <span className="ml-auto text-sm text-muted-foreground tabular-nums">
            {total} {total === 1 ? "visit" : "visits"}
          </span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-7 pt-5 pb-9 @max-md:px-4">
        {visits.length === 0 && (
          <Empty>{loading ? "Loading…" : "No visits found."}</Empty>
        )}

        <div className="flex flex-col gap-6">
          {[...groups].map(([label, items]) => (
            <div key={label} className="flex flex-col gap-2.5">
              <div className="pl-0.5 text-[13px] font-semibold text-muted-foreground">
                {label}
              </div>
              {items.map((v) => (
                <VisitCard
                  key={v.id}
                  visit={v}
                  selected={v.id === selectedId}
                  onClick={() => setSelectedId(v.id)}
                />
              ))}
            </div>
          ))}
        </div>

        {visits.length < total && (
          <div className="mt-5 flex justify-center">
            <Button
              variant="secondary"
              disabled={loading}
              onClick={() => load(visits.length)}
            >
              {loading ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
