import type { ReactNode } from "react";
import { ProvenanceTag } from "@/components/ui/status";
import { cn } from "@/lib/cn";

/** Chart card header: Heading/18 title, one-line explanation, discreet provenance on the right. */
export function ChartHeader({
  title,
  subtitle,
  provenance,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  provenance?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-h2 text-fg">{title}</h2>
        {subtitle && <p className="text-body-sm text-fg-2">{subtitle}</p>}
      </div>
      {provenance && <ProvenanceTag variant="text">{provenance}</ProvenanceTag>}
    </div>
  );
}

export type LegendItem = {
  label: ReactNode;
  /**
   * "fill" = solid dot, "dashed" = dashed outline (forecast / in progress), "line" = solid
   * line (e.g. a mean), "dashed-line" = dashed reference line (personal habit, goal).
   */
  swatch: "fill" | "dashed" | "line" | "dashed-line";
  /** Colour classes of the swatch, e.g. "bg-caution" or "border-violet bg-violet/8". */
  color?: string;
  labelClassName?: string;
};

/** Chart legend row (12 px swatches, Caption/12). */
export function ChartLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-5 gap-y-2", className)}>
      {items.map((it, i) => (
        <li key={i} className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "shrink-0",
              it.swatch === "fill" && "size-3 rounded-sm",
              it.swatch === "dashed" && "size-3 rounded-sm border-[1.5px] border-dashed",
              it.swatch === "line" && "h-0.5 w-4",
              it.swatch === "dashed-line" && "w-4 border-t-[1.5px] border-dashed",
              it.color ?? (it.swatch === "line" ? "bg-fg-2" : it.swatch === "dashed-line" ? "border-fg-2" : undefined),
            )}
          />
          <span className={cn("text-caption text-fg-2", it.labelClassName)}>{it.label}</span>
        </li>
      ))}
    </ul>
  );
}

export type CategoryBar = {
  key: string;
  /** null = no data received: drawn as an empty dashed marker, never as a zero. */
  value: number | null;
  /**
   * "solid" (observed), "forecast" (violet dashed), "current" (today, in progress: cyan dashed),
   * "absent" (e.g. rest day: thin muted marker, not a value).
   */
  variant?: "solid" | "forecast" | "current" | "absent";
  tone?: "neutral" | "nominal" | "caution";
  /** Uncertainty interval of a forecast bar, drawn as a soft violet band. */
  range?: [number, number];
  label: ReactNode;
  labelTone?: "default" | "forecast" | "current";
  /** Accessible description / tooltip of the bar. */
  title: string;
};

const solidTone = {
  neutral: "bg-line-strong",
  nominal: "bg-nominal",
  caution: "bg-caution",
} as const;

const variantClass = {
  forecast: "border-[1.5px] border-dashed border-violet bg-violet/8",
  current: "border-[1.5px] border-dashed border-accent bg-accent/8",
} as const;

const labelTone = {
  default: "text-fg-3",
  forecast: "text-violet",
  current: "text-accent",
} as const;

/**
 * Daily bar chart of the category screens (sleep nights, exercise minutes): fixed pixel
 * gap between bars, dashed reference line (personal habit or goal), forecast and in-progress
 * bars, explicit absences, and an axis row aligned on the bars.
 *
 * Local variant of components/charts BarChart, whose 6 % gap leaves almost no room for
 * 14–17 bars and whose axis labels cannot be coloured.
 */
export function CategoryBarChart({
  bars,
  max,
  height,
  reference,
  gapClassName = "gap-3",
  label,
}: {
  bars: CategoryBar[];
  max: number;
  height: number;
  reference?: number;
  gapClassName?: string;
  label: string;
}) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  return (
    <figure className="flex flex-col gap-5" aria-label={label}>
      <div className={cn("relative flex items-end", gapClassName)} style={{ height }}>
        {bars.map((b) => {
          const variant = b.variant ?? "solid";
          return (
            <div key={b.key} className="relative flex h-full min-w-0 flex-1 items-end" title={b.title}>
              <span className="sr-only">{b.title}</span>
              {b.range && (
                <div
                  aria-hidden
                  className="absolute inset-x-0 rounded-sm bg-violet/12"
                  style={{ bottom: pct(b.range[0]), height: pct(b.range[1] - b.range[0]) }}
                />
              )}
              {variant === "absent" ? (
                <div aria-hidden className="h-1 w-full rounded-t-sm bg-fg-3" />
              ) : b.value == null ? (
                <div aria-hidden className="h-1 w-full rounded-sm border border-dashed border-line-strong" />
              ) : (
                <div
                  aria-hidden
                  className={cn(
                    "relative w-full rounded-t-sm",
                    variant === "solid" ? solidTone[b.tone ?? "neutral"] : variantClass[variant],
                  )}
                  style={{ height: pct(b.value) }}
                />
              )}
            </div>
          );
        })}
        {reference != null && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-fg-2/60"
            style={{ bottom: pct(reference) }}
          />
        )}
      </div>
      <div aria-hidden className={cn("flex", gapClassName)}>
        {bars.map((b) => (
          <span key={b.key} className={cn("min-w-0 flex-1 truncate text-center text-mono-sm", labelTone[b.labelTone ?? "default"])}>
            {b.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
