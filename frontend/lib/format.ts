import { cache } from "react";

/**
 * Formatting helpers (en-US, UTC).
 *
 * Clock: the demo data (lib/mock) is anchored on a fixed instant, NOW. Real data from the
 * mission server is worded against the real current time. The relative helpers below
 * default to `clockNow()`, which is NOW unless the current server render switched to the
 * real clock (lib/server/backend does it, after `connection()`, once the server answered).
 * The switch is request-scoped (React `cache`); in the browser `cache` does not memoize,
 * so client components keep NOW unless they pass `now` explicitly.
 */

/** Fixed instant of the demo scenario (mock fallback only). */
export const NOW = "2026-11-14T14:06:00Z";

const requestClock = cache((): { now: string | null } => ({ now: null }));

/**
 * Uses the real clock for the rest of this server render. Call it only after request data
 * (`connection()`, cookies, an uncached fetch), never while prerendering.
 */
export function setLiveClock(now: string): void {
  requestClock().now = now;
}

/** "Now" used by the relative wording: the real instant for live data, NOW for demo data. */
export function clockNow(): string {
  return requestClock().now ?? NOW;
}

/** True when this render shows live data (real clock). */
export function isLiveClock(): boolean {
  return requestClock().now !== null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "14:05" (UTC) */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "14:05:11" (UTC) */
export function formatTimeSeconds(iso: string): string {
  const d = new Date(iso);
  return `${formatTime(iso)}:${pad(d.getUTCSeconds())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Nov 14" */
export function formatDayMonth(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Nov 14" (month name rather than 11/14, unambiguous for every reader) */
export function formatShortDate(iso: string): string {
  return formatDayMonth(iso);
}

/** "Sat" */
export function formatWeekday(iso: string): string {
  return DAYS[new Date(iso).getUTCDay()];
}

/** "Sat, Nov 14, 2026" */
export function formatLongDate(iso: string): string {
  const d = new Date(iso);
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Relative wording used across the UI: "30 s ago", "2 min ago", "3 h ago", "yesterday 15:02", "Nov 8". */
export function relativeTime(iso: string, now: string = clockNow()): string {
  const diff = (new Date(now).getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 0) return `at ${formatTime(iso)}`;
  if (diff < 60) return `${Math.round(diff)} s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  const sameDay = new Date(iso).getUTCDate() === new Date(now).getUTCDate();
  if (sameDay) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 2 * 86400) return `yesterday ${formatTime(iso)}`;
  return formatShortDate(iso);
}

/** Minutes until a future instant: "in 54 min", "in 9 h 37", or "overdue by 2 h". */
export function untilTime(iso: string, now: string = clockNow()): string {
  const diff = Math.round((new Date(iso).getTime() - new Date(now).getTime()) / 60000);
  if (diff <= 0) return `overdue by ${formatLateness(-diff)}`;
  if (diff < 60) return `in ${diff} min`;
  return `in ${Math.floor(diff / 60)} h ${pad(diff % 60)}`;
}

function formatLateness(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.round(min / 60)} h`;
}

/** 312 → "5h 12m" */
export function formatDuration(min: number): string {
  const sign = min < 0 ? "−" : "";
  const m = Math.abs(Math.round(min));
  return `${sign}${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

/** 312 → "5 h 12 min" */
export function formatDurationLong(min: number): string {
  const sign = min < 0 ? "−" : "";
  const m = Math.abs(Math.round(min));
  return `${sign}${Math.floor(m / 60)} h ${pad(m % 60)} min`;
}

/** US decimal: 1234.5 → "1,234.5" */
export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Mission elapsed time: "T+042d 13:22" and day number. */
export function missionElapsed(startedAt: string, now: string = clockNow()) {
  const ms = new Date(now).getTime() - new Date(startedAt).getTime();
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  return { days, label: `T+${String(days).padStart(3, "0")}d ${pad(hours)}:${pad(minutes)}` };
}
