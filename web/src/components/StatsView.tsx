import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";

import { api, type Stats, type StatsRange } from "@/api";
import { Empty, LetterIcon, Page, Section } from "@/components/shared";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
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

const CHART: ChartConfig = { focus_ms: { label: "Focus time", color: "var(--kleio)" } };

const dayKey = (date: Date) => date.toLocaleDateString("sv"); // YYYY-MM-DD, local
const dayLabel = (key: string) =>
  new Date(`${key}T00:00`).toLocaleDateString([], { month: "short", day: "numeric" });
const hourLabel = (hour: number) => new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: "numeric" });
const visits = (n: number) => `${n} ${n === 1 ? "visit" : "visits"}`;

// The server only returns days with activity; show the quiet ones too.
function fillDays(days: Stats["daily_focus"], range: StatsRange) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (range === "all" && days.length) cursor.setTime(new Date(`${days[0].day}T00:00`).getTime());
  else cursor.setDate(cursor.getDate() - (range === "30d" ? 29 : 6));

  const filled: Stats["daily_focus"] = [];
  for (const today = dayKey(new Date()); dayKey(cursor) <= today; cursor.setDate(cursor.getDate() + 1)) {
    const day = dayKey(cursor);
    filled.push(byDay.get(day) ?? { day, focus_ms: 0, visit_count: 0 });
  }
  return filled;
}

// Axis ticks land on round seconds, minutes or hours, whichever fits the data.
function timeAxis(values: number[]) {
  const max = Math.max(0, ...values);
  const [unit, suffix] = max >= 7_200_000 ? [3_600_000, "h"] : max >= 120_000 ? [60_000, "m"] : [1000, "s"];
  const top = Math.max(1, Math.ceil(max / unit));
  const step = Math.max(1, Math.ceil(top / 4));
  const ticks = Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step * unit);
  return {
    ticks,
    domain: [0, ticks[ticks.length - 1]],
    tickFormatter: (ms: number) => `${ms / unit}${suffix}`,
  };
}

function Tip({
  active,
  payload,
  title,
}: {
  active?: boolean;
  payload?: readonly { payload?: any }[];
  title: (row: any) => string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-xl">
      <div className="font-medium">{title(row)}</div>
      <div className="mt-1 flex items-center gap-2 text-muted-foreground">
        <span className="size-2 rounded-[2px] bg-kleio" />
        <span className="font-medium text-foreground tabular-nums">{formatDuration(row.focus_ms)}</span>
        {row.visit_count !== undefined && <span>· {visits(row.visit_count)}</span>}
      </div>
    </div>
  );
}

// One column chart for both time series (per day, per hour).
function TimeChart<T extends { focus_ms: number }>({
  data,
  dataKey,
  tick,
  title,
}: {
  data: T[];
  dataKey: string;
  tick: (value: any) => string;
  title: (row: any) => string;
}) {
  return (
    <ChartContainer config={CHART} className="aspect-auto h-52 w-full">
      <BarChart data={data} margin={{ top: 8, left: -8, right: 4 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} />
        <XAxis dataKey={dataKey} tickFormatter={tick} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis {...timeAxis(data.map((d) => d.focus_ms))} tickLine={false} axisLine={false} width={48} />
        <ChartTooltip cursor={false} content={<Tip title={title} />} />
        <Bar dataKey="focus_ms" fill="var(--color-focus_ms)" radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ChartContainer>
  );
}

function TopDomains({ domains }: { domains: Stats["top_domains"] }) {
  if (!domains.length) return <p className="text-sm text-muted-foreground">No domain activity yet.</p>;
  const data = domains.slice(0, 8);
  return (
    <ChartContainer config={CHART} className="aspect-auto w-full" style={{ height: data.length * 36 }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 56 }}>
        <XAxis type="number" dataKey="focus_ms" hide />
        <YAxis
          type="category"
          dataKey="domain"
          width={150}
          tickLine={false}
          axisLine={false}
          interval={0}
          tick={({ y, payload }) => (
            <foreignObject x={0} y={Number(y) - 10} width={140} height={20}>
              <div className="flex items-center gap-2 text-xs">
                <LetterIcon domain={payload.value} />
                <span className="truncate">{payload.value}</span>
              </div>
            </foreignObject>
          )}
        />
        <ChartTooltip cursor={false} content={<Tip title={(row) => row.domain} />} />
        <Bar dataKey="focus_ms" fill="var(--color-focus_ms)" radius={4} maxBarSize={18} minPointSize={2}>
          <LabelList
            dataKey="focus_ms"
            position="right"
            className="fill-muted-foreground tabular-nums"
            formatter={(ms) => formatDuration(Number(ms))}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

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

  const tiles = [
    ["Focus time", formatDuration(stats.total_focus_ms), "actively reading"],
    ["Visits", stats.visits_count, "pages opened"],
    ["Deep reads", stats.deep_reads_count, "focused 2 minutes or more"],
    ["Avg. focus", formatDuration(stats.avg_focus_ms), "per visit"],
  ];

  return (
    <Page title="Stats" action={tabs}>
      <div className="grid shrink-0 grid-cols-2 gap-3.5 @3xl:grid-cols-4">
        {tiles.map(([label, value, hint]) => (
          <Card key={label}>
            <CardContent className="flex flex-col gap-1">
              <span className="text-[13px] text-muted-foreground">{label}</span>
              <span className="text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      {range !== "today" && (
        <Section title="Focus per day">
          <TimeChart
            data={fillDays(stats.daily_focus, range)}
            dataKey="day"
            tick={dayLabel}
            title={(row) => dayLabel(row.day)}
          />
        </Section>
      )}

      <div className="grid shrink-0 items-start gap-6 @4xl:grid-cols-2">
        <Section title="Top domains">
          <TopDomains domains={stats.top_domains} />
        </Section>
        <Section title="Activity by hour">
          <TimeChart
            data={stats.hourly_focus}
            dataKey="hour"
            tick={hourLabel}
            title={(row) => `${hourLabel(row.hour)} to ${hourLabel((row.hour + 1) % 24)}`}
          />
        </Section>
      </div>

      {stats.clients.length > 0 && (
        <Section title="Browsers">
          {stats.clients.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{c.name}</span>
              <span className="font-medium tabular-nums">
                {formatDuration(c.focus_ms)} · {visits(c.visit_count)}
              </span>
            </div>
          ))}
        </Section>
      )}
    </Page>
  );
}
