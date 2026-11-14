import { CategoryBarChart, ChartHeader, ChartLegend, type CategoryBar } from "@/components/category/chart";
import { plural } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { formatDayMonth } from "@/lib/format";
import type { ExerciseDay } from "@/lib/types";

/**
 * "Minutes d’exercice sur 14 jours": goal reached = green, not reached = neutral grey,
 * rest day = an absence marker (not a zero), today = dashed "en cours"; the goal is a dashed line.
 */
export function ExerciseChart({ days, goalMin, provenance }: { days: ExerciseDay[]; goalMin: number; provenance: string }) {
  const counted = days.filter((d) => !d.restDay && !d.inProgress && d.minutes != null);
  const reached = counted.filter((d) => (d.minutes ?? 0) >= goalMin).length;
  const restDays = days.filter((d) => d.restDay).length;
  const max = Math.max(goalMin * 1.5, ...days.map((d) => d.minutes ?? 0));

  const bars: CategoryBar[] = days.map((d) => {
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
      <CategoryBarChart
        bars={bars}
        max={max}
        height={160}
        reference={goalMin}
        gapClassName="gap-2 @3xl:gap-4"
        label={`Minutes d’exercice par jour sur ${days.length} jours, objectif ${goalMin} min`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-nominal", label: "Objectif atteint" },
          { swatch: "fill", color: "bg-line-strong", label: "Sous l’objectif" },
          { swatch: "dashed", color: "border-accent bg-accent/8", label: "Aujourd’hui, en cours" },
          { swatch: "line", label: `Objectif ${goalMin} min` },
        ]}
      />
    </Card>
  );
}
