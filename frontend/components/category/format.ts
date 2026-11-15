/**
 * Small wording helpers shared by the category screens (Vitals, Sleep & Mind,
 * Activity & Recovery). They word times against clockNow(): the real instant for live data, NOW for demo data.
 */
import { originToLabel } from "@/components/ui/status";
import { clockNow, formatNumber, formatShortDate, formatTime } from "@/lib/format";
import type { DataOrigin } from "@/lib/types";

/** Whole UTC days between `iso` and `now` (0 = same day, 1 = yesterday). */
export function daysAgo(iso: string, now: string = clockNow()): number {
  const d = new Date(iso);
  const n = new Date(now);
  const a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const b = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  return Math.round((b - a) / 86_400_000);
}

/**
 * Time column of the V2 list rows: "14:05" (or "Today 14:05" with `todayLabel`),
 * "Yesterday 21:00", "Nov 12 21:05". Client components pass `now` (see `useNow` in lib/live-store).
 */
export function listTime(iso: string, todayLabel?: string, now: string = clockNow()): string {
  const time = formatTime(iso);
  const ago = daysAgo(iso, now);
  if (ago === 0) return todayLabel ? `${todayLabel} ${time}` : time;
  if (ago === 1) return `Yesterday ${time}`;
  return `${formatShortDate(iso)} ${time}`;
}

/** Moment of the day for provenance lines: "this morning 05:20", "today 14:00", "yesterday 21:10", "Nov 12 21:05". */
export function dayMoment(iso: string): string {
  const time = formatTime(iso);
  const ago = daysAgo(iso);
  if (ago === 0) return `${new Date(iso).getUTCHours() < 12 ? "this morning" : "today"} ${time}`;
  if (ago === 1) return `yesterday ${time}`;
  return `${formatShortDate(iso)} ${time}`;
}

/** "Watch (simulated)" → "watch", "Oximeter (simulated)" → "oximeter". */
export function shortSource(label: string): string {
  return lowerFirst(label.replace(/\s*\(.*\)\s*$/, "").trim());
}

/** Discreet provenance line (nature · source · freshness), e.g. "Simulated · watch · 30 s ago". */
export function provenanceLine(origin: DataOrigin, ...parts: (string | null | undefined | false)[]): string {
  return [originToLabel(origin), ...parts].filter(Boolean).join(" · ");
}

/** 1200 → "1.2 L" */
export function formatLiters(ml: number): string {
  return `${formatNumber(ml / 1000, 1)} L`;
}

/** Lower-cases the first letter of a capitalised word only: "Heart rate" → "heart rate", "O₂ saturation" and "CO₂" stay. */
export function lowerFirst(s: string): string {
  return /^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

export function upperFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "1 day" / "2 days" (English plural: everything but 1). */
export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
