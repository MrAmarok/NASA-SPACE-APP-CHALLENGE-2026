import { LineChart } from "@/components/charts/charts";
import { Card } from "@/components/ui/card";
import { ProvenanceTag, originToLabel } from "@/components/ui/status";
import { formatNumber, formatTime } from "@/lib/format";
import type { DataOrigin, EnvironmentThreshold, SeriesPoint } from "@/lib/types";
import { seriesStats } from "./format";

const PLOT_HEIGHT = 140;
/** Inset so that grid lines line up with the centre of the 16 px axis labels. */
const PLOT_INSET = 8;
const STEP = 0.5;
const X_TICKS = 5;

/** CO₂ over 24 h with labelled axes, and the validated safe range when a doctor has set one. */
export function Co2Card({
  series,
  unit,
  origin,
  module,
  threshold,
}: {
  series: SeriesPoint[];
  unit: string;
  origin: DataOrigin;
  module: string;
  threshold?: EnvironmentThreshold;
}) {
  const stats = seriesStats(series);

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-h2 text-fg">CO₂ over 24 h</h2>
        <ProvenanceTag variant="text">
          {originToLabel(origin)} · {module} sensor
        </ProvenanceTag>
      </div>

      {stats ? (
        <>
          <p className="text-body-sm text-fg-2">
            Average {formatNumber(stats.avg)} {unit} · min {formatNumber(stats.min)} · max {formatNumber(stats.max)}
          </p>
          {threshold && (
            <p className="text-caption text-fg-3">
              Safe range {formatNumber(threshold.low)} – {formatNumber(threshold.high)} {unit} · validated by{" "}
              {threshold.validatedBy}
            </p>
          )}
          <Plot series={series} min={stats.min} max={stats.max} unit={unit} threshold={threshold} />
        </>
      ) : (
        <p className="flex h-[180px] items-center justify-center rounded-md border border-dashed border-line text-body-sm text-fg-3">
          No CO₂ reading in the last 24 h
        </p>
      )}
    </Card>
  );
}

function Plot({
  series,
  min,
  max,
  unit,
  threshold,
}: {
  series: SeriesPoint[];
  min: number;
  max: number;
  unit: string;
  threshold?: EnvironmentThreshold;
}) {
  // Round the domain to the 0.5 grid, with half a step of air above and below the data —
  // extended to show the whole validated safe range when one exists.
  const lo = Math.min(Math.ceil(min / STEP) * STEP - STEP, threshold ? Math.floor(threshold.low / STEP) * STEP - STEP : Infinity);
  const hi = Math.max(Math.floor(max / STEP) * STEP + STEP, threshold ? Math.ceil(threshold.high / STEP) * STEP + STEP : -Infinity);
  const ticks: number[] = [];
  for (let t = hi; t >= lo - 1e-9; t -= STEP) ticks.push(Math.round(t * 10) / 10);

  const inner = PLOT_HEIGHT - PLOT_INSET * 2;
  const xIdx = Array.from({ length: X_TICKS }, (_, i) => Math.round((i * (series.length - 1)) / (X_TICKS - 1)));
  const top = (value: number) => PLOT_INSET + ((hi - value) / (hi - lo)) * inner;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <div
          aria-hidden
          className="flex shrink-0 flex-col items-end justify-between text-mono-sm text-fg-3"
          style={{ height: PLOT_HEIGHT }}
        >
          {ticks.map((t) => (
            <span key={t}>{formatNumber(t)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: PLOT_HEIGHT }}>
          {ticks.map((t) => (
            <div
              key={t}
              aria-hidden
              className="absolute inset-x-0 border-t border-line-subtle"
              style={{ top: PLOT_INSET + ((hi - t) / (hi - lo)) * inner }}
            />
          ))}
          {threshold && (
            <div
              aria-hidden
              className="absolute inset-x-0"
              style={{
                top: top(threshold.high),
                height: top(threshold.low) - top(threshold.high),
                background: "color-mix(in oklab, var(--color-nominal) 12%, transparent)",
                borderTop: "1px dashed var(--color-line-strong)",
                borderBottom: "1px dashed var(--color-line-strong)",
              }}
            />
          )}
          <div className="absolute inset-x-0" style={{ top: PLOT_INSET }}>
            <LineChart
              showYAxis={false}
              points={series}
              domain={[lo, hi]}
              height={inner}
              label={
                `CO₂ hour by hour over 24 h, between ${formatNumber(min)} and ${formatNumber(max)} ${unit}` +
                (threshold ? `, safe range ${formatNumber(threshold.low)} to ${formatNumber(threshold.high)} ${unit}` : "")
              }
            />
          </div>
        </div>
      </div>
      <div aria-hidden className="flex justify-between pl-[30px] text-mono-sm text-fg-3">
        {xIdx.map((i, k) => (
          <span key={k}>{formatTime(series[i].at)}</span>
        ))}
      </div>
    </div>
  );
}
