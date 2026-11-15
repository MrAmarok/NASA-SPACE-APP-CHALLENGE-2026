/**
 * Small wording helpers shared by the category screens (Vitals, Sommeil & Mental,
 * Activité & Récupération). They word times against clockNow(): the real instant for live data, NOW for demo data.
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
 * Time column of the V2 list rows: "14:05" (or "Auj. 14:05" with `todayLabel`),
 * "Hier 21:00", "12/11 21:05". Client components pass `now` (see `useNow` in lib/live-store).
 */
export function listTime(iso: string, todayLabel?: string, now: string = clockNow()): string {
  const time = formatTime(iso);
  const ago = daysAgo(iso, now);
  if (ago === 0) return todayLabel ? `${todayLabel} ${time}` : time;
  if (ago === 1) return `Hier ${time}`;
  return `${formatShortDate(iso)} ${time}`;
}

/** Moment of the day for provenance lines: "ce matin 05:20", "aujourd’hui 14:00", "hier 21:10", "le 12/11 à 21:05". */
export function dayMoment(iso: string): string {
  const time = formatTime(iso);
  const ago = daysAgo(iso);
  if (ago === 0) return `${new Date(iso).getUTCHours() < 12 ? "ce matin" : "aujourd’hui"} ${time}`;
  if (ago === 1) return `hier ${time}`;
  return `le ${formatShortDate(iso)} à ${time}`;
}

/** "Montre (simulée)" → "montre", "Oxymètre (simulé)" → "oxymètre". */
export function shortSource(label: string): string {
  return lowerFirst(label.replace(/\s*\(.*\)\s*$/, "").trim());
}

/** Discreet provenance line (nature · source · freshness), e.g. "Simulée · montre · il y a 30 s". */
export function provenanceLine(origin: DataOrigin, ...parts: (string | null | undefined | false)[]): string {
  return [originToLabel(origin), ...parts].filter(Boolean).join(" · ");
}

/** 1200 → "1,2 L" */
export function formatLiters(ml: number): string {
  return `${formatNumber(ml / 1000, 1)} L`;
}

export function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function upperFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "jour" / "jours" */
export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n > 1 ? pluralWord : word}`;
}
