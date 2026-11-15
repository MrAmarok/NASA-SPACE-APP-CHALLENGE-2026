"use client";

import { useMemo } from "react";
import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { plural } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatDayMonth, formatNumber, formatTime } from "@/lib/format";
import { bucketDays, mean, type ChartDay, type DomainOptions, type TimedValue } from "./daily-series";
import { DailyLineChart } from "./daily-line-chart";
import { DayTimelineChart } from "./day-timeline-chart";

const KG_DOMAIN: DomainOptions = { step: 0.5, pad: 0.2, minSpan: 1.5 };
const round1 = (v: number) => Math.round(v * 10) / 10;
const kg = (v: number) => `${formatNumber(v, 1)} kg`;
const signedKg = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${formatNumber(Math.abs(v), 1)} kg`;

/**
 * "Body mass" history. Over several days: the mean of each day's weigh-ins (one point per
 * day) with the lowest → highest weigh-in of that day as a range, and each week's mean.
 * Today: the day's weigh-ins on a clock axis with their mean.
 */
export function BodyMassChart({
  readings,
  days,
  now,
  provenance,
  className,
  lastReading,
}: {
  /** Raw weigh-ins (kg) of the period, oldest first. */
  readings: TimedValue[];
  /** Days of the period; 1 = today on a clock axis. */
  days: number;
  now: string;
  provenance: string;
  /** Grid placement, e.g. the subgrid rows shared with the other history chart. */
  className?: string;
  /** Latest weigh-in, for an empty day. */
  lastReading: { valueKg: number | null; measuredAt: string | null };
}) {
  const chartDays = useMemo(
    (): ChartDay[] =>
      bucketDays(readings, days, now).map((b) => {
        const values = b.readings.map((r) => r.value);
        const avg = mean(values);
        return {
          date: b.date,
          value: avg != null ? round1(avg) : null,
          ...(values.length > 1 ? { low: Math.min(...values), high: Math.max(...values) } : {}),
          inProgress: b.inProgress,
          details: b.readings.map((r) => `${formatTime(r.at)} · ${kg(r.value)}`),
        };
      }),
    [readings, days, now],
  );

  if (days <= 1) {
    const today = chartDays[0];
    const todayReadings = readings.filter((r) => r.at.slice(0, 10) === now.slice(0, 10));
    return (
      <Card className={cn("grid content-start gap-5", className)}>
        <ChartHeader
          title="Body mass today"
          subtitle={
            todayReadings.length
              ? `${plural(todayReadings.length, "weigh-in")}, in kg · day average ${kg(today.value!)}`
              : "No weigh-in yet today"
          }
          provenance={provenance}
        />
        {todayReadings.length ? (
          <DayTimelineChart
            points={todayReadings.map((r) => ({ at: r.at, value: r.value }))}
            mode="readings"
            now={now}
            format={kg}
            formatTick={(v) => formatNumber(v, 1)}
            average={today.value}
            domain={KG_DOMAIN}
            valueLabel="Weigh-in"
            label={`Body mass today: ${plural(todayReadings.length, "weigh-in")}, day average ${kg(today.value!)}`}
          />
        ) : (
          <p className="self-center py-10 text-center text-body-sm text-fg-2">
            {lastReading.valueKg != null && lastReading.measuredAt
              ? `Last weigh-in: ${kg(lastReading.valueKg)} on ${formatDayMonth(lastReading.measuredAt)} at ${formatTime(lastReading.measuredAt)}.`
              : "No weigh-in received yet."}
          </p>
        )}
      </Card>
    );
  }

  const measured = chartDays.filter((d) => d.value != null);
  const first = measured[0];
  const last = measured[measured.length - 1];
  const change = first && last && first !== last ? round1(last.value! - first.value!) : null;
  const weighIns = readings.length;

  return (
    <Card className={cn("grid content-start gap-5", className)}>
      <ChartHeader
        title={`Body mass over ${days} days`}
        subtitle={
          measured.length
            ? `Daily average of the weigh-ins, in kg · ${plural(weighIns, "weigh-in")} on ${plural(measured.length, "day")}${change != null ? ` · ${signedKg(change)} since ${formatDayMonth(first.date)}` : ""}`
            : "No weigh-in received over the period"
        }
        provenance={provenance}
      />
      <DailyLineChart
        days={chartDays}
        format={kg}
        formatTick={(v) => formatNumber(v, 1)}
        domain={KG_DOMAIN}
        valueLabel="Daily average"
        label={`Body mass, daily average of the weigh-ins over ${days} days`}
      />
      <ChartLegend
        items={[
          { swatch: "line", color: "bg-accent", label: "Daily average" },
          { swatch: "fill", color: "bg-accent/30", label: "Lowest → highest weigh-in of the day" },
          { swatch: "line", color: "bg-fg", label: "Week average" },
          { swatch: "dashed", color: "border-accent", label: "Today, so far" },
          { swatch: "dashed", color: "border-fg-3", label: "No weigh-in" },
        ]}
      />
    </Card>
  );
}
