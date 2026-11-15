import type { ForecastPoint, SleepNight } from "@/lib/types";

/*
 * Pure layout of the "Your nights" chart (components/sleep/sleep-line-chart.tsx):
 * nights laid out day by day on calendar weeks (Monday → Sunday) with each week's own mean,
 * then the scales of the line chart. No React here, so it is unit-tested directly.
 */

const DAY_MS = 86_400_000;
/** Monday first. */
export const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type WeekSlot =
  /** durationMin null = no night received for that day: drawn as an explicit absence, never as zero. */
  | { kind: "night"; date: string; durationMin: number | null }
  | { kind: "forecast"; date: string; value: number; lower: number; upper: number };

export type SleepWeek = {
  /** First day shown (Monday, unless the period starts mid-week). */
  start: string;
  /** Last day shown (Sunday, unless the data ends mid-week). */
  end: string;
  slots: WeekSlot[];
  /** Mean of the observed nights of the week, null when none was received. Forecasts never count. */
  meanMin: number | null;
  observed: number;
};

const dayKey = (iso: string) => new Date(iso).toISOString().slice(0, 10);
/** Monday-based weekday: 0 = Monday … 6 = Sunday. */
export const weekday = (iso: string) => (new Date(iso).getUTCDay() + 6) % 7;

/**
 * Lays the nights (dated by the morning they end) and the forecast nights out on calendar
 * weeks. Days before the first night and after the last night or forecast are left out;
 * a day without any night inside the period becomes an explicit absence.
 */
export function groupNightsByWeek(nights: SleepNight[], forecast: ForecastPoint[] = []): SleepWeek[] {
  const byDay = new Map<string, WeekSlot>();
  for (const n of nights) byDay.set(dayKey(n.date), { kind: "night", date: n.date, durationMin: n.durationMin });
  for (const p of forecast) {
    const key = dayKey(p.at);
    if (!byDay.has(key)) byDay.set(key, { kind: "forecast", date: p.at, value: p.value, lower: p.lower, upper: p.upper });
  }
  if (byDay.size === 0) return [];

  const days = [...byDay.keys()].map((k) => Date.parse(`${k}T00:00:00Z`));
  const first = Math.min(...days);
  const last = Math.max(...days);

  const weeks: SleepWeek[] = [];
  let current: WeekSlot[] = [];
  const close = () => {
    if (!current.length) return;
    const values = current.flatMap((s) => (s.kind === "night" && s.durationMin != null ? [s.durationMin] : []));
    weeks.push({
      start: current[0].date,
      end: current[current.length - 1].date,
      slots: current,
      meanMin: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null,
      observed: values.length,
    });
    current = [];
  };
  for (let day = first; day <= last; day += DAY_MS) {
    const iso = new Date(day).toISOString();
    if (weekday(iso) === 0) close();
    current.push(byDay.get(iso.slice(0, 10)) ?? { kind: "night", date: iso, durationMin: null });
  }
  close();
  return weeks;
}

