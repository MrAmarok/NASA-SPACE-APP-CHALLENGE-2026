import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { plural } from "@/components/category/format";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/card";
import { formatDayMonth } from "@/lib/format";
import type { ExerciseDay } from "@/lib/types";

/**
 * "Minutes d’exercice sur 14 jours": goal reached = green, not reached = neutral grey,
 * Rest days break the line instead of counting as zero; today and the goal are dashed.
 */
export function ExerciseChart({ days, goalMin, provenance }: { days: ExerciseDay[]; goalMin: number; provenance: string }) {
  const counted = days.filter((d) => !d.restDay && !d.inProgress && d.minutes != null);
  const reached = counted.filter((d) => (d.minutes ?? 0) >= goalMin).length;
  const restDays = days.filter((d) => d.restDay).length;
  const max = Math.max(goalMin * 1.5, ...days.map((d) => d.minutes ?? 0));

  const points: ExercisePoint[] = days.map((d) => {
    const date = formatDayMonth(d.date);
    if (d.restDay) {
      return { key: d.date, value: null, variant: "absent", label: "repos", title: `${date} : jour de repos` };
    }
    if (d.inProgress) {
      return {
        key: d.date,
        value: d.minutes,
        variant: "current",
        label: "Auj.",
        labelTone: "current",
        title: `Aujourd’hui, en cours : ${d.minutes ?? 0} min sur ${d.goal}`,
      };
    }
    return {
      key: d.date,
      value: d.minutes,
      tone: d.minutes != null && d.minutes >= d.goal ? "nominal" : "neutral",
      label: String(new Date(d.date).getUTCDate()),
      title: d.minutes != null ? `${date} : ${d.minutes} min sur ${d.goal}` : `${date} : aucune donnée reçue`,
    };
  });

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader
        title={`Minutes d’exercice sur ${days.length} jours`}
        subtitle={`Objectif : ${goalMin} min par jour · atteint ${reached} jours sur ${counted.length}${restDays ? ` (${plural(restDays, "jour")} de repos)` : ""}`}
        provenance={provenance}
      />
      <ExercisePlot
        points={points}
        max={max}
        height={160}
        reference={goalMin}
        label={`Minutes d’exercice par jour sur ${days.length} jours, objectif ${goalMin} min`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-nominal", label: "Objectif atteint" },
          { swatch: "fill", color: "bg-line-strong", label: "Sous l’objectif" },
          { swatch: "dashed", color: "border-accent bg-accent/8", label: "Aujourd’hui, en cours" },
          { swatch: "dashed-line", label: `Objectif ${goalMin} min` },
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

function ExercisePlot({ points, max, height, reference, label }: {
  points: ExercisePoint[];
  max: number;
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
      <div aria-hidden className="flex shrink-0 flex-col justify-between text-mono-sm text-fg-3" style={{ height }}>
        {[max, max / 2, 0].map((value) => <span key={value}>{Math.round(value)} min</span>)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          <svg aria-hidden viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {[0, max / 2, max].map((value) => (
              <line key={value} x1="0" x2="100" y1={y(value)} y2={y(value)} stroke="var(--line-subtle)" vectorEffect="non-scaling-stroke" />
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
            <span key={point.key} className={cn("min-w-0 flex-1 truncate text-center text-mono-sm", point.labelTone === "current" ? "text-accent" : "text-fg-3")}>{point.label}</span>
          ))}
        </div>
      </div>
    </figure>
  );
}
