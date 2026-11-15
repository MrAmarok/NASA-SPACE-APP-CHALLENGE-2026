import { LineChart } from "@/components/charts/charts";
import { ChartHeader } from "@/components/category/chart";
import { Card } from "@/components/ui/card";
import { formatDayMonth, formatTime } from "@/lib/format";
import type { MetricSeries } from "@/lib/types";

const HEIGHT = 200;
const GRID = [80, 70, 60];

/**
 * "Fréquence cardiaque sur 7 jours": line over the personal band (green zone), a few
 * gridlines with their values, and day labels.
 */
export function HeartRateChart({ series, provenance }: { series: MetricSeries; provenance: string }) {
  const ref = series.reference;
  // Domain padded around the gridlines so the band and the peaks keep some air (50–90 bpm in the design).
  const domain: [number, number] = [
    Math.min(50, series.summary.min - 5),
    Math.max(90, series.summary.max + 5),
  ];
  const top = (v: number) => `${((domain[1] - v) / (domain[1] - domain[0])) * 100}%`;
  const periodLabel = series.period === "24h" ? "24 h" : series.period === "30d" ? "30 jours" : "7 jours";
  const ticks = Array.from({ length: Math.min(7, series.points.length) }, (_, i) => {
    const point = series.points[Math.round(i * (series.points.length - 1) / Math.max(1, Math.min(7, series.points.length) - 1))];
    return { at: point.at, label: series.period === "24h" ? formatTime(point.at) : formatDayMonth(point.at) };
  });

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader
        title={`Fréquence cardiaque sur ${periodLabel}`}
        subtitle={
          <>
            Moyenne {series.summary.avg} {series.unit}
            {ref && ` · la zone verte correspond à votre plage habituelle (${ref.low}–${ref.high} ${ref.unit})`}
          </>
        }
        provenance={provenance}
      />
      <div
        className="relative"
        style={{ height: HEIGHT }}
        role="img"
        aria-label={`Fréquence cardiaque sur ${periodLabel} : moyenne ${series.summary.avg} bpm, minimum ${series.summary.min}, maximum ${series.summary.max}${ref ? `, plage habituelle ${ref.low}–${ref.high} bpm` : ""}.`}
      >
        {GRID.map((v) => (
          <div key={v} aria-hidden className="absolute inset-x-0 flex -translate-y-1/2 items-center" style={{ top: top(v) }}>
            <span className="w-9 shrink-0 text-mono-sm text-fg-3">{v}</span>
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
