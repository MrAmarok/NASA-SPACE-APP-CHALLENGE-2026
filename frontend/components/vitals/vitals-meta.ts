import { Activity, Droplet, Gauge, HeartPulse, type LucideIcon } from "lucide-react";
import type { StatusInfo } from "@/components/category/metric-card";
import type { LatestValue, Measurement, MetricKey, PersonalReference } from "@/lib/types";
import { formatTime } from "@/lib/format";

type VitalMeta = { label: string; icon: LucideIcon };

/** Labels and icons of the four vitals (Figma V2 · 04). */
export const VITALS: Partial<Record<MetricKey, VitalMeta>> = {
  heart_rate: { label: "Heart rate", icon: HeartPulse },
  spo2: { label: "O₂ saturation", icon: Droplet },
  blood_pressure: { label: "Blood pressure", icon: Gauge },
  respiratory_rate: { label: "Breathing rate", icon: Activity },
};

export function vitalLabel(metric: MetricKey): string {
  return VITALS[metric]?.label ?? metric;
}

/** Display value without unit: "74", "118/76". null when no value was received (never a number). */
export function vitalValue(m: Measurement): string | null {
  if (m.quality === "missing" || m.value == null) return null;
  if (m.metric === "blood_pressure" && m.components) {
    return `${m.components.systolic}/${m.components.diastolic}`;
  }
  return String(m.value);
}

/**
 * Plain-language reason of a suspect value ("To check · possible motion"). Keyed by the
 * server's `qualityReason`; the French key stays for data seeded before the English migration.
 */
const SUSPECT_REASON: Record<string, string> = {
  "motion artifact": "possible motion",
  "artefact de mouvement": "possible motion",
};

function suspectLabel(m: Measurement): string {
  const reason = m.qualityReason ? (SUSPECT_REASON[m.qualityReason] ?? m.qualityReason) : null;
  return reason ? `To check · ${reason}` : "To check";
}

/** Status of a metric card: compares with the personal reference only, never with invented thresholds. */
export function cardStatus(v: LatestValue): StatusInfo {
  if (v.quality === "missing" || v.value == null) return { tone: "missing", label: "No value received" };
  if (v.quality === "suspect") return { tone: "caution", label: suspectLabel(v) };
  if (v.nextExpectedAt) return { tone: "caution", label: `New reading due at ${formatTime(v.nextExpectedAt)}` };
  if (v.position === "within") return { tone: "nominal", label: "Within your usual range" };
  if (v.position === "above") return { tone: "caution", label: "Above your usual range" };
  if (v.position === "below") return { tone: "caution", label: "Below your usual range" };
  return { tone: "neutral", label: "Reading received" };
}

/** Status of a "Latest readings" row, against the personal reference of the metric (if any). */
export function rowStatus(m: Measurement, reference?: PersonalReference): StatusInfo {
  if (m.quality === "missing" || m.value == null) return { tone: "missing", label: "No value received" };
  if (m.quality === "suspect") return { tone: "caution", label: suspectLabel(m) };
  if (!reference) return { tone: "neutral", label: "Received" };
  if (m.value > reference.high) return { tone: "caution", label: "Above your range" };
  if (m.value < reference.low) return { tone: "caution", label: "Below your range" };
  return { tone: "nominal", label: "Within your range" };
}
