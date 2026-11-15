import type {
  ExerciseDay,
  ExerciseSession,
  Forecast,
  HydrationDay,
  LatestValue,
  Measurement,
  MetricSeries,
  PersonalReference,
  QuestionnaireResponse,
  SleepNight,
} from "../types";

/** Personal data of the signed-in astronaut (Elena Vasquez, AX-01). */

const ME = "AX-01";

export const references: Record<string, PersonalReference> = {
  heart_rate: { metric: "heart_rate", low: 62, high: 78, unit: "bpm", window: "30d", method: "P10–P90 over 30 days" },
  spo2: { metric: "spo2", low: 97, high: 99, unit: "%", window: "30d", method: "P10–P90 over 30 days" },
  respiratory_rate: { metric: "respiratory_rate", low: 12, high: 16, unit: "/min", window: "30d", method: "P10–P90 over 30 days" },
  sleep_duration: { metric: "sleep_duration", low: 380, high: 440, unit: "min", window: "30d", method: "30-day average: 6 h 50 min" },
};

/** Personal sleep reference: 6 h 50 min (30-day mean). */
export const SLEEP_REFERENCE_MIN = 410;

export const latestVitals: LatestValue[] = [
  {
    id: "m-hr-1405",
    astronautId: ME,
    metric: "heart_rate",
    value: 74,
    unit: "bpm",
    measuredAt: "2026-11-14T14:05:30Z",
    receivedAt: "2026-11-14T14:05:31Z",
    origin: "simulated_device",
    source: { kind: "device", deviceId: "watch-01", label: "Watch (simulated)" },
    quality: "valid",
    reference: references.heart_rate,
    position: "within",
  },
  {
    id: "m-spo2-1404",
    astronautId: ME,
    metric: "spo2",
    value: 97,
    unit: "%",
    measuredAt: "2026-11-14T14:04:00Z",
    receivedAt: "2026-11-14T14:04:02Z",
    origin: "simulated_device",
    source: { kind: "device", deviceId: "oxi-01", label: "Oximeter (simulated)" },
    quality: "valid",
    reference: references.spo2,
    position: "within",
  },
  {
    id: "m-bp-1302",
    astronautId: ME,
    metric: "blood_pressure",
    value: 118,
    components: { systolic: 118, diastolic: 76 },
    unit: "mmHg",
    measuredAt: "2026-11-13T15:02:00Z",
    receivedAt: "2026-11-13T15:02:10Z",
    origin: "manual",
    source: { kind: "manual", label: "Manual entry" },
    quality: "valid",
    nextExpectedAt: "2026-11-14T15:00:00Z",
  },
  {
    id: "m-rr-1405",
    astronautId: ME,
    metric: "respiratory_rate",
    value: 14,
    unit: "/min",
    measuredAt: "2026-11-14T14:05:00Z",
    receivedAt: "2026-11-14T14:05:01Z",
    origin: "simulated_device",
    source: { kind: "device", deviceId: "vest-01", label: "Vest (simulated)" },
    quality: "valid",
    reference: references.respiratory_rate,
    position: "within",
  },
];

/** Short history used by sparklines (last ~12 readings). */
export const sparklines = {
  heart_rate: [68, 70, 72, 71, 75, 73, 74, 76, 72, 74, 74],
  spo2: [98, 98, 97, 98, 97, 97, 98, 97, 97, 97, 97],
  respiratory_rate: [14, 15, 14, 13, 14, 15, 14, 14, 13, 14, 14],
  blood_pressure: [118, 117, 119, 121, 120, 118, 117, 119, 120, 118, 119],
  co2: [2.6, 2.7, 2.8, 2.7, 2.9, 3.0, 2.8, 2.7, 2.9, 2.8, 2.9, 2.9],
};

/** Heart rate, 7 days aggregated by 3 h (56 points), deterministic. */
function heartRateSeries(): MetricSeries {
  const start = Date.parse("2026-11-07T17:00:00Z");
  const peaks = new Set([4, 12, 20, 28, 36, 37, 44, 52]); // exercise slots
  const points = Array.from({ length: 56 }, (_, i) => {
    const circadian = Math.sin((i / 8) * Math.PI * 2 - Math.PI / 2) * 7;
    let v = 70 + circadian + ((i * 7) % 5) - 2;
    if (peaks.has(i)) v += 8;
    if (i === 37) v = 84;
    if (i === 0) v = 60;
    v = Math.max(60, Math.min(84, Math.round(v)));
    return { at: new Date(start + i * 3 * 3600_000).toISOString(), value: v, count: 36 };
  });
  points[points.length - 1].value = 74;
  const values = points.map((p) => p.value as number);
  return {
    metric: "heart_rate",
    unit: "bpm",
    period: "7d",
    bucket: "3h",
    points,
    reference: references.heart_rate,
    summary: {
      avg: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
      min: Math.min(...values),
      max: Math.max(...values),
      points: values.length,
    },
    annotations: [{ at: points[37].at, label: "Peak of 84 bpm on Nov 12 during the exercise session" }],
  };
}

