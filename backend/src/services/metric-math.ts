/**
 * Pure helpers for the interface routes: period parsing, time bucketing,
 * personal reference ranges and the experimental linear forecast.
 * No database access here so the logic stays unit-testable.
 */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export type Quality = "valid" | "suspect" | "missing";

export const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** "15m" | "3h" | "7d" → milliseconds. */
export const parseDuration = (value?: string | null): number | undefined => {
  const match = /^(\d+)\s*(m|h|d)$/.exec(value?.trim() ?? "");
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!amount) return undefined;
  return amount * (match[2] === "m" ? MINUTE_MS : match[2] === "h" ? HOUR_MS : DAY_MS);
};

export type Range = { from: Date; to: Date };

/**
 * Resolves `period` (`24h`, `7d`, `30d`, any `Nh`/`Nd`, `mission`, `custom`)
 * into an absolute range ending at `to` (default: now).
 */
export const resolveRange = (options: {
  period?: string;
  from?: string;
  to?: string;
  now?: Date;
  missionStartedAt?: Date | null;
  fallback?: string;
}): Range => {
  const to = options.to ? new Date(options.to) : (options.now ?? new Date());
  if (options.period === "custom") {
    return { from: options.from ? new Date(options.from) : new Date(0), to };
  }
  if (options.period === "mission") {
    return {
      from: options.missionStartedAt ?? new Date(to.getTime() - 30 * DAY_MS),
      to,
    };
  }
  const duration =
    parseDuration(options.period) ?? parseDuration(options.fallback) ?? 7 * DAY_MS;
  return { from: new Date(to.getTime() - duration), to };
};

export type Sample = {
  at: number;
  value: number | null;
  quality: Quality;
  /** Number of raw readings this sample stands for (pre-aggregated data). */
  count?: number;
  min?: number;
  max?: number;
};

export type SeriesPoint = {
  at: string;
  value: number | null;
  min?: number;
  max?: number;
  count: number;
};

/**
 * Only valid readings feed charts and statistics: suspect readings stay
 * visible in the measurement list, missing ones become explicit null points.
 */
export const toPoints = (samples: Sample[], digits = 1): SeriesPoint[] =>
  samples
    .filter((sample) => sample.quality !== "suspect")
    .sort((a, b) => a.at - b.at)
    .map((sample) => ({
      at: new Date(sample.at).toISOString(),
      value:
        sample.quality === "missing" || sample.value === null
          ? null
          : round(sample.value, digits),
      ...(sample.min !== undefined ? { min: sample.min } : {}),
      ...(sample.max !== undefined ? { max: sample.max } : {}),
      count: sample.quality === "missing" ? 0 : (sample.count ?? 1),
    }));

/**
 * Epoch-aligned buckets (same semantics as TimescaleDB `time_bucket`).
 * Pre-aggregated samples are weighted by their `count`.
 */
export const bucketSamples = (
  samples: Sample[],
  bucketMs: number,
  digits = 1,
): SeriesPoint[] => {
  const buckets = new Map<
    number,
    { sum: number; weight: number; min?: number; max?: number; missing: boolean }
  >();
  for (const sample of samples) {
    if (sample.quality === "suspect") continue;
    const start = Math.floor(sample.at / bucketMs) * bucketMs;
    const bucket = buckets.get(start) ?? { sum: 0, weight: 0, missing: false };
    if (sample.quality === "missing" || sample.value === null) {
      bucket.missing = true;
    } else {
      const weight = sample.count ?? 1;
      bucket.sum += sample.value * weight;
      bucket.weight += weight;
      const low = sample.min ?? sample.value;
      const high = sample.max ?? sample.value;
      bucket.min = bucket.min === undefined ? low : Math.min(bucket.min, low);
      bucket.max = bucket.max === undefined ? high : Math.max(bucket.max, high);
    }
    buckets.set(start, bucket);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([start, bucket]) =>
      bucket.weight
        ? {
            at: new Date(start).toISOString(),
            value: round(bucket.sum / bucket.weight, digits),
            min: bucket.min,
            max: bucket.max,
            count: bucket.weight,
          }
        : { at: new Date(start).toISOString(), value: null, count: 0 },
    );
};

export const summarize = (points: { value: number | null }[], digits = 1) => {
  const values = points
    .map((point) => point.value)
    .filter((value): value is number => value !== null);
  if (!values.length) return { avg: 0, min: 0, max: 0, points: 0 };
  return {
    avg: round(values.reduce((sum, value) => sum + value, 0) / values.length, digits),
    min: Math.min(...values),
    max: Math.max(...values),
    points: values.length,
  };
};

export const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** Nearest-rank percentile on an ascending array. */
export const percentile = (sorted: number[], p: number) => {
  if (!sorted.length) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
};

/** Personal reference band: P10–P90 of the observed values (no medical threshold). */
export const personalRange = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return { low: percentile(sorted, 10), high: percentile(sorted, 90) };
};

export const positionFor = (
  value: number | null,
  reference?: { low: number; high: number },
): "below" | "within" | "above" | undefined => {
  if (value === null || !reference) return undefined;
  if (value < reference.low) return "below";
  if (value > reference.high) return "above";
  return "within";
};

/**
 * Ordinary least squares on (index, value); returns `horizon` future points
 * spaced by `stepMs` after the last observation, with a ±1.96σ band that
 * widens with the horizon. Experimental by design (docs §1 "Prévisions").
 */
export const linearForecast = (
  observations: { at: number; value: number }[],
  horizon: number,
  stepMs: number,
) => {
  const n = observations.length;
  if (n < 3 || horizon < 1) return [];
  const xs = observations.map((_, index) => index);
  const ys = observations.map((observation) => observation.value);
  const xMean = (n - 1) / 2;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    numerator += (xs[i] - xMean) * (ys[i] - yMean);
    denominator += (xs[i] - xMean) ** 2;
  }
  const slope = denominator ? numerator / denominator : 0;
  const intercept = yMean - slope * xMean;
  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const sigma = Math.sqrt(
    residuals.reduce((sum, value) => sum + value ** 2, 0) / Math.max(1, n - 2),
  );
  const last = observations[n - 1].at;
  return Array.from({ length: horizon }, (_, k) => {
    const x = n - 1 + k + 1;
    const value = intercept + slope * x;
    const spread =
      1.96 * sigma * Math.sqrt(1 + 1 / n + (x - xMean) ** 2 / Math.max(denominator, 1));
    return {
      at: new Date(last + (k + 1) * stepMs).toISOString(),
      value: round(value, 1),
      lower: round(value - spread, 1),
      upper: round(value + spread, 1),
    };
  });
};
