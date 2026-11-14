import { cache } from "react";

/**
 * Formatting helpers (fr-FR, UTC).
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

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** "14 nov." */
export function formatDayMonth(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "14/11" */
export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
}

/** "sam." */
export function formatWeekday(iso: string): string {
  return DAYS[new Date(iso).getUTCDay()];
}

/** "Sam. 14 nov. 2026" */
export function formatLongDate(iso: string): string {
  const d = new Date(iso);
  const day = DAYS[d.getUTCDay()];
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Relative wording used across the UI: "il y a 30 s", "il y a 2 min", "il y a 3 h", "hier 15:02", "08/11". */
export function relativeTime(iso: string, now: string = clockNow()): string {
  const diff = (new Date(now).getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 0) return `à ${formatTime(iso)}`;
  if (diff < 60) return `il y a ${Math.round(diff)} s`;
  if (diff < 3600) return `il y a ${Math.round(diff / 60)} min`;
  const sameDay = new Date(iso).getUTCDate() === new Date(now).getUTCDate();
  if (sameDay) return `il y a ${Math.round(diff / 3600)} h`;
  if (diff < 2 * 86400) return `hier ${formatTime(iso)}`;
  return formatShortDate(iso);
}

/** Minutes until a future instant: "dans 54 min". */
export function untilTime(iso: string, now: string = clockNow()): string {
  const diff = Math.round((new Date(iso).getTime() - new Date(now).getTime()) / 60000);
  if (diff <= 0) return `en retard de ${formatLateness(-diff)}`;
  if (diff < 60) return `dans ${diff} min`;
  return `dans ${Math.floor(diff / 60)} h ${pad(diff % 60)}`;
}

function formatLateness(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.round(min / 60)} h`;
}

/** 312 → "5h12" */
export function formatDuration(min: number): string {
  const sign = min < 0 ? "−" : "";
  const m = Math.abs(Math.round(min));
  return `${sign}${Math.floor(m / 60)}h${pad(m % 60)}`;
}

/** 312 → "5 h 12" */
export function formatDurationLong(min: number): string {
  const sign = min < 0 ? "−" : "";
  const m = Math.abs(Math.round(min));
  return `${sign}${Math.floor(m / 60)} h ${pad(m % 60)}`;
}

/** French decimal: 1.2 → "1,2" */
export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Mission elapsed time: "T+042j 13:22" and day number. */
export function missionElapsed(startedAt: string, now: string = clockNow()) {
  const ms = new Date(now).getTime() - new Date(startedAt).getTime();
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  return { days, label: `T+${String(days).padStart(3, "0")}j ${pad(hours)}:${pad(minutes)}` };
}
