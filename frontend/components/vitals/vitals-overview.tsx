"use client";

import { useState } from "react";
import { MetricLabel, MetricValue, StatusLine } from "@/components/category/metric-card";
import { provenanceLine, shortSource } from "@/components/category/format";
import { Sparkline } from "@/components/charts/charts";
import { ProvenanceTag } from "@/components/ui/status";
import { formatNumber, relativeTime } from "@/lib/format";
import { useLiveLatest, useNow } from "@/lib/live-store";
import type { LatestValue, MetricSeries, VitalMetric } from "@/lib/types";
import { cn } from "@/lib/cn";
import { VITALS, cardStatus, vitalLabel, vitalValue } from "./vitals-meta";
import { VitalTrendChart } from "./vital-trend-chart";
import { fillPeriod } from "@/lib/chart-scale";

const PERIOD_LABEL = { "24h": "24 h", "7d": "7 days", "30d": "30 days" } as const;
const ORDER: VitalMetric[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];

/**
 * One card per vital: the live current value (status, provenance) and, under a divider,
 * the period trend — sparkline with its dashed average and the avg/min/max caption.
 * The four cards are double-width (two of the old metric cards) and clickable: the
 * clicked vital is enlarged in the single large chart below, so nothing is duplicated.
 */
export function VitalsOverview({
  latest,
  series,
  serverNow,
  period,
}: {
  latest: LatestValue[];
  series: Partial<Record<VitalMetric, MetricSeries>>;
  serverNow: string;
  period: "24h" | "7d" | "30d";
}) {
  const [selected, setSelected] = useState<VitalMetric>("heart_rate");
  const now = useNow(serverNow);
  const expanded = series[selected];
  const expandedValues = (expanded?.points ?? []).flatMap((p) => (p.value == null ? [] : [p.value]));

  return (
    <>
      <div className="grid gap-4 @2xl:grid-cols-2">
        {ORDER.map((metric) => (
          <VitalCard
            key={metric}
            metric={metric}
            initial={latest.find((v) => v.metric === metric)}
            trend={series[metric]}
            period={period}
            selected={metric === selected}
            onSelect={() => setSelected(metric)}
            now={now}
            serverNow={serverNow}
          />
        ))}
        {latest
          .filter((v) => !ORDER.includes(v.metric as VitalMetric))
          .map((value) => (
            <ExtraVitalCard key={value.metric} value={value} serverNow={serverNow} />
          ))}
      </div>

      {expanded && expandedValues.length > 1 && (
        <VitalTrendChart metric={selected} series={expanded} provenance={provenanceOf(latest, selected)} now={serverNow} />
      )}
    </>
  );
}

/** Provenance of a vital's trend, from its latest value's source ("Simulated · montre"). */
function provenanceOf(latest: LatestValue[], metric: VitalMetric): string {
  const value = latest.find((v) => v.metric === metric);
  return value ? provenanceLine(value.origin, shortSource(value.source.label)) : "";
}

function VitalCard({
  metric,
  initial,
  trend,
  period,
  selected,
  onSelect,
  now,
  serverNow,
}: {
  metric: VitalMetric;
  initial: LatestValue | undefined;
  trend: MetricSeries | undefined;
  period: "24h" | "7d" | "30d";
  selected: boolean;
  onSelect: () => void;
  now: string;
  /** End of the period (server clock, stable across renders). */
  serverNow: string;
}) {
  const v = useLiveLatest(metric, initial);
  const Icon = VITALS[metric]?.icon;
  // The whole period, gaps included: readings of the last days only sit at the end.
  const slots = trend ? fillPeriod(trend.points, { period: trend.period, bucket: trend.bucket, now: serverNow }).points : [];
  const line = slots.map((p) => p.value);
  const values = line.filter((x): x is number => x != null);
  const value = v ? vitalValue(v) : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex flex-col gap-3 rounded-lg bg-surface p-6 text-left transition-colors",
        selected
          ? "border-[1.5px] border-accent p-[23.5px]"
          : "border border-line-subtle hover:border-line hover:bg-surface-2",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <MetricLabel icon={Icon && <Icon aria-hidden />}>{vitalLabel(metric)}</MetricLabel>
        <span className="text-caption text-fg-3">{PERIOD_LABEL[period]}</span>
      </div>
      <MetricValue value={value ?? "—"} unit={value ? v?.unit : undefined} />
      <StatusLine {...(v ? cardStatus(v) : { tone: "missing", label: "No value received" })} />
      <ProvenanceTag variant="text">
        {v
          ? provenanceLine(v.origin, v.source.kind !== "manual" && shortSource(v.source.label), relativeTime(v.measuredAt, now))
          : "No source has sent this reading yet"}
      </ProvenanceTag>

      <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
        {values.length > 1 ? (
          <>
            <Sparkline
              values={line}
              connectGaps
              height={56}
              unit={trend?.unit}
              average={trend?.summary.avg}
              label={`${vitalLabel(metric)} over ${PERIOD_LABEL[period]}, between ${formatNumber(Math.min(...values))} and ${formatNumber(Math.max(...values))}${trend?.unit ? ` ${trend.unit}` : ""}`}
            />
            <p className="text-caption text-fg-3">
              Avg {formatNumber(trend?.summary.avg ?? 0)} · min {formatNumber(trend?.summary.min ?? 0)} · max{" "}
              {formatNumber(trend?.summary.max ?? 0)}
              {trend?.unit ? ` ${trend.unit}` : ""}
              {trend?.reference ? ` · usual ${formatNumber(trend.reference.low)}–${formatNumber(trend.reference.high)}` : ""}
            </p>
          </>
        ) : (
          <p className="flex min-h-14 flex-1 items-center text-caption text-fg-3">
            Not enough readings over {PERIOD_LABEL[period]}.
          </p>
        )}
      </div>
    </button>
  );
}

/** A vital outside the four main ones: current value only, not clickable. */
function ExtraVitalCard({ value, serverNow }: { value: LatestValue; serverNow: string }) {
  const v = useLiveLatest(value.metric, value);
  const now = useNow(serverNow);
  const Icon = VITALS[value.metric]?.icon;
  const val = v ? vitalValue(v) : null;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-6">
      <MetricLabel icon={Icon && <Icon aria-hidden />}>{vitalLabel(value.metric)}</MetricLabel>
      <MetricValue value={val ?? "—"} unit={val ? v?.unit : undefined} />
      <StatusLine {...(v ? cardStatus(v) : { tone: "missing", label: "No value received" })} />
      <ProvenanceTag variant="text">
        {v ? provenanceLine(v.origin, v.source.kind !== "manual" && shortSource(v.source.label), relativeTime(v.measuredAt, now)) : ""}
      </ProvenanceTag>
    </div>
  );
}
