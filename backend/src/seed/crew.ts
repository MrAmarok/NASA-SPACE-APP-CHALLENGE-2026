/**
 * ARTEMIS-5 crew: accounts, personal baselines, stories, reminder rules, preferences and
 * dashboards. Pure data (no database access).
 */
import type { DashboardLayoutItem, DashboardWidget } from "../schemas";

export const MISSION_ID = "artemis-5";
export const MISSION_NAME = "ARTEMIS-5";
/** Mission day of the seed time: the mission started 120 days before it. */
export const MISSION_DAYS = 120;

export type CrewSeed = {
  code: string;
  firstname: string;
  lastname: string;
  role: string;
  email: string;
  badgeUid: string;
};

const member = (code: string, firstname: string, lastname: string, role: string): CrewSeed => ({
  code,
  firstname,
  lastname,
  role,
  email: `${code.toLowerCase()}@artemis-5.astra.local`,
  badgeUid: `ARTEMIS5-${code}`,
});

export const CREW: CrewSeed[] = [
  member("AX-01", "Elena", "Vasquez", "Commander"),
  member("AX-02", "Kenji", "Mori", "Pilot"),
  member("AX-03", "Amara", "Okafor", "Medical officer"),
  member("AX-04", "Lukas", "Brandt", "Systems engineer"),
  member("AX-05", "Sofia", "Lindqvist", "Mission specialist"),
];

/** Codes of former demo accounts: detached from the mission by the seed. */
export const RETIRED_CODES = ["AX-06"];

/** "AX-01" → "ax01", used in deterministic seed ids. */
export const slug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");
/** "AX-01" → "01", the device-id suffix (watch-01…). */
export const deviceSuffix = (code: string) => code.slice(-2);
/** "E. Vasquez" */
export const authorName = (code: string) => {
  const crew = CREW.find((item) => item.code === code)!;
  return `${crew.firstname[0]}. ${crew.lastname}`;
};

/* ------------------------------------------------------------------ personas */

export type SessionType = "treadmill" | "ared" | "cycle";

export type Persona = {
  code: string;
  /**
   * Latest readings at the seed time. They equal the live simulation baselines
   * (simulation/src/catalogue.ts CREW_BASELINES) so the fleet continues the history.
   */
  latest: { heartRate: number; spo2: number; respiratoryRate: number };
  /** Awake resting heart rate, usual SpO₂ and breathing rate. */
  heartRate: number;
  spo2: number;
  respiratoryRate: number;
  bodyTemperature: number;
  bloodPressure: { systolic: number; diastolic: number };
  /** Station clock (UTC) wake time, minutes after midnight. */
  wakeMin: number;
  /** Usual sleep duration, minutes. */
  sleepMin: number;
  /** Body mass at launch and at the seed time, kg. */
  massStartKg: number;
  massNowKg: number;
  /** Usual daily fluid intake, mL (mean, standard deviation). */
  hydrationMl: [number, number];
  /** Daily exercise: sessions (clock, minutes range) and the share of days skipped. */
  exercise: {
    sessions: { clock: number; minutes: [number, number]; types: SessionType[] }[];
    /** Probability that a planned session is missed. */
    missRate: number;
    /** Probability that a whole training day is missed. */
    dayMissRate: number;
    /** Day of the week (0 = Sunday) kept as a planned rest day. */
    restWeekday: number;
  };
  /** Wellbeing questionnaire clock (reminder rule, minutes after midnight). */
  wellbeingMin: number;
  /** Probability of skipping the questionnaire on an ordinary day. */
  skipRate: number;
  /** Usual answers: fatigue, mood, stress (1–5). */
  wellbeing: { fatigue: number; mood: number; stress: number };
  /** Cumulative personal dose at the seed time (mGy): the live dosimeters start from it. */
  doseMGy: number;
  /** Personal dosimeter shielding factor during the solar particle event. */
  speFactor: number;
  /** EVAs of this astronaut, by days before the seed day. */
  evas: number[];
};

/**
 * Cumulative personal dose at the seed time, mGy (mission days 1–120). Kept in sync with
 * simulation/src/catalogue.ts (`CREW_BASELINES[].startDoseMGy`).
 */
