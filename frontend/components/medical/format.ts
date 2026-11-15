import { formatDayMonth } from "@/lib/format";
import type { MedicalRecord, MedicalResult } from "@/lib/types";

/** Singular kind shown on each exam card ("Lab test · …"). */
export const TYPE_SINGULAR: Record<MedicalRecord["type"], string> = {
  lab: "Lab test",
  imaging: "Imaging",
  cognitive: "Cognitive test",
  observation: "Observation",
  reference_exam: "Imaging",
};

/** "Nov 8" (exam day, UTC). */
export function formatExamDay(iso: string): string {
  return formatDayMonth(iso);
}

/** Lower-cases the first letter unless the first word is an acronym ("PDF 3 p." stays). */
export function lowerFirst(s: string): string {
  return s.length > 1 && s[1] === s[1].toLowerCase() ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/** "1 PDF · 12 images" */
export function attachmentsLabel(record: MedicalRecord): string | null {
  const parts = record.attachments.map((a) => `${a.count} ${a.kind === "pdf" ? "PDF" : "image"}${a.count === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : null;
}

export function hasPdf(record: MedicalRecord): boolean {
  return record.attachments.some((a) => a.kind === "pdf");
}

/** Values exactly as the lab gave them (US decimal point). */
export function formatLabValue(value: MedicalResult["value"]): string {
  return typeof value === "number" ? String(value) : value;
}

/** Lab range text as the lab gave it ("12.0 – 16.0"). */
export function formatLabRange(text: string): string {
  return text;
}

export const LAB_FLAG_LABEL: Record<"below" | "above", string> = {
  below: "Below the lab range",
  above: "Above the lab range",
};

export function isFlagged(r: MedicalResult): r is MedicalResult & { labFlag: "below" | "above" } {
  return r.labFlag === "below" || r.labFlag === "above";
}

/** Results shown first in the detail: every value the lab flagged, completed by the first ones up to `count`. */
export function keyResults(results: MedicalResult[], count: number): MedicalResult[] {
  const flagged = results.filter(isFlagged).length;
  let others = Math.max(0, count - flagged);
  return results.filter((r) => {
    if (isFlagged(r)) return true;
    if (others > 0) {
      others -= 1;
      return true;
    }
    return false;
  });
}

/** Accent- and case-insensitive search key. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
