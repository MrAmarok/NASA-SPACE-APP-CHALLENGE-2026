"use client";

import { useState } from "react";
import { Sparkline } from "@/components/charts/charts";
import { formatNumber } from "@/lib/format";
import type { MetricSeries, VitalMetric } from "@/lib/types";
import { cn } from "@/lib/cn";
import { VITALS, vitalLabel } from "./vitals-meta";
import { VitalTrendChart } from "./vital-trend-chart";

const PERIOD_LABEL = { "24h": "24 h", "7d": "7 days", "30d": "30 days" } as const;

/**
 * Trend of each vital, in a grid under the metric cards: one sparkline per vital
 * (dashed average line, usual range in the caption). The large chart below shows the
 * selected vital — the only enlarged one, so no information is duplicated; clicking a
 * card enlarges it.
 */
export function VitalSparklines({
  series,
  provenance,
  period,
}: {
  series: Partial<Record<VitalMetric, MetricSeries>>;
  provenance: Partial<Record<VitalMetric, string>>;
  period: "24h" | "7d" | "30d";
}) {
  const [selected, setSelected] = useState<VitalMetric>("heart_rate");
  const order: VitalMetric[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];
  const expanded = series[selected];
  const expandedValues = (expanded?.points ?? []).flatMap((p) => (p.value == null ? [] : [p.value]));

  return (
    <>
      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {order.map((metric) => {
          const s = series[metric];
          const values = (s?.points ?? []).flatMap((p) => (p.value == null ? [] : [p.value]));
          const Icon = VITALS[metric]?.icon;
          const isSelected = metric === selected;
          return (
            <button
              key={metric}
              type="button"
              onClick={() => setSelected(metric)}
              aria-pressed={isSelected}
              className={cn(
                "flex flex-col gap-3 rounded-lg bg-surface p-6 text-left transition-colors",
                isSelected
                  ? "border-[1.5px] border-accent p-[23.5px]"
                  : "border border-line-subtle hover:border-line hover:bg-surface-2",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className={cn("flex items-center gap-2 text-caption-strong", isSelected ? "text-fg" : "text-fg-2")}>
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
                    average={s?.summary.avg}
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
            </button>
          );
        })}
      </div>

      {expanded && expandedValues.length > 1 && (
        <VitalTrendChart metric={selected} series={expanded} provenance={provenance[selected] ?? ""} />
      )}
    </>
  );
}