export const FINAL_DOSE_MGY: Record<string, number> = {
  "AX-01": 26.83,
  "AX-02": 26.71,
  "AX-03": 26.44,
  "AX-04": 26.78,
  "AX-05": 26.86,
};

const clock = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};

export const PERSONAS: Record<string, Persona> = {
  "AX-01": {
    code: "AX-01",
    latest: { heartRate: 74, spo2: 97, respiratoryRate: 14 },
    heartRate: 70,
    spo2: 97,
    respiratoryRate: 14,
    bodyTemperature: 36.7,
    bloodPressure: { systolic: 118, diastolic: 76 },
    wakeMin: clock("06:00"),
    sleepMin: 402,
    massStartKg: 69.8,
    massNowKg: 68.4,
    hydrationMl: [2550, 330],
    exercise: {
      sessions: [
        { clock: clock("08:30"), minutes: [30, 42], types: ["cycle", "treadmill"] },
        { clock: clock("16:00"), minutes: [28, 44], types: ["ared"] },
      ],
      missRate: 0.06,
      dayMissRate: 0.02,
      restWeekday: 0,
    },
    wellbeingMin: clock("12:00"),
    skipRate: 0.1,
    wellbeing: { fatigue: 2.6, mood: 3.9, stress: 2.6 },
    doseMGy: FINAL_DOSE_MGY["AX-01"],
    speFactor: 1,
    evas: [64],
  },
  "AX-02": {
    code: "AX-02",
    latest: { heartRate: 66, spo2: 98, respiratoryRate: 13 },
    heartRate: 64,
    spo2: 98,
    respiratoryRate: 13,
    bodyTemperature: 36.6,
    bloodPressure: { systolic: 122, diastolic: 78 },
    wakeMin: clock("06:10"),
    sleepMin: 428,
    massStartKg: 76.6,
    massNowKg: 75.7,
    hydrationMl: [2620, 300],
    exercise: {
      sessions: [
        { clock: clock("07:30"), minutes: [30, 40], types: ["treadmill", "cycle"] },
        { clock: clock("17:10"), minutes: [28, 36], types: ["ared"] },
      ],
      missRate: 0.05,
      dayMissRate: 0.03,
      restWeekday: 6,
    },
    wellbeingMin: clock("09:00"),
    skipRate: 0.06,
    wellbeing: { fatigue: 2.1, mood: 4.1, stress: 2 },
    doseMGy: FINAL_DOSE_MGY["AX-02"],
    speFactor: 0.95,
    evas: [22],
  },
  "AX-03": {
    code: "AX-03",
    latest: { heartRate: 88, spo2: 91, respiratoryRate: 17 },
    heartRate: 71,
    spo2: 97,
    respiratoryRate: 15,
    bodyTemperature: 36.6,
    bloodPressure: { systolic: 112, diastolic: 72 },
    wakeMin: clock("05:40"),
    sleepMin: 396,
    massStartKg: 63.4,
    massNowKg: 62.9,
    hydrationMl: [2420, 260],
    exercise: {
      sessions: [
        { clock: clock("07:00"), minutes: [28, 36], types: ["cycle", "treadmill"] },
        { clock: clock("18:00"), minutes: [22, 30], types: ["ared"] },
      ],
      missRate: 0.1,
      dayMissRate: 0.03,
      restWeekday: 0,
    },
    wellbeingMin: clock("08:30"),
    skipRate: 0.05,
    wellbeing: { fatigue: 2, mood: 4, stress: 2 },
    doseMGy: FINAL_DOSE_MGY["AX-03"],
    speFactor: 0.9,
    evas: [],
  },
  "AX-04": {
    code: "AX-04",
    latest: { heartRate: 70, spo2: 98, respiratoryRate: 14 },
    heartRate: 68,
    spo2: 98,
    respiratoryRate: 14,
    bodyTemperature: 36.5,
    bloodPressure: { systolic: 126, diastolic: 81 },
    wakeMin: clock("06:20"),
    sleepMin: 414,
    massStartKg: 84.2,
    massNowKg: 81.4,
    hydrationMl: [2780, 320],
    exercise: {
      sessions: [
        { clock: clock("12:30"), minutes: [30, 48], types: ["ared", "treadmill", "cycle"] },
        { clock: clock("18:30"), minutes: [20, 30], types: ["cycle"] },
      ],
      missRate: 0.4,
      dayMissRate: 0.22,
      restWeekday: 0,
    },
    wellbeingMin: clock("13:00"),
    skipRate: 0.14,
    wellbeing: { fatigue: 2.5, mood: 3.6, stress: 2.1 },
    doseMGy: FINAL_DOSE_MGY["AX-04"],
    speFactor: 1.05,
    evas: [22],
  },
  "AX-05": {
    code: "AX-05",
    latest: { heartRate: 79, spo2: 97, respiratoryRate: 15 },
    heartRate: 75,
    spo2: 97,
    respiratoryRate: 15,
    bodyTemperature: 36.6,
    bloodPressure: { systolic: 110, diastolic: 70 },
    wakeMin: clock("05:50"),
    sleepMin: 398,
    massStartKg: 61.6,
    massNowKg: 60.9,
    hydrationMl: [2150, 330],
    exercise: {
      sessions: [
        { clock: clock("07:00"), minutes: [40, 52], types: ["treadmill", "cycle"] },
        { clock: clock("15:30"), minutes: [38, 48], types: ["ared"] },
      ],
      missRate: 0.04,
      dayMissRate: 0.02,
      restWeekday: 0,
    },
    wellbeingMin: clock("10:00"),
    skipRate: 0.07,
    wellbeing: { fatigue: 2.4, mood: 4.3, stress: 1.9 },
    doseMGy: FINAL_DOSE_MGY["AX-05"],
    speFactor: 1,
    evas: [64],
  },
};

