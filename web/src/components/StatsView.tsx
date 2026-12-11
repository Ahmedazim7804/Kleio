import { useState } from "react";

import { api, type StatsRange } from "@/api";
import { Bar, Empty, Page, Section } from "@/components/shared";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { formatDuration } from "@/utils/format";

const RANGES = [
  ["today", "Today"],
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["all", "All"],
];

export function StatsView() {
  const { dataVersion } = useKleio();
  const [range, setRange] = useState<StatsRange>("7d");
  const { data: stats, loading } = useFetch(() => api.getStats(range), [range, dataVersion]);

  const tabs = (
    <Tabs value={range} onValueChange={setRange}>
      <TabsList>
        {RANGES.map(([value, label]) => (
          <TabsTrigger key={value} value={value}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );

  if (!stats) {
    return (
      <Page title="Stats" action={tabs}>
        <Empty>{loading ? "Loading…" : "No stats available."}</Empty>
      </Page>
    );
  }

  const maxDomainMs = stats.top_domains[0]?.focus_ms || 1;
  const maxHourMs = Math.max(1, ...stats.hourly_focus.map((h) => h.focus_ms));
  const tiles = [
    ["Focus time", formatDuration(stats.total_focus_ms)],
    ["Visits", stats.visits_count],
    ["Deep reads", stats.deep_reads_count],
    ["Avg. focus", formatDuration(stats.avg_focus_ms)],
  ];

  return (
    <Page title="Stats" action={tabs}>
      <div className="grid grid-cols-4 gap-3.5 max-xl:grid-cols-2 max-sm:grid-cols-1">
        {tiles.map(([label, value]) => (
          <Card key={label}>
            <CardContent className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted-foreground">{label}</span>
              <span className="text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <Section title="Top domains">
        {stats.top_domains.length === 0 && <p className="text-sm text-muted-foreground">No domain activity yet.</p>}
        {stats.top_domains.map((d) => (
          <div key={d.domain} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{d.domain}</span>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {formatDuration(d.focus_ms)} · {d.visit_count} {d.visit_count === 1 ? "visit" : "visits"}
              </span>
            </div>
            <Bar value={Math.max(4, (d.focus_ms / maxDomainMs) * 100)} />
          </div>
        ))}
      </Section>

      <Section title="Activity by hour">
        <div className="grid h-28 grid-cols-24 items-end gap-1.5 pt-2">
          {stats.hourly_focus.map((h) => (
            <div
              key={h.hour}
              className="flex h-full flex-col items-center justify-end gap-1.5"
              title={`${h.hour}:00 — ${formatDuration(h.focus_ms)}`}
            >
              <div
                className="w-full rounded-t bg-kleio transition-all"
                style={{
                  height: `${h.focus_ms ? Math.max(6, (h.focus_ms / maxHourMs) * 100) : 4}%`,
                  opacity: h.focus_ms ? 1 : 0.15,
                }}
              />
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {h.hour % 6 === 0 ? h.hour : ""}
              </span>
            </div>
          ))}
        </div>
      </Section>

      {stats.clients.length > 0 && (
        <Section title="Browsers">
          {stats.clients.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{c.name}</span>
              <span className="font-medium tabular-nums">
                {formatDuration(c.focus_ms)} · {c.visit_count}
              </span>
            </div>
          ))}
        </Section>
      )}
    </Page>
  );
}
