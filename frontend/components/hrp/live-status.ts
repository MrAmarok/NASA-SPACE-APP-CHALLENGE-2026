import type { StatusInfo } from "@/components/category/metric-card";
import { dayMoment, lowerFirst } from "@/components/category/format";
import { cardStatus, vitalValue } from "@/components/vitals/vitals-meta";
import type { ActivityData, EnvironmentData, QuestionnairesData, RadiationData, SleepData } from "@/lib/api";
import { formatDuration, formatNumber } from "@/lib/format";
import type { HazardId, RiskId } from "@/lib/hrp";
import type { HydrationDay, LatestValue, MetricKey, SyncStatus } from "@/lib/types";

/**
 * Current OrVitals reading behind each HRP risk / hazard of the "Risques de mission" screen.
 * Same wording and rules as the category screens: compared with the personal range only,
 * amber only for what those screens already show in amber, an absence stays an absence.
 */

export type LiveStatus = { value: string; status: StatusInfo };

export type LiveInput = {
  vitals: LatestValue[];
  sleep: SleepData;
  questionnaires: QuestionnairesData;
  activity: ActivityData;
  hydration: HydrationDay;
  radiation: RadiationData;
  environment: EnvironmentData;
};

const SHORT: Partial<Record<MetricKey, string>> = {
  heart_rate: "FC",
  blood_pressure: "PA",
  spo2: "SpO₂",
};

const ATTENTION = new Set<StatusInfo["tone"]>(["caution", "critical"]);

/** Several vitals at once: the first one needing attention wins, then any absence. */
function vitalsStatus(vitals: LatestValue[], metrics: MetricKey[]): LiveStatus {
  const rows = metrics.map((metric) => {
    const v = vitals.find((x) => x.metric === metric);
    const status: StatusInfo = v ? cardStatus(v) : { tone: "missing", label: "Aucune valeur reçue" };
    const value = v ? vitalValue(v) : null;
    return { metric, status, text: `${SHORT[metric] ?? metric} ${value != null ? `${value} ${v!.unit}` : "—"}` };
  });
  const value = rows.map((r) => r.text).join(" · ");
  const prefixed = (r: (typeof rows)[number]): StatusInfo =>
    rows.length > 1 && typeof r.status.label === "string"
      ? { tone: r.status.tone, label: `${SHORT[r.metric]} : ${lowerFirst(r.status.label)}` }
      : r.status;
  const attention = rows.find((r) => ATTENTION.has(r.status.tone));
  if (attention) return { value, status: prefixed(attention) };
  const missing = rows.find((r) => r.status.tone === "missing");
  if (missing) return { value, status: prefixed(missing) };
  return { value, status: rows.every((r) => r.status.tone === "nominal") ? { tone: "nominal", label: "Dans votre plage habituelle" } : rows[0].status };
}



function sleepStatus({ nights, reference }: SleepData): LiveStatus {
  const last = nights.at(-1);
  if (!last || last.durationMin == null) return { value: "—", status: { tone: "missing", label: "Aucune nuit reçue" } };
  const value = `${formatDuration(last.durationMin)} la nuit dernière`;
  if (!reference) return { value, status: { tone: "neutral", label: "Plage habituelle en cours de calcul" } };
  if (last.durationMin < reference.low) return { value, status: { tone: "caution", label: "Plus courte que d’habitude" } };
  if (last.durationMin > reference.high) return { value, status: { tone: "neutral", label: "Plus longue que d’habitude" } };
  return { value, status: { tone: "nominal", label: "Dans votre plage habituelle" } };
}

/** Same emphasis as the wellbeing card: high fatigue / stress, low mood (visual cue, not a threshold). */
function wellbeingStatus({ latest, latestKnown }: QuestionnairesData): LiveStatus {
  if (!latestKnown) return { value: "—", status: { tone: "missing", label: "Aucun questionnaire rempli" } };
  const value = `Humeur ${latest.mood}/5 · fatigue ${latest.fatigue}/5 · stress ${latest.stress}/5`;
  const notes = [
    latest.fatigue >= 4 && "fatigue élevée",
    latest.stress >= 4 && "stress élevé",
    latest.mood <= 2 && "humeur basse",
  ].filter((n): n is string => Boolean(n));
  if (notes.length) {
    const label = notes.join(", ");
    return { value, status: { tone: "caution", label: `${label.charAt(0).toUpperCase()}${label.slice(1)} déclarée${notes.length > 1 ? "s" : ""}` } };
  }
  return { value, status: { tone: "neutral", label: `Déclaré ${dayMoment(latest.declaredAt)}` } };
}

