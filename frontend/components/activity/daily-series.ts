import { weekday } from "@/components/sleep/sleep-weeks";

/*
 * Pure layout of the Activity & Recovery history charts (body mass, hydration): raw readings
 * bucketed into the period's UTC days (the station clock), calendar weeks with their own
 * mean, and value scales. No React here, so it is unit-tested directly.
 */

const DAY_MS = 86_400_000;

export type TimedValue = { at: string; value: number };

const dayStart = (iso: string) => Date.parse(`${new Date(iso).toISOString().slice(0, 10)}T00:00:00Z`);

export type DayBucket = {
  /** UTC midnight of the day (ISO). */
  date: string;
  /** Readings of the day, oldest first. */
  readings: TimedValue[];
  /** Today: the day is not over yet. */
  inProgress: boolean;
};

/**
 * The `days` UTC days ending today, oldest first, each with its readings. Every day of the
 * period is kept, with or without readings: an empty day is an explicit gap, never a zero.
 */
export function bucketDays(readings: TimedValue[], days: number, now: string): DayBucket[] {
  const count = Math.max(1, days);
  const first = dayStart(now) - (count - 1) * DAY_MS;
  const buckets: DayBucket[] = Array.from({ length: count }, (_, i) => ({
    date: new Date(first + i * DAY_MS).toISOString(),
    readings: [],
    inProgress: i === count - 1,
  }));
  for (const r of [...readings].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const i = Math.floor((Date.parse(r.at) - first) / DAY_MS);
    if (i >= 0 && i < count) buckets[i].readings.push(r);
  }
  return buckets;
}

export const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

/** One day of a history chart. */
export type ChartDay = {
  date: string;
  /** null = nothing recorded that day: an explicit gap, never a zero. */
  value: number | null;
  /** Lowest and highest reading of the day, drawn as a range when they differ. */
  low?: number;
  high?: number;
  /** Today: drawn dashed and left out of the week's mean. */
  inProgress?: boolean;
  /** Point in amber (e.g. a complete day under its goal). */
  caution?: boolean;
  /** Extra lines of the tooltip and the table view (readings, drinks…). */
  details?: string[];
};

export type ChartWeek = {
  /** First and last day shown (Monday → Sunday, cut by the period's ends). */
  start: string;
  end: string;
  /** First and last day index. */
  from: number;
  to: number;
  /** Mean of the week's complete days that have a value; null when none. */
  mean: number | null;
};

/** Calendar weeks (Monday first) over the days, each with its own mean: never a moving average. */
export function chartWeeks(days: ChartDay[]): ChartWeek[] {
  const weeks: ChartWeek[] = [];
  days.forEach((day, i) => {
    if (i === 0 || weekday(day.date) === 0) weeks.push({ start: day.date, end: day.date, from: i, to: i, mean: null });
    const week = weeks[weeks.length - 1];
    week.end = day.date;
    week.to = i;
  });
  for (const week of weeks) {
    const values = days
      .slice(week.from, week.to + 1)
      .flatMap((d) => (d.value != null && !d.inProgress ? [d.value] : []));
    week.mean = mean(values);
  }
  return weeks;
}

export type DomainOptions = {
  /** Tick spacing, also the rounding of both ends. */
  step: number;
  /** Air kept above and under the extreme values. */
  pad: number;
  /** Smallest height of the domain. */
  minSpan: number;
  /** Lowest allowed bottom (0 for amounts). */
  floor?: number;
};

const snap = (value: number, step: number) => Math.round(value / step) * step;

/** Tick spacing for a domain: `step`, doubled until there are at most 5 intervals. */
const tickStep = (span: number, step: number) => {
  let s = step;
  while (span / s > 5 + 1e-9) s *= 2;
  return s;
};

/**
 * Y domain: every value inside with `pad` of air, at least `minSpan` tall, both ends on a tick
 * (so the top and bottom gridlines are labeled). Not anchored on zero (unless `floor` stops
 * it): the charts are about the changes from day to day, which a zero-based scale crushes.
 */
export function niceDomain(values: number[], { step, pad, minSpan, floor }: DomainOptions): [number, number] {
  const finite = values.filter(Number.isFinite);
  const lowest = finite.length ? Math.min(...finite) : (floor ?? 0);
  const highest = finite.length ? Math.max(...finite) : lowest + minSpan;
  let lo = Math.floor((lowest - pad) / step) * step;
  let hi = Math.ceil((highest + pad) / step) * step;
  if (floor != null) lo = Math.max(floor, lo);
  const missing = Math.ceil((minSpan - (hi - lo)) / step - 1e-9);
  if (missing > 0) {
    lo -= Math.floor(missing / 2) * step;
    hi += Math.ceil(missing / 2) * step;
    if (floor != null && lo < floor) {
      hi += floor - lo;
      lo = floor;
    }
  }
  // A wide domain gets coarser ticks: move both ends out to the coarser grid.
  const s = tickStep(hi - lo, step);
  if (s !== step) {
    lo = Math.floor(lo / s + 1e-9) * s;
    hi = Math.ceil(hi / s - 1e-9) * s;
    if (floor != null) lo = Math.max(floor, lo);
  }
  return [snap(lo, step), snap(hi, step)];
}

/** Ticks from the bottom up: every `step`, doubled until there are at most 6. */
export function domainTicks([lo, hi]: [number, number], step: number): number[] {
  const s = tickStep(hi - lo, step);
  const ticks: number[] = [];
  for (let k = 0; lo + k * s <= hi + s / 1000; k += 1) ticks.push(snap(lo + k * s, step));
  return ticks;
}

/** Minutes after UTC midnight of an instant. */
export const minutesOfDay = (iso: string) => {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
};
