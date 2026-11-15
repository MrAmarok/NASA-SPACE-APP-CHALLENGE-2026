"use client";

import { useState, type PointerEvent } from "react";
import { LineChart } from "@/components/charts/charts";
import { ChartHeader } from "@/components/category/chart";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatDayMonth, formatNumber, formatTime, formatWeekday } from "@/lib/format";
import type { MetricSeries, VitalMetric } from "@/lib/types";
import { bucketMs, fillPeriod, indexX, niceScale, startsEmpty, thinTicks, timeTicks } from "@/lib/chart-scale";
import { vitalLabel } from "./vitals-meta";

const HEIGHT = 200;

/** Title of a metric in the large trend view ("Blood pressure (systolic)"): the series value. */
export function vitalTrendLabel(metric: VitalMetric): string {
  return metric === "blood_pressure" ? `${vitalLabel(metric)} (systolic)` : vitalLabel(metric);
}

/** Below / within / above the personal range, for the hover tooltip. */
function rangeLabel(value: number, ref: MetricSeries["reference"]): string | null {
  if (!ref) return null;
  if (value < ref.low) return "Below your usual range";
  if (value > ref.high) return "Above your usual range";
  return "Within your usual range";
}

/**
 * "Heart rate over 7 days" — generalized to any vital: line over the personal band (green
 * zone) and the dashed average, on round ticks with their unit (lib/chart-scale.ts). Day labels
 * (3-hour slots on 24 h, Mondays beyond 10 days) sit under the point they name, with a faint
 * separator; hover or touch shows the nearest reading.
 *
 * The X axis is the whole period, bucket by bucket (fillPeriod): days without readings stay
 * empty instead of the readings being stretched over the width. On 30 days a point is one
 * day, its average; the day's min–max is in the tooltip, not drawn: a heart rate spans
 * ~45–140 bpm in a day (sleep, exercise) and a band that wide would flatten the trend.
 */
