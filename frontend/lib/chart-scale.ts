import type { SeriesPoint } from "@/lib/types";

/*
 * Chart scales shared by the vitals trend chart, the dashboard heart-rate widget and the
 * exercise chart; pure so they are unit-tested.
 * The shared LineChart places points by index (evenly spaced), so day / hour labels sit at the
 * index of the first point they name, never spread evenly across the width.
 */

const STEPS = [1, 2, 2.5, 5];

/**
 * Round Y ticks around [lo, hi] (data, personal band…): 3 to 6 ticks at 1 / 2 / 2.5 / 5 × 10ⁿ,
 * with air above and below, so labels read 60 · 70 · 80 instead of 57 · 72 · 87. `minStep`
 * keeps whole units for values measured in whole units (127 · 128 mmHg, not 127.5).
 */
export function niceScale(
  lo: number,
  hi: number,
  { minStep = 0, intervals = 4 }: { minStep?: number; /** About how many gaps between ticks (2 for small charts). */ intervals?: number } = {},
): { domain: [number, number]; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { domain: [0, 1], ticks: [0, 1] };
  const span = Math.max(hi - lo, Math.abs(hi) * 0.02, 1e-6);
  const padded = [lo - span * 0.1, hi + span * 0.1];
  const raw = (padded[1] - padded[0]) / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(minStep, STEPS.map((s) => s * magnitude).find((s) => s >= raw) ?? 10 * magnitude);
  const start = Math.floor(padded[0] / step) * step;
  const end = Math.ceil(padded[1] / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 1e6; v += step) ticks.push(Number(v.toFixed(6)));
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** Round ticks from zero up to at least `max` (totals: exercise minutes…). */
export function zeroBasedScale(max: number): { domain: [number, number]; ticks: number[] } {
  const { ticks } = niceScale(0, Math.max(max, 1e-6));
  const positive = ticks.filter((t) => t >= 0);
  const kept = positive[0] === 0 ? positive : [0, ...positive];
  return { domain: [0, kept[kept.length - 1]], ticks: kept };
}

export type XTick = { index: number; at: string; kind: "day" | "hour" };

const dayKey = (iso: string) => iso.slice(0, 10);

/**
 * X labels: the first point of each day (7 days), of each Monday (beyond 10 days), or of each
 * 3-hour slot (24 h). Points must be in time order.
 */
export function timeTicks(points: Pick<SeriesPoint, "at">[], period: string): XTick[] {
  const ticks: XTick[] = [];
  if (period === "24h") {
    let last = "";
    points.forEach((p, index) => {
      const d = new Date(p.at);
      const slot = `${dayKey(p.at)}T${Math.floor(d.getUTCHours() / 3)}`;
      if (slot !== last) ticks.push({ index, at: p.at, kind: "hour" });
      last = slot;
    });
    return ticks;
  }
  const days = new Set(points.map((p) => dayKey(p.at))).size;
  let last = "";
  points.forEach((p, index) => {
    const day = dayKey(p.at);
    if (day === last) return;
    last = day;
    if (days > 10 && new Date(p.at).getUTCDay() !== 1) return;
    ticks.push({ index, at: p.at, kind: "day" });
  });
  return ticks;
}

/**
 * Drops labels closer than `minGapPct` to the next kept one, keeping the later label: a
 * partial first day ("Nov 8", 2 points) gives way to the full day after it.
 */
export function thinTicks(ticks: XTick[], count: number, minGapPct = 10): XTick[] {
  const kept: XTick[] = [];
  for (let i = ticks.length - 1; i >= 0; i--) {
    const next = kept[0];
    if (!next || indexX(next.index, count) - indexX(ticks[i].index, count) >= minGapPct) kept.unshift(ticks[i]);
  }
  return kept;
}

const HOUR_MS = 3_600_000;
const PERIOD_MS: Record<string, number> = { "24h": 24 * HOUR_MS, "7d": 7 * 24 * HOUR_MS, "30d": 30 * 24 * HOUR_MS };

/** "1h" / "3h" / "30m" / "1d" → milliseconds; null when not a bucket size. */
export function bucketMs(bucket: string | undefined): number | null {
  const m = /^(\d+)\s*(m|h|d)$/.exec(bucket?.trim() ?? "");
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n * { m: 60_000, h: HOUR_MS, d: 24 * HOUR_MS }[m[2] as "m" | "h" | "d"] : null;
}

/** Median spacing of the points: the bucket size of a series that does not state it (demo data). */
export function inferredBucketMs(points: Pick<SeriesPoint, "at">[]): number | null {
  const gaps = points
    .slice(1)
    .map((p, i) => Date.parse(p.at) - Date.parse(points[i].at))
    .filter((g) => g >= 60_000)
    .sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
}

/**
 * The whole period, bucket by bucket (24 h → 24 hours, 7 days → 56 × 3 h, 30 days → 30 days),
 * ending with the bucket of `now`: a bucket without readings is an explicit gap (value null).
 * Without it, 8 days of readings would stretch over the full width of a "30 days" chart.
 * Buckets are aligned like the server's (epoch multiples). A series without a bucket uses the
 * spacing of its points. Unknown period, or no spacing to go by: the points as they are.
 */
export function fillPeriod(
  points: SeriesPoint[],
  { period, bucket, now }: { period: string; bucket?: string; now: string },
): { points: SeriesPoint[]; dataFrom: string | null } {
  const size = bucketMs(bucket) ?? inferredBucketMs(points);
  const span = PERIOD_MS[period];
  const nowMs = Date.parse(now);
  const firstData = points.find((p) => p.value != null)?.at ?? null;
  if (!size || !span || Number.isNaN(nowMs)) return { points, dataFrom: firstData };
  const end = Math.floor(nowMs / size) * size;
  const count = Math.max(1, Math.round(span / size));
  const byBucket = new Map(points.map((p) => [Math.floor(Date.parse(p.at) / size) * size, p]));
  const filled = Array.from({ length: count }, (_, i) => {
    const at = end - (count - 1 - i) * size;
    return byBucket.get(at) ?? { at: new Date(at).toISOString(), value: null };
  });
  return { points: filled, dataFrom: filled.find((p) => p.value != null)?.at ?? null };
}

/** True when the period starts before its first reading (leading empty buckets). */
export const startsEmpty = (points: SeriesPoint[]) => points.length > 0 && points[0].value == null;

/** X of a point in % of the plot width, as the shared LineChart draws it. */
export const indexX = (index: number, count: number) => (index / Math.max(1, count - 1)) * 100;
