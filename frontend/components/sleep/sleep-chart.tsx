import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { provenanceLine, shortSource } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { formatDurationLong } from "@/lib/format";
import type { Forecast, SleepNight } from "@/lib/types";
import { LastNightChart } from "./last-night-chart";
import { SleepLineChart } from "./sleep-line-chart";
import { dayLabel, WEEKDAY_NAMES, weekday } from "./sleep-weeks";

export type SleepPeriod = "24h" | "7d" | "14d" | "30d";

const dayKey = (iso: string) => iso.slice(0, 10);

/**
 * "Your nights".
 * - 7, 14 or 30 days: one point per night on an hour axis (components/sleep/sleep-line-chart.tsx),
 *   exactly the period's nights on the day axis. Cyan = within the personal habit, amber =
 *   shorter than the personal range; each calendar week keeps its own mean (flat segment +
 *   value under the axis), the personal habit is the dashed line, and the experimental
 *   forecast has its own panel on the right. Hover or touch shows the nearest night.
 * - 24 h: the last night on a clock axis, against the usual window (last-night-chart.tsx).
 */
export function SleepChart({
  id,
  nights,
  forecast,
  period = "14d",
  referenceMin,
  personalLowMin,
}: {
  id?: string;
  nights: SleepNight[];
  forecast: Forecast;
  period?: SleepPeriod;
  /** Personal habit (30-day mean), e.g. 410 min = 6 h 50. */
  referenceMin: number;
  /** Low bound of the personal range: shorter nights are highlighted. */
  personalLowMin: number;
}) {
  const uncertainty = Math.round(Math.max(0, ...forecast.points.map((p) => (p.upper - p.lower) / 2)));
  const last = nights[nights.length - 1];
  const provenance = last ? provenanceLine(last.origin, shortSource(last.source)) : undefined;

  if (period === "24h" && last) {
    const tonight = forecast.points.find((p) => dayKey(p.at) > dayKey(last.date));
    const short = last.durationMin != null && personalLowMin > 0 && last.durationMin < personalLowMin;
    const night = `Night ending ${WEEKDAY_NAMES[weekday(last.date)]}, ${dayLabel(last.date)}`;
    return (
      <Card id={id} className="flex scroll-mt-8 flex-col gap-5">
        <ChartHeader
          title="Last night"
          subtitle={`${night}${last.durationMin != null ? ` · ${formatDurationLong(last.durationMin)}` : ""}${
            short ? " · shorter than usual" : ""
          } · your usual: ${formatDurationLong(referenceMin)}`}
          provenance={provenance}
        />
        <LastNightChart
          last={last}
          previous={nights.slice(0, -1)}
          referenceMin={referenceMin}
          personalLowMin={personalLowMin}
          tonight={tonight}
          label={`${night}: bedtime and wake-up compared with your usual window`}
        />
        <ChartLegend
          items={[
            { swatch: "fill", color: "bg-accent", label: "Last night" },
            { swatch: "fill", color: "bg-caution", label: "Shorter than usual" },
            { swatch: "dashed", color: "border-fg-2", label: "Your usual" },
          ]}
        />
      </Card>
    );
  }

  const shortNights = nights.filter((n) => n.durationMin != null && n.durationMin < personalLowMin).length;
  return (
    <Card id={id} className="flex scroll-mt-8 flex-col gap-5">
      <ChartHeader
        title="Your nights"
        subtitle={`Last ${nights.length} nights${
          shortNights ? ` · ${shortNights} shorter than usual` : ""
        } · your usual: ${formatDurationLong(referenceMin)}`}
        provenance={provenance}
      />
      <SleepLineChart
        nights={nights}
        forecast={forecast.points}
        referenceMin={referenceMin}
        personalLowMin={personalLowMin}
        height={220}
        label={`Length of the last ${nights.length} nights, with each week's average and the experimental forecast of the next ${forecast.points.length}`}
      />
      <ChartLegend
        items={[
          { swatch: "line", color: "bg-accent", label: "Night length" },
          { swatch: "fill", color: "bg-caution", label: "Shorter nights" },
          { swatch: "line", color: "bg-fg", label: "Week average" },
          { swatch: "dashed-line", label: "Your usual" },
          ...(forecast.points.length
            ? [
                {
                  swatch: "dashed" as const,
                  color: "border-violet bg-violet/8",
                  label: `Experimental forecast · ± ${uncertainty} min`,
                  labelClassName: "text-violet",
                },
              ]
            : []),
        ]}
      />
    </Card>
  );
}
