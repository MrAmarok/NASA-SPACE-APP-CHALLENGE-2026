import { cn } from "@/lib/cn";
import { formatDuration, formatNumber } from "@/lib/format";

/**
 * Lightweight SVG charts matching the Figma V2 style: thin 1.5 px lines, no area
 * gradients, personal reference shown as a soft band or dashed line, forecasts in
 * violet dashed. All charts stretch to their container width.
 */

type Domain = [number, number];

const scale = (v: number, [lo, hi]: Domain, size: number) => size - ((v - lo) / (hi - lo || 1)) * size;

type AxisProps = { unit?: string; duration?: boolean; showYAxis?: boolean };

function YAxis({ domain, height, unit, duration }: AxisProps & { domain: Domain; height: number }) {
  const ticks = height < 60 ? [domain[1], domain[0]] : [domain[1], (domain[0] + domain[1]) / 2, domain[0]];
  const format = (value: number) => duration
    ? Math.abs(value) < 60 ? `${Math.round(value)} min` : formatDuration(value)
    : `${formatNumber(value, Number.isInteger(value) ? 0 : 1)}${unit ? ` ${unit}` : ""}`;
  return (
    <div aria-hidden className="flex h-full shrink-0 flex-col items-end justify-between text-[10px] leading-none tabular-nums text-fg-3">
      {ticks.map((value, i) => <span key={i}>{format(value)}</span>)}
    </div>
  );
}

/**
 * Compact sparkline, with an optional dashed average line. A null value is a gap (no reading
 * in that slot) that keeps its width, so a period with readings on its last days only shows
 * them at the end, not stretched over the whole width. The line breaks on gaps, or with
 * `connectGaps` runs from reading to reading (measurements taken every few days); a sparse
 * series then also marks each reading with a dot.
 */