export function VitalTrendChart({
  metric,
  series,
  provenance,
  now,
}: {
  metric: VitalMetric;
  series: MetricSeries;
  provenance: string;
  /** Current instant (server clock): the end of the period. */
  now: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const label = vitalTrendLabel(metric);
  const ref = series.reference;
  const { points, dataFrom } = fillPeriod(series.points, { period: series.period, bucket: series.bucket, now });
  const n = points.length;
  // The drawn values (bucket averages) and the usual range.
  // Vitals are read in whole units (bpm, %, /min, mmHg): no half-unit ticks.
  const { domain, ticks } = niceScale(
    Math.min(series.summary.min, ref?.low ?? Infinity),
    Math.max(series.summary.max, ref?.high ?? -Infinity),
    { minStep: 1 },
  );
  const digits = ticks.length > 1 && ticks[1] - ticks[0] < 1 ? 1 : 0;
  const pctY = (v: number) => ((domain[1] - v) / (domain[1] - domain[0] || 1)) * 100;
  const periodLabel = series.period === "24h" ? "24 h" : series.period === "30d" ? "30 days" : "7 days";
  const xTicks = thinTicks(timeTicks(points, series.period), n);
  // Daily buckets carry no meaningful time of day; each day is also drawn as a dot.
  const daily = (bucketMs(series.bucket) ?? 0) >= 20 * 3_600_000;
  const partial = startsEmpty(points) && dataFrom;
  // Readings far apart (blood pressure every few days): joined by the line, each one a dot.
  const sparse = points.filter((p) => p.value != null).length <= n * 0.4;

  const track = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (n < 2 || !rect.width) return;
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const hovered = hover != null ? points[hover] : null;
  const hx = hover != null ? indexX(hover, n) : 0;
  const edge = (pct: number) => (pct < 18 ? "translate-x-0" : pct > 82 ? "-translate-x-full" : "-translate-x-1/2");
  const status = hovered?.value != null ? rangeLabel(hovered.value, ref) : null;

  return (
    <Card className="flex flex-col gap-5">
      <ChartHeader
        title={`${label} over ${periodLabel}`}
        subtitle={
          <>
            Average {formatNumber(series.summary.avg)} {series.unit}
            {ref && ` · the green zone is your usual range (${ref.low}–${ref.high} ${ref.unit})`}
            {partial && ` · readings since ${formatDayMonth(dataFrom)}`}
            {daily && " · one point per day (its average)"}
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
        {/* Y axis: round values, the unit on the top one; the bottom line is the X axis. */}
        {ticks.map((v, k) => (
          <div key={v} aria-hidden className="absolute inset-x-0 flex -translate-y-1/2 items-center" style={{ top: `${pctY(v)}%` }}>
            <span className="w-16 shrink-0 pr-2 text-right text-mono-sm whitespace-nowrap text-fg-3">
              {formatNumber(v, digits)}
              {k === ticks.length - 1 && series.unit ? ` ${series.unit}` : ""}
            </span>
            <span className={cn("h-px flex-1", k === 0 ? "bg-line-strong" : "bg-line-subtle")} />
          </div>
        ))}

        <div
          aria-hidden
          className="absolute inset-y-0 right-0 left-16 touch-pan-y"
          onPointerMove={track}
          onPointerDown={track}
          onPointerLeave={() => setHover(null)}
        >
          {/* Day (or 3-hour) separators */}
          {xTicks.slice(1).map((t) => (
            <div key={t.at} className="absolute inset-y-0 w-px bg-line-subtle" style={{ left: `${indexX(t.index, n)}%` }} />
          ))}
          {(daily || sparse) &&
            points.map((p, i) =>
              p.value == null ? null : (
                <span
                  key={p.at}
                  className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
                  style={{ left: `${indexX(i, n)}%`, top: `${pctY(p.value)}%` }}
                />
              ),
            )}
          <LineChart
            showYAxis={false}
            points={points}
            domain={domain}
            height={HEIGHT}
            band={ref ? [ref.low, ref.high] : undefined}
            reference={series.summary.avg}
            connectGaps
          />

          {hovered && (
            <>
              <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg-3/70" style={{ left: `${hx}%` }} />
              {hovered.value != null && (
                <span
                  className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface"
                  style={{ left: `${hx}%`, top: `${pctY(hovered.value)}%` }}
                />
              )}
              <div
                className={cn(
                  "pointer-events-none absolute z-10 flex min-w-44 flex-col gap-0.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-caption text-fg-2 shadow-lg",
                  hovered.value != null && pctY(hovered.value) < 50 ? "bottom-2" : "top-1",
                  edge(hx),
                )}
                style={{ left: `${hx}%` }}
              >
                <span className="text-fg-3">
                  {formatWeekday(hovered.at)}, {formatDayMonth(hovered.at)}
                  {!daily && ` · ${formatTime(hovered.at)}`}
                </span>
                {hovered.value == null ? (
                  <span className="text-fg">No reading</span>
                ) : (
                  <>
                    <span className="text-body-strong text-fg">
                      {formatNumber(hovered.value, digits)} {series.unit}
                    </span>
                    {hovered.count != null && hovered.count > 1 && (
                      <span>
                        Average of {hovered.count} readings
                        {hovered.min != null &&
                          hovered.max != null &&
                          ` · ${formatNumber(hovered.min, digits)}–${formatNumber(hovered.max, digits)}`}
                      </span>
                    )}
                    {status && <span>{status}</span>}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* X axis: each label under the point it names */}
      <div aria-hidden className="relative ml-16 h-4 text-caption text-fg-3">
        {xTicks.map((t) => {
          const pct = indexX(t.index, n);
          return (
            <span
              key={t.at}
              className={cn(
                "absolute top-0 leading-4 whitespace-nowrap",
                pct < 4 ? "translate-x-0" : pct > 96 ? "-translate-x-full" : "-translate-x-1/2",
              )}
              style={{ left: `${pct}%` }}
            >
              {t.kind === "hour" ? formatTime(t.at) : formatDayMonth(t.at)}
            </span>
          );
        })}
      </div>
    </Card>
  );
}
