import type { SleepNight, SleepSchedule } from "./types";

/*
 * Usual sleep hours ("template") and the nights built from them. Times are "HH:MM" UTC, the
 * station clock. A night is dated by the morning it ends (the UTC day of its wake-up), like
 * GET /me/sleep. Applying the template to the night ending on day D:
 *   wake = D at wakeTime; bed = D − 1 at bedtime when bedtime > wakeTime (the night crosses
 *   midnight), else D at bedtime.
 * A template night is only a suggestion: nothing is recorded until the astronaut confirms
 * or adjusts it.
 */

/** Pre-filled when the astronaut has not set their usual hours yet. */
export const DEFAULT_SLEEP_SCHEDULE: SleepSchedule = { bedtime: "22:00", wakeTime: "07:00" };

const DAY_MS = 86_400_000;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "22:30" → 1350 minutes after midnight; null when not a valid 24 h "HH:MM". */
export function parseClock(value: string): number | null {
  const m = CLOCK.exec(value.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Typed clock times to "HH:MM": "2230" → "22:30", "730" → "07:30", "7:30" → "07:30"; null when not a time. */
export function normalizeClock(value: string): string | null {
  const v = value.trim();
  const m = /^(\d{1,2}):?(\d{2})$/.exec(v);
  if (!m) return null;
  const clock = `${m[1].padStart(2, "0")}:${m[2]}`;
  return parseClock(clock) == null ? null : clock;
}

/** 1350 → "22:30" */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "HH:MM" UTC of an instant. */
export const clockOf = (iso: string) => new Date(iso).toISOString().slice(11, 16);

/** "2026-11-15": the night ending that morning (UTC). */
export const nightDay = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/** Minutes asleep from bedtime to wake time, across midnight; null when equal or invalid. */
export function sleepMinutes(bedtime: string, wakeTime: string): number | null {
  const bed = parseClock(bedtime);
  const wake = parseClock(wakeTime);
  if (bed == null || wake == null || bed === wake) return null;
  return (wake - bed + 1440) % 1440;
}

export function isSleepSchedule(value: unknown): value is SleepSchedule {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.bedtime === "string" && typeof v.wakeTime === "string" && sleepMinutes(v.bedtime, v.wakeTime) != null;
}

export type LoggedNight = { bedAt: string; wakeAt: string; durationMin: number };

/** The night ending on `day` with these clock times; null when the times are invalid. */
export function nightFromClock(day: string, bedtime: string, wakeTime: string): LoggedNight | null {
  const bed = parseClock(bedtime);
  const wake = parseClock(wakeTime);
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if (bed == null || wake == null || bed === wake || Number.isNaN(midnight)) return null;
  const wakeMs = midnight + wake * 60_000;
  const bedMs = (bed > wake ? midnight - DAY_MS : midnight) + bed * 60_000;
  return {
    bedAt: new Date(bedMs).toISOString(),
    wakeAt: new Date(wakeMs).toISOString(),
    durationMin: Math.round((wakeMs - bedMs) / 60_000),
  };
}

export const templateNight = (day: string, schedule: SleepSchedule) =>
  nightFromClock(day, schedule.bedtime, schedule.wakeTime);

/** True when a night's times are exactly the usual hours. */
export function matchesSchedule(night: { bedAt: string | null; wakeAt: string | null }, schedule: SleepSchedule | null) {
  return (
    !!schedule && !!night.bedAt && !!night.wakeAt && clockOf(night.bedAt) === schedule.bedtime && clockOf(night.wakeAt) === schedule.wakeTime
  );
}

/**
 * The nights to log, most recent first: the one ending today once its usual wake time has
 * passed (or a night was already recorded for it), then the days before.
 */
export function logDays(nowIso: string, schedule: SleepSchedule | null, count = 7, recordedToday = false): string[] {
  const today = nightDay(nowIso);
  const wake = parseClock((schedule ?? DEFAULT_SLEEP_SCHEDULE).wakeTime) ?? 0;
  const now = Date.parse(nowIso);
  const todayOver = recordedToday || now >= Date.parse(`${today}T00:00:00Z`) + wake * 60_000;
  const first = Date.parse(`${today}T00:00:00Z`) - (todayOver ? 0 : DAY_MS);
  return Array.from({ length: count }, (_, i) => new Date(first - i * DAY_MS).toISOString().slice(0, 10));
}

/** Source label of a night the astronaut confirmed as it was (a watch reading or the usual hours). */
export const CONFIRMED_SOURCE = "Confirmed by astronaut";

/**
 * - confirmed: confirmed by the astronaut as it was, or entered equal to the usual hours;
 * - adjusted: entered by the astronaut, other hours;
 * - measured: recorded by a device (the watch);
 * - unconfirmed: nothing recorded — the usual hours are only a suggestion.
 */
export type LogStatus = "confirmed" | "adjusted" | "measured" | "unconfirmed";

export function logStatus(recorded: SleepNight | undefined, schedule: SleepSchedule | null): LogStatus {
  if (!recorded || recorded.durationMin == null) return "unconfirmed";
  if (recorded.origin === "manual") {
    return recorded.source === CONFIRMED_SOURCE || matchesSchedule(recorded, schedule) ? "confirmed" : "adjusted";
  }
  return "measured";
}
