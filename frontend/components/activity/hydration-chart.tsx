"use client";

import { useMemo } from "react";
import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { formatLiters, plural } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatNumber, formatTime } from "@/lib/format";
import type { HydrationEntry } from "@/lib/types";
import { bucketDays, type ChartDay, type DomainOptions, type TimedValue } from "./daily-series";
import { DailyLineChart } from "./daily-line-chart";
import { DayTimelineChart, type TimelinePoint } from "./day-timeline-chart";

/** Volumes never go under 0 L (a day with nothing logged yet would otherwise pull the axis to −0.5 L). */
const ML_DOMAIN: DomainOptions = { step: 500, pad: 250, minSpan: 1000, floor: 0 };
const liters = (ml: number) => formatLiters(ml);
const tick = (ml: number) => `${formatNumber(ml / 1000, 1)} L`;

/**
 * "Hydration" history against the daily goal. Over several days: each day's total (one
 * point per day, amber under the goal; today dashed while in progress) and each week's mean
 * of the complete days. Today: the running total, stepping up at each drink.
 */
export function HydrationChart({
  history,
  today,
  goalMl,
  days,
  now,
  provenance,
  className,
}: {
  /** Every drink of the period (mL), oldest first. */
  history: TimedValue[];
  /** Today's drinks, with what was drunk. */
  today: HydrationEntry[];
  goalMl: number;
  /** Days of the period; 1 = today on a clock axis. */
  days: number;
  now: string;
  provenance: string;
  /** Grid placement, e.g. the subgrid rows shared with the other history chart. */
  className?: string;
}) {
  const goal = { value: goalMl, label: `Goal ${liters(goalMl)}` };

  const chartDays = useMemo(
    (): ChartDay[] =>
      bucketDays(history, days, now).map((b) => {
        const total = b.readings.reduce((sum, r) => sum + r.value, 0);
        const none = b.readings.length === 0;
        // Negative entries are corrections of what was logged, not drinks.
        const drinks = b.readings.filter((r) => r.value > 0).length;
        return {
          date: b.date,
          // A day without any drink logged is a gap, not 0 L (today shows its running total).
          value: none && !b.inProgress ? null : total,
          inProgress: b.inProgress,
          caution: !b.inProgress && !none && total < goalMl,
          details: [
            b.inProgress ? `In progress · ${plural(drinks, "drink")}` : plural(drinks, "drink"),
            ...(!none && !b.inProgress ? [total >= goalMl ? "Goal reached" : `${liters(goalMl - total)} under the goal`] : []),
          ],
        };
      }),
    [history, days, now, goalMl],
  );

  if (days <= 1) {
    const entries = [...today].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const points: TimelinePoint[] = [];
    let total = 0;
    for (const e of entries) {
      total += e.volumeMl;
      const signed = e.volumeMl < 0 ? `−${-e.volumeMl}` : `+${e.volumeMl}`;
      points.push({ at: e.at, value: total, details: [`${e.drink} · ${signed} mL`] });
    }
    return (
      <Card className={cn("grid content-start gap-5", className)}>
        <ChartHeader
          title="Hydration today"
          subtitle={`${liters(total)} of ${liters(goalMl)} by ${formatTime(now)} · ${plural(entries.filter((e) => e.volumeMl > 0).length, "drink")}`}
          provenance={provenance}
        />
        <DayTimelineChart
          points={points}
          mode="cumulative"
          now={now}
          format={liters}
          formatTick={tick}
          reference={goal}
          domain={ML_DOMAIN}
          valueLabel="Total so far"
          label={`Hydration today: ${liters(total)} of ${liters(goalMl)}, ${plural(entries.filter((e) => e.volumeMl > 0).length, "drink")}`}
        />
        <ChartLegend
          items={[
            { swatch: "line", color: "bg-accent", label: "Running total" },
            { swatch: "dashed-line", label: `Goal ${liters(goalMl)}` },
          ]}
        />
      </Card>
    );
  }

  const complete = chartDays.filter((d) => !d.inProgress && d.value != null);
  const reached = complete.filter((d) => d.value! >= goalMl).length;
  const todayMl = chartDays[chartDays.length - 1]?.value ?? 0;

  return (
    <Card className={cn("grid content-start gap-5", className)}>
      <ChartHeader
        title={`Hydration over ${days} days`}
        subtitle={
          complete.length
            ? `Total per day · goal reached on ${reached} of ${plural(complete.length, "day")}`
            : todayMl > 0
              ? `Total per day · ${liters(todayMl)} so far today, nothing logged before`
              : "No drink logged over the period"
        }
        provenance={provenance}
      />
      <DailyLineChart
        days={chartDays}
        format={liters}
        formatTick={tick}
        reference={goal}
        isCaution={(v) => v < goalMl}
        domain={ML_DOMAIN}
        valueLabel="Total"
        label={`Hydration, total per day over ${days} days, goal ${liters(goalMl)}`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-accent", label: "Goal reached" },
          { swatch: "fill", color: "bg-caution", label: "Under the goal" },
          { swatch: "dashed", color: "border-accent", label: "Today, in progress" },
          { swatch: "line", color: "bg-fg", label: "Week average" },
          { swatch: "dashed-line", label: `Goal ${liters(goalMl)}` },
        ]}
      />
    </Card>
  );
}