/* ------------------------------------------------------------------ mission story */

/**
 * Mission events, by days before the seed day (0 = today, 119 = mission day 1).
 * Mission day = 120 − days before the seed day.
 */
export const STORY = {
  /** Solar particle event (month 1): ambient and personal dose rates rise for ~2 days. */
  spe: { ago: 97, clock: clock("14:20") },
  /** Habitat CO₂ scrubber bed swap (month 2): CO₂ above usual for ~40 h. */
  co2Episode: { ago: 71, clock: clock("03:00"), hours: 40 },
  /** Node 2 condensation (month 3): humidity up for 3 days. */
  humidityEpisode: { ago: 41, days: 3 },
  /** Elena's EVA preparation (month 2), EVA 1 on day 64 before the seed day. */
  evaPrep: { from: 80, to: 63 },
  eva: { clock: clock("08:10"), hours: 6.5 },
  /** Kenji's viral illness (month 3): 4 days, then recovery. */
  illness: { code: "AX-02", from: 58, to: 55 },
  /** Elena sleeps less over the last 5 nights. */
  shortNights: { code: "AX-01", nights: 5 },
  /** Sofia sets a hydration reminder after Amara's follow-up. */
  hydrationReminderFrom: 45,
  /** Lukas' weekly body-mass protocol, after his month-3 review. */
  bodyMassProtocolFrom: 38,
  /** Monthly in-flight blood panels (mission days 28, 58, 88, 116). */
  bloodPanels: [92, 62, 32, 4],
};

/* ------------------------------------------------------------------ reminders */

export type RuleKey = "wellbeing" | "bp" | "sleepQuality" | "bodyMass" | "hydration" | "temperature";

export type RuleSeed = {
  key: RuleKey;
  metric: string;
  label: string;
  cadence: "daily" | "every_n_hours" | "on_wake" | "weekly";
  everyHours?: number;
  time?: string;
  window?: { from: string; to: string };
  weekday?: number;
  condition?: string;
  isMedicalProtocol: boolean;
  active: boolean;
  /** Days before the seed day when the rule was created (history starts then). */
  since: number;
  /** Inactive rules: last day (days before the seed day) when it still created requests. */
  until?: number;
};

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const wellbeingRule = (code: string): RuleSeed => ({
  key: "wellbeing",
  metric: "questionnaire.daily_wellbeing",
  label: "Fatigue & mood questionnaire",
  cadence: "daily",
  time: hhmm(PERSONAS[code].wellbeingMin),
  condition: "Follow-up after 2 h without an answer",
  isMedicalProtocol: false,
  active: true,
  since: MISSION_DAYS - 1,
});