export const heartRate7d: MetricSeries = heartRateSeries();

/** Latest vitals measurements list (Vitals screen), including a suspect and a missing value. */
export const recentVitals: Measurement[] = [
  { ...latestVitals[0], id: "r1" },
  { ...latestVitals[3], id: "r2" },
  { ...latestVitals[1], id: "r3", measuredAt: "2026-11-14T14:03:00Z" },
  {
    id: "r4",
    astronautId: ME,
    metric: "heart_rate",
    value: 112,
    unit: "bpm",
    measuredAt: "2026-11-14T13:52:00Z",
    receivedAt: "2026-11-14T13:52:01Z",
    origin: "simulated_device",
    source: { kind: "device", deviceId: "watch-01", label: "Watch (simulated)" },
    quality: "suspect",
    qualityReason: "motion artifact",
  },
  {
    id: "r5",
    astronautId: ME,
    metric: "blood_pressure",
    value: null,
    unit: "mmHg",
    measuredAt: "2026-11-13T21:00:00Z",
    receivedAt: "2026-11-13T21:00:00Z",
    origin: "manual",
    source: { kind: "manual", label: "Manual entry" },
    quality: "missing",
    qualityReason: "unanswered request",
  },
  { ...latestVitals[2], id: "r6" },
  { ...latestVitals[1], id: "r7", value: 98, measuredAt: "2026-11-13T14:00:00Z" },
];

/* ---------- Sleep & mind ---------- */

/**
 * 40 nights ending on the mornings of Oct 6 … Nov 14. The last 14 are the reference
 * scenario (mirrored by backend/src/seed SLEEP_NIGHTS_MIN): a stable usual duration around 6 h 50 min,
 * then 5 short nights in a row. The earlier ones only give the 30-day view its weeks.
 */
const EARLIER_NIGHT_HOURS = [
  7.0, 6.9, 7.3, 6.8, 7.1, 7.4, 7.6, 6.9, 7.0, 6.7, 7.2, 6.8, 7.3, 7.5, 7.0, 6.6, 6.9, 7.1, 6.8, 7.2, 7.4, 7.1, 6.8, 7.0, 6.9, 7.3,
];
const NIGHT_HOURS = [...EARLIER_NIGHT_HOURS, 7.1, 6.8, 7.0, 6.9, 7.2, 6.6, 6.9, 7.0, 6.9, 5.6, 5.4, 5.2, 5.0, 4.8];
const QUALITY = [
  4, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 4, 3, 4, 4, 4,
  4, 4, 3, 4, 4, 3, 4, 4, 3, 3, 3, 2, 3, 2,
];
const LAST_NIGHT_MS = Date.parse("2026-11-14T05:00:00Z");
/** One night is missing (watch not worn): drawn as an explicit absence, never as zero. */
const MISSING_NIGHT = 8;

export const sleepNights: SleepNight[] = NIGHT_HOURS.map((h, i) => {
  const last = i === NIGHT_HOURS.length - 1;
  const date = new Date(LAST_NIGHT_MS - (NIGHT_HOURS.length - 1 - i) * 86_400_000).toISOString().replace(".000Z", "Z");
  const durationMin = last ? 312 : i === MISSING_NIGHT ? null : Math.round(h * 60);
  return {
    date,
    durationMin,
    bedAt: last ? "2026-11-13T23:48:00Z" : null,
    wakeAt: last ? "2026-11-14T05:00:00Z" : null,
    perceivedQuality: i === MISSING_NIGHT ? null : QUALITY[i],
    origin: "simulated_device",
    source: "Watch (simulated)",
  };
});

export const sleepStats = {
  avgAllMin: 379, // 6h19
  avgLast5Min: 312, // 5h12
  referenceMin: SLEEP_REFERENCE_MIN,
};

export const sleepForecast: Forecast = {
  metric: "sleep_duration",
  experimental: true,
  method: "linear_regression",
  trainingWindow: "14 nights",
  horizon: 3,
  generatedAt: "2026-11-14T06:00:00Z",
  points: [
    { at: "2026-11-15T05:00:00Z", value: 282, lower: 261, upper: 303 },
    { at: "2026-11-16T05:00:00Z", value: 276, lower: 246, upper: 306 },
    { at: "2026-11-17T05:00:00Z", value: 270, lower: 235, upper: 305 },
  ],
};

