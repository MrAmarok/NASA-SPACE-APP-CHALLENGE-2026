import { originToLabel } from "@/components/ui/status";
import { clockNow, formatDayMonth, formatTime } from "@/lib/format";
import type { DataOrigin } from "@/lib/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Saturday, November 14" (UTC) — header date of the dashboard. */
export function formatDayLong(iso: string): string {
  const d = new Date(iso);
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "today at 09:58" / "yesterday at 21:10" / "on Nov 12 at 21:10". */
export function formatWhen(iso: string, now: string = clockNow()): string {
  const d = new Date(iso);
  const n = new Date(now);
  const dayMs = 86_400_000;
  const startOfToday = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  const t = d.getTime();
  if (t >= startOfToday) return `today at ${formatTime(iso)}`;
  if (t >= startOfToday - dayMs) return `yesterday at ${formatTime(iso)}`;
  return `on ${formatDayMonth(iso)} at ${formatTime(iso)}`;
}

/** "1 alert", "3 readings" */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Widget provenance tag in lower case: "simulated", "self-reported"… */
export const provenance = (origin: DataOrigin) => originToLabel(origin).toLowerCase();
