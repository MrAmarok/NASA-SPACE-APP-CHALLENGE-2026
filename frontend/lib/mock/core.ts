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
  { id: "AX-01", firstname: "Elena", lastname: "Vasquez", initials: "EV", role: "Commander", missionId: "artemis-5" },
  { id: "AX-02", firstname: "Kenji", lastname: "Mori", initials: "KM", role: "Pilot", missionId: "artemis-5" },
  { id: "AX-03", firstname: "Amara", lastname: "Okafor", initials: "AO", role: "Medical officer", missionId: "artemis-5" },
  { id: "AX-04", firstname: "Lukas", lastname: "Brandt", initials: "LB", role: "Systems engineer", missionId: "artemis-5" },
  { id: "AX-05", firstname: "Sofia", lastname: "Lindqvist", initials: "SL", role: "Mission specialist", missionId: "artemis-5" },
  { id: "AX-06", firstname: "Rahul", lastname: "Desai", initials: "RD", role: "Flight engineer", missionId: "artemis-5" },
];

const byId = (id: string) => astronauts.find((a) => a.id === id)!;

/** The signed-in astronaut for the personal screens. */
export const me: Astronaut = byId("AX-01");

export const crew: CrewMemberSummary[] = [
  {
    astronaut: byId("AX-01"),
    status: "caution",
    statusLabel: "Sleep to watch",
    headline: "Sleep down over 5 nights",
    latest: { heartRate: 74, spo2: 97, sleepLastNightMin: 312 },
    pendingRequests: 2,
    pendingLabel: "2 things to do today",
    lastSyncAt: "2026-11-14T14:02:00Z",
  },
  {
    astronaut: byId("AX-02"),
    status: "nominal",
    statusLabel: "All good",
    headline: null,
    latest: { heartRate: 66, spo2: 98, sleepLastNightMin: 425 },
    pendingRequests: 0,
    pendingLabel: "Nothing to do today",
    lastSyncAt: "2026-11-14T14:05:00Z",
  },
  {
    astronaut: byId("AX-03"),
    status: "critical",
    statusLabel: "SpO₂ to recheck",
    headline: "SpO₂ 91% · reading to retake",
    latest: { heartRate: 88, spo2: 91, sleepLastNightMin: 380 },
    pendingRequests: 1,
    pendingLabel: "1 reading to retake",
    lastSyncAt: "2026-11-14T14:04:00Z",
  },
  {
    astronaut: byId("AX-04"),
    status: "nominal",
    statusLabel: "All good",
    headline: null,
    latest: { heartRate: 70, spo2: 98, sleepLastNightMin: 415 },
    pendingRequests: 1,
    pendingLabel: "1 questionnaire to fill in",
    lastSyncAt: "2026-11-14T14:00:00Z",
  },
  {
    astronaut: byId("AX-05"),
    status: "caution",
    statusLabel: "Hydration to watch",
    headline: "Hydration: 1.1 L / 2.5 L",
    latest: { heartRate: 79, spo2: 97, sleepLastNightMin: 390 },
    pendingRequests: 1,
    pendingLabel: "1 thing to do today",
    lastSyncAt: "2026-11-14T13:57:00Z",
  },
  {
    astronaut: byId("AX-06"),
    status: "nominal",
    statusLabel: "All good",
    headline: null,
    latest: { heartRate: 68, spo2: 99, sleepLastNightMin: 440 },
    pendingRequests: 0,
    pendingLabel: "Nothing to do today",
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
    title: "Low SpO₂ 91%",
    summary: "SpO₂ at 91%, retake the reading",
    message: "Latest SpO₂ reading at 91%, below your usual range (97–99%). Retake the reading at rest.",
    origin: "simulated_device",
    source: "Oximeter (simulated)",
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
    title: "Sleep duration down for 5 nights",
    summary: "Shorter sleep for 5 nights",
    message:
      "Average of 5 h 12 min over the last 5 nights, versus 6 h 50 min for your usual duration (30 days). This trend is worth a check; it is not a diagnosis.",
    evidence: { metric: "sleep_duration", window: "5 nights", observed: 312, reference: 410, delta: -98, unit: "min" },
    origin: "simulated_device",
    source: "Watch (simulated)",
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
    title: "Hydration below today's goal",
    summary: "Hydration at 1.1 L of 2.5 L",
    message: "1.1 L logged against a personal goal of 2.5 L at 13:32.",
    origin: "manual",
    source: "Manual entry",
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
    title: "Fatigue & mood questionnaire",
    dueAt: "2026-11-14T12:00:00Z",
    status: "overdue",
    completedAt: null,
    skippedAt: null,
    reason: "Daily reminder set in your settings (12:00).",
  },
  {
    id: "rq-bp-1114",
    ruleId: "rr-bp",
    metric: "blood_pressure",
    title: "Blood pressure",
    dueAt: "2026-11-14T15:00:00Z",
    status: "pending",
    completedAt: null,
    skippedAt: null,
    reason: "Daily reading at 15:00.",
  },
  {
    id: "rq-hydration-1114",
    ruleId: "rr-hydration",
    metric: "hydration",
    title: "Hydration",
    dueAt: "2026-11-14T15:00:00Z",
    status: "pending",
    completedAt: null,
    skippedAt: null,
    reason: "Reminder every 3 h between 08:00 and 20:00.",
    progress: { current: 1.2, target: 2.5, unit: "L" },
  },
];

export const devices: Device[] = [
  { id: "watch-01", kind: "watch", label: "Watch", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:05:30Z" },
  { id: "vest-01", kind: "vest", label: "Smart vest", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:05:00Z" },
  { id: "oxi-01", kind: "oximeter", label: "Oximeter", simulated: true, status: "connected", lastSeenAt: "2026-11-14T14:04:00Z" },
  { id: "DP-01", kind: "dosimeter", label: "Personal dosimeter", simulated: true, status: "weak_signal", lastSeenAt: "2026-11-14T13:58:00Z" },
  { id: "manual", kind: "manual", label: "Manual entry", simulated: false, status: "manual", lastSeenAt: "2026-11-14T12:15:00Z" },
];

export const syncStatus: SyncStatus = {
  online: false,
  pendingCount: 12,
  lastSyncAt: "2026-11-14T13:41:00Z",
  sensors: { active: 7, total: 8 },
};
