import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Panel } from "@/components/panel";
import { RangePicker } from "@/components/range-picker";
import { GenreTempoChart, Heatmap, HourHistogram } from "@/components/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { getDashboard } from "@/lib/stats.functions";
import { browserTimezone, resolveRange, type RangeKey } from "@/lib/ranges";
import { formatListeningTime, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/patterns")({
  head: () => ({
    meta: [
      { title: "Patterns — SoundMetrics" },
      {
        name: "description",
        content:
          "When you listen and how fast: weekly heatmaps, hourly clocks, and average tempo per genre from enriched catalog data.",
      },
      { property: "og:title", content: "Patterns — SoundMetrics" },
      {
        property: "og:description",
        content: "Weekly heatmaps, hourly clocks, and average tempo per genre.",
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
  });
  const data = dashboard.data;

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
            When you listen, and how fast the music moves. Times shown in {timezone}.
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      {dashboard.isPending || !data ? (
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

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Daily clock" description="Total plays by hour of day">
              <HourHistogram data={data.hours} />
            </Panel>
            <Panel
              title="Tempo by genre"
              description="Average BPM of the tracks you played, grouped by enriched genre"
            >
              <GenreTempoChart data={data.genreTempo} />
            </Panel>
          </div>

          <Panel title="Genre breakdown" description="Play count and listening time per genre">
            {data.topGenres.length ? (
              <div className="scrollbar-slim overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="pb-2 font-medium">Genre</th>
                      <th className="pb-2 text-right font-medium">Plays</th>
                      <th className="pb-2 text-right font-medium">Time</th>
                      <th className="pb-2 text-right font-medium">Avg BPM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.topGenres.map((genre) => {
                      const tempo = data.genreTempo.find((row) => row.genre === genre.genre);
                      return (
                        <tr key={genre.genre}>
                          <td className="py-2 pr-3">{genre.genre}</td>
                          <td className="numeral py-2 text-right">{formatNumber(genre.plays)}</td>
                          <td className="py-2 text-right text-muted-foreground">
                            {formatListeningTime(genre.msPlayed)}
                          </td>
                          <td className="numeral py-2 text-right">
                            {tempo ? tempo.avgTempo.toFixed(0) : "—"}
                          </td>
                        </tr>
                      );
                    })}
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