const sleepQualityRule = (code: string): RuleSeed => ({
  key: "sleepQuality",
  metric: "sleep_quality",
  label: "Sleep quality",
  cadence: "on_wake",
  time: hhmm(PERSONAS[code].wakeMin),
  isMedicalProtocol: false,
  active: true,
  since: MISSION_DAYS - 1,
});

/** Reminder rules per astronaut, in the order of the settings screen. */
export const RULES: Record<string, RuleSeed[]> = {
  "AX-01": [
    wellbeingRule("AX-01"),
    {
      key: "bp",
      metric: "blood_pressure",
      label: "Blood pressure",
      cadence: "daily",
      time: "15:00",
      isMedicalProtocol: true,
      active: true,
      since: MISSION_DAYS - 1,
    },
    sleepQualityRule("AX-01"),
    {
      key: "bodyMass",
      metric: "body_mass",
      label: "Body mass",
      cadence: "weekly",
      weekday: 1,
      time: "07:00",
      isMedicalProtocol: true,
      // Switched off before launch: no request history.
      active: false,
      since: MISSION_DAYS,
      until: MISSION_DAYS + 1,
    },
  ],
  "AX-02": [
    wellbeingRule("AX-02"),
    sleepQualityRule("AX-02"),
    {
      key: "temperature",
      metric: "body_temperature",
      label: "Body temperature",
      cadence: "every_n_hours",
      everyHours: 12,
      window: { from: "07:00", to: "19:00" },
      condition: "Set by the medical officer during the viral illness",
      isMedicalProtocol: true,
      active: false,
      since: STORY.illness.from,
      until: STORY.illness.to - 3,
    },
  ],
  "AX-03": [wellbeingRule("AX-03"), sleepQualityRule("AX-03")],
  "AX-04": [
    wellbeingRule("AX-04"),
    sleepQualityRule("AX-04"),
    {
      key: "bodyMass",
      metric: "body_mass",
      label: "Body mass",
      cadence: "weekly",
      weekday: 1,
      time: "07:00",
      condition: "Weekly follow-up of the in-flight mass loss",
      isMedicalProtocol: true,
      active: true,
      since: STORY.bodyMassProtocolFrom,
    },
  ],
  "AX-05": [
    wellbeingRule("AX-05"),
    sleepQualityRule("AX-05"),
    {
      key: "hydration",
      metric: "hydration",
      label: "Hydration",
      cadence: "every_n_hours",
      everyHours: 3,
      window: { from: "09:00", to: "21:00" },
      condition: "Personal preference: reminder if < 50% of the goal at 14:00",
      isMedicalProtocol: false,
      active: true,
      since: STORY.hydrationReminderFrom,
    },
  ],
};

/** `rr-wellbeing-ax01`, `rr-sleep-quality-ax01`… */
export const ruleId = (key: RuleKey, code: string) =>
  `rr-${key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}-${slug(code)}`;

/**
 * Requests left open today (pending or overdue), whatever the seed's time of day: every
 * other request due today is completed. Sofia's hydration rule always keeps one open slot.
 */
export const OPEN_TODAY: Record<string, RuleKey[]> = {
  "AX-01": ["wellbeing", "bp"],
  "AX-02": [],
  "AX-03": [],
  "AX-04": ["wellbeing"],
  "AX-05": ["hydration"],
};

/* ------------------------------------------------------------------ crew assessment */

export type CrewStatusSeed = {
  status: "nominal" | "caution" | "critical";
  statusLabel: string;
  headline: string | null;
  pendingRequests: number;
  pendingLabel: string;
};

