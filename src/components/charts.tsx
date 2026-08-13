import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatBucketLabel, type Bucket } from "@/lib/ranges";
import { DAY_LABELS, formatHour, formatListeningTime, formatNumber } from "@/lib/format";
import { EmptyState } from "@/components/panel";

const AXIS = { stroke: "var(--color-muted-foreground)", fontSize: 11 } as const;

function TooltipShell({ label, rows }: { label: string; rows: [string, string][] }) {
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 shadow-xl">
      <p className="text-xs font-semibold">{label}</p>
      {rows.map(([key, value]) => (
        <p key={key} className="mt-0.5 text-xs text-muted-foreground">
          {key}: <span className="text-foreground">{value}</span>
        </p>
      ))}
    </div>
  );
}

export function TimelineChart({
  data,
  bucket,
}: {
  data: { bucket: string; plays: number; msPlayed: number }[];
  bucket: Bucket;
}) {
  if (!data.length) return <EmptyState title="No plays in this range" />;
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="timelineFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="bucket"
          tickFormatter={(value: string) => formatBucketLabel(value, bucket)}
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} />
        <Tooltip
          cursor={{ stroke: "var(--color-border)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as
              | { bucket: string; plays: number; msPlayed: number }
              | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={formatBucketLabel(point.bucket, bucket)}
                rows={[
                  ["Plays", formatNumber(point.plays)],
                  ["Time", formatListeningTime(point.msPlayed)],
                ]}
              />
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="plays"
          stroke="var(--color-chart-1)"
          strokeWidth={2}
          fill="url(#timelineFill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function HourHistogram({ data }: { data: { hour: number; plays: number }[] }) {
  const filled = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    plays: data.find((row) => row.hour === hour)?.plays ?? 0,
  }));
  const peak = Math.max(...filled.map((row) => row.plays), 0);
  if (!peak) return <EmptyState title="No listening clock yet" />;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={filled} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="hour"
          tickFormatter={formatHour}
          tickLine={false}
          axisLine={false}
          interval={2}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--color-elevated)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as { hour: number; plays: number } | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={formatHour(point.hour)}
                rows={[["Plays", formatNumber(point.plays)]]}
              />
            );
          }}
        />
        <Bar dataKey="plays" radius={[3, 3, 0, 0]}>
          {filled.map((row) => (
            <Cell
              key={row.hour}
              fill={row.plays === peak ? "var(--color-chart-1)" : "var(--color-chart-1)"}
              fillOpacity={peak ? 0.25 + (row.plays / peak) * 0.75 : 0.25}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Heatmap({ data }: { data: { dow: number; hour: number; plays: number }[] }) {
  const lookup = new Map(data.map((row) => [`${row.dow}-${row.hour}`, row.plays]));
  const peak = Math.max(...data.map((row) => row.plays), 0);
  if (!peak) return <EmptyState title="Not enough plays for a heatmap" />;

  return (
    <div className="scrollbar-slim overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="flex">
          <div className="w-9 shrink-0" />
          <div className="grid flex-1 grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px]">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                className="text-center text-[9px] leading-4 text-muted-foreground"
              >
                {hour % 3 === 0 ? formatHour(hour) : ""}
              </span>
            ))}
          </div>
        </div>
        {DAY_LABELS.map((label, dow) => (
          <div key={label} className="mt-[3px] flex items-center">
            <span className="w-9 shrink-0 text-[10px] text-muted-foreground">{label}</span>
            <div className="grid flex-1 grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px]">
              {Array.from({ length: 24 }, (_, hour) => {
                const plays = lookup.get(`${dow}-${hour}`) ?? 0;
                return (
                  <div
                    key={hour}
                    title={`${label} ${formatHour(hour)} · ${formatNumber(plays)} plays`}
                    className="aspect-square rounded-[3px] bg-primary transition-transform hover:scale-125"
                    style={{ opacity: plays ? 0.14 + (plays / peak) * 0.86 : 0.05 }}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function GenreBars({
  data,
}: {
  data: { genre: string; plays: number; msPlayed: number }[];
}) {
  if (!data.length)
    return (
      <EmptyState
        title="No genres yet"
        hint="Genres arrive once Apple Music catalog enrichment has run over your tracks."
      />
    );
  const peak = Math.max(...data.map((row) => row.plays));

  return (
    <ul className="space-y-2.5">
      {data.map((row, index) => (
        <li key={row.genre}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm">{row.genre}</span>
            <span className="numeral shrink-0 text-xs text-muted-foreground">
              {formatNumber(row.plays)}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-elevated">
            <div
              className="h-full rounded-full"
              style={{
                width: `${(row.plays / peak) * 100}%`,
                background: `var(--color-chart-${(index % 5) + 1})`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TempoHistogram({ data }: { data: { bucket: number; plays: number }[] }) {
  if (!data.length) return <EmptyState title="No tempo data yet" hint="Tempo fills in as tracks are looked up and analyzed." />;
  const peak = Math.max(...data.map((row) => row.plays), 0);

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="bucket"
          tickFormatter={(value: number) => `${value}`}
          tickLine={false}
          axisLine={false}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} width={48} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--color-elevated)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as { bucket: number; plays: number } | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={`${point.bucket}–${point.bucket + 9} BPM`}
                rows={[["Plays", formatNumber(point.plays)]]}
              />
            );
          }}
        />
        <Bar dataKey="plays" radius={[3, 3, 0, 0]}>
          {data.map((row) => (
            <Cell
              key={row.bucket}
              fill="var(--color-chart-2)"
              fillOpacity={peak ? 0.3 + (row.plays / peak) * 0.7 : 0.3}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function EnergyByHourChart({
  data,
}: {
  data: { hour: number; avgEnergy: number | null; avgTempo: number | null }[];
}) {
  const filled = Array.from({ length: 24 }, (_, hour) => {
    const row = data.find((item) => item.hour === hour);
    return { hour, avgEnergy: row?.avgEnergy ?? 0, avgTempo: row?.avgTempo ?? null };
  });
  if (!data.length) return <EmptyState title="No energy readings yet" hint="Energy comes from preview analysis in your browser." />;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={filled} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-3)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--color-chart-3)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="hour"
          tickFormatter={formatHour}
          tickLine={false}
          axisLine={false}
          interval={2}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} width={48} domain={[0, 1]} {...AXIS} />
        <Tooltip
          cursor={{ stroke: "var(--color-border)" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as
              | { hour: number; avgEnergy: number; avgTempo: number | null }
              | undefined;
            if (!active || !point) return null;
            return (
              <TooltipShell
                label={formatHour(point.hour)}
                rows={[
                  ["Energy", point.avgEnergy.toFixed(2)],
                  ["Tempo", point.avgTempo ? `${point.avgTempo} BPM` : "—"],
                ]}
              />
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="avgEnergy"
          stroke="var(--color-chart-3)"
          strokeWidth={2}
          fill="url(#energyFill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
