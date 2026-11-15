import { originToLabel } from "@/components/ui/status";
import { clockNow, formatTime } from "@/lib/format";
import type { DataOrigin } from "@/lib/types";

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** "Samedi 14 novembre" (UTC) — header date of the dashboard. */
export function formatDayLong(iso: string): string {
  const d = new Date(iso);
  const day = DAYS[d.getUTCDay()];
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "aujourd'hui à 09:58" / "hier à 21:10" / "le 12/11 à 21:10". */
export function formatWhen(iso: string, now: string = clockNow()): string {
  const d = new Date(iso);
  const n = new Date(now);
  const dayMs = 86_400_000;
  const startOfToday = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  const t = d.getTime();
  if (t >= startOfToday) return `aujourd’hui à ${formatTime(iso)}`;
  if (t >= startOfToday - dayMs) return `hier à ${formatTime(iso)}`;
  const pad = (v: number) => String(v).padStart(2, "0");
  return `le ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} à ${formatTime(iso)}`;
}

/** "1 alerte", "3 mesures" */
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Widget provenance tag in lower case: "simulée", "déclarée"… */
export const provenance = (origin: DataOrigin) => originToLabel(origin).toLowerCase();
