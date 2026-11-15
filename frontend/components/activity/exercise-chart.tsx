import { CategoryBarChart, ChartHeader, ChartLegend, type CategoryBar } from "@/components/category/chart";
import { plural } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { formatDayMonth } from "@/lib/format";
import type { ExerciseDay } from "@/lib/types";

/**
 * "Exercise minutes over 14 days": goal reached = green, not reached = neutral grey,
 * rest day = an absence marker (not a zero), today = dashed "in progress"; the goal is a dashed line.
 */
export function ExerciseChart({ days, goalMin, provenance }: { days: ExerciseDay[]; goalMin: number; provenance: string }) {
  const counted = days.filter((d) => !d.restDay && !d.inProgress && d.minutes != null);
  const reached = counted.filter((d) => (d.minutes ?? 0) >= goalMin).length;
  const restDays = days.filter((d) => d.restDay).length;
  const max = Math.max(goalMin * 1.5, ...days.map((d) => d.minutes ?? 0));

  const bars: CategoryBar[] = days.map((d) => {
    const date = formatDayMonth(d.date);
    if (d.restDay) {
      return { key: d.date, value: null, variant: "absent", label: "rest", title: `${date}: rest day` };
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
      label: String(new Date(d.date).getUTCDate()),
      title: d.minutes != null ? `${date}: ${d.minutes} of ${d.goal} min` : `${date}: no data received`,
    };
  });

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader
        title={`Exercise minutes over ${days.length} days`}
        subtitle={`Goal: ${goalMin} min per day · reached on ${reached} of ${counted.length} days${restDays ? ` (${plural(restDays, "rest day")})` : ""}`}
        provenance={provenance}
      />
      <CategoryBarChart
        bars={bars}
        max={max}
        height={160}
        reference={goalMin}
        gapClassName="gap-2 @3xl:gap-4"
        label={`Exercise minutes per day over ${days.length} days, goal ${goalMin} min`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-nominal", label: "Goal reached" },
          { swatch: "fill", color: "bg-line-strong", label: "Below goal" },
          { swatch: "dashed", color: "border-accent bg-accent/8", label: "Today, in progress" },
          { swatch: "line", label: `Goal ${goalMin} min` },
        ]}
      />
    </Card>
  );
}
