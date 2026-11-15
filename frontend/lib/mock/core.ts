import type {
  Alert,
  Astronaut,
  CrewMemberSummary,
  DataRequest,
  Device,
  Mission,
  SyncStatus,
} from "../types";

/** Demo scenario: Mission ARTEMIS-5, Saturday 14 Nov 2026 14:06 UTC (see lib/format NOW). */

export const mission: Mission = {
  id: "artemis-5",
  name: "ARTEMIS-5",
  startedAt: "2026-10-03T00:44:00Z",
  crewCount: 6,
};

export const astronauts: Astronaut[] = [
  { id: "AX-01", firstname: "Elena", lastname: "Vasquez", initials: "EV", role: "Commandante", missionId: "artemis-5" },
  { id: "AX-02", firstname: "Kenji", lastname: "Mori", initials: "KM", role: "Pilote", missionId: "artemis-5" },
  { id: "AX-03", firstname: "Amara", lastname: "Okafor", initials: "AO", role: "Médecin de bord", missionId: "artemis-5" },
  { id: "AX-04", firstname: "Lukas", lastname: "Brandt", initials: "LB", role: "Ingénieur systèmes", missionId: "artemis-5" },
  { id: "AX-05", firstname: "Sofia", lastname: "Lindqvist", initials: "SL", role: "Spécialiste mission", missionId: "artemis-5" },
  { id: "AX-06", firstname: "Rahul", lastname: "Desai", initials: "RD", role: "Ingénieur de vol", missionId: "artemis-5" },
];

const byId = (id: string) => astronauts.find((a) => a.id === id)!;

/** The signed-in astronaut for the personal screens. */
export const me: Astronaut = byId("AX-01");

export const crew: CrewMemberSummary[] = [
  {
    astronaut: byId("AX-01"),
    status: "caution",
    statusLabel: "Sommeil à surveiller",
    headline: "Sommeil en baisse sur 5 nuits",
    latest: { heartRate: 74, spo2: 97, sleepLastNightMin: 312 },
    pendingRequests: 2,
    pendingLabel: "2 choses à faire aujourd'hui",
    lastSyncAt: "2026-11-14T14:02:00Z",
  },
  {
    astronaut: byId("AX-02"),
    status: "nominal",
    statusLabel: "Tout va bien",
    headline: null,
    latest: { heartRate: 66, spo2: 98, sleepLastNightMin: 425 },
    pendingRequests: 0,
    pendingLabel: "Rien à faire aujourd'hui",
    lastSyncAt: "2026-11-14T14:05:00Z",
  },
  {
    astronaut: byId("AX-03"),
    status: "critical",
    statusLabel: "SpO₂ à revérifier",
    headline: "SpO₂ 91 % · mesure à refaire",
    latest: { heartRate: 88, spo2: 91, sleepLastNightMin: 380 },
    pendingRequests: 1,
    pendingLabel: "1 mesure à refaire",
    lastSyncAt: "2026-11-14T14:04:00Z",
  },
  {
    astronaut: byId("AX-04"),
    status: "nominal",
    statusLabel: "Tout va bien",
    headline: null,
    latest: { heartRate: 70, spo2: 98, sleepLastNightMin: 415 },
    pendingRequests: 1,
    pendingLabel: "1 questionnaire à remplir",
    lastSyncAt: "2026-11-14T14:00:00Z",
  },
  {
    astronaut: byId("AX-05"),
    status: "caution",
    statusLabel: "Hydratation à surveiller",
    headline: "Hydratation : 1,1 L / 2,5 L",
    latest: { heartRate: 79, spo2: 97, sleepLastNightMin: 390 },
    pendingRequests: 1,
    pendingLabel: "1 chose à faire aujourd'hui",
    lastSyncAt: "2026-11-14T13:57:00Z",
  },
  {
    astronaut: byId("AX-06"),
    status: "nominal",
    statusLabel: "Tout va bien",
    headline: null,
    latest: { heartRate: 68, spo2: 99, sleepLastNightMin: 440 },
    pendingRequests: 0,
    pendingLabel: "Rien à faire aujourd'hui",
    lastSyncAt: "2026-11-14T14:03:00Z",
  },
];

