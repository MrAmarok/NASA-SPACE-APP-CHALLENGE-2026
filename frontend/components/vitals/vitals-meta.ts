import { Activity, Droplet, Gauge, HeartPulse, type LucideIcon } from "lucide-react";
import type { StatusInfo } from "@/components/category/metric-card";
import type { LatestValue, Measurement, MetricKey, PersonalReference } from "@/lib/types";
import { formatTime } from "@/lib/format";

type VitalMeta = { label: string; icon: LucideIcon };

/** Labels and icons of the four vitals (Figma V2 · 04). */
export const VITALS: Partial<Record<MetricKey, VitalMeta>> = {
  heart_rate: { label: "Fréquence cardiaque", icon: HeartPulse },
  spo2: { label: "Saturation O₂", icon: Droplet },
  blood_pressure: { label: "Pression artérielle", icon: Gauge },
  respiratory_rate: { label: "Respiration", icon: Activity },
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

/** Plain-language reason of a suspect value ("À vérifier · mouvement possible"). */
const SUSPECT_REASON: Record<string, string> = {
  "artefact de mouvement": "mouvement possible",
};

function suspectLabel(m: Measurement): string {
  const reason = m.qualityReason ? (SUSPECT_REASON[m.qualityReason] ?? m.qualityReason) : null;
  return reason ? `À vérifier · ${reason}` : "À vérifier";
}

/** Status of a metric card: compares with the personal reference only, never with invented thresholds. */
export function cardStatus(v: LatestValue): StatusInfo {
  if (v.quality === "missing" || v.value == null) return { tone: "missing", label: "Aucune valeur reçue" };
  if (v.quality === "suspect") return { tone: "caution", label: suspectLabel(v) };
  if (v.nextExpectedAt) return { tone: "caution", label: `Nouvelle mesure attendue à ${formatTime(v.nextExpectedAt)}` };
  if (v.position === "within") return { tone: "nominal", label: "Dans votre plage habituelle" };
  if (v.position === "above") return { tone: "caution", label: "Au-dessus de votre plage habituelle" };
  if (v.position === "below") return { tone: "caution", label: "Sous votre plage habituelle" };
  return { tone: "neutral", label: "Mesure reçue" };
}

/** Status of a "Dernières mesures" row, against the personal reference of the metric (if any). */
export function rowStatus(m: Measurement, reference?: PersonalReference): StatusInfo {
  if (m.quality === "missing" || m.value == null) return { tone: "missing", label: "Aucune valeur reçue" };
  if (m.quality === "suspect") return { tone: "caution", label: suspectLabel(m) };
  if (!reference) return { tone: "neutral", label: "Reçue" };
  if (m.value > reference.high) return { tone: "caution", label: "Au-dessus de votre plage" };
  if (m.value < reference.low) return { tone: "caution", label: "Sous votre plage" };
  return { tone: "nominal", label: "Normal" };
}
