import { RANGE_OPTIONS, type RangeKey } from "@/lib/ranges";
import { cn } from "@/lib/utils";

export function RangePicker({
  value,
  onChange,
}: {
  value: RangeKey;
  onChange: (key: RangeKey) => void;
}) {
  return (
    <div className="scrollbar-slim flex items-center gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1">
      {RANGE_OPTIONS.map((option) => (
        <button
          key={option.key}
          type="button"
          onClick={() => onChange(option.key)}
          className={cn(
            "shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
            value === option.key
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-elevated hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
