import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { plural } from "@/components/category/format";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/card";
import { zeroBasedScale } from "@/lib/chart-scale";
import { formatDayMonth } from "@/lib/format";
import type { ExerciseDay } from "@/lib/types";

/** Beyond two weeks, only Mondays (and today) are labelled under the axis. */
const DAILY_LABELS_MAX = 14;

/**
 * "Exercise minutes over 14 days": goal reached = green, not reached = neutral grey,
 * Rest days break the line instead of counting as zero (a dashed ring on the axis); today
 * and the goal are dashed. Round ticks from zero; every day is labelled up to two weeks,
 * Mondays only beyond (30 labels would be truncated).
 */
export function ExerciseChart({ days, goalMin, provenance }: { days: ExerciseDay[]; goalMin: number; provenance: string }) {
  const counted = days.filter((d) => !d.restDay && !d.inProgress && d.minutes != null);
  const reached = counted.filter((d) => (d.minutes ?? 0) >= goalMin).length;
  const restDays = days.filter((d) => d.restDay).length;
  const { domain, ticks } = zeroBasedScale(Math.max(goalMin * 1.5, ...days.map((d) => d.minutes ?? 0)));
  const max = domain[1];
  const sparseLabels = days.length > DAILY_LABELS_MAX;
  /** Day number, or "Nov 2" on Mondays only when the period is long. */
  const dayText = (iso: string) =>
    sparseLabels ? (new Date(iso).getUTCDay() === 1 ? formatDayMonth(iso) : "") : String(new Date(iso).getUTCDate());

  const points: ExercisePoint[] = days.map((d) => {
    const date = formatDayMonth(d.date);
    if (d.restDay) {
      return { key: d.date, value: null, variant: "absent", label: dayText(d.date), title: `${date}: rest day` };
    }
    if (d.inProgress) {
      return {
        key: d.date,
        value: d.minutes,
        variant: "current",
        label: "Today",
        labelTone: "current",
        title: `Today, in progress: ${d.minutes ?? 0} of ${d.goal} min`,
      };
    }
    return {
      key: d.date,
      value: d.minutes,
      tone: d.minutes != null && d.minutes >= d.goal ? "nominal" : "neutral",
      label: dayText(d.date),
      title: d.minutes != null ? `${date}: ${d.minutes} of ${d.goal} min` : `${date}: no data received`,
    };
  });

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader
        title={days.length === 1 ? "Exercise minutes today" : `Exercise minutes over ${days.length} days`}
        subtitle={`Goal: ${goalMin} min per day · reached on ${reached} of ${counted.length} days${restDays ? ` (${plural(restDays, "rest day")})` : ""}`}
        provenance={provenance}
      />
      <ExercisePlot
        points={points}
        max={max}
        ticks={ticks}
        sparseLabels={sparseLabels}
        height={160}
        reference={goalMin}
        label={`Exercise minutes per day over ${days.length} days, goal ${goalMin} min`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-nominal", label: "Goal reached" },
          { swatch: "fill", color: "bg-line-strong", label: "Below goal" },
          { swatch: "dashed", color: "border-accent bg-accent/8", label: "Today, in progress" },
          ...(restDays ? [{ swatch: "dashed" as const, color: "border-fg-3", label: "Rest day" }] : []),
          { swatch: "dashed-line", label: `Goal ${goalMin} min` },
        ]}
      />
    </Card>
  );
}

type ExercisePoint = {
  key: string;
  value: number | null;
  variant?: "absent" | "current";
  tone?: "nominal" | "neutral";
  label: string;
  labelTone?: "current";
  title: string;
};

function ExercisePlot({ points, max, ticks, sparseLabels, height, reference, label }: {
  points: ExercisePoint[];
  max: number;
  /** Round values from zero (lib/chart-scale.ts zeroBasedScale). */
  ticks: number[];
  /** Few labels (Mondays): let each one overflow its narrow day column. */
  sparseLabels: boolean;
  height: number;
  reference: number;
  label: string;
}) {
  const x = (i: number) => ((i + 0.5) / Math.max(1, points.length)) * 100;
  const y = (value: number) => (1 - value / max) * height;
  let path = "";
  let currentPath = "";
  let previous: ExercisePoint | undefined;
  points.forEach((point, i) => {
    if (point.value == null || point.variant === "absent") {
      previous = undefined;
      return;
    }
    const position = `${x(i)} ${y(point.value)}`;
    if (point.variant === "current") {
      if (previous?.value != null) currentPath += `M${x(i - 1)} ${y(previous.value)} L${position} `;
    } else {
      path += `${previous ? "L" : "M"}${position} `;
    }
    previous = point;
  });

  return (
    <figure aria-label={label} className="flex gap-3">
      <div aria-hidden className="relative w-14 shrink-0 text-right text-mono-sm text-fg-3" style={{ height }}>
        {ticks.map((value) => (
          <span key={value} className="absolute right-0 -translate-y-1/2 leading-none whitespace-nowrap" style={{ top: y(value) }}>
            {value} min
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          <svg aria-hidden viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {ticks.map((value) => (
              <line
                key={value}
                x1="0"
                x2="100"
                y1={y(value)}
                y2={y(value)}
                stroke={value === 0 ? "var(--line-strong)" : "var(--line-subtle)"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <line x1="0" x2="100" y1={y(reference)} y2={y(reference)} stroke="var(--fg-2)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <path d={path} fill="none" stroke="var(--accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <path d={currentPath} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((point, i) => (
            <div key={point.key} title={point.title} className="absolute inset-y-0 -translate-x-1/2" style={{ left: `${x(i)}%`, width: `${100 / Math.max(1, points.length)}%` }}>
              <span className="sr-only">{point.title}</span>
              <span
                aria-hidden
                className={cn(
                  "absolute left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full",
                  point.variant === "absent" || point.value == null ? "border border-dashed border-fg-3 bg-surface"
                    : point.variant === "current" ? "border border-dashed border-accent bg-surface"
                    : point.tone === "nominal" ? "bg-nominal" : "bg-line-strong",
                )}
                style={{ top: point.variant === "absent" || point.value == null ? height : y(point.value) }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden className="mt-5 flex">
          {points.map((point) => (
            <span
              key={point.key}
              className={cn(
                "min-w-0 flex-1 text-center text-mono-sm",
                sparseLabels ? "overflow-visible whitespace-nowrap" : "truncate",
                point.labelTone === "current" ? "text-accent" : "text-fg-3",
              )}
            >
              {point.label}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
