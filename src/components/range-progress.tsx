import { useEffect, useRef, useState } from "react";

import { Progress } from "@/components/ui/progress";
import { RANGE_EXPECTED_MS, RANGE_OPTIONS, type RangeKey } from "@/lib/ranges";

interface RangeProgressProps {
  active: boolean;
  range: RangeKey;
  className?: string;
}

/**
 * Time-based loading bar. Real query progress isn't observable, so the bar
 * eases toward 90% over the range's expected duration and completes when the
 * data lands.
 */
export function RangeProgress({ active, range, className }: RangeProgressProps) {
  const [value, setValue] = useState(0);
  const [visible, setVisible] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!active) {
      if (!visible) return;
      setValue(100);
      const timer = window.setTimeout(() => {
        setVisible(false);
        setValue(0);
        setElapsed(0);
      }, 400);
      return () => window.clearTimeout(timer);
    }

    setVisible(true);
    setValue(4);
    setElapsed(0);
    startedAt.current = Date.now();
    const budget = RANGE_EXPECTED_MS[range] ?? 1500;

    const timer = window.setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setElapsed(ms);
      // Ease-out: fast at first, asymptotic toward 90%.
      setValue(90 * (1 - Math.exp((-2.5 * ms) / budget)));
    }, 100);

    return () => window.clearInterval(timer);
    // `visible` is only read in the inactive branch to skip a no-op cleanup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, range]);

  if (!visible) return null;

  const label = RANGE_OPTIONS.find((entry) => entry.key === range)?.label ?? range;
  const seconds = Math.floor(elapsed / 1000);

  return (
    <div
      className={
        "mt-4 transition-opacity duration-300 " +
        (active ? "opacity-100 " : "opacity-0 ") +
        (className ?? "")
      }
      role="status"
      aria-live="polite"
    >
      <Progress value={value} className="h-1" />
      <p className="mt-2 text-xs text-muted-foreground">
        {range === "lifetime"
          ? "Loading Lifetime — scanning your full history, this can take a few seconds."
          : `Loading ${label}…`}
        {seconds >= 3 && <span className="numeral ml-1">{seconds}s</span>}
      </p>
    </div>
  );
}
