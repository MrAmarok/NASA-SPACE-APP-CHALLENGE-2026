import type { SeriesPoint } from "@/lib/types";

/*
 * Scales of the large vital trend chart (vital-trend-chart.tsx), pure so they are unit-tested.
 * The shared LineChart places points by index (evenly spaced), so day / hour labels sit at the
 * index of the first point they name, never spread evenly across the width.
 */

const STEPS = [1, 2, 2.5, 5];

/**
 * Round Y ticks around [lo, hi] (data, personal band…): 3 to 6 ticks at 1 / 2 / 2.5 / 5 × 10ⁿ,
 * with air above and below, so labels read 60 · 70 · 80 instead of 57 · 72 · 87.
 */
export function niceScale(lo: number, hi: number): { domain: [number, number]; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { domain: [0, 1], ticks: [0, 1] };
  const span = Math.max(hi - lo, Math.abs(hi) * 0.02, 1e-6);
  const padded = [lo - span * 0.1, hi + span * 0.1];
  const raw = (padded[1] - padded[0]) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.map((s) => s * magnitude).find((s) => s >= raw) ?? 10 * magnitude);
  const start = Math.floor(padded[0] / step) * step;
  const end = Math.ceil(padded[1] / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 1e6; v += step) ticks.push(Number(v.toFixed(6)));
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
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

/** X of a point in % of the plot width, as the shared LineChart draws it. */
export const indexX = (index: number, count: number) => (index / Math.max(1, count - 1)) * 100;
