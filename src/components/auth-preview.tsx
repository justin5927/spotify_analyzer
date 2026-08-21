import { Clock3, Disc3, Music4, Users } from "lucide-react";

const TIMELINE_POINTS = [
  { x: 0, y: 70 }, { x: 12, y: 45 }, { x: 24, y: 55 }, { x: 36, y: 30 },
  { x: 48, y: 20 }, { x: 60, y: 38 }, { x: 72, y: 25 }, { x: 84, y: 50 },
  { x: 96, y: 35 }, { x: 108, y: 15 }, { x: 120, y: 28 }, { x: 132, y: 10 },
  { x: 144, y: 22 }, { x: 156, y: 40 }, { x: 168, y: 18 }, { x: 180, y: 32 },
  { x: 192, y: 12 }, { x: 204, y: 26 }, { x: 216, y: 42 }, { x: 228, y: 8 },
  { x: 240, y: 20 }, { x: 252, y: 34 }, { x: 264, y: 16 }, { x: 276, y: 30 },
  { x: 288, y: 24 }, { x: 300, y: 38 },
];

function areaPath(points: { x: number; y: number }[]) {
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const last = points[points.length - 1]!;
  const first = points[0]!;
  return `${line} L ${last.x} 90 L ${first.x} 90 Z`;
}

export function PreviewTimeline() {
  return (
    <div className="h-[140px] w-full">
      <svg viewBox="0 0 300 90" preserveAspectRatio="none" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id="previewTimelineFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <path d={areaPath(TIMELINE_POINTS)} fill="url(#previewTimelineFill)" />
        <path
          d={TIMELINE_POINTS.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ")}
          fill="none"
          stroke="var(--color-chart-1)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

const HOUR_BARS = [12, 28, 18, 42, 22, 56, 30, 74, 38, 62, 26, 48, 20, 36, 16, 44, 24, 58, 34, 50, 28, 40, 18, 32];

export function PreviewClock() {
  return (
    <div className="flex h-[120px] items-end gap-[3px]">
      {HOUR_BARS.map((h, i) => (
        <div
          key={i}
          className="flex-1 rounded-t bg-primary"
          style={{ height: `${h}%`, opacity: 0.25 + (h / 100) * 0.75 }}
        />
      ))}
    </div>
  );
}

const HEATMAP_DAYS = [
  [0.1, 0.3, 0.5, 0.2, 0.1, 0.4, 0.7, 0.9, 0.6, 0.3, 0.2, 0.1, 0.1, 0.2, 0.4, 0.6, 0.8, 0.9, 0.7, 0.5, 0.3, 0.2, 0.1, 0.1],
  [0.1, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.5, 0.4, 0.3, 0.2, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.1],
  [0.1, 0.1, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.6, 0.5, 0.4, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.7, 0.5, 0.3, 0.2, 0.1, 0.1],
  [0.1, 0.1, 0.2, 0.2, 0.3, 0.4, 0.5, 0.5, 0.4, 0.4, 0.3, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.7, 0.6, 0.4, 0.3, 0.2, 0.1, 0.1],
  [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.8, 0.6, 0.5, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.8, 0.6, 0.4, 0.2, 0.1, 0.1],
  [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 0.9, 0.7, 0.6, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 0.9, 0.7, 0.5, 0.3, 0.2, 0.1],
  [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.8, 0.6, 0.5, 0.4, 0.5, 0.6, 0.7, 0.8, 0.8, 0.7, 0.5, 0.3, 0.2, 0.1, 0.1],
];

export function PreviewHeatmap() {
  return (
    <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[2px]">
      {HEATMAP_DAYS.flat().map((opacity, i) => (
        <div
          key={i}
          className="aspect-square rounded-[2px] bg-primary"
          style={{ opacity: opacity < 0.12 ? 0.08 : opacity }}
        />
      ))}
    </div>
  );
}

const GENRES = [
  { label: "Indie Rock", plays: 1240, width: 100 },
  { label: "Alternative R&B", plays: 980, width: 79 },
  { label: "Dream Pop", plays: 760, width: 61 },
  { label: "Hip Hop", plays: 620, width: 50 },
  { label: "Electronic", plays: 450, width: 36 },
];

export function PreviewGenres() {
  return (
    <ul className="space-y-3">
      {GENRES.map((g, i) => (
        <li key={g.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-xs">{g.label}</span>
            <span className="numeral shrink-0 text-[10px] text-muted-foreground">{g.plays}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-elevated">
            <div
              className="h-full rounded-full"
              style={{ width: `${g.width}%`, background: `var(--color-chart-${(i % 5) + 1})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PreviewStats() {
  const stats = [
    { label: "Plays", value: "12,403", icon: Music4, accent: true },
    { label: "Listening time", value: "842h", icon: Clock3 },
    { label: "Artists", value: "1,204", icon: Users },
    { label: "Top genre", value: "Indie Rock", icon: Disc3 },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {stats.map((s) => (
        <div key={s.label} className="panel relative overflow-hidden p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">{s.label}</span>
            <s.icon className={s.accent ? "h-3.5 w-3.5 text-primary" : "h-3.5 w-3.5 text-muted-foreground"} strokeWidth={2} />
          </div>
          <p className={`numeral mt-2 text-xl font-bold ${s.accent ? "text-signal" : ""}`}>{s.value}</p>
        </div>
      ))}
    </div>
  );
}

export function PreviewPanel({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`panel p-4 ${className ?? ""}`}>
      <div className="mb-3">
        <h3 className="text-xs font-semibold tracking-tight">{title}</h3>
        {description && <p className="mt-0.5 text-[10px] text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}
