import { Sparkline } from "@/components/charts/charts";
import { Card } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import type { MetricSeries } from "@/lib/types";
import type { VitalMetric } from "@/lib/api";
import { VITALS, vitalLabel } from "./vitals-meta";

const PERIOD_LABEL = { "24h": "24 h", "7d": "7 days", "30d": "30 days" } as const;

/**
 * Trend of each vital, in a grid under the metric cards: the same period as the
 * screen selector, one sparkline per vital with its average and extrema. The four
 * cards always exist; an absent history is said, never hidden.
 */
export function VitalSparklines({
  series,
  period,
}: {
  series: Partial<Record<VitalMetric, MetricSeries>>;
  period: "24h" | "7d" | "30d";
}) {
  const order: VitalMetric[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];
  return (
    <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
      {order.map((metric) => {
        const s = series[metric];
        const values = (s?.points ?? []).flatMap((p) => (p.value == null ? [] : [p.value]));
        const Icon = VITALS[metric]?.icon;
        return (
          <Card key={metric} className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-caption-strong text-fg-2">
                {Icon && <Icon className="size-4 text-fg-3" aria-hidden />}
                {vitalLabel(metric)}
              </h2>
              <span className="text-caption text-fg-3">{PERIOD_LABEL[period]}</span>
            </div>
            {values.length > 1 ? (
              <>
                <Sparkline
                  values={values}
                  height={56}
                  unit={s?.unit}
                  label={`${vitalLabel(metric)} over ${PERIOD_LABEL[period]}, between ${formatNumber(Math.min(...values))} and ${formatNumber(Math.max(...values))}${s?.unit ? ` ${s.unit}` : ""}`}
                />
                <p className="text-caption text-fg-3">
                  Avg {formatNumber(s?.summary.avg ?? 0)} · min {formatNumber(s?.summary.min ?? 0)} · max{" "}
                  {formatNumber(s?.summary.max ?? 0)}
                  {s?.unit ? ` ${s.unit}` : ""}
                  {s?.reference ? ` · usual ${formatNumber(s.reference.low)}–${formatNumber(s.reference.high)}` : ""}
                </p>
              </>
            ) : (
              <p className="flex min-h-14 flex-1 items-center text-caption text-fg-3">
                Not enough readings over {PERIOD_LABEL[period]}.
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
