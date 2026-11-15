import { formatDuration, formatNumber } from "@/lib/format";
import type { SeriesPoint } from "@/lib/types";

export function periodStats(points: Pick<SeriesPoint, "value" | "min" | "max">[]) {
  const valid = points.filter((p) => p.value != null && Number.isFinite(p.value));
  if (!valid.length) return null;
  return {
    min: Math.min(...valid.map((p) => p.min != null && Number.isFinite(p.min) ? p.min : p.value!)),
    max: Math.max(...valid.map((p) => p.max != null && Number.isFinite(p.max) ? p.max : p.value!)),
    change: valid.length > 1 ? valid.at(-1)!.value! - valid[0].value! : null,
  };
}

/** Direction is descriptive, not a clinical judgement. */
export function PeriodStats({ points, unit, period, changeUnit = unit, duration = false }: {
  points: Pick<SeriesPoint, "value" | "min" | "max">[];
  unit: string;
  period: string;
  changeUnit?: string;
  duration?: boolean;
}) {
  const stats = periodStats(points);
  if (!stats) return null;
  const number = (value: number) => formatNumber(value, Number.isInteger(value) ? 0 : 2);
  const value = (n: number, suffix: string) => duration
    ? Math.abs(Math.round(n)) < 60 ? `${Math.round(n)} min` : formatDuration(n)
    : `${number(n)} ${suffix}`;
  return (
    <div className="widget-period-stats grid shrink-0 grid-cols-3 gap-2 text-caption text-fg-3" aria-label={`Statistiques sur ${period}`}>
      <span className="flex min-w-0 flex-col" title={`Dernière valeur moins première valeur disponible sur ${period}`}>
        <span className="truncate">Δ · {period}</span>
        <span className="whitespace-nowrap text-fg-2">{stats.change == null ? "—" : `${stats.change > 0 ? "+" : ""}${value(stats.change, changeUnit)}`}</span>
      </span>
      <span className="flex min-w-0 flex-col">Min <span className="whitespace-nowrap text-fg-2">{value(stats.min, unit)}</span></span>
      <span className="flex min-w-0 flex-col">Max <span className="whitespace-nowrap text-fg-2">{value(stats.max, unit)}</span></span>
    </div>
  );
}
