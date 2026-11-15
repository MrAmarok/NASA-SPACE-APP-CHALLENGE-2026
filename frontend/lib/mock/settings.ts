import type {
  DashboardWidget,
  QuestionnaireDefinition,
  ReminderRule,
  UserSettings,
  WidgetCatalogItem,
} from "../types";

export const reminderRules: ReminderRule[] = [
  { id: "rr-wellbeing", metric: "questionnaire.daily_wellbeing", label: "Fatigue & mood questionnaire", cadence: "daily", time: "12:00", sentence: "Every day at 12:00", condition: "Follow-up after 2 h without an answer", isMedicalProtocol: false, active: true },
  { id: "rr-bp", metric: "blood_pressure", label: "Blood pressure", cadence: "daily", time: "15:00", sentence: "Every day at 15:00", isMedicalProtocol: true, active: true },
  { id: "rr-hydration", metric: "hydration", label: "Hydration", cadence: "every_n_hours", everyHours: 3, window: { from: "08:00", to: "20:00" }, sentence: "Every 3 h, from 08:00 to 20:00", condition: "Personal preference: reminder if < 50% of the goal at 14:00", isMedicalProtocol: false, active: true },
  { id: "rr-sleep-quality", metric: "sleep_quality", label: "Sleep quality", cadence: "on_wake", sentence: "Each time you wake up (detected by the watch)", isMedicalProtocol: false, active: true },
  { id: "rr-body-mass", metric: "body_mass", label: "Body mass", cadence: "weekly", weekday: 1, time: "07:00", sentence: "Every Monday at 07:00", isMedicalProtocol: true, active: false },
];

export const userSettings: UserSettings = {
  defaultPeriod: "7d",
  sleepSchedule: null,
  privacy: {
    questionnaireVisibility: "me_and_medical_team",
    shareReadinessWithCommand: true,
    offlineRetentionDays: 30,
    sessionLockMinutes: 5,
  },
};

export const dailyWellbeing: QuestionnaireDefinition = {
  id: "daily_wellbeing",
  version: 1,
  questions: [
    { key: "fatigue", label: "How would you rate your fatigue right now?", help: "Your overall feeling, regardless of the planned workload.", scale: { min: 1, max: 5, minLabel: "Rested", maxLabel: "Exhausted" } },
    { key: "mood", label: "How would you describe your mood today?", help: "Your general mood over the day.", scale: { min: 1, max: 5, minLabel: "Very low", maxLabel: "Very good" } },
    { key: "stress", label: "How much stress are you feeling?", help: "Perceived stress, not a physiological measurement.", scale: { min: 1, max: 5, minLabel: "None", maxLabel: "Very high" } },
    { key: "sleep_quality", label: "How would you rate last night's sleep?", help: "Night of Nov 13 to 14 · measured duration 5 h 12 min (simulated watch).", scale: { min: 1, max: 5, minLabel: "Very poor", maxLabel: "Excellent" } },
  ],
};

/** Widget catalog — default size and resize bounds in gridstack units (12 columns). */
export const widgetCatalog: WidgetCatalogItem[] = [
  { id: "heart-rate", label: "Heart rate", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "spo2", label: "Blood oxygen", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "blood-pressure", label: "Blood pressure", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "respiration", label: "Breathing rate", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "hr-trend-7d", label: "7-day heart rate trend", category: "Vitals", default: { w: 6, h: 2 }, min: { w: 6, h: 2 }, max: { w: 12, h: 3 } },
  { id: "sleep", label: "Sleep", category: "Sleep & Mind", default: { w: 6, h: 4 }, min: { w: 6, h: 3 }, max: { w: 12, h: 4 } },
  { id: "mood", label: "Fatigue & mood", category: "Sleep & Mind", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "forecast-sleep", label: "Sleep forecast (experimental)", category: "Sleep & Mind", default: { w: 6, h: 2 }, min: { w: 6, h: 2 }, max: { w: 12, h: 4 } },
  { id: "activity", label: "Exercise", category: "Activity & Recovery", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "hydration", label: "Hydration", category: "Activity & Recovery", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "habitat", label: "Cabin", category: "Environment", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "radiation", label: "Radiation", category: "Environment", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "pending-requests", label: "Readings to enter", category: "Follow-up", default: { w: 6, h: 2 }, min: { w: 3, h: 2 }, max: { w: 12, h: 4 } },
];

/** Elena's saved layout (Figma gridstack specification frame, §3). */
export const defaultLayout: DashboardWidget[] = [
  { id: "heart-rate", x: 0, y: 0, w: 3, h: 2, visible: true, period: "7d" },
  { id: "spo2", x: 3, y: 0, w: 3, h: 2, visible: true, period: "7d" },
  { id: "sleep", x: 6, y: 0, w: 6, h: 4, visible: true, period: "7d" },
  { id: "blood-pressure", x: 0, y: 2, w: 3, h: 2, visible: true, period: "7d" },
  { id: "activity", x: 3, y: 2, w: 3, h: 2, visible: true, period: "7d" },
  { id: "mood", x: 0, y: 4, w: 3, h: 2, visible: true, period: "7d" },
  { id: "habitat", x: 3, y: 4, w: 3, h: 2, visible: true, period: "7d" },
  { id: "forecast-sleep", x: 6, y: 4, w: 6, h: 2, visible: true, period: "7d" },
];