function exerciseStatus({ days, stats }: ActivityData): LiveStatus {
  const today = days.find((d) => d.inProgress);
  if (!today || today.minutes == null) {
    return { value: `— / ${stats.goalMin} min`, status: { tone: "missing", label: "Aucune séance reçue aujourd’hui" } };
  }
  const value = `${today.minutes} / ${stats.goalMin} min aujourd’hui`;
  if (today.minutes >= stats.goalMin) return { value, status: { tone: "nominal", label: "Objectif du jour atteint" } };
  const past = days.filter((d) => !d.inProgress && !d.restDay && d.minutes != null);
  const reached = past.filter((d) => d.minutes! >= d.goal).length;
  return {
    value,
    status: {
      tone: "neutral",
      label: past.length ? `Objectif atteint ${reached} jour${reached > 1 ? "s" : ""} sur ${past.length}` : "Journée en cours",
    },
  };
}

function nutritionStatus(hydration: HydrationDay, { bodyMass }: ActivityData): LiveStatus {
  const liters = `${formatNumber(hydration.totalMl / 1000)} / ${formatNumber(hydration.goalMl / 1000)} L`;
  const value = bodyMass.valueKg != null ? `${liters} · ${formatNumber(bodyMass.valueKg)} kg` : liters;
  return {
    value,
    status:
      hydration.totalMl >= hydration.goalMl
        ? { tone: "nominal", label: "Hydratation du jour atteinte" }
        : { tone: "neutral", label: "Hydratation du jour en cours" },
  };
}

const DOSIMETER_LABEL = { weak_signal: "Dosimètre : signal faible", offline: "Dosimètre hors ligne" } as const;

function radiationStatus({ status, available }: RadiationData): LiveStatus {
  if (!available) return { value: "—", status: { tone: "missing", label: "Aucune donnée du dosimètre" } };
  const value = `${formatNumber(status.cumulativeDoseMGy)} mGy depuis J1`;
  if (status.dosimeter.status !== "ok") return { value, status: { tone: "caution", label: DOSIMETER_LABEL[status.dosimeter.status] } };
  return { value, status: { tone: "neutral", label: `${formatNumber(status.doseRateUGyH)} µGy/h en ce moment` } };
}

function airStatus({ latest }: EnvironmentData): LiveStatus {
  if (latest.length === 0) return { value: "—", status: { tone: "missing", label: "Aucun relevé reçu" } };
  const co2 = latest.find((r) => r.metric === "co2");
  const value = co2?.value != null ? `CO₂ ${formatNumber(co2.value)} ${co2.unit}` : "CO₂ —";
  const missing = latest.filter((r) => r.value == null || r.quality === "missing");
  if (missing.length) {
    return { value, status: { tone: "caution", label: `${missing.length} relevé${missing.length > 1 ? "s" : ""} manquant${missing.length > 1 ? "s" : ""}` } };
  }
  return { value, status: { tone: "nominal", label: "Air de l’habitacle normal" } };
}

/** Distance from Earth: what reaches the mission server, the offline outbox keeps the rest. */
function syncStatus({ online, pendingCount }: SyncStatus): StatusInfo {
  if (!online) return { tone: "caution", label: "Hors ligne · vos saisies restent en file d’attente" };
  if (pendingCount > 0) return { tone: "neutral", label: `${pendingCount} donnée${pendingCount > 1 ? "s" : ""} en attente de synchro` };
  return { tone: "nominal", label: "Données synchronisées avec la mission" };
}

/** Live status of the risks OrVitals measures (tracked / partial); the others have none. */
export function riskLiveStatus(input: LiveInput): Partial<Record<RiskId, LiveStatus>> {
  return {
    sleep: sleepStatus(input.sleep),
    behavior: wellbeingStatus(input.questionnaires),
    cardiovascular: vitalsStatus(input.vitals, ["heart_rate", "blood_pressure"]),
    hypoxia: vitalsStatus(input.vitals, ["spo2"]),
    fitness: exerciseStatus(input.activity),
    nutrition: nutritionStatus(input.hydration, input.activity),
    "radiation-cancer": radiationStatus(input.radiation),
  };
}

/** What OrVitals shows for each RIDGE hazard (one reading each). */
export function hazardLiveStatus(input: LiveInput & { missionDay: number; sync: SyncStatus }): Record<HazardId, LiveStatus> {
  const wellbeing = wellbeingStatus(input.questionnaires);
  const { latest, latestKnown } = input.questionnaires;
  return {
    radiation: radiationStatus(input.radiation),
    isolation: {
      value: latestKnown ? `Humeur ${latest.mood}/5 · stress ${latest.stress}/5` : "—",
      status: wellbeing.status,
    },
    distance: { value: `Jour ${input.missionDay} de mission`, status: syncStatus(input.sync) },
    gravity: exerciseStatus(input.activity),
    environment: airStatus(input.environment),
  };
}
