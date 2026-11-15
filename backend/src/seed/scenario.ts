/**
 * ARTEMIS-5 demo scenario, generated as `telemetry_event` rows.
 *
 * The values mirror the frontend mocks (frontend/lib/mock/*), which are written
 * for the instant MOCK_NOW. Every mock timestamp is shifted by the same offset
 * so that MOCK_NOW maps onto the seed time: relative wording such as
 * "30 s ago" or "yesterday 15:02" (relative to the real now) stays the same.
 *
 * Pure module (no database access) so it can be unit-tested.
 */
import type { telemetryEvent } from "../schemas";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../services/metric-math";

export type ScenarioRow = typeof telemetryEvent.$inferInsert;

export const MISSION_ID = "artemis-5";
export const MISSION_NAME = "ARTEMIS-5";
/** Marks every row owned by this seed so a re-run replaces them. */
export const SEED_ANONYMOUS_ID = "seed:artemis-5";
/** Instant the frontend mocks are written for (frontend/lib/format.ts NOW). */
export const MOCK_NOW = "2026-11-14T14:06:00Z";
export const MOCK_MISSION_START = "2026-10-03T00:44:00Z";

export type CrewSeed = {
  code: string;
  firstname: string;
  lastname: string;
  role: string;
  email: string;
  badgeUid: string;
};

export const CREW: CrewSeed[] = [
  { code: "AX-01", firstname: "Elena", lastname: "Vasquez", role: "Commander" },
  { code: "AX-02", firstname: "Kenji", lastname: "Mori", role: "Pilot" },
  { code: "AX-03", firstname: "Amara", lastname: "Okafor", role: "Medical officer" },
  { code: "AX-04", firstname: "Lukas", lastname: "Brandt", role: "Systems engineer" },
  { code: "AX-05", firstname: "Sofia", lastname: "Lindqvist", role: "Mission specialist" },
  { code: "AX-06", firstname: "Rahul", lastname: "Desai", role: "Flight engineer" },
].map((member) => ({
  ...member,
  email: `${member.code.toLowerCase()}@artemis-5.astra.local`,
  badgeUid: `LUNA7-${member.code}`,
}));

/**
 * Maps mock timestamps onto the seed time. The anchor is truncated to the
 * minute so it never lies in the future of the real clock.
 */
