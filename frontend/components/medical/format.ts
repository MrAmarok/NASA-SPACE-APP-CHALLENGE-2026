import { formatDayMonth } from "@/lib/format";
import type { MedicalRecord, MedicalResult } from "@/lib/types";

/** Singular kind shown on each exam card ("Analyse · …"). */
export const TYPE_SINGULAR: Record<MedicalRecord["type"], string> = {
  lab: "Analyse",
  imaging: "Imagerie",
  cognitive: "Test cognitif",
  observation: "Observation",
  reference_exam: "Imagerie",
};

/** "08 nov." (zero-padded day, as in the design). */
export function formatExamDay(iso: string): string {
  const s = formatDayMonth(iso);
  return /^\d\s/.test(s) ? `0${s}` : s;
}

/** Lower-cases the first letter unless the first word is an acronym ("PDF 3 p." stays). */
export function lowerFirst(s: string): string {
  return s.length > 1 && s[1] === s[1].toLowerCase() ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/** "1 PDF · 12 images" */
export function attachmentsLabel(record: MedicalRecord): string | null {
  const parts = record.attachments.map((a) =>
    a.kind === "pdf" ? `${a.count} PDF` : `${a.count} image${a.count > 1 ? "s" : ""}`,
  );
  return parts.length ? parts.join(" · ") : null;
}

export function hasPdf(record: MedicalRecord): boolean {
  return record.attachments.some((a) => a.kind === "pdf");
}

/** Values exactly as the lab gave them, with a French decimal comma. */
export function formatLabValue(value: MedicalResult["value"]): string {
  return typeof value === "number" ? String(value).replace(".", ",") : value;
}

export function formatLabRange(text: string): string {
  return text.replace(/(\d)\.(\d)/g, "$1,$2");
}

export const LAB_FLAG_LABEL: Record<"below" | "above", string> = {
  below: "Sous l’intervalle du labo",
  above: "Au-dessus de l’intervalle du labo",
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
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
