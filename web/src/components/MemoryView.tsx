import { useEffect, useState } from "react";
import { Clock, Search, X } from "lucide-react";

import { api, type VisitSummary } from "@/api";
import { Empty } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useKleio } from "@/context/KleioContext";
import { cn } from "@/lib/utils";
import { formatDateGroup, formatDuration, formatTimestamp, todayStartMs } from "@/utils/format";

const FOCUS_OPTIONS = [
  { value: "0", label: "Focus time: Any" },
  { value: "30", label: "Focus time: 30s+" },
  { value: "60", label: "Focus time: 1m+" },
  { value: "180", label: "Focus time: 3m+" },
  { value: "300", label: "Focus time: 5m+" },
];

// value = number of days including today, "0" = no limit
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
    <Select items={options} value={value} onValueChange={(v) => v && onChange(v)}>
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

function VisitCard({ visit, selected, onClick }: { visit: VisitSummary; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "grid w-full cursor-pointer gap-4 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-accent/70",
        visit.has_screenshot && "grid-cols-[148px_minmax(0,1fr)] max-sm:grid-cols-1",
        selected && "border-kleio/60 bg-accent ring-1 ring-kleio/25",
      )}
    >
      {visit.has_screenshot && (
        <img
          src={`/visits/${visit.id}/screenshot`}
          alt=""
          loading="lazy"
          className="h-[104px] w-[148px] rounded-lg border bg-secondary object-cover object-top max-sm:h-40 max-sm:w-full"
        />
      )}
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="truncate text-base font-semibold tracking-tight">{visit.title || visit.url}</div>
        <div className="text-[13.5px] text-muted-foreground">{visit.domain}</div>
        {visit.snippet && (
          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-foreground/85">{visit.snippet}</p>
        )}
        <div className="mt-auto flex items-center gap-3.5 pt-1.5 text-[13px] text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" />
            {formatDuration(visit.focus_ms)}
          </span>
          <span>{formatTimestamp(visit.opened_at)}</span>
        </div>
      </div>
    </button>
  );
}

export function MemoryView() {
  const { activeView, selectedId, setSelectedId, dataVersion } = useKleio();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(""); // `query`, debounced
  const [filters, setFilters] = useState(NO_FILTERS);
  const [visits, setVisits] = useState<VisitSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [domains, setDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  // offset 0 replaces the list, anything else appends a page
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
      if (!offset) {
        setSelectedId((id) => (res.items.some((v) => v.id === id) ? id : (res.items[0]?.id ?? null)));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(0);
  }, [search, filters, dataVersion]);

  const setFilter = (key: keyof typeof NO_FILTERS) => (value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const hasFilters = query.trim() !== "" || Object.values(filters).join() !== Object.values(NO_FILTERS).join();

  const domainOptions = [
    { value: "all", label: "Domain: All" },
    ...domains.map((d) => ({ value: d, label: d })),
  ];

  const groups = Map.groupBy(visits, (v) => formatDateGroup(v.opened_at));

  return (
    <section
      className={cn("flex h-full flex-col overflow-hidden", activeView !== "memory" && "hidden")}
      aria-label="Memory"
    >
      <header className="flex shrink-0 flex-col gap-3.5 border-b px-7 pt-5 pb-4">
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
          <FilterSelect value={filters.minFocus} options={FOCUS_OPTIONS} onChange={setFilter("minFocus")} />
          <FilterSelect value={filters.days} options={DATE_OPTIONS} onChange={setFilter("days")} />
          <FilterSelect value={filters.domain} options={domainOptions} onChange={setFilter("domain")} />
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

      <div className="flex-1 overflow-y-auto px-7 pt-5 pb-9">
        {visits.length === 0 && <Empty>{loading ? "Loading…" : "No visits found."}</Empty>}

        <div className="flex flex-col gap-6">
          {[...groups].map(([label, items]) => (
            <div key={label} className="flex flex-col gap-3">
              <div className="pl-0.5 text-[13px] font-semibold text-muted-foreground">{label}</div>
              {items.map((v) => (
                <VisitCard key={v.id} visit={v} selected={v.id === selectedId} onClick={() => setSelectedId(v.id)} />
              ))}
            </div>
          ))}
        </div>

        {visits.length < total && (
          <div className="mt-5 flex justify-center">
            <Button variant="secondary" disabled={loading} onClick={() => load(visits.length)}>
              {loading ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
