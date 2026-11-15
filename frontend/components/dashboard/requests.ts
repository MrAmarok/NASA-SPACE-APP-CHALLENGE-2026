import { formatNumber, formatTime, untilTime } from "@/lib/format";
import type { DataRequest } from "@/lib/types";

/** Today's requests still to do (pending or overdue), overdue first. */
export function openRequests(requests: DataRequest[]): DataRequest[] {
  return requests
    .filter((r) => r.status === "pending" || r.status === "overdue")
    .sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue"));
}

/** Plain-language label of a request ("Blood pressure", "Hydration"); the request title otherwise. */
export function requestLabel(r: DataRequest): string {
  if (r.metric === "blood_pressure") return "Blood pressure";
  if (r.metric === "hydration") return "Hydration";
  return r.title;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Overdue by 2 h" / "At 15:00". Client leaves pass `now` (see `useNow`). */
export function requestTiming(r: DataRequest, now?: string): { text: string; late: boolean } {
  if (r.status === "overdue") return { text: capitalize(untilTime(r.dueAt, now)), late: true };
  return { text: `At ${formatTime(r.dueAt)}`, late: false };
}

/** "1.2 L of 2.5 L" */
export function progressLabel(p: NonNullable<DataRequest["progress"]>): string {
  return `${formatNumber(p.current)} ${p.unit} of ${formatNumber(p.target)} ${p.unit}`;
}