export const alerts: Alert[] = [
  {
    id: "al-spo2-ax03",
    astronautId: "AX-03",
    category: "vitals",
    severity: "critical",
    kind: "experimental_trend",
    title: "SpO₂ bas 91 %",
    summary: "SpO₂ à 91 %, la mesure est à refaire",
    message: "Dernière mesure de SpO₂ à 91 %, sous la référence personnelle (97–99 %). Refaire la mesure au repos.",
    origin: "simulated_device",
    source: "Oxymètre (simulé)",
    raisedAt: "2026-11-14T13:58:11Z",
    acknowledgedAt: null,
    acknowledgedBy: null,
    escalatedAt: null,
  },
  {
    id: "al-sleep-ax01",
    astronautId: "AX-01",
    category: "sleep_mind",
    severity: "caution",
    kind: "experimental_trend",
    title: "Durée de sommeil en baisse depuis 5 nuits",
    summary: "Sommeil plus court depuis 5 nuits",
    message:
      "Moyenne de 5 h 12 sur les 5 dernières nuits, contre 6 h 50 pour votre référence personnelle (30 jours). Cette tendance mérite une vérification ; ce n'est pas un diagnostic.",
    evidence: { metric: "sleep_duration", window: "5 nuits", observed: 312, reference: 410, delta: -98, unit: "min" },
    origin: "simulated_device",
    source: "Montre (simulée)",
    raisedAt: "2026-11-14T13:54:02Z",
    acknowledgedAt: "2026-11-14T13:55:30Z",
    acknowledgedBy: "AX-01",
    escalatedAt: null,
  },
  {
    id: "al-hydration-ax05",
    astronautId: "AX-05",
    category: "activity",
    severity: "caution",
    kind: "experimental_trend",
    title: "Hydratation sous l'objectif du jour",
    summary: "Hydratation à 1,1 L sur 2,5 L",
    message: "1,1 L déclarés sur un objectif personnel de 2,5 L à 13:32.",
    origin: "manual",
    source: "Saisie",
    raisedAt: "2026-11-14T13:32:40Z",
    acknowledgedAt: "2026-11-14T13:40:00Z",
    acknowledgedBy: "AX-05",
    escalatedAt: null,
  },
];

/** Today's data requests for the signed-in astronaut (Elena). */
export const requests: DataRequest[] = [
  {
    id: "rq-wellbeing-1114",
    ruleId: "rr-wellbeing",
    metric: "questionnaire.daily_wellbeing",
    title: "Questionnaire fatigue & humeur",
    dueAt: "2026-11-14T12:00:00Z",
    status: "overdue",
    completedAt: null,
    skippedAt: null,
    reason: "Rappel quotidien défini dans vos paramètres (12:00).",
  },
  {
    id: "rq-bp-1114",
    ruleId: "rr-bp",
    metric: "blood_pressure",
    title: "Pression artérielle",
    dueAt: "2026-11-14T15:00:00Z",
    status: "pending",
    completedAt: null,
    skippedAt: null,
    reason: "Mesure quotidienne à 15:00.",
  },
  {
    id: "rq-hydration-1114",
    ruleId: "rr-hydration",
    metric: "hydration",
    title: "Hydratation",
    dueAt: "2026-11-14T15:00:00Z",
    status: "pending",
    completedAt: null,
    skippedAt: null,
    reason: "Rappel toutes les 3 h entre 08:00 et 20:00.",
    progress: { current: 1.2, target: 2.5, unit: "L" },
  },
];

export const devices: Device[] = [
  { id: "watch-01", kind: "watch", label: "Montre", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:05:30Z" },
  { id: "vest-01", kind: "vest", label: "Gilet connecté", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:05:00Z" },
  { id: "oxi-01", kind: "oximeter", label: "Oxymètre", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:04:00Z" },
  { id: "DP-01", kind: "dosimeter", label: "Dosimètre personnel", simulated: true, status: "weak_signal", lastSeenAt: "2026-11-14T13:58:00Z" },
  { id: "manual", kind: "manual", label: "Saisie manuelle", simulated: false, status: "manual", lastSeenAt: "2026-11-14T12:15:00Z" },
];

export const syncStatus: SyncStatus = {
  online: false,
  pendingCount: 12,
  lastSyncAt: "2026-11-14T13:41:00Z",
  sensors: { active: 7, total: 8 },
};