export const CREW_STATUS: Record<string, CrewStatusSeed> = {
  "AX-01": { status: "caution", statusLabel: "Sleep to watch", headline: "Sleep down over 5 nights", pendingRequests: 2, pendingLabel: "2 things to do today" },
  "AX-02": { status: "nominal", statusLabel: "All good", headline: null, pendingRequests: 0, pendingLabel: "Nothing to do today" },
  "AX-03": { status: "critical", statusLabel: "SpO₂ to recheck", headline: "SpO₂ 91% · reading to retake", pendingRequests: 1, pendingLabel: "1 reading to retake" },
  "AX-04": { status: "nominal", statusLabel: "All good", headline: null, pendingRequests: 1, pendingLabel: "1 questionnaire to fill in" },
  "AX-05": { status: "caution", statusLabel: "Hydration to watch", headline: "Hydration: 1.1 L / 2.5 L", pendingRequests: 1, pendingLabel: "1 thing to do today" },
};

/* ------------------------------------------------------------------ preferences */

export type PreferenceSeed = {
  theme: string;
  settings: {
    defaultPeriod: "24h" | "7d" | "30d";
    sleepSchedule: { bedtime: string; wakeTime: string };
    privacy: {
      questionnaireVisibility: "me_and_medical_team";
      shareReadinessWithCommand: boolean;
      offlineRetentionDays: number;
      sessionLockMinutes: number;
    };
    goals: { exercise_duration: number; hydration: number };
  };
};

const preference = (
  code: string,
  theme: string,
  defaultPeriod: "24h" | "7d" | "30d",
  goals: { exercise: number; hydration: number },
  privacy: { share: boolean; retention: number; lock: number },
): PreferenceSeed => {
  const persona = PERSONAS[code];
  // Usual bedtime: the usual sleep duration plus a few minutes to fall asleep, on 5 min.
  const bed = (((persona.wakeMin - persona.sleepMin - 10) % 1440) + 1440) % 1440;
  return {
    theme,
    settings: {
      defaultPeriod,
      sleepSchedule: { bedtime: hhmm(bed - (bed % 5)), wakeTime: hhmm(persona.wakeMin) },
      privacy: {
        questionnaireVisibility: "me_and_medical_team",
        shareReadinessWithCommand: privacy.share,
        offlineRetentionDays: privacy.retention,
        sessionLockMinutes: privacy.lock,
      },
      goals: { exercise_duration: goals.exercise, hydration: goals.hydration },
    },
  };
};

export const PREFERENCES: Record<string, PreferenceSeed> = {
  "AX-01": preference("AX-01", "dark", "7d", { exercise: 60, hydration: 2500 }, { share: true, retention: 30, lock: 5 }),
  "AX-02": preference("AX-02", "system", "7d", { exercise: 60, hydration: 2600 }, { share: true, retention: 30, lock: 5 }),
  "AX-03": preference("AX-03", "light", "24h", { exercise: 50, hydration: 2300 }, { share: true, retention: 60, lock: 3 }),
  "AX-04": preference("AX-04", "system", "30d", { exercise: 60, hydration: 2800 }, { share: false, retention: 14, lock: 10 }),
  "AX-05": preference("AX-05", "dark", "7d", { exercise: 75, hydration: 2500 }, { share: true, retention: 30, lock: 5 }),
};

/* ------------------------------------------------------------------ dashboards */

/**
 * Widget catalog bounds in gridstack units (frontend/lib/mock/settings.ts `widgetCatalog`):
 * the seeded layouts must respect them.
 */
export const WIDGET_BOUNDS: Record<string, { min: [number, number]; max: [number, number] }> = {
  "heart-rate": { min: [3, 2], max: [6, 4] },
  spo2: { min: [3, 2], max: [6, 4] },
  "blood-pressure": { min: [3, 2], max: [6, 2] },
  respiration: { min: [3, 2], max: [6, 4] },
  "hr-trend-7d": { min: [6, 2], max: [12, 3] },
  sleep: { min: [6, 3], max: [12, 4] },
  mood: { min: [3, 2], max: [6, 4] },
  "forecast-sleep": { min: [6, 2], max: [12, 4] },
  activity: { min: [3, 2], max: [6, 4] },
  hydration: { min: [3, 2], max: [6, 2] },
  habitat: { min: [3, 2], max: [6, 4] },
  radiation: { min: [3, 2], max: [6, 2] },
  "pending-requests": { min: [3, 2], max: [12, 4] },
};