/** Latest declared well-being (yesterday 21:10) and sleep quality (this morning). */
export const latestWellbeing = {
  fatigue: 4,
  mood: 2,
  stress: 3,
  sleepQuality: 2,
  declaredAt: "2026-11-13T21:10:00Z",
  sleepQualityAt: "2026-11-14T05:20:00Z",
};

export const questionnaires: QuestionnaireResponse[] = [
  { id: "q-1114", requestId: "rq-wellbeing-1114", dueAt: "2026-11-14T12:00:00Z", answeredAt: null, syncedAt: null, answers: {}, status: "overdue" },
  { id: "q-1113", requestId: "rq-wellbeing-1113", dueAt: "2026-11-13T21:00:00Z", answeredAt: "2026-11-13T21:10:00Z", syncedAt: null, answers: { fatigue: 4, mood: 2, stress: 3 }, status: "pending_sync" },
  { id: "q-1112", requestId: "rq-wellbeing-1112", dueAt: "2026-11-12T21:00:00Z", answeredAt: "2026-11-12T21:05:00Z", syncedAt: "2026-11-12T21:06:00Z", answers: { fatigue: 3, mood: 3, stress: 3, sleep_quality: 3 }, status: "completed" },
  { id: "q-1111", requestId: "rq-wellbeing-1111", dueAt: "2026-11-11T21:00:00Z", answeredAt: null, syncedAt: null, answers: {}, status: "skipped" },
  { id: "q-1110", requestId: "rq-wellbeing-1110", dueAt: "2026-11-10T21:00:00Z", answeredAt: "2026-11-10T21:15:00Z", syncedAt: "2026-11-10T21:16:00Z", answers: { fatigue: 3, mood: 3, stress: 2, sleep_quality: 3 }, status: "completed" },
  { id: "q-1109", requestId: "rq-wellbeing-1109", dueAt: "2026-11-09T21:00:00Z", answeredAt: "2026-11-09T21:08:00Z", syncedAt: "2026-11-09T21:09:00Z", answers: { fatigue: 2, mood: 4, stress: 2, sleep_quality: 4 }, status: "completed" },
];

/* ---------- Activity & recovery ---------- */

export const EXERCISE_GOAL_MIN = 60;
export const HYDRATION_GOAL_ML = 2500;

const EXERCISE = [58, 62, 45, 70, 61, 0, 52, 66, 48, 60, 57, 63, 44, 41];