/** "Nov 9" */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Nov 9–15", "Oct 26–Nov 1" or "Nov 8" */
export function weekRangeLabel(week: Pick<SleepWeek, "start" | "end">): string {
  if (dayKey(week.start) === dayKey(week.end)) return dayLabel(week.start);
  const s = new Date(week.start);
  const e = new Date(week.end);
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${dayLabel(week.start)}–${e.getUTCDate()}`
    : `${dayLabel(week.start)}–${dayLabel(week.end)}`;
}

/* ---------------------------------------------------------------------------------------- */
/* Line chart scales                                                                          */
/* ---------------------------------------------------------------------------------------- */

/** A day of the chart, with its week (index in `weeks`). */
export type LineSlot = WeekSlot & { index: number; week: number };

export type SleepLineModel = {
  /** Weeks of the observed period only: the day axis holds exactly the period's nights. */
  weeks: SleepWeek[];
  slots: LineSlot[];
  /** Forecast nights after the last day of the period, drawn in their own panel. */
  ahead: ForecastPoint[];
  /** First and last slot index of each week. */
  weekSpans: { from: number; to: number }[];
  /** Y domain in minutes, whole hours. */
  domain: [number, number];
  /** Y axis ticks in minutes, bottom included. */
  ticks: number[];
  /** Under the X axis: every day up to DAILY_LABELS_MAX days, else the Mondays only. */
  xLabels: "daily" | "mondays";
  /** Index of the last observed night (end value), -1 when none. */
  lastObserved: number;
};

export const DAILY_LABELS_MAX = 21;

/**
 * Y domain: every night, forecast band, weekly mean and the habit inside, with ≥ 45 min of
 * air, rounded to whole hours, at least 2 h tall. Not anchored on zero: the chart is about
 * the differences between nights, which a 0–8 h scale crushes.
 */
export function sleepLineDomain(values: number[]): [number, number] {
  if (!values.length) return [300, 540];
  const lo = Math.max(0, Math.floor((Math.min(...values) - 45) / 60) * 60);
  let hi = Math.max(Math.ceil((Math.max(...values) + 45) / 60) * 60, lo + 120);
  // Beyond 6 h the ticks are every 2 h: keep the top on a tick.
  if (hi - lo > 360 && (hi - lo) % 120) hi += 60;
  return [lo, hi];
}

/** Y ticks from the bottom up: every hour, every 2 h beyond a 6 h range. */
export function sleepLineTicks([lo, hi]: [number, number]): number[] {
  const step = hi - lo > 360 ? 120 : 60;
  const ticks: number[] = [];
  for (let m = lo; m <= hi; m += step) ticks.push(m);
  return ticks;
}

export function sleepLineModel(nights: SleepNight[], forecast: ForecastPoint[], referenceMin: number): SleepLineModel {
  const weeks = groupNightsByWeek(nights);
  const slots: LineSlot[] = [];
  const weekSpans: { from: number; to: number }[] = [];
  weeks.forEach((w, week) => {
    const from = slots.length;
    for (const s of w.slots) slots.push({ ...s, index: slots.length, week });
    weekSpans.push({ from, to: slots.length - 1 });
  });

  const lastDay = slots.length ? Date.parse(slots[slots.length - 1].date.slice(0, 10)) : -Infinity;
  const ahead = forecast.filter((p) => Date.parse(p.at.slice(0, 10)) > lastDay);

  const values: number[] = [];
  for (const s of slots) if (s.kind === "night" && s.durationMin != null) values.push(s.durationMin);
  for (const p of ahead) values.push(p.lower, p.upper, p.value);
  for (const w of weeks) if (w.meanMin != null) values.push(w.meanMin);
  if (referenceMin > 0) values.push(referenceMin);
  const domain = sleepLineDomain(values);

  let lastObserved = -1;
  for (const s of slots) if (s.kind === "night" && s.durationMin != null) lastObserved = s.index;

  return {
    weeks,
    slots,
    ahead,
    weekSpans,
    domain,
    ticks: sleepLineTicks(domain),
    xLabels: slots.length <= DAILY_LABELS_MAX ? "daily" : "mondays",
    lastObserved,
  };
}

/** X of a day, in % of the plot width: the middle of its band, so a week spans whole bands. */
export const slotX = (index: number, count: number) => ((index + 0.5) / Math.max(1, count)) * 100;

/** Y of a duration, in % of the plot height from the top. */
export const valueY = (min: number, [lo, hi]: [number, number]) =>
  Math.max(0, Math.min(100, ((hi - min) / (hi - lo || 1)) * 100));

/* ---------------------------------------------------------------------------------------- */
/* Last night (24 h view): a clock axis                                                       */
/* ---------------------------------------------------------------------------------------- */

const DAY_MIN = 1440;

/**
 * Minutes since the previous noon (UTC, the station clock): 22:30 → 630, 06:00 → 1080, so a
 * night that crosses midnight stays in one piece on one axis.
 */
export function sinceNoon(iso: string): number {
  const d = new Date(iso);
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return m >= 720 ? m - 720 : m + 720;
}

/** "22:00" for a position on the noon-anchored axis. */
export function clockLabel(minSinceNoon: number): string {
  const m = (((minSinceNoon + 720) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
}

/** Bed and wake positions of a night (wake after bed, even for a daytime sleep), or null. */
export function nightSpan(n: Pick<SleepNight, "bedAt" | "wakeAt">): { bed: number; wake: number } | null {
  if (!n.bedAt || !n.wakeAt) return null;
  const bed = sinceNoon(n.bedAt);
  let wake = sinceNoon(n.wakeAt);
  if (wake <= bed) wake += DAY_MIN;
  return { bed, wake };
}

export type LastNightModel =
  /** Bed and wake times known: an axis of clock hours. */
  | {
      kind: "clock";
      bed: number;
      wake: number;
      /** Mean bed / wake times of the previous nights that have them. */
      usual: { bed: number; wake: number; nights: number } | null;
      domain: [number, number];
      ticks: number[];
    }
  /** Only durations: an axis of hours slept, from zero. */
  | { kind: "duration"; domain: [number, number]; ticks: number[] };

export function lastNightModel(last: SleepNight, previous: SleepNight[], referenceMin: number): LastNightModel {
  const span = nightSpan(last);
  if (span) {
    const spans = previous.flatMap((n) => {
      const s = nightSpan(n);
      return s ? [s] : [];
    });
    const usual = spans.length
      ? {
          bed: Math.round(spans.reduce((a, s) => a + s.bed, 0) / spans.length),
          wake: Math.round(spans.reduce((a, s) => a + s.wake, 0) / spans.length),
          nights: spans.length,
        }
      : null;
    const lo = Math.floor((Math.min(span.bed, usual?.bed ?? span.bed) - 60) / 60) * 60;
    const hi = Math.ceil((Math.max(span.wake, usual?.wake ?? span.wake) + 60) / 60) * 60;
    const step = hi - lo > 720 ? 120 : 60;
    const ticks: number[] = [];
    for (let m = lo; m <= hi; m += step) ticks.push(m);
    return { kind: "clock", bed: span.bed, wake: span.wake, usual, domain: [lo, hi], ticks };
  }
  const hi = Math.ceil((Math.max(last.durationMin ?? 0, referenceMin) + 60) / 60) * 60;
  const ticks: number[] = [];
  for (let m = 0; m <= hi; m += 60) ticks.push(m);
  return { kind: "duration", domain: [0, hi], ticks };
}

/** X on a horizontal axis, in % of the track width. */
export const axisX = (m: number, [lo, hi]: [number, number]) => Math.max(0, Math.min(100, ((m - lo) / (hi - lo || 1)) * 100));
