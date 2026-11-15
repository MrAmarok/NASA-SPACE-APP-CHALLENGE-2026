import { formatNumber, formatTime, untilTime } from "@/lib/format";
import type { DataRequest } from "@/lib/types";

/** Today's requests still to do (pending or overdue), overdue first. */
export function openRequests(requests: DataRequest[]): DataRequest[] {
  return requests
    .filter((r) => r.status === "pending" || r.status === "overdue")
    .sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue"));
}

/** Plain-language label (the V2 screens say "Tension artérielle", not "Pression artérielle"). */
export function requestLabel(r: DataRequest): string {
  if (r.metric === "blood_pressure") return "Tension artérielle";
  if (r.metric === "hydration") return "Hydratation";
  return r.title;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "En retard de 2 h" / "À 15:00". Client leaves pass `now` (see `useNow`). */
export function requestTiming(r: DataRequest, now?: string): { text: string; late: boolean } {
  if (r.status === "overdue") return { text: capitalize(untilTime(r.dueAt, now)), late: true };
  return { text: `À ${formatTime(r.dueAt)}`, late: false };
}

/** "1,2 L sur 2,5 L" */
export function progressLabel(p: NonNullable<DataRequest["progress"]>): string {
  return `${formatNumber(p.current)} ${p.unit} sur ${formatNumber(p.target)} ${p.unit}`;
}
