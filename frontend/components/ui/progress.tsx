import { cn } from "@/lib/cn";
import type { Tone } from "./status";

const fill: Record<Tone, string> = {
  nominal: "bg-nominal",
  caution: "bg-caution",
  critical: "bg-critical",
  info: "bg-accent",
  forecast: "bg-violet",
  neutral: "bg-fg-3",
  missing: "bg-transparent",
};

/** Horizontal progress bar (value / max), 6 px track. */
export function ProgressBar({
  value,
  max,
  tone = "info",
  label,
  className,
}: {
  value: number;
  max: number;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}
    >
      <div className={cn("h-full rounded-full", fill[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** 1–N segmented scale (fatigue / humeur / stress / qualité). */
export function SegmentScale({
  value,
  max = 5,
  tone = "info",
  label,
  className,
}: {
  value: number | null;
  max?: number;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="meter"
      aria-valuemin={1}
      aria-valuemax={max}
      aria-valuenow={value ?? undefined}
      aria-label={label}
      className={cn("flex w-full gap-1", className)}
    >
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={cn("h-1.5 flex-1 rounded-full", value != null && i < value ? fill[tone] : "bg-surface-3")}
        />
      ))}
    </div>
  );
}