export const exerciseDays: ExerciseDay[] = EXERCISE.map((minutes, i) => ({
  date: `2026-11-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
  minutes: i === 5 ? null : minutes,
  goal: EXERCISE_GOAL_MIN,
  restDay: i === 5,
  inProgress: i === 13,
}));

export const exerciseStats = {
  todayMin: 41,
  goalMin: EXERCISE_GOAL_MIN,
  avg14Min: 52,
  goalReachedDays: 6,
  countedDays: 13,
  breakdown: [
    { type: "Treadmill", minutes: 270, share: 0.38 },
    { type: "ARED resistance", minutes: 255, share: 0.35 },
    { type: "Cycle ergometer", minutes: 195, share: 0.27 },
  ],
  nextSession: { type: "ARED resistance", at: "2026-11-14T16:00:00Z", durationMin: 45 },
};

export const exerciseSessions: ExerciseSession[] = [
  { id: "s1", startedAt: "2026-11-14T09:30:00Z", type: "Treadmill", durationMin: 41, avgHeartRate: 128, perceivedExertion: 6, origin: "simulated_device", source: "Watch (simulated)" },
  { id: "s2", startedAt: "2026-11-13T16:00:00Z", type: "ARED resistance", durationMin: 45, avgHeartRate: 112, perceivedExertion: 7, origin: "simulated_device", source: "Watch (simulated)" },
  { id: "s3", startedAt: "2026-11-13T09:15:00Z", type: "Cycle ergometer", durationMin: 30, avgHeartRate: 124, perceivedExertion: null, origin: "simulated_device", source: "Watch (simulated)" },
  { id: "s4", startedAt: "2026-11-12T16:10:00Z", type: "Treadmill", durationMin: 38, avgHeartRate: 131, perceivedExertion: 6, origin: "simulated_device", source: "Watch (simulated)" },
  { id: "s5", startedAt: "2026-11-12T09:00:00Z", type: "Cycle ergometer", durationMin: 40, avgHeartRate: 109, perceivedExertion: null, origin: "simulated_device", source: "Watch (simulated)" },
  { id: "s6", startedAt: "2026-11-11T15:45:00Z", type: "ARED resistance", durationMin: 45, avgHeartRate: 121, perceivedExertion: 7, origin: "simulated_device", source: "Watch (simulated)" },
];

export const recovery = {
  deltaBpm: -24,
  fromBpm: 142,
  toBpm: 118,
  measuredAt: "2026-11-14T10:12:00Z",
  perceivedExertion: 6,
  exertionAt: "2026-11-14T09:58:00Z",
};

export const hydrationToday: HydrationDay = {
  date: "2026-11-14",
  totalMl: 1200,
  goalMl: HYDRATION_GOAL_ML,
  entries: [
    { id: "h1", at: "2026-11-14T07:15:00Z", drink: "Water", volumeMl: 300 },
    { id: "h2", at: "2026-11-14T09:58:00Z", drink: "Electrolyte drink", volumeMl: 400 },
    { id: "h3", at: "2026-11-14T11:40:00Z", drink: "Water", volumeMl: 250 },
    { id: "h4", at: "2026-11-14T12:30:00Z", drink: "Tea · meal", volumeMl: 250 },
  ],
  nextRequestAt: "2026-11-14T15:00:00Z",
};

/*
 * Body mass and hydration histories (Activity & Recovery charts) from mission day 1
 * (2026-10-03) to today (2026-11-14), for the offline demo. Deterministic; the backend
 * seed (backend/src/seed/story.ts) follows the same pattern over its 4-month mission.
 */
const HISTORY_FIRST_DAY = "2026-10-03";
const HISTORY_DAYS = 43;
const DAY_MS = 86_400_000;

const jitter = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const historyAt = (day: number, minutes: number) =>
  new Date(Date.parse(`${HISTORY_FIRST_DAY}T00:00:00Z`) + day * DAY_MS + minutes * 60_000).toISOString();
const round1 = (value: number) => Math.round(value * 10) / 10;

/** Weigh-ins, oldest first: after waking most days, often in the evening too; today twice by 14:06. */
export const bodyMassReadings: { at: string; kg: number }[] = (() => {
  const readings: { at: string; kg: number }[] = [];
  for (let day = 0; day < HISTORY_DAYS; day += 1) {
    const today = day === HISTORY_DAYS - 1;
    if (!today && jitter(day, 5) < 0.08) continue;
    const morning = 69.8 - 0.035 * day + (jitter(day, 1) - 0.5) * 0.3;
    readings.push({ at: historyAt(day, 400 + Math.round(jitter(day, 2) * 25)), kg: round1(morning) });
    if (today) readings.push({ at: historyAt(day, 665), kg: round1(morning - 0.3) });
    else if (jitter(day, 4) > 0.25) {
      readings.push({ at: historyAt(day, 1270 + Math.round(jitter(day, 6) * 30)), kg: round1(morning + 0.4 + jitter(day, 3) * 0.5) });
    }
  }
  return readings;
})();

const DRINK_SLOTS = [
  { minutes: 430, drink: "Coffee", other: "Water" },
  { minutes: 560, drink: "Water" },
  { minutes: 680, drink: "Electrolyte drink", other: "Water" },
  { minutes: 790, drink: "Tea · meal", other: "Water" },
  { minutes: 920, drink: "Water" },
  { minutes: 1060, drink: "Water" },
  { minutes: 1200, drink: "Tea · meal", other: "Water" },
];
const DRINK_VOLUMES_ML = [300, 350, 400, 450, 500, 550];

/** Every drink, oldest first: the past days (generated) then today's entries. */
export const hydrationHistory: { at: string; volumeMl: number }[] = (() => {
  const entries: { at: string; volumeMl: number }[] = [];
  for (let day = 0; day < HISTORY_DAYS - 1; day += 1) {
    DRINK_SLOTS.forEach((slot, k) => {
      const i = day * DRINK_SLOTS.length + k;
      if (jitter(i, 7) < 0.15) return;
      entries.push({
        at: historyAt(day, slot.minutes - 15 + Math.round(jitter(i, 10) * 35)),
        volumeMl: DRINK_VOLUMES_ML[Math.floor(jitter(i, 8) * DRINK_VOLUMES_ML.length)],
      });
    });
  }
  for (const e of hydrationToday.entries) entries.push({ at: e.at, volumeMl: e.volumeMl });
  return entries;
})();

const lastMass = bodyMassReadings[bodyMassReadings.length - 1];
const previousMass = bodyMassReadings[bodyMassReadings.length - 2];

export const bodyMass = {
  valueKg: lastMass.kg,
  measuredAt: lastMass.at,
  previousKg: previousMass.kg,
  previousAt: previousMass.at,
  nextAt: null,
};
