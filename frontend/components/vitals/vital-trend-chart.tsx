import { LineChart } from "@/components/charts/charts";
import { ChartHeader } from "@/components/category/chart";
import { Card } from "@/components/ui/card";
import { formatDayMonth, formatNumber, formatTime } from "@/lib/format";
import type { MetricSeries, VitalMetric } from "@/lib/types";
import { vitalLabel } from "./vitals-meta";

const HEIGHT = 200;

/** Title of a metric in the large trend view ("Blood pressure (systolic)"): the series value. */
export function vitalTrendLabel(metric: VitalMetric): string {
  return metric === "blood_pressure" ? `${vitalLabel(metric)} (systolic)` : vitalLabel(metric);
}

/**
 * "Heart rate over 7 days" — generalized to any vital: line over the personal band
 * (green zone), a few gridlines with their values, day labels and the dashed average.
 */
export function VitalTrendChart({
  metric,
  series,
  provenance,
}: {
  metric: VitalMetric;
  series: MetricSeries;
  provenance: string;
}) {
  const label = vitalTrendLabel(metric);
  const ref = series.reference;
  const lo = Math.min(series.summary.min, ref?.low ?? Infinity);
  const hi = Math.max(series.summary.max, ref?.high ?? -Infinity);
  // Round the domain to round numbers with some air around the band and the peaks.
  const domain: [number, number] = [
    Math.floor(lo - Math.max(2, (hi - lo) * 0.12)),
    Math.ceil(hi + Math.max(2, (hi - lo) * 0.12)),
  ];
  const top = (v: number) => `${((domain[1] - v) / (domain[1] - domain[0])) * 100}%`;
  const periodLabel = series.period === "24h" ? "24 h" : series.period === "30d" ? "30 days" : "7 days";
  const gridCount = Math.min(7, series.points.length);
  const ticks = Array.from({ length: gridCount }, (_, i) => {
    const point = series.points[Math.round(i * (series.points.length - 1) / Math.max(1, gridCount - 1))];
    return { at: point.at, label: series.period === "24h" ? formatTime(point.at) : formatDayMonth(point.at) };
  });
  const gridlines = [domain[1], Math.round((domain[0] + domain[1]) / 2), domain[0]];

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader        title={`${label} over ${periodLabel}`}
        subtitle={
          <>
            Average {formatNumber(series.summary.avg)} {series.unit}
            {ref && ` · the green zone is your usual range (${ref.low}–${ref.high} ${ref.unit})`}
          </>
        }
        provenance={provenance}
      />
      <div
        className="relative"
        style={{ height: HEIGHT }}
        role="img"
        aria-label={`${label} over ${periodLabel}: average ${formatNumber(series.summary.avg)} ${series.unit}, minimum ${formatNumber(series.summary.min)}, maximum ${formatNumber(series.summary.max)}${ref ? `, usual range ${ref.low}–${ref.high} ${ref.unit}` : ""}.`}
      >
        {gridlines.map((v) => (
          <div key={v} aria-hidden className="absolute inset-x-0 flex -translate-y-1/2 items-center" style={{ top: top(v) }}>
            <span className="w-9 shrink-0 text-mono-sm text-fg-3">{formatNumber(v, Number.isInteger(v) ? 0 : 1)}</span>
            <span className="h-px flex-1 bg-line-subtle" />
          </div>
        ))}
        <div className="absolute inset-y-0 right-0 left-9">
          <LineChart
            showYAxis={false}
            points={series.points}
            domain={domain}
            height={HEIGHT}
            band={ref ? [ref.low, ref.high] : undefined}
            reference={series.summary.avg}
          />
        </div>
      </div>
      <div aria-hidden className="flex justify-between pl-9 text-caption text-fg-3">
        {ticks.map((tick) => (
          <span key={tick.at}>{tick.label}</span>
        ))}
      </div>
    </Card>
  );
}
