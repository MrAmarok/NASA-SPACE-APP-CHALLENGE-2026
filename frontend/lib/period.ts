export type DisplayPeriod = "24h" | "7d" | "14d" | "30d" | "today";
export type PeriodSearchParams = Promise<{ period?: string | string[] }>;

export function selectedPeriod<T extends DisplayPeriod>(value: string | string[] | undefined, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

export function periodDays(period: DisplayPeriod): number {
  return period === "today" || period === "24h" ? 1 : Number.parseInt(period, 10);
}

export function pointsForPeriod<T extends { at: string }>(points: T[], period: DisplayPeriod): T[] {
  const end = Math.max(...points.map((point) => Date.parse(point.at)));
  const start = end - periodDays(period) * 86400_000;
  return points.filter((point) => Date.parse(point.at) > start);
}

/** Keep both ends of the requested window when a small sparkline needs fewer points. */
export function sampleValues(values: number[], limit = 12): number[] {
  if (values.length <= limit) return values;
  if (limit <= 1) return limit === 1 ? values.slice(-1) : [];
  return Array.from({ length: limit }, (_, i) => values[Math.round(i * (values.length - 1) / (limit - 1))]);
}

export function periodHref(pathname: string, search: string, period: string): string {
  const params = new URLSearchParams(search);
  params.set("period", period);
  return `${pathname}?${params}`;
}