const WIDGET_QUERIES: Record<string, Omit<DashboardWidget, "id">> = {
  "heart-rate": { type: "metric", query: { metric: "heart_rate" } },
  spo2: { type: "metric", query: { metric: "spo2" } },
  "blood-pressure": { type: "metric", query: { metric: "blood_pressure" } },
  respiration: { type: "metric", query: { metric: "respiratory_rate" } },
  "hr-trend-7d": { type: "series", query: { metric: "heart_rate", period: "7d", bucket: "3h" } },
  sleep: { type: "sleep", query: { nights: 14 } },
  mood: { type: "questionnaire", query: { limit: 1 } },
  "forecast-sleep": { type: "forecast", query: { metric: "sleep_duration", horizon: 3 } },
  activity: { type: "exercise", query: { days: 14 } },
  hydration: { type: "hydration", query: { date: "today" } },
  habitat: { type: "environment", query: { missionId: MISSION_ID, module: "habitat" } },
  radiation: { type: "radiation", query: {} },
  "pending-requests": { type: "requests", query: { date: "today", status: "pending,overdue" } },
};

type Cell = [id: string, x: number, y: number, width: number, height: number, period?: "24h" | "7d" | "30d"];

const board = (name: string, cells: Cell[]) => ({
  name,
  layout: cells.map(([id, x, y, width, height, period]): DashboardLayoutItem => ({
    id, x, y, width, height, visible: true, period: period ?? "7d",
  })),
  widgets: cells.map(([id]): DashboardWidget => ({ id, ...WIDGET_QUERIES[id] })),
});

/** Personal dashboards, 12 columns, each built around the astronaut's role. */
export const DASHBOARDS: Record<string, ReturnType<typeof board>> = {
  // Commander: overview of the day, own readiness and the station.
  "AX-01": board("Elena — personal", [
    ["pending-requests", 0, 0, 6, 2],
    ["heart-rate", 6, 0, 3, 2],
    ["mood", 9, 0, 3, 2],
    ["sleep", 0, 2, 6, 4],
    ["habitat", 6, 2, 6, 2],
    ["radiation", 6, 4, 6, 2],
  ]),
  // Pilot: fitness for duty (sleep, forecast, mood, heart rate, training).
  "AX-02": board("Kenji — personal", [
    ["sleep", 0, 0, 6, 4],
    ["forecast-sleep", 6, 0, 6, 2],
    ["heart-rate", 6, 2, 3, 2],
    ["mood", 9, 2, 3, 2],
    ["activity", 0, 4, 6, 2, "30d"],
    ["hr-trend-7d", 6, 4, 6, 2],
  ]),
  // Medical officer: vitals first.
  "AX-03": board("Amara — personal", [
    ["heart-rate", 0, 0, 3, 2, "24h"],
    ["spo2", 3, 0, 3, 2, "24h"],
    ["blood-pressure", 6, 0, 3, 2],
    ["respiration", 9, 0, 3, 2, "24h"],
    ["hr-trend-7d", 0, 2, 12, 3],
    ["pending-requests", 0, 5, 12, 2],
  ]),
  // Systems engineer: the habitat and radiation first.
  "AX-04": board("Lukas — personal", [
    ["habitat", 0, 0, 6, 2, "24h"],
    ["radiation", 6, 0, 6, 2, "30d"],
    ["heart-rate", 0, 2, 3, 2],
    ["activity", 3, 2, 3, 2],
    ["hydration", 6, 2, 6, 2],
    ["pending-requests", 0, 4, 12, 2],
  ]),
  // Mission specialist: training and hydration.
  "AX-05": board("Sofia — personal", [
    ["activity", 0, 0, 6, 2, "30d"],
    ["hydration", 6, 0, 6, 2],
    ["sleep", 0, 2, 6, 4],
    ["heart-rate", 6, 2, 3, 2],
    ["spo2", 9, 2, 3, 2],
    ["hr-trend-7d", 6, 4, 6, 2],
  ]),
};

/** Deterministic id of a seeded data request: `rq-ax01-wellbeing-2026-11-14[T09-00]`. */
export const requestId = (code: string, key: RuleKey | string, day: string, slot?: string) =>
  `rq-${slug(code)}-${key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}-${day}${slot ? `T${slot.replace(":", "-")}` : ""}`;
