import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Panel } from "@/components/panel";
import { RangePicker } from "@/components/range-picker";
import { RangeProgress } from "@/components/range-progress";
import { EnergyByHourChart, Heatmap, HourHistogram, TempoHistogram } from "@/components/charts";
import { FeatureByDow, FeatureTimeline, KeyDistribution } from "@/components/feature-charts";
import { getFeatureReports } from "@/lib/explore.functions";
import { Skeleton } from "@/components/ui/skeleton";
import { getDashboard } from "@/lib/stats.functions";
import { browserTimezone, formatBucketLabel, resolveRange, type RangeKey } from "@/lib/ranges";
import { formatListeningTime, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/patterns")({
  head: () => ({
    meta: [
      { title: "Patterns — SoundMetrics" },
      {
        name: "description",
        content:
          "When you listen: weekly heatmaps, hourly clocks, and genre breakdowns from your Spotify listening record.",
      },
      { property: "og:title", content: "Patterns — SoundMetrics" },
      {
        property: "og:description",
        content: "Weekly heatmaps, hourly clocks, and genre breakdowns.",
      },
    ],
  }),
  component: Patterns,
});

function Patterns() {
  const [range, setRange] = useState<RangeKey>("365d");
  const timezone = useMemo(() => browserTimezone(), []);
  const resolved = useMemo(() => resolveRange(range), [range]);

  const dashboard = useQuery({
    queryKey: ["dashboard", range, timezone],
    queryFn: () => getDashboard({ data: { ...resolved, timezone } }),
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const data = dashboard.data;

  const features = useQuery({
    queryKey: ["feature-reports", range, timezone, "tempo"],
    queryFn: () => getFeatureReports({ data: { ...resolved, timezone, metric: "tempo" } }),
    placeholderData: keepPreviousData,
  });

  const featureData = features.data;

  const busiest = useMemo(() => {
    if (!data?.heatmap.length) return null;
    return data.heatmap.reduce((best, row) => (row.plays > best.plays ? row : best));
  }, [data]);

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Patterns</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            When you listen, hour by hour. Times shown in {timezone}.
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      <RangeProgress
        active={dashboard.isPending || dashboard.isFetching || features.isFetching}
        range={range}
      />

      {dashboard.isError ? (
        <div className="mt-8">
          <Panel>
            <p className="py-8 text-center text-sm text-muted-foreground">
              Couldn&apos;t load this range — the query took too long. Try again, or pick a shorter
              range.
            </p>
          </Panel>
        </div>
      ) : dashboard.isPending || !data ? (
        <Skeleton className="mt-6 h-[520px] rounded-xl" />

      ) : (
        <div className="mt-6 space-y-4">
          <Panel
            title="Weekly rhythm"
            description={
              busiest
                ? `Peak slot: ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][busiest.dow]} at ${busiest.hour}:00 with ${formatNumber(busiest.plays)} plays`
                : "Plays by day of week and hour"
            }
          >
            <Heatmap data={data.heatmap} />
          </Panel>

          <Panel title="Daily clock" description="Total plays by hour of day">
            <HourHistogram data={data.hours} />
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Tempo distribution" description="Plays grouped into 10 BPM bands">
              <TempoHistogram data={data.tempoDistribution} />
            </Panel>
            <Panel title="Energy through the day" description="Average track energy by hour">
              <EnergyByHourChart data={data.energyByHour} />
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Tempo drift over time" description="Average tempo and energy of what you played">
              <FeatureTimeline
                data={featureData?.featureTimeline ?? []}
                formatLabel={(iso) => formatBucketLabel(iso, resolved.bucket)}
              />
            </Panel>
            <Panel title="Tempo by day of week" description="Average BPM per weekday">
              <FeatureByDow data={featureData?.byDow ?? []} />
            </Panel>
          </div>

          <Panel title="Musical keys" description="Plays per key, ordered around the circle of fifths">
            <KeyDistribution data={featureData?.keyDistribution ?? []} />
          </Panel>

          <Panel title="Genre breakdown" description="Play count and listening time per genre">
            {data.topGenres.length ? (
              <div className="scrollbar-slim overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="pb-2 font-medium">Genre</th>
                      <th className="pb-2 text-right font-medium">Plays</th>
                      <th className="pb-2 text-right font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.topGenres.map((genre) => (
                      <tr key={genre.genre}>
                        <td className="py-2 pr-3">{genre.genre}</td>
                        <td className="numeral py-2 text-right">{formatNumber(genre.plays)}</td>
                        <td className="py-2 text-right text-muted-foreground">
                          {formatListeningTime(genre.msPlayed)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Genres appear once Apple Music enrichment has processed your tracks.
              </p>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