export const scenarioClock = (now: Date) => {
  const anchor = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const offset = anchor - Date.parse(MOCK_NOW);
  return {
    now: new Date(anchor),
    offset,
    at: (iso: string) => new Date(Date.parse(iso) + offset),
  };
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Nov 14" (frontend/lib/format.ts short date). */
const monthDay = (date: Date) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;

type Source = { id: string; label: string };

const watch = (n: number): Source => ({ id: `watch-0${n}`, label: "Watch (simulated)" });
const vest = (n: number): Source => ({ id: `vest-0${n}`, label: "Vest (simulated)" });
const oximeter = (n: number): Source => ({ id: `oxi-0${n}`, label: "Oximeter (simulated)" });
const dosimeter = (n: number): Source => ({ id: `DP-0${n}`, label: "Dosimeter (simulated)" });

/* ---------- Elena (AX-01) reference data, from frontend/lib/mock/health.ts ---------- */

/** 3 h heart-rate aggregates over 7 days (56 slots), same formula as the mock. */
export const heartRateSlots = () => {
  const peaks = new Set([4, 12, 20, 28, 36, 37, 44, 52]); // exercise slots
  const values = Array.from({ length: 56 }, (_, i) => {
    const circadian = Math.sin((i / 8) * Math.PI * 2 - Math.PI / 2) * 7;
    let value = 70 + circadian + ((i * 7) % 5) - 2;
    if (peaks.has(i)) value += 8;
    if (i === 37) value = 84;
    if (i === 0) value = 60;
    return Math.max(60, Math.min(84, Math.round(value)));
  });
  values[55] = 74;
  return { values, peaks };
};

const SPO2_TAIL = [98, 98, 97, 98, 97, 97, 98, 97, 97, 97, 97];
const RR_TAIL = [14, 15, 14, 13, 14, 15, 14, 14, 13, 14, 14];
export const spo2Slots = () =>
  Array.from({ length: 56 }, (_, i) =>
    i >= 45 ? SPO2_TAIL[i - 45] : (i * 5) % 7 < 3 ? 98 : 97,
  );
export const respiratorySlots = () =>
  Array.from({ length: 56 }, (_, i) =>
    i >= 45 ? RR_TAIL[i - 45] : [14, 15, 14, 13, 14, 14, 15, 13, 14][i % 9],
  );

/**
 * 14 nights ending on the mock dates 11-01 … 11-14. Tuned from the mock
 * hours so that the computed stats match the mock exactly: mean 379 min
 * (6 h 19), mean of the last 5 nights 312 min (5 h 12), last night 312 min.
 */
export const SLEEP_NIGHTS_MIN = [426, 410, 420, 414, 432, 396, 414, 420, 414, 324, 318, 306, 300, 312];
const SLEEP_QUALITY = [4, 4, 3, 4, 4, 3, 4, 4, 3, 3, 3, 2, 3, 2];
const WAKE_JITTER_MIN = [-10, 5, 0, -5, 10, -15, 0, 5, -5, 12, -8, 3, -2, 0];

const QUESTIONNAIRES = [
  { due: "2026-11-13T21:00:00Z", answered: "2026-11-13T21:10:00Z", answers: { fatigue: 4, mood: 2, stress: 3 } },
  { due: "2026-11-12T21:00:00Z", answered: "2026-11-12T21:05:00Z", answers: { fatigue: 3, mood: 3, stress: 3, sleep_quality: 3 } },
  { due: "2026-11-10T21:00:00Z", answered: "2026-11-10T21:15:00Z", answers: { fatigue: 3, mood: 3, stress: 2, sleep_quality: 3 } },
  { due: "2026-11-09T21:00:00Z", answered: "2026-11-09T21:08:00Z", answers: { fatigue: 2, mood: 4, stress: 2, sleep_quality: 4 } },
];

/** Elena's drinks today (mock day 2026-11-14): 1.2 L by 14:06. */
const HYDRATION_ELENA = [
  { at: "2026-11-14T07:15:00Z", drink: "Water", volumeMl: 300 },
  { at: "2026-11-14T09:58:00Z", drink: "Electrolyte drink", volumeMl: 400 },
  { at: "2026-11-14T11:40:00Z", drink: "Water", volumeMl: 250 },
  { at: "2026-11-14T12:30:00Z", drink: "Tea · meal", volumeMl: 250 },
];

/*
 * Body mass and hydration histories for the Activity & Recovery charts, on the mock clock
 * from mission day 1 (2026-10-03) to today (2026-11-14). Deterministic: the frontend mocks
 * (frontend/lib/mock/health.ts) generate the same values — keep both in sync.
 */
const HISTORY_FIRST_DAY = "2026-10-03";
/** 2026-10-03 → 2026-11-14 (today), both included. */
const HISTORY_DAYS = 43;

/** Deterministic noise in [0, 1). */
const jitter = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const historyAt = (day: number, minutes: number) =>
  new Date(Date.parse(`${HISTORY_FIRST_DAY}T00:00:00Z`) + day * DAY_MS + minutes * MINUTE_MS).toISOString();
const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Elena's weigh-ins: after waking most days, in the evening about three days in four
 * (+0.4 to 0.9 kg: meals and fluids), none on a few days; slow in-flight loss, 69.8 → 68.3 kg.
 * Today: the morning weigh-in and one after the morning treadmill session.
 */
export const BODY_MASS: { at: string; kg: number }[] = (() => {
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

/** Usual drinking moments (minutes after midnight) and what is drunk then. */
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

/**
 * Drinks of the past days (today excluded), about 2.5 L a day with real day-to-day spread:
 * some days under the 2.5 L goal. `salt` gives each crew member their own days.
 */
export function hydrationHistory(salt: number): { at: string; drink: string; volumeMl: number }[] {
  const entries: { at: string; drink: string; volumeMl: number }[] = [];
  for (let day = 0; day < HISTORY_DAYS - 1; day += 1) {
    DRINK_SLOTS.forEach((slot, k) => {
      const i = day * DRINK_SLOTS.length + k;
      if (jitter(i, 7 + salt) < 0.15) return;
      entries.push({
        at: historyAt(day, slot.minutes - 15 + Math.round(jitter(i, 10 + salt) * 35)),
        drink: slot.other && jitter(i, 9 + salt) < 0.5 ? slot.other : slot.drink,
        volumeMl: DRINK_VOLUMES_ML[Math.floor(jitter(i, 8 + salt) * DRINK_VOLUMES_ML.length)],
      });
    });
  }
  return entries;
}

const RECOVERY = [
  { at: "2026-11-11T16:32:00Z", from: 136, to: 115 },
  { at: "2026-11-12T16:50:00Z", from: 147, to: 122 },
  { at: "2026-11-13T16:47:00Z", from: 138, to: 116 },
  { at: "2026-11-14T10:12:00Z", from: 142, to: 118 },
];

const BLOOD_PRESSURE = [
  { at: "2026-11-10T15:06:00Z", systolic: 119, diastolic: 77 },
  { at: "2026-11-11T15:01:00Z", systolic: 117, diastolic: 75 },
  { at: "2026-11-12T15:04:00Z", systolic: 120, diastolic: 78 },
  { at: "2026-11-13T15:02:00Z", systolic: 118, diastolic: 76 },
];

/* ---------- Other crew members, from frontend/lib/mock/core.ts ---------- */

type CrewProfile = {
  code: string;
  heartRate: number;
  spo2: number;
  respiratoryRate: number;
  sleepMin: number;
  wakeShiftMin: number;
  /** Last app sync (mock `lastSyncAt`). */
  syncAt: string;
  /** When the latest vitals were measured (defaults to just before the sync). */
  vitalsAt?: string;
  heartRateRef: [number, number];
  respiratoryRef: [number, number];
  sleepRef: [number, number, number];
  spo2Trend?: number[];
};

const OTHER_CREW: CrewProfile[] = [
  { code: "AX-02", heartRate: 66, spo2: 98, respiratoryRate: 13, sleepMin: 425, wakeShiftMin: 10, syncAt: "2026-11-14T14:05:00Z", heartRateRef: [58, 72], respiratoryRef: [11, 15], sleepRef: [400, 450, 425] },
  { code: "AX-03", heartRate: 88, spo2: 91, respiratoryRate: 17, sleepMin: 380, wakeShiftMin: -15, syncAt: "2026-11-14T14:04:00Z", vitalsAt: "2026-11-14T13:58:00Z", heartRateRef: [64, 80], respiratoryRef: [12, 16], sleepRef: [370, 430, 400], spo2Trend: [98, 97, 97, 96, 96, 95, 94, 91] },
  { code: "AX-04", heartRate: 70, spo2: 98, respiratoryRate: 14, sleepMin: 415, wakeShiftMin: 5, syncAt: "2026-11-14T14:00:00Z", heartRateRef: [60, 76], respiratoryRef: [12, 16], sleepRef: [390, 440, 415] },
  { code: "AX-05", heartRate: 79, spo2: 97, respiratoryRate: 15, sleepMin: 390, wakeShiftMin: -5, syncAt: "2026-11-14T13:57:00Z", heartRateRef: [66, 82], respiratoryRef: [12, 17], sleepRef: [380, 430, 405] },
  { code: "AX-06", heartRate: 68, spo2: 99, respiratoryRate: 12, sleepMin: 440, wakeShiftMin: 20, syncAt: "2026-11-14T14:03:00Z", heartRateRef: [58, 74], respiratoryRef: [11, 15], sleepRef: [410, 460, 435] },
];

/** Crew assessment snapshot (mock `crew`): status, V2 wording and pending count. */
export const CREW_STATUS: Record<
  string,
  { status: "nominal" | "caution" | "critical"; statusLabel: string; headline: string | null; pendingRequests: number; pendingLabel: string; at: string }
> = {
  "AX-01": { status: "caution", statusLabel: "Sleep to watch", headline: "Sleep down over 5 nights", pendingRequests: 2, pendingLabel: "2 things to do today", at: "2026-11-14T13:54:02Z" },
  "AX-02": { status: "nominal", statusLabel: "All good", headline: null, pendingRequests: 0, pendingLabel: "Nothing to do today", at: "2026-11-14T06:00:00Z" },
  "AX-03": { status: "critical", statusLabel: "SpO₂ to recheck", headline: "SpO₂ 91% · reading to retake", pendingRequests: 1, pendingLabel: "1 reading to retake", at: "2026-11-14T13:58:11Z" },
  "AX-04": { status: "nominal", statusLabel: "All good", headline: null, pendingRequests: 1, pendingLabel: "1 questionnaire to fill in", at: "2026-11-14T06:00:00Z" },
  "AX-05": { status: "caution", statusLabel: "Hydration to watch", headline: "Hydration: 1.1 L / 2.5 L", pendingRequests: 1, pendingLabel: "1 thing to do today", at: "2026-11-14T13:32:40Z" },
  "AX-06": { status: "nominal", statusLabel: "All good", headline: null, pendingRequests: 0, pendingLabel: "Nothing to do today", at: "2026-11-14T06:00:00Z" },
};

const HYDRATION_AX05 = [
  { at: "2026-11-14T07:40:00Z", drink: "Water", volumeMl: 300 },
  { at: "2026-11-14T10:15:00Z", drink: "Water", volumeMl: 400 },
  { at: "2026-11-14T13:32:00Z", drink: "Electrolyte drink", volumeMl: 400 },
];

/* ---------- Environment, from frontend/lib/mock/environment.ts ---------- */

export const MODULE_SENSORS: Record<string, Source> = {
  laboratory: { id: "ENV-LAB-1", label: "Laboratory sensor (simulated)" },
  habitat: { id: "ENV-HAB-1", label: "Habitat sensor (simulated)" },
  node_2: { id: "ENV-N2-1", label: "Node 2 sensor (simulated)" },
  airlock: { id: "ENV-SAS-1", label: "Airlock sensor (simulated)" },
};

/** Hourly CO₂ in the habitat over 24 h (mock `co2Series24h`, mean 2.8). */
const CO2_HABITAT = [2.7, 2.7, 2.8, 2.9, 3.0, 3.1, 3.0, 2.9, 2.8, 2.7, 2.6, 2.5, 2.5, 2.6, 2.6, 2.7, 2.8, 2.9, 3.0, 2.9, 2.8, 2.8, 2.9, 2.9, 2.9];

type EnvChannel = {
  module: string;
  metric: string;
  unit: string;
  digits: number;
  latest: number;
  avg: number;
  amplitude: number;
  hourly?: number[];
};

export const ENV_CHANNELS: EnvChannel[] = [
  { module: "laboratory", metric: "co2", unit: "mmHg", digits: 1, latest: 2.9, avg: 2.8, amplitude: 0.2 },
  { module: "laboratory", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 22.4, avg: 22.3, amplitude: 0.3 },
  { module: "laboratory", metric: "humidity", unit: "%", digits: 0, latest: 44, avg: 45, amplitude: 2 },
  { module: "habitat", metric: "co2", unit: "mmHg", digits: 1, latest: 2.9, avg: 2.8, amplitude: 0.3, hourly: CO2_HABITAT },
  { module: "habitat", metric: "o2_partial_pressure", unit: "kPa", digits: 1, latest: 21.3, avg: 21.2, amplitude: 0.15 },
  { module: "habitat", metric: "cabin_pressure", unit: "kPa", digits: 1, latest: 101.2, avg: 101.2, amplitude: 0.1 },
  { module: "habitat", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 22.1, avg: 22.0, amplitude: 0.2 },
  { module: "habitat", metric: "humidity", unit: "%", digits: 0, latest: 45, avg: 46, amplitude: 2 },
  { module: "habitat", metric: "ambient_radiation_rate", unit: "µGy/h", digits: 1, latest: 14.6, avg: 14.6, amplitude: 0.3 },
  { module: "node_2", metric: "co2", unit: "mmHg", digits: 1, latest: 3.0, avg: 2.9, amplitude: 0.2 },
  { module: "node_2", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 21.8, avg: 21.7, amplitude: 0.2 },
  { module: "node_2", metric: "humidity", unit: "%", digits: 0, latest: 47, avg: 47, amplitude: 2 },
  { module: "airlock", metric: "co2", unit: "mmHg", digits: 1, latest: 3.1, avg: 3.0, amplitude: 0.2 },
  { module: "airlock", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 19.6, avg: 19.8, amplitude: 0.4 },
  { module: "airlock", metric: "humidity", unit: "%", digits: 0, latest: 49, avg: 48, amplitude: 2 },
];

const ENV_STEP_MS = 15 * MINUTE_MS;
/** Five calendar months, clamped for dates such as July 31 -> February 28. */
export const historyStart = (anchor: Date) => {
  const start = new Date(anchor);
  const day = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 5);
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(day, lastDay));
  return start;
};
/** Airlock: last packet at mock 11:20, co2/humidity reported missing from 11:35. */
const AIRLOCK_LAST_VALID = "2026-11-14T11:20:00Z";
const AIRLOCK_MISSING = "2026-11-14T11:35:00Z";

const roundTo = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Smooth 24 h curve that averages `avg` and ends exactly on `latest`. */
const channelValue = (channel: EnvChannel, hoursBeforeLast: number, k: number) => {
  if (channel.hourly) {
    const h = Math.max(0, Math.min(24, 24 - hoursBeforeLast));
    const low = Math.floor(h);
    const high = Math.min(24, low + 1);
    const t = h - low;
    return roundTo(channel.hourly[low] * (1 - t) + channel.hourly[high] * t, channel.digits);
  }
  if (k === 0) return channel.latest;
  const ratio = Math.max(-1, Math.min(1, (channel.latest - channel.avg) / channel.amplitude));
  const phase = 24 - (24 * Math.asin(ratio)) / (2 * Math.PI);
  const t = 24 - hoursBeforeLast;
  const noise = ((((k * 37) % 7) - 3) / 3) * channel.amplitude * 0.15;
  return roundTo(
    channel.avg + channel.amplitude * Math.sin((2 * Math.PI * (t - phase)) / 24) + noise,
    channel.digits,
  );
};

/* ---------- Builder ---------- */

export type ScenarioOptions = {
  now: Date;
  /** Astronaut code → user id. Missing codes are skipped. */
  userIds: Record<string, string>;
};

export type Scenario = {
  anchor: Date;
  startedAt: Date;
  rows: ScenarioRow[];
};

export function buildScenario(options: ScenarioOptions): Scenario {
  const clock = scenarioClock(options.now);
  const anchor = clock.now;
  const historyFrom = historyStart(anchor);
  const at = clock.at;
  const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);
  const rows: ScenarioRow[] = [];

  const push = (row: {
    userId?: string | null;
    name: string;
    source?: string;
    metric?: string;
    value?: number | null;
    unit?: string;
    at: Date;
    receivedAt?: Date;
    properties?: Record<string, unknown>;
  }) => {
    const occurredAt = row.at;
    const createdAt = row.receivedAt ?? occurredAt;
    rows.push({
      id: Bun.randomUUIDv7(),
      anonymousId: SEED_ANONYMOUS_ID,
      userId: row.userId ?? null,
      name: row.name,
      missionId: MISSION_ID,
      source: row.source,
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      occurredAt,
      createdAt: createdAt > anchor ? anchor : createdAt,
      properties: row.properties
        ? Object.fromEntries(Object.entries(row.properties).filter(([, value]) => value !== undefined))
        : undefined,
    });
  };

  const fromDevice = (row: {
    userId: string | null;
    source: Source;
    metric: string;
    value: number | null;
    unit: string;
    at: Date;
    quality?: "valid" | "suspect" | "missing";
    qualityReason?: string;
    extra?: Record<string, unknown>;
    delayMs?: number;
  }) =>
    push({
      userId: row.userId,
      name: "measurement",
      source: row.source.id,
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      at: row.at,
      receivedAt: plus(row.at, row.delayMs ?? 1000),
      properties: {
        origin: "simulated_device",
        deviceId: row.source.id,
        sourceLabel: row.source.label,
        quality: row.quality ?? "valid",
        qualityReason: row.qualityReason,
        ...row.extra,
      },
    });

  const manual = (row: {
    userId: string;
    metric: string;
    value: number | null;
    unit: string;
    at: Date;
    label?: string;
    quality?: "valid" | "missing";
    qualityReason?: string;
    extra?: Record<string, unknown>;
    delayMs?: number;
  }) =>
    push({
      userId: row.userId,
      name: "measurement",
      source: "manual",
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      at: row.at,
      receivedAt: plus(row.at, row.delayMs ?? 10_000),
      properties: {
        origin: "manual",
        sourceLabel: row.label ?? "Manual entry",
        quality: row.quality ?? "valid",
        qualityReason: row.qualityReason,
        ...row.extra,
      },
    });

  /** 3 h aggregates on the epoch-aligned grid; the last slot is the current bucket. */
  const BUCKET_MS = 3 * HOUR_MS;
  const currentBucket = Math.floor(anchor.getTime() / BUCKET_MS) * BUCKET_MS;
  const aggregates = (row: {
    userId: string;
    source: Source;
    metric: string;
    unit: string;
    values: number[];
    samplesPerBucket: number;
    spread: (value: number, slot: number) => { min: number; max: number };
    annotations?: Map<number, string>;
  }) => {
    const total = row.values.length;
    row.values.forEach((value, slot) => {
      const start = currentBucket - (total - 1 - slot) * BUCKET_MS;
      const elapsed = Math.min(BUCKET_MS, anchor.getTime() - start);
      const count = Math.max(1, Math.floor((row.samplesPerBucket * elapsed) / BUCKET_MS));
      const { min, max } = row.spread(value, slot);
      push({
        userId: row.userId,
        name: "measurement.aggregate",
        source: row.source.id,
        metric: row.metric,
        value,
        unit: row.unit,
        at: new Date(start),
        receivedAt: new Date(Math.min(anchor.getTime(), start + BUCKET_MS)),
        properties: {
          origin: "simulated_device",
          deviceId: row.source.id,
          sourceLabel: row.source.label,
          quality: "valid",
          bucket: "3h",
          count,
          min,
          max,
          annotation: row.annotations?.get(slot),
        },
      });
    });
  };

  const reference = (
    userId: string,
    metric: string,
    unit: string,
    low: number,
    high: number,
    method: string,
    mean?: number,
  ) =>
    push({
      userId,
      name: "reference.personal",
      source: "reference-engine",
      metric,
      value: mean ?? (low + high) / 2,
      unit,
      at: at("2026-11-14T06:00:00Z"),
      properties: { origin: "derived", low, high, window: "30d", method, mean },
    });

  const deviceStatus = (row: {
    userId: string | null;
    id: string;
    kind: string;
    label: string;
    status: "connected" | "weak_signal" | "offline";
    at: Date;
    module?: string;
    astronautCode?: string;
  }) =>
    push({
      userId: row.userId,
      name: "device.status",
      source: row.id,
      at: row.at,
      properties: {
        origin: "simulated_device",
        deviceId: row.id,
        kind: row.kind,
        label: row.label,
        simulated: true,
        status: row.status,
        module: row.module,
        assignedAstronautId: row.astronautCode,
      },
    });

  const crewStatus = (userId: string, code: string) => {
    const status = CREW_STATUS[code];
    push({
      userId,
      name: "crew.status",
      source: "crew-assessment",
      at: at(status.at),
      properties: {
        origin: "derived",
        status: status.status,
        statusLabel: status.statusLabel,
        headline: status.headline,
        pendingRequests: status.pendingRequests,
        pendingLabel: status.pendingLabel,
      },
    });
  };

  const sync = (userId: string, iso: string) =>
    push({
      userId,
      name: "sync.completed",
      source: "astra-app",
      at: at(iso),
      properties: { origin: "manual" },
    });

  const startedAt = at(MOCK_MISSION_START);
  push({
    name: "mission.started",
    source: "mission-control",
    at: startedAt,
    properties: { origin: "manual", name: MISSION_NAME },
  });

  /* ----- Elena Vasquez (AX-01) ----- */
  const elena = options.userIds["AX-01"];
  if (elena) {
    const hr = heartRateSlots();
    const annotations = new Map([
      [37, `Peak of 84 bpm on ${monthDay(new Date(currentBucket - (55 - 37) * BUCKET_MS))} during the exercise session`],
    ]);
    aggregates({
      userId: elena,
      source: watch(1),
      metric: "heart_rate",
      unit: "bpm",
      values: hr.values,
      samplesPerBucket: 36,
      spread: (value, slot) => ({
        min: value - 7 - (slot % 3),
        max: hr.peaks.has(slot) ? 118 + (slot % 5) * 5 : value + 6 + (slot % 4),
      }),
      annotations,
    });
    aggregates({
      userId: elena,
      source: oximeter(1),
      metric: "spo2",
      unit: "%",
      values: spo2Slots(),
      samplesPerBucket: 18,
      spread: (value) => ({ min: value - 1, max: Math.min(100, value + 1) }),
    });
    aggregates({
      userId: elena,
      source: vest(1),
      metric: "respiratory_rate",
      unit: "/min",
      values: respiratorySlots(),
      samplesPerBucket: 36,
      spread: (value) => ({ min: value - 2, max: value + 2 }),
    });

    // Latest vitals and the "Latest readings" list (mock recentVitals).
    fromDevice({ userId: elena, source: watch(1), metric: "heart_rate", value: 74, unit: "bpm", at: at("2026-11-14T14:05:30Z") });
    fromDevice({ userId: elena, source: vest(1), metric: "respiratory_rate", value: 14, unit: "/min", at: at("2026-11-14T14:05:00Z") });
    fromDevice({ userId: elena, source: oximeter(1), metric: "spo2", value: 97, unit: "%", at: at("2026-11-14T14:04:00Z"), delayMs: 2000 });
    fromDevice({ userId: elena, source: watch(1), metric: "heart_rate", value: 112, unit: "bpm", at: at("2026-11-14T13:52:00Z"), quality: "suspect", qualityReason: "motion artifact" });
    manual({ userId: elena, metric: "blood_pressure", value: null, unit: "mmHg", at: at("2026-11-13T21:00:00Z"), quality: "missing", qualityReason: "unanswered request", delayMs: 0 });
    for (const reading of BLOOD_PRESSURE) {
      manual({
        userId: elena,
        metric: "blood_pressure",
        value: reading.systolic,
        unit: "mmHg",
        at: at(reading.at),
        extra: { components: { systolic: reading.systolic, diastolic: reading.diastolic } },
      });
    }
    fromDevice({ userId: elena, source: oximeter(1), metric: "spo2", value: 98, unit: "%", at: at("2026-11-13T14:00:00Z") });

    reference(elena, "heart_rate", "bpm", 62, 78, "P10–P90 over 30 days");
    reference(elena, "spo2", "%", 97, 99, "P10–P90 over 30 days");
    reference(elena, "respiratory_rate", "/min", 12, 16, "P10–P90 over 30 days");
    reference(elena, "sleep_duration", "min", 380, 440, "30-day average: 6 h 50 min", 410);

    // 14 nights of sleep with bed/wake times and the perceived quality on waking.
    SLEEP_NIGHTS_MIN.forEach((durationMin, i) => {
      const wakeAt = plus(at(`2026-11-${String(i + 1).padStart(2, "0")}T05:00:00Z`), WAKE_JITTER_MIN[i] * MINUTE_MS);
      const bedAt = plus(wakeAt, -durationMin * MINUTE_MS);
      fromDevice({
        userId: elena,
        source: watch(1),
        metric: "sleep_duration",
        value: durationMin,
        unit: "min",
        at: wakeAt,
        delayMs: 2 * MINUTE_MS,
        extra: { bedAt: bedAt.toISOString(), wakeAt: wakeAt.toISOString() },
      });
      manual({
        userId: elena,
        metric: "sleep_quality",
        value: SLEEP_QUALITY[i],
        unit: "/5",
        at: plus(wakeAt, 20 * MINUTE_MS),
        label: "Questionnaire on waking",
      });
      if (i === 13) {
        const answeredAt = plus(wakeAt, 20 * MINUTE_MS);
        push({
          userId: elena, name: "questionnaire.daily_wellbeing", source: "manual", at: answeredAt,
          properties: { origin: "manual", clientId: Bun.randomUUIDv7(), requestId: null, dueAt: wakeAt.toISOString(), status: "completed", answers: { fatigue: 4, mood: 2, stress: 3, sleep_quality: SLEEP_QUALITY[i] } },
        });
      }
    });

    // Experimental sleep forecast (mock sleepForecast), kept apart from observations.
    const generatedAt = at("2026-11-14T06:00:00Z");
    [
      { at: "2026-11-15T05:00:00Z", value: 282, lower: 261, upper: 303 },
      { at: "2026-11-16T05:00:00Z", value: 276, lower: 246, upper: 306 },
      { at: "2026-11-17T05:00:00Z", value: 270, lower: 235, upper: 305 },
    ].forEach((point, index) =>
      push({
        userId: elena,
        name: "forecast",
        source: "forecast-engine",
        metric: "sleep_duration",
        value: point.value,
        unit: "min",
        at: at(point.at),
        receivedAt: generatedAt,
        properties: {
          origin: "predicted",
          experimental: true,
          method: "linear_regression",
          trainingWindow: "14 nights",
          generatedAt: generatedAt.toISOString(),
          step: index + 1,
          lower: point.lower,
          upper: point.upper,
        },
      }),
    );

    for (const response of QUESTIONNAIRES) {
      push({
        userId: elena,
        name: "questionnaire.daily_wellbeing",
        source: "manual",
        at: at(response.answered),
        receivedAt: plus(at(response.answered), MINUTE_MS),
        properties: {
          origin: "manual",
          clientId: Bun.randomUUIDv7(),
          requestId: null,
          dueAt: at(response.due).toISOString(),
          answers: response.answers,
          status: "completed",
        },
      });
    }

    for (const entry of [...hydrationHistory(0), ...HYDRATION_ELENA]) {
      manual({ userId: elena, metric: "hydration", value: entry.volumeMl, unit: "mL", at: at(entry.at), extra: { drink: entry.drink } });
    }

    for (const recovery of RECOVERY) {
      fromDevice({
        userId: elena,
        source: watch(1),
        metric: "recovery_hr_1min",
        value: recovery.to - recovery.from,
        unit: "bpm",
        at: at(recovery.at),
        extra: { components: { from: recovery.from, to: recovery.to } },
      });
    }
    manual({ userId: elena, metric: "perceived_exertion", value: 6, unit: "/10", at: at("2026-11-14T09:58:00Z"), label: "Post-session entry" });

    for (const mass of BODY_MASS) {
      push({
        userId: elena,
        name: "measurement",
        source: "mass-01",
        metric: "body_mass",
        value: mass.kg,
        unit: "kg",
        at: at(mass.at),
        receivedAt: plus(at(mass.at), MINUTE_MS),
        properties: { origin: "simulated_device", sourceLabel: "Inertial scale (simulated)", quality: "valid" },
      });
    }

    // Personal dosimeter: daily cumulative dose since mission day 1 and a 24 h dose rate.
    for (let day = 0; day < 41; day += 1) {
      fromDevice({
        userId: elena,
        source: dosimeter(1),
        metric: "radiation_dose_cumulative",
        value: Math.round((((day + 1) * 18.4) / 42) * 100) / 100,
        unit: "mGy",
        at: plus(at("2026-10-03T01:00:00Z"), day * DAY_MS),
      });
    }
    fromDevice({ userId: elena, source: dosimeter(1), metric: "radiation_dose_cumulative", value: 18.4, unit: "mGy", at: at("2026-11-14T13:58:00Z") });
    const ratePattern = [9.0, 9.2, 9.1, 8.9, 9.3, 9.1];
    const rateTimes: Date[] = [];
    for (let t = Date.parse("2026-11-13T14:30:00Z"); t <= Date.parse("2026-11-14T12:00:00Z"); t += 30 * MINUTE_MS) {
      rateTimes.push(at(new Date(t).toISOString()));
    }
    // Weak signal: packets become sparse after midday.
    rateTimes.push(at("2026-11-14T12:41:00Z"), at("2026-11-14T13:20:00Z"), at("2026-11-14T13:58:00Z"));
    rateTimes.forEach((time, index) => {
      fromDevice({
        userId: elena,
        source: dosimeter(1),
        metric: "radiation_dose_rate",
        value: index === rateTimes.length - 1 ? 9.1 : ratePattern[index % ratePattern.length],
        unit: "µGy/h",
        at: time,
      });
    });

    deviceStatus({ userId: elena, id: "watch-01", kind: "watch", label: "Watch", status: "connected", at: at("2026-11-14T14:05:30Z"), astronautCode: "AX-01" });
    deviceStatus({ userId: elena, id: "vest-01", kind: "vest", label: "Smart vest", status: "connected", at: at("2026-11-14T14:05:00Z"), astronautCode: "AX-01" });
    deviceStatus({ userId: elena, id: "oxi-01", kind: "oximeter", label: "Oximeter", status: "connected", at: at("2026-11-14T14:04:00Z"), astronautCode: "AX-01" });
    deviceStatus({ userId: elena, id: "DP-01", kind: "dosimeter", label: "Personal dosimeter", status: "weak_signal", at: at("2026-11-14T13:58:00Z"), astronautCode: "AX-01" });

    crewStatus(elena, "AX-01");
    sync(elena, "2026-11-14T14:02:00Z");
  }

  /* ----- Other crew members: complete personal screen histories ----- */
  for (const profile of OTHER_CREW) {
    const userId = options.userIds[profile.code];
    if (!userId) continue;
    const n = Number(profile.code.slice(-1));
    const syncAt = at(profile.syncAt);
    const vitalsAt = profile.vitalsAt ? at(profile.vitalsAt) : plus(syncAt, -MINUTE_MS);
    const heartRateAt = profile.vitalsAt ? vitalsAt : plus(vitalsAt, 30_000);
    const spo2At = profile.vitalsAt ? vitalsAt : plus(syncAt, -2 * MINUTE_MS);

    const hrOffsets = [-4, -6, -2, 1, 3, 0, 2, 0];
    aggregates({
      userId,
      source: watch(n),
      metric: "heart_rate",
      unit: "bpm",
      values: Array.from({ length: 56 }, (_, i) => profile.heartRate + hrOffsets[i % hrOffsets.length]),
      samplesPerBucket: 36,
      spread: (value) => ({ min: value - 7, max: value + 9 }),
    });
    aggregates({
      userId,
      source: oximeter(n),
      metric: "spo2",
      unit: "%",
      values: Array.from({ length: 56 }, (_, i) =>
        profile.spo2Trend && i >= 48
          ? profile.spo2Trend[i - 48]
          : Math.min(100, (profile.spo2Trend ? 98 : profile.spo2) + [0, 1, 0, 0, -1, 0, 1, 0][i % 8])),
      samplesPerBucket: 18,
      spread: (value) => ({ min: value - 1, max: Math.min(100, value + 1) }),
    });
    aggregates({
      userId,
      source: vest(n),
      metric: "respiratory_rate",
      unit: "/min",
      values: Array.from({ length: 56 }, (_, i) => profile.respiratoryRate + [0, 1, 0, -1, 0, 1, 0, 0][i % 8]),
      samplesPerBucket: 36,
      spread: (value) => ({ min: value - 2, max: value + 2 }),
    });

    fromDevice({ userId, source: watch(n), metric: "heart_rate", value: profile.heartRate, unit: "bpm", at: heartRateAt });
    fromDevice({ userId, source: oximeter(n), metric: "spo2", value: profile.spo2, unit: "%", at: spo2At, delayMs: 2000 });
    fromDevice({ userId, source: vest(n), metric: "respiratory_rate", value: profile.respiratoryRate, unit: "/min", at: vitalsAt });

    const wakeAt = plus(at("2026-11-14T05:00:00Z"), profile.wakeShiftMin * MINUTE_MS);
    Array.from({ length: 14 }, (_, i) => i).forEach((i) => {
      const wake = plus(wakeAt, (i - 13) * DAY_MS);
      const durationMin = profile.sleepMin + (i === 13 ? 0 : [-12, 8, -5, 15, 0, 6, -8][i % 7]);
      fromDevice({
        userId, source: watch(n), metric: "sleep_duration", value: durationMin, unit: "min",
        at: wake, delayMs: 2 * MINUTE_MS,
        extra: { bedAt: plus(wake, -durationMin * MINUTE_MS).toISOString(), wakeAt: wake.toISOString() },
      });
      manual({ userId, metric: "sleep_quality", value: 3 + ((i + n) % 2), unit: "/5", at: plus(wake, 20 * MINUTE_MS), label: "Questionnaire on waking" });
      if (i === 13) {
        push({
          userId, name: "questionnaire.daily_wellbeing", source: "manual", at: plus(wake, 20 * MINUTE_MS),
          properties: { origin: "manual", clientId: Bun.randomUUIDv7(), requestId: null, dueAt: wake.toISOString(), status: "completed", answers: { fatigue: 2 + ((i + n) % 3), mood: 3 + (i % 2), stress: 2 + (n % 2), sleep_quality: 3 + ((i + n) % 2) } },
        });
      }
      if ([8, 9, 11, 12].includes(i)) {
        const answeredAt = plus(at("2026-11-14T12:00:00Z"), (i - 13) * DAY_MS);
        push({
          userId, name: "questionnaire.daily_wellbeing", source: "manual", at: answeredAt,
          properties: {
            origin: "manual", clientId: Bun.randomUUIDv7(), requestId: null,
            dueAt: answeredAt.toISOString(), status: "completed",
            answers: { fatigue: 2 + ((i + n) % 3), mood: 3 + (i % 2), stress: 2 + (n % 2), sleep_quality: 3 + ((i + n) % 2) },
          },
        });
      }
    });

    const generatedAt = plus(wakeAt, HOUR_MS);
    for (let step = 1; step <= 3; step += 1) {
      push({
        userId, name: "forecast", source: "forecast-engine", metric: "sleep_duration",
        value: profile.sleepMin, unit: "min", at: plus(wakeAt, step * DAY_MS), receivedAt: generatedAt,
        properties: { origin: "predicted", experimental: true, method: "linear_regression", trainingWindow: "14 nights", generatedAt: generatedAt.toISOString(), step, lower: profile.sleepMin - 20 * step, upper: profile.sleepMin + 20 * step },
      });
    }

    for (const reading of BLOOD_PRESSURE) {
      const systolic = reading.systolic + n;
      manual({ userId, metric: "blood_pressure", value: systolic, unit: "mmHg", at: at(reading.at), extra: { components: { systolic, diastolic: reading.diastolic + n } } });
    }
    for (const reading of BODY_MASS) {
      fromDevice({ userId, source: { id: `mass-${n}`, label: "Inertial scale (simulated)" }, metric: "body_mass", value: Math.round((reading.kg + n * 2) * 10) / 10, unit: "kg", at: at(reading.at) });
    }
    // Past days only: today's drinks of the other crew members are left as they were.
    for (const entry of hydrationHistory(n)) {
      manual({ userId, metric: "hydration", value: entry.volumeMl, unit: "mL", at: at(entry.at), extra: { drink: entry.drink } });
    }
    for (const recovery of RECOVERY) {
      fromDevice({ userId, source: watch(n), metric: "recovery_hr_1min", value: recovery.to - recovery.from, unit: "bpm", at: at(recovery.at), extra: { components: { from: recovery.from, to: recovery.to } } });
    }
    manual({ userId, metric: "perceived_exertion", value: 5 + (n % 3), unit: "/10", at: at("2026-11-14T10:12:00Z") });

    for (let day = 0; day < 42; day += 1) {
      fromDevice({ userId, source: dosimeter(n), metric: "radiation_dose_cumulative", value: Math.round(((day + 1) * (17 + n / 2) / 42) * 100) / 100, unit: "mGy", at: day === 41 ? plus(syncAt, -3 * MINUTE_MS) : plus(at("2026-10-03T01:00:00Z"), day * DAY_MS) });
    }
    for (let slot = 0; slot < 48; slot += 1) {
      fromDevice({ userId, source: dosimeter(n), metric: "radiation_dose_rate", value: 9 + n / 10 + (slot % 3) / 10, unit: "µGy/h", at: plus(syncAt, -3 * MINUTE_MS - slot * 30 * MINUTE_MS) });
    }

    reference(userId, "heart_rate", "bpm", profile.heartRateRef[0], profile.heartRateRef[1], "P10–P90 over 30 days");
    reference(userId, "spo2", "%", 97, 99, "P10–P90 over 30 days");
    reference(userId, "respiratory_rate", "/min", profile.respiratoryRef[0], profile.respiratoryRef[1], "P10–P90 over 30 days");
    reference(userId, "sleep_duration", "min", profile.sleepRef[0], profile.sleepRef[1], "30-day average", profile.sleepRef[2]);

    if (profile.code === "AX-05") {
      for (const entry of HYDRATION_AX05) {
        manual({ userId, metric: "hydration", value: entry.volumeMl, unit: "mL", at: at(entry.at), extra: { drink: entry.drink } });
      }
    } else {
      for (const entry of HYDRATION_ELENA) {
        manual({ userId, metric: "hydration", value: entry.volumeMl + 50, unit: "mL", at: at(entry.at), extra: { drink: entry.drink } });
      }
    }

    deviceStatus({ userId, id: watch(n).id, kind: "watch", label: "Watch", status: "connected", at: heartRateAt, astronautCode: profile.code });
    deviceStatus({ userId, id: vest(n).id, kind: "vest", label: "Smart vest", status: "connected", at: vitalsAt, astronautCode: profile.code });
    deviceStatus({ userId, id: oximeter(n).id, kind: "oximeter", label: "Oximeter", status: "connected", at: spo2At, astronautCode: profile.code });
    deviceStatus({ userId, id: dosimeter(n).id, kind: "dosimeter", label: "Personal dosimeter", status: "connected", at: plus(syncAt, -3 * MINUTE_MS), astronautCode: profile.code });

    crewStatus(userId, profile.code);
    sync(userId, profile.syncAt);
  }

  // Backfill sleep before the existing 14-night scenario. Historical demo
  // records can precede mission.started; recent observations stay unchanged.
  for (const member of CREW) {
    const userId = options.userIds[member.code];
    if (!userId) continue;
    const n = Number(member.code.slice(-1));
    const profile = OTHER_CREW.find((item) => item.code === member.code);
    const baseline = profile?.sleepMin ?? 410;
    const latestWake = plus(at("2026-11-14T05:00:00Z"), (profile?.wakeShiftMin ?? 0) * MINUTE_MS);
    for (let ago = 14; latestWake.getTime() - ago * DAY_MS >= historyFrom.getTime(); ago += 1) {
      const wake = plus(latestWake, -ago * DAY_MS);
      const durationMin = Math.round(baseline + 18 * Math.sin(ago * 2 * Math.PI / 7 + n)
        + 12 * Math.sin(ago * 2 * Math.PI / 31 + n) + ((ago * 37 + n * 11) % 19) - 9);
      fromDevice({
        userId, source: watch(n), metric: "sleep_duration", value: durationMin, unit: "min",
        at: wake, delayMs: 2 * MINUTE_MS,
        extra: { bedAt: plus(wake, -durationMin * MINUTE_MS).toISOString(), wakeAt: wake.toISOString(), historicalDemo: true },
      });
      manual({
        userId, metric: "sleep_quality", value: durationMin < baseline - 15 ? 2 : 3 + ((ago + n) % 2),
        unit: "/5", at: plus(wake, 20 * MINUTE_MS), label: "Questionnaire on waking",
        extra: { historicalDemo: true },
      });
    }
  }

  /* ----- Shared environment: five months per module, every 15 min ----- */
  const lastSample = at("2026-11-14T14:05:00Z");
  const airlockLast = at(AIRLOCK_LAST_VALID);
  for (const channel of ENV_CHANNELS) {
    const sensor = MODULE_SENSORS[channel.module];
    const end = channel.module === "airlock" ? airlockLast : lastSample;
    const first = historyFrom.getTime();
    for (let k = 0; end.getTime() - k * ENV_STEP_MS >= first; k += 1) {
      fromDevice({
        userId: null,
        source: sensor,
        metric: channel.metric,
        value: k <= 96
          ? channelValue(channel, (k * ENV_STEP_MS) / HOUR_MS, k)
          : roundTo(channelValue(channel, ((k % 96) * ENV_STEP_MS) / HOUR_MS, k)
            + channel.amplitude * 0.3 * Math.sin(k / (96 * 13)), channel.digits),
        unit: channel.unit,
        at: plus(end, -k * ENV_STEP_MS),
        extra: { module: channel.module },
      });
    }
  }
  // The airlock sensor stops reporting CO₂ and humidity: explicit missing readings.
  for (const metric of [
    { metric: "co2", unit: "mmHg" },
    { metric: "humidity", unit: "%" },
  ]) {
    fromDevice({
      userId: null,
      source: MODULE_SENSORS.airlock,
      metric: metric.metric,
      value: null,
      unit: metric.unit,
      at: at(AIRLOCK_MISSING),
      quality: "missing",
      qualityReason: "sensor silent",
      extra: { module: "airlock" },
    });
  }

  for (const [module, sensor] of Object.entries(MODULE_SENSORS)) {
    const airlock = module === "airlock";
    deviceStatus({
      userId: null,
      id: sensor.id,
      kind: "env_sensor",
      label: sensor.label.replace(" (simulated)", ""),
      status: airlock ? "offline" : "connected",
      at: airlock ? at(AIRLOCK_MISSING) : lastSample,
      module,
    });
  }

  return { anchor, startedAt, rows };
}