export function Sparkline({
  values,
  height = 48,
  domain,
  color = "var(--accent)",
  className,
  label,
  unit,
  duration,
  average,
  connectGaps = false,
}: {
  values: (number | null)[];
  height?: number;
  domain?: Domain;
  color?: string;
  className?: string;
  label?: string;
  /** Dashed horizontal line at the period's average. */
  average?: number;
  /** Join readings across gaps instead of breaking the line. */
  connectGaps?: boolean;
} & AxisProps) {
  const W = 100;
  const pad = 4;
  const known = values.filter((v): v is number => v != null);
  const d: Domain = domain ?? [Math.min(...known), Math.max(...known)];
  const pts = values.map((v, i) =>
    v == null ? null : ([(i / Math.max(1, values.length - 1)) * W, pad + scale(v, d, height - pad * 2)] as const),
  );
  // Line segments, broken on gaps unless they are joined.
  const segments: string[] = [];
  let drawn = false;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p) continue;
    const join = connectGaps ? drawn : !!pts[i - 1];
    segments.push(`${join ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`);
    drawn = true;
  }
  const path = segments.join(" ");
  const last = pts.findLast((p) => p != null) ?? undefined;
  // Readings far apart: each one gets a dot, so the line does not hide where the values are.
  const dots = connectGaps && known.length <= values.length * 0.4 ? pts.filter((p) => p != null && p !== last) : [];
  return (
    <div className={cn("flex w-full gap-2", className)} style={{ height }} role="img" aria-label={label}>
      <YAxis domain={d} height={height} unit={unit} duration={duration} />
      <div className="relative h-full min-w-0 flex-1">
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path d={path} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          {average != null && (
            <line
              x1={0} x2={W} y1={pad + scale(average, d, height - pad * 2)} y2={pad + scale(average, d, height - pad * 2)}
              stroke="var(--fg-3)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {dots.map((p) => (
          <span
            key={p![0]}
            className="absolute size-1 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${p![0]}%`, top: p![1], background: color }}
          />
        ))}
        {last && <span
          className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${last[0]}%`, top: last[1], background: color }}
        />}
      </div>
    </div>
  );
}

export type Bar = {
  value: number | null;
  label?: string;
  tone?: "neutral" | "info" | "nominal" | "caution" | "critical" | "forecast";
  /** Dashed outline bar (forecast, in-progress day). */
  dashed?: boolean;
  /** Optional uncertainty range for forecast bars. */
  range?: [number, number];
};

const barTone = {
  neutral: "bg-line-strong",
  info: "bg-accent",
  nominal: "bg-nominal",
  caution: "bg-caution",
  critical: "bg-critical",
  forecast: "bg-violet/20 border border-dashed border-violet",
} as const;

/** Vertical bar chart with optional dashed reference line (e.g. "ref. 6h 50m", "goal 60 min"). */
export function BarChart({
  bars,
  max,
  height = 120,
  reference,
  referenceLabel,
  showLabels = true,
  className,
  label,
  unit,
  duration,
}: {
  bars: Bar[];
  max: number;
  height?: number;
  reference?: number;
  referenceLabel?: string;
  showLabels?: boolean;
  className?: string;
  label?: string;
} & AxisProps) {
  // Reserve most of the width for bars even when a widget displays 30 nights.
  const columnGap = `${Math.min(6, 35 / Math.max(1, bars.length - 1))}%`;
  return (
    <div className={cn("flex w-full gap-2", className)} role="img" aria-label={label}>
      <div style={{ height }}><YAxis domain={[0, max]} height={height} unit={unit} duration={duration} /></div>
      <div className="min-w-0 flex-1">
        <div className="relative flex items-end" style={{ height, columnGap }}>
          {reference != null && (
            <div
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-fg-3"
              style={{ bottom: `${(reference / max) * 100}%` }}
            >
              {referenceLabel && (
                <span className="absolute -top-5 right-0 text-mono-sm text-fg-3">{referenceLabel}</span>
              )}
            </div>
          )}
          {bars.map((b, i) => (
            <div key={i} className="relative flex h-full min-w-0 flex-1 items-end">
              {b.range && (
                <div
                  className="absolute inset-x-0 rounded-sm bg-violet/12"
                  style={{ bottom: `${(b.range[0] / max) * 100}%`, height: `${((b.range[1] - b.range[0]) / max) * 100}%` }}
                />
              )}
              {b.value == null ? (
                <div className="h-1 w-full rounded-sm border border-dashed border-line-strong" title="No data" />
              ) : (
                <div
                  className={cn(
                    "relative w-full rounded-t-sm",
                    barTone[b.tone ?? "neutral"],
                    b.dashed && b.tone !== "forecast" && "border border-dashed border-accent bg-transparent",
                  )}
                  style={{ height: `${Math.max(2, (b.value / max) * 100)}%` }}
                />
              )}
            </div>
          ))}
        </div>
        {showLabels && (
          <div className="mt-2 flex" style={{ columnGap }}>
            {bars.map((b, i) => (
              <span key={i} className="min-w-0 flex-1 truncate text-center text-mono-sm text-fg-3">
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export type LinePoint = { value: number | null };

/** Line chart with personal-reference band, optional dashed reference and violet forecast segment. */
export function LineChart({
  points,
  domain,
  height = 200,
  band,
  reference,
  forecast,
  color = "var(--accent)",
  className,
  label,
  unit,
  duration,
  showYAxis = true,
  connectGaps = false,
}: {
  points: LinePoint[];
  domain: Domain;
  height?: number;
  band?: Domain;
  reference?: number;
  forecast?: { value: number; lower: number; upper: number }[];
  color?: string;
  className?: string;
  label?: string;
  /** Join readings across gaps (null points) instead of breaking the line. */
  connectGaps?: boolean;
} & AxisProps) {
  const W = 1000;
  const n = points.length + (forecast?.length ?? 0);
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (v: number) => scale(v, domain, height);
  const segs: string[] = [];
  let open = false;
  points.forEach((p, i) => {
    if (p.value == null) {
      if (!connectGaps) open = false;
      return;
    }
    segs.push(`${open ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`);
    open = true;
  });
  const lastIdx = points.length - 1;
  const lastVal = points[lastIdx]?.value;
  let fPath = "";
  let fBand = "";
  if (forecast?.length && lastVal != null) {
    fPath = `M${x(lastIdx)} ${y(lastVal)} ` + forecast.map((f, j) => `L${x(lastIdx + 1 + j)} ${y(f.value)}`).join(" ");
    const up = forecast.map((f, j) => `L${x(lastIdx + 1 + j)} ${y(f.upper)}`).join(" ");
    const down = [...forecast].reverse().map((f, j) => `L${x(lastIdx + forecast.length - j)} ${y(f.lower)}`).join(" ");
    fBand = `M${x(lastIdx)} ${y(lastVal)} ${up} ${down} Z`;
  }
  return (
    <div className={cn("flex w-full gap-2", className)} style={{ height }} role="img" aria-label={label}>
      {showYAxis && <YAxis domain={domain} height={height} unit={unit} duration={duration} />}
      <div className="relative h-full min-w-0 flex-1">
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {band && (
            <rect x={0} width={W} y={y(band[1])} height={y(band[0]) - y(band[1])} fill="var(--nominal)" opacity={0.08} />
          )}
          {reference != null && (
            <line x1={0} x2={W} y1={y(reference)} y2={y(reference)} stroke="var(--fg-3)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          )}
          {fBand && <path d={fBand} fill="var(--violet)" opacity={0.16} />}
          <path d={segs.join(" ")} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {fPath && (
            <path d={fPath} fill="none" stroke="var(--violet)" strokeWidth={1.5} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {lastVal != null && (
          <span
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${(x(lastIdx) / W) * 100}%`, top: `${(y(lastVal) / height) * 100}%`, background: color }}
          />
        )}
      </div>
    </div>
  );
}

/** Circular progress ring (exercise goal). */
export function ProgressRing({
  value,
  max,
  size = 88,
  stroke = 7,
  color = "var(--accent)",
  children,
  label,
}: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: React.ReactNode;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
