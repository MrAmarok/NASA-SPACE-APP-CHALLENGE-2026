/**
 * ARTEMIS-5 demo scenario: 120 mission days of `telemetry_event` rows for the 5 crew
 * members and the 4 habitat modules, generated from each astronaut's story (story.ts)
 * with a deterministic noise (random.ts). The seed time is mission day 120.
 *
 * Density (per astronaut): heart rate as hourly aggregates (min / max / count) plus raw
 * readings every minute over the last 26 h; SpO₂ and breathing rate as 3-hour aggregates
 * plus raw readings every 5 / 2 min over the last 26 h; manual blood pressure, a daily
 * body temperature, nightly sleep and sleep quality, daily questionnaires, drinks,
 * weigh-ins, recovery and exertion after sessions, a daily dose rate and cumulative dose.
 * Environment: hourly aggregates per module and metric, raw readings every 5 min over the
 * last 26 h. The latest readings equal the live simulation baselines.
 *
 * Pure module (no database access) so it can be unit-tested.
 */
import type { telemetryEvent } from "../schemas";
import { DAY_MS, HOUR_MS, MINUTE_MS, personalRange } from "../services/metric-math";
import { sleepForecast } from "../services/sleep-forecast";
import {
  CREW,
  CREW_STATUS,
  deviceSuffix,
  FINAL_DOSE_MGY,
  MISSION_ID,
  MISSION_NAME,
  PERSONAS,
  requestId,
  STORY,
} from "./crew";
import { stream, Stream, uuidFor } from "./random";
import { buildStory, illnessOn, PersonStory, seedClock, SeedClock, stressOn } from "./story";

export { CREW, MISSION_ID, MISSION_NAME } from "./crew";
export type { CrewSeed } from "./crew";

export type ScenarioRow = typeof telemetryEvent.$inferInsert;

/** Marks every row owned by this seed so a re-run replaces them. */
export const SEED_ANONYMOUS_ID = "seed:artemis-5";

/** Raw readings cover the last 26 h; older history is pre-aggregated. */
export const RAW_WINDOW_MS = 26 * HOUR_MS;
const H3 = 3 * HOUR_MS;

export type Source = { id: string; label: string };
const watch = (code: string): Source => ({ id: `watch-${deviceSuffix(code)}`, label: "Watch (simulated)" });
const vest = (code: string): Source => ({ id: `vest-${deviceSuffix(code)}`, label: "Vest (simulated)" });
const oximeter = (code: string): Source => ({ id: `oxi-${deviceSuffix(code)}`, label: "Oximeter (simulated)" });
const dosimeter = (code: string): Source => ({ id: `DP-${deviceSuffix(code)}`, label: "Dosimeter (simulated)" });
const scale = (code: string): Source => ({ id: `mass-${deviceSuffix(code)}`, label: "Inertial scale (simulated)" });

const round = (value: number, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const hourOfDay = (t: number) => (((t % DAY_MS) + DAY_MS) % DAY_MS) / HOUR_MS;
const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(Math.round(minutes % 60)).padStart(2, "0")} min`;

/* ------------------------------------------------------------------ environment */

export const MODULE_SENSORS: Record<string, Source> = {
  laboratory: { id: "ENV-LAB-1", label: "Laboratory sensor (simulated)" },
  habitat: { id: "ENV-HAB-1", label: "Habitat sensor (simulated)" },
  node_2: { id: "ENV-N2-1", label: "Node 2 sensor (simulated)" },
  airlock: { id: "ENV-SAS-1", label: "Airlock sensor (simulated)" },
};

export type EnvChannel = {
  module: string;
  metric: string;
  unit: string;
  digits: number;
  /** Latest value: the live simulation baseline (simulation/src/catalogue.ts). */
  latest: number;
  mean: number;
  /** Amplitude of the daily cycle (crew activity), of the slow drift and of the noise. */
  daily: number;
  drift: number;
  noise: number;
};

export const ENV_CHANNELS: EnvChannel[] = [
  { module: "laboratory", metric: "co2", unit: "mmHg", digits: 1, latest: 2.9, mean: 2.8, daily: 0.18, drift: 0.12, noise: 0.05 },
  { module: "laboratory", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 22.4, mean: 22.3, daily: 0.3, drift: 0.2, noise: 0.06 },
  { module: "laboratory", metric: "humidity", unit: "%", digits: 0, latest: 44, mean: 45, daily: 1.5, drift: 1.6, noise: 0.5 },
  { module: "habitat", metric: "co2", unit: "mmHg", digits: 1, latest: 2.9, mean: 2.8, daily: 0.25, drift: 0.12, noise: 0.05 },
  { module: "habitat", metric: "o2_partial_pressure", unit: "kPa", digits: 1, latest: 21.3, mean: 21.25, daily: 0.06, drift: 0.1, noise: 0.03 },
  { module: "habitat", metric: "cabin_pressure", unit: "kPa", digits: 1, latest: 101.2, mean: 101.2, daily: 0.04, drift: 0.07, noise: 0.02 },
  { module: "habitat", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 22.1, mean: 22.0, daily: 0.22, drift: 0.15, noise: 0.05 },
  { module: "habitat", metric: "humidity", unit: "%", digits: 0, latest: 45, mean: 46, daily: 1.6, drift: 1.5, noise: 0.5 },
  { module: "habitat", metric: "ambient_radiation_rate", unit: "µGy/h", digits: 1, latest: 14.6, mean: 14.6, daily: 0, drift: 0.3, noise: 0.15 },
  { module: "node_2", metric: "co2", unit: "mmHg", digits: 1, latest: 3.0, mean: 2.9, daily: 0.18, drift: 0.12, noise: 0.05 },
  { module: "node_2", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 21.8, mean: 21.7, daily: 0.2, drift: 0.15, noise: 0.05 },
  { module: "node_2", metric: "humidity", unit: "%", digits: 0, latest: 47, mean: 47, daily: 1.4, drift: 1.5, noise: 0.5 },
  { module: "airlock", metric: "co2", unit: "mmHg", digits: 1, latest: 3.1, mean: 3.0, daily: 0.15, drift: 0.12, noise: 0.05 },
  { module: "airlock", metric: "cabin_temperature", unit: "°C", digits: 1, latest: 19.6, mean: 19.8, daily: 0.4, drift: 0.25, noise: 0.08 },
  { module: "airlock", metric: "humidity", unit: "%", digits: 0, latest: 49, mean: 48, daily: 1.5, drift: 1.6, noise: 0.5 },
];

/** Airlock sensor: last valid packet 2 h 46 before the seed time, then silent. */
export const AIRLOCK_SILENT_MS = 166 * MINUTE_MS;
const AIRLOCK_MISSING_MS = 151 * MINUTE_MS;

/** Solar particle event shape: 40-min rise, then a 14 h decay. */
const speShape = (t: number, onset: number) => {
  if (t < onset) return 0;
  const dt = (t - onset) / HOUR_MS;
  return Math.min(1, dt / 0.67) * Math.exp(-dt / 14);
};
const bell = (t: number, start: number, durationMs: number) => {
  if (t < start || t > start + durationMs) return 0;
  return Math.sin((Math.PI * (t - start)) / durationMs) ** 2;
};

const environmentValue = (clock: SeedClock, channel: EnvChannel, s: Stream) => {
  const spe = clock.at(STORY.spe.ago, STORY.spe.clock);
  const co2Start = clock.at(STORY.co2Episode.ago, STORY.co2Episode.clock);
  const humidityStart = clock.dayStart(STORY.humidityEpisode.ago);
  const evas = [...new Set(Object.values(PERSONAS).flatMap((persona) => persona.evas))].map((ago) => ({
    start: clock.at(ago, STORY.eva.clock) - HOUR_MS,
    end: clock.at(ago, STORY.eva.clock + STORY.eva.hours * 60) + HOUR_MS,
  }));
  const end = channel.module === "airlock" ? clock.anchor - AIRLOCK_SILENT_MS : clock.anchor - MINUTE_MS;
  return (t: number) => {
    const hour = hourOfDay(t);
    let value = channel.mean + channel.daily * Math.sin((2 * Math.PI * (hour - 10)) / 24);
    value += channel.drift * s.smooth(t, 9 * HOUR_MS) + channel.drift * 0.8 * s.smooth(t + 7e9, 6 * DAY_MS);
    if (channel.metric === "co2") {
      value += (channel.module === "habitat" ? 1.25 : 0.45) * bell(t, co2Start, STORY.co2Episode.hours * HOUR_MS);
    }
    if (channel.metric === "ambient_radiation_rate") value += 34 * speShape(t, spe);
    if (channel.metric === "humidity" && channel.module === "node_2") {
      value += 7 * bell(t, humidityStart, STORY.humidityEpisode.days * 2 * DAY_MS) ** 0.5 * (t < humidityStart + STORY.humidityEpisode.days * DAY_MS ? 1 : 0.5);
    }
    if (channel.module === "airlock") {
      for (const eva of evas) {
        if (channel.metric === "cabin_temperature") value -= 2.8 * bell(t, eva.start, eva.end - eva.start);
        if (channel.metric === "co2") value += 0.35 * bell(t, eva.end - HOUR_MS, 4 * HOUR_MS);
      }
    }
    // The last two hours converge on the live baseline.
    const left = end - t;
    if (left < 2 * HOUR_MS) value = channel.latest + (value - channel.latest) * Math.max(0, left / (2 * HOUR_MS));
    return value;
  };
};

/* ------------------------------------------------------------------ physiology */

type Interval = { start: number; end: number };

/** Sorted intervals with a binary search: the interval containing `t`, if any. */
const intervalIndex = <T extends Interval>(items: T[]) => {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  return (t: number): T | undefined => {
    let low = 0;
    let high = sorted.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (sorted[mid].start <= t) low = mid + 1;
      else high = mid - 1;
    }
    const candidate = sorted[high];
    return candidate && t < candidate.end ? candidate : undefined;
  };
};

/**
 * Continuous heart rate, SpO₂ and breathing rate of an astronaut (without sensor noise),
 * driven by the story: sleep, sessions, recovery, EVA, illness, workload. The last 40 min
 * converge on the live simulation baselines; Amara's SpO₂ drops to 91 % over 2.5 h.
 */
const physiology = (story: PersonStory, clock: SeedClock) => {
  const { code, persona } = story;
  const night = intervalIndex(story.nights.map((n) => ({ start: n.bedAt, end: n.wakeAt })));
  const sessions = story.days.flatMap((day) => day.sessions);
  const inSession = intervalIndex(
    sessions.map((session) => ({ start: session.startedAt, end: session.startedAt + session.minutes * MINUTE_MS, session })),
  );
  const recovery = intervalIndex(
    sessions.map((session) => {
      const end = session.startedAt + session.minutes * MINUTE_MS;
      return { start: end, end: end + 15 * MINUTE_MS, session };
    }),
  );
  const eva = intervalIndex(story.days.flatMap((day) => (day.eva ? [day.eva] : [])));
  const slow = stream(code, "hr-slow");
  const level = stream(code, "hr-level");
  const oxygen = stream(code, "spo2-slow");
  const breath = stream(code, "rr-slow");
  const lastReading = clock.anchor - (code === "AX-03" ? 8 * MINUTE_MS : 30_000);
  const dipStart = lastReading - 142 * MINUTE_MS;
  const dip = (t: number) => (code === "AX-03" && t > dipStart ? Math.min(1, (t - dipStart) / (lastReading - dipStart)) ** 1.3 : 0);
  const converge = (t: number, value: number, latest: number) => {
    const left = lastReading - t;
    return left < 40 * MINUTE_MS ? latest + (value - latest) * Math.max(0, left / (40 * MINUTE_MS)) : value;
  };

  const state = (t: number) => {
    const ago = clock.agoOf(t);
    return {
      asleep: night(t),
      session: inSession(t)?.session,
      recovery: recovery(t)?.session,
      eva: !!eva(t),
      ill: Math.max(illnessOn(code, ago), illnessOn(code, clock.agoOf(t - 6 * HOUR_MS)) * 0.6),
      stress: stressOn(code, ago),
    };
  };

  const heartRate = (t: number) => {
    const s = state(t);
    let value: number;
    if (s.asleep) {
      const f = (t - s.asleep.start) / (s.asleep.end - s.asleep.start);
      value = persona.heartRate - 8 - 3 * Math.sin(Math.PI * f);
    } else if (s.session) {
      const elapsed = (t - s.session.startedAt) / MINUTE_MS;
      const p = elapsed / s.session.minutes;
      value = s.session.avgHr + (s.session.peakHr - s.session.avgHr) * 0.7 * Math.sin(Math.PI * p) ** 2 - 6;
      if (elapsed < 4) value -= ((s.session.avgHr - persona.heartRate - 15) * (4 - elapsed)) / 4;
    } else if (s.recovery) {
      const since = (t - (s.recovery.startedAt + s.recovery.minutes * MINUTE_MS)) / MINUTE_MS;
      value = persona.heartRate + 4 + (s.recovery.avgHr - persona.heartRate) * Math.exp(-since / 3);
    } else if (s.eva) {
      value = persona.heartRate + 24 + 5 * Math.sin(t / (17 * MINUTE_MS));
    } else {
      value = persona.heartRate + 2.5 * Math.sin((2 * Math.PI * (hourOfDay(t) - 9)) / 24) + 4 * s.stress;
    }
    value += 13 * s.ill + 2.5 * slow.smooth(t, 47 * MINUTE_MS) + 2 * level.smooth(t, 3 * DAY_MS);
    value += 16 * dip(t);
    return converge(t, value, persona.latest.heartRate);
  };

  const spo2 = (t: number) => {
    const s = state(t);
    let value = persona.spo2 + 0.4 - (s.asleep ? 0.7 : 0) - (s.session ? 0.5 : 0) - 1.8 * s.ill;
    value += 0.5 * oxygen.smooth(t, 2 * HOUR_MS);
    value -= 6.4 * dip(t);
    return converge(t, Math.min(99.6, value), persona.latest.spo2);
  };

  const respiratoryRate = (t: number) => {
    const s = state(t);
    let value = persona.respiratoryRate - (s.asleep ? 2 : 0) + (s.session ? 9 : 0) + (s.recovery ? 3 : 0) + (s.eva ? 3 : 0);
    value += 3 * s.ill + 0.7 * breath.smooth(t, 90 * MINUTE_MS) + 2 * dip(t);
    return converge(t, value, persona.latest.respiratoryRate);
  };

  return { heartRate, spo2, respiratoryRate, lastReading, state };
};

/* ------------------------------------------------------------------ radiation */

/**
 * Personal dose rate (µGy/h): about 9.1 µGy/h in the habitat, more during the solar
 * particle event and the EVAs. The excess is scaled so that the dose integrated from the
 * mission start to the last packet equals FINAL_DOSE_MGY exactly: the cumulative dose
 * always grows with the rate, and the live dosimeters continue from that dose.
 */
export const doseModel = (story: PersonStory, clock: SeedClock, lastPacket: number) => {
  const { code, persona } = story;
  const drift = stream(code, "dose-drift");
  const level = stream(code, "dose-level");
  const spe = clock.at(STORY.spe.ago, STORY.spe.clock);
  const evas = intervalIndex(story.days.flatMap((day) => (day.eva ? [day.eva] : [])));
  const base = (t: number) => {
    const value = 9.1 + 0.15 * drift.smooth(t, 7 * HOUR_MS) + 0.12 * level.smooth(t, 5 * DAY_MS);
    const left = lastPacket - t;
    return left < HOUR_MS ? 9.1 + (value - 9.1) * Math.max(0, left / HOUR_MS) : value;
  };
  const excess = (t: number) => persona.speFactor * 22 * speShape(t, spe) + (evas(t) ? 26 : 0);
  const STEP = 5 * MINUTE_MS;
  let baseDose = 0;
  let excessDose = 0;
  for (let t = clock.startedAt; t < lastPacket; t += STEP) {
    const dt = Math.min(STEP, lastPacket - t) / HOUR_MS;
    baseDose += (base(t) * dt) / 1000;
    excessDose += (excess(t) * dt) / 1000;
  }
  const target = FINAL_DOSE_MGY[code];
  const k = (target - baseDose) / excessDose;
  const rate = (t: number) => base(t) + k * excess(t);
  return { rate, k, target };
};

/* ------------------------------------------------------------------ builder */

export type ScenarioOptions = {
  now: Date;
  /** Astronaut code → user id. Missing codes are skipped. */
  userIds: Record<string, string>;
};

export type Scenario = {
  anchor: Date;
  startedAt: Date;
  clock: SeedClock;
  rows: ScenarioRow[];
  stories: Record<string, PersonStory>;
  /** Computed personal references and the final cumulative dose per astronaut. */
  summary: Record<
    string,
    {
      doseMGy: number;
      references: Record<string, { low: number; high: number; mean?: number; method: string }>;
      last5NightsMin: number;
    }
  >;
};

export function buildScenario(options: ScenarioOptions): Scenario {
  const clock = seedClock(options.now);
  const { anchor, startedAt } = clock;
  const rows: ScenarioRow[] = [];
  const ids = stream("telemetry-ids");
  const summary: Scenario["summary"] = {};
  const stories: Record<string, PersonStory> = {};

  const push = (row: {
    userId?: string | null;
    name: string;
    source?: string;
    metric?: string;
    value?: number | null;
    unit?: string;
    at: number;
    receivedAt?: number;
    properties?: Record<string, unknown>;
  }) => {
    const createdAt = Math.min(row.receivedAt ?? row.at, anchor);
    rows.push({
      id: uuidFor(row.at, ids, rows.length),
      anonymousId: SEED_ANONYMOUS_ID,
      userId: row.userId ?? null,
      name: row.name,
      missionId: MISSION_ID,
      source: row.source,
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      occurredAt: new Date(row.at),
      createdAt: new Date(createdAt),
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
    at: number;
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
      receivedAt: row.at + (row.delayMs ?? 1000),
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
    at: number;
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
      receivedAt: row.at + (row.delayMs ?? 10_000),
      properties: {
        origin: "manual",
        sourceLabel: row.label ?? "Manual entry",
        quality: row.quality ?? "valid",
        qualityReason: row.qualityReason,
        ...row.extra,
      },
    });

  const aggregate = (row: {
    userId: string | null;
    source: Source;
    metric: string;
    unit: string;
    start: number;
    bucketMs: number;
    value: number;
    min: number;
    max: number;
    count: number;
    annotation?: string;
    module?: string;
  }) =>
    push({
      userId: row.userId,
      name: "measurement.aggregate",
      source: row.source.id,
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      at: row.start,
      receivedAt: Math.min(anchor, row.start + row.bucketMs),
      properties: {
        origin: "simulated_device",
        deviceId: row.source.id,
        sourceLabel: row.source.label,
        quality: "valid",
        bucket: row.bucketMs === HOUR_MS ? "1h" : "3h",
        count: row.count,
        min: row.min,
        max: row.max,
        annotation: row.annotation,
        module: row.module,
      },
    });

  /** Samples of `fn` on [start, start + bucket): mean, min and max with sensor noise. */
  const summarizeBucket = (fn: (t: number) => number, start: number, bucketMs: number, samples: number, noise: Stream, noiseSd: number, digits: number) => {
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let j = 0; j < samples; j += 1) {
      const t = start + ((j + 0.5) * bucketMs) / samples;
      const v = fn(t) + noiseSd * noise.gauss(t / MINUTE_MS);
      sum += v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    return { mean: round(sum / samples, 1), min: round(min - noiseSd, digits), max: round(max + noiseSd, digits) };
  };

  const firstHour = Math.ceil(startedAt / HOUR_MS) * HOUR_MS;
  const first3h = Math.ceil(startedAt / H3) * H3;
  const rawStart1 = Math.floor((anchor - RAW_WINDOW_MS) / HOUR_MS) * HOUR_MS;
  const rawStart3 = Math.floor((anchor - RAW_WINDOW_MS) / H3) * H3;

  push({ name: "mission.started", source: "mission-control", at: startedAt, properties: { origin: "manual", name: MISSION_NAME } });

  /* ===================================================== crew */
  for (const member of CREW) {
    const userId = options.userIds[member.code];
    if (!userId) continue;
    const code = member.code;
    const story = buildStory(code, clock);
    stories[code] = story;
    const persona = story.persona;
    const body = physiology(story, clock);
    const hrNoise = stream(code, "hr-noise");
    const spo2Noise = stream(code, "spo2-noise");
    const rrNoise = stream(code, "rr-noise");

    /* ---- heart rate: hourly aggregates, then raw readings every minute ---- */
    const hrMeans: { at: number; value: number }[] = [];
    const annotateDays = new Map<number, string>();
    for (const ago of persona.evas) annotateDays.set(ago, "EVA");
    if (code === STORY.illness.code) annotateDays.set(57, "fever");
    const peaks = new Map<number, { index: number; value: number }>();
    for (let start = firstHour; start < rawStart1; start += HOUR_MS) {
      const bucket = summarizeBucket(body.heartRate, start, HOUR_MS, 12, hrNoise, 1.5, 0);
      hrMeans.push({ at: start, value: bucket.mean });
      const ago = clock.agoOf(start);
      if (annotateDays.has(ago)) {
        const peak = peaks.get(ago);
        if (!peak || bucket.mean > peak.value) peaks.set(ago, { index: rows.length, value: bucket.mean });
      }
      aggregate({ userId, source: watch(code), metric: "heart_rate", unit: "bpm", start, bucketMs: HOUR_MS, value: bucket.mean, min: bucket.min, max: bucket.max, count: 60 });
    }
    for (const [ago, peak] of peaks) {
      const row = rows[peak.index];
      const date = new Date(row.occurredAt as Date);
      const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      (row.properties as Record<string, unknown>).annotation = annotateDays.get(ago) === "EVA"
        ? `EVA on ${day}: average of ${Math.round(peak.value)} bpm over the hour`
        : `Fever on ${day}: resting heart rate up (${Math.round(peak.value)} bpm)`;
    }
    const hrRaw: { at: number; value: number }[] = [];
    for (let t = body.lastReading; t >= rawStart1; t -= MINUTE_MS) {
      const value = t === body.lastReading ? persona.latest.heartRate : Math.round(body.heartRate(t) + 1.5 * hrNoise.gauss(t / MINUTE_MS));
      hrRaw.push({ at: t, value });
    }
    for (const reading of hrRaw.reverse()) {
      fromDevice({ userId, source: watch(code), metric: "heart_rate", value: reading.value, unit: "bpm", at: reading.at });
    }

    /* ---- SpO₂ and breathing rate: 3-hour aggregates, then raw readings ---- */
    const spo2Means: number[] = [];
    const rrMeans: number[] = [];
    for (let start = first3h; start < rawStart3; start += H3) {
      const spo2 = summarizeBucket(body.spo2, start, H3, 18, spo2Noise, 0.5, 0);
      const spo2Max = Math.min(100, spo2.max);
      aggregate({ userId, source: oximeter(code), metric: "spo2", unit: "%", start, bucketMs: H3, value: Math.min(99.5, spo2.mean), min: spo2.min, max: spo2Max, count: 180 });
      const rr = summarizeBucket(body.respiratoryRate, start, H3, 18, rrNoise, 0.6, 0);
      aggregate({ userId, source: vest(code), metric: "respiratory_rate", unit: "/min", start, bucketMs: H3, value: rr.mean, min: rr.min, max: rr.max, count: 180 });
      if (start >= anchor - 31 * DAY_MS) {
        spo2Means.push(Math.min(99.5, spo2.mean));
        rrMeans.push(rr.mean);
      }
    }
    const spo2Last = code === "AX-03" ? anchor - 8 * MINUTE_MS : anchor - 2 * MINUTE_MS;
    const spo2Raw: { at: number; value: number }[] = [];
    for (let t = spo2Last; t >= rawStart3; t -= 5 * MINUTE_MS) {
      spo2Raw.push({ at: t, value: t === spo2Last ? persona.latest.spo2 : clamp(Math.round(body.spo2(t) + 0.5 * spo2Noise.gauss(t / MINUTE_MS)), 85, 100) });
    }
    for (const reading of spo2Raw.reverse()) {
      fromDevice({ userId, source: oximeter(code), metric: "spo2", value: reading.value, unit: "%", at: reading.at, delayMs: 2000 });
    }
    const rrLast = code === "AX-03" ? anchor - 8 * MINUTE_MS : anchor - MINUTE_MS;
    const rrRaw: { at: number; value: number }[] = [];
    for (let t = rrLast; t >= rawStart3; t -= 2 * MINUTE_MS) {
      rrRaw.push({ at: t, value: t === rrLast ? persona.latest.respiratoryRate : clamp(Math.round(body.respiratoryRate(t) + 0.5 * rrNoise.gauss(t / MINUTE_MS)), 8, 32) });
    }
    for (const reading of rrRaw.reverse()) {
      fromDevice({ userId, source: vest(code), metric: "respiratory_rate", value: reading.value, unit: "/min", at: reading.at });
    }

    /* ---- readings kept out of the charts: suspect values ---- */
    const suspect: Record<string, { metric: "heart_rate" | "spo2"; value: number; minutesAgo: number; reason: string }> = {
      "AX-01": { metric: "heart_rate", value: 112, minutesAgo: 14, reason: "motion artifact" },
      "AX-04": { metric: "spo2", value: 84, minutesAgo: 312, reason: "probe displaced" },
      "AX-05": { metric: "heart_rate", value: 171, minutesAgo: 545, reason: "motion artifact" },
    };
    const odd = suspect[code];
    if (odd) {
      fromDevice({
        userId,
        source: odd.metric === "heart_rate" ? watch(code) : oximeter(code),
        metric: odd.metric,
        value: odd.value,
        unit: odd.metric === "heart_rate" ? "bpm" : "%",
        at: anchor - odd.minutesAgo * MINUTE_MS - 20_000,
        quality: "suspect",
        qualityReason: odd.reason,
      });
    }

    /* ---- sleep and sleep quality ---- */
    for (const night of story.nights) {
      fromDevice({
        userId,
        source: watch(code),
        metric: "sleep_duration",
        value: night.durationMin,
        unit: "min",
        at: night.wakeAt,
        delayMs: 2 * MINUTE_MS,
        extra: { bedAt: new Date(night.bedAt).toISOString(), wakeAt: new Date(night.wakeAt).toISOString() },
      });
      if (night.quality !== null && night.qualityAt !== null) {
        manual({ userId, metric: "sleep_quality", value: night.quality, unit: "/5", at: night.qualityAt, label: "Questionnaire on waking" });
      }
    }

    /* ---- daily entries ---- */
    const qIds = stream(code, "questionnaire-ids");
    for (const day of [...story.days].reverse()) {
      const q = day.questionnaire;
      if (q && q.status !== "overdue" && q.answeredAt !== null && q.answeredAt <= anchor) {
        push({
          userId,
          name: "questionnaire.daily_wellbeing",
          source: "manual",
          at: q.answeredAt,
          receivedAt: q.answeredAt + MINUTE_MS,
          properties: {
            origin: "manual",
            clientId: uuidFor(q.answeredAt, qIds, day.ago),
            requestId: requestId(code, "wellbeing", clock.dayKey(day.ago)),
            dueAt: new Date(q.dueAt).toISOString(),
            status: q.status,
            answers: q.answers ?? {},
            note: q.note,
          },
        });
      }
      for (const drink of day.drinks) {
        manual({ userId, metric: "hydration", value: drink.volumeMl, unit: "mL", at: drink.at, extra: { drink: drink.drink } });
      }
      for (const weighIn of day.weighIns) {
        fromDevice({ userId, source: scale(code), metric: "body_mass", value: weighIn.kg, unit: "kg", at: weighIn.at, delayMs: MINUTE_MS });
      }
      for (const temperature of day.temperatures) {
        manual({ userId, metric: "body_temperature", value: temperature.value, unit: "°C", at: temperature.at, label: "Thermometer · manual entry" });
      }
      const bp = day.bloodPressure;
      if (bp && "at" in bp) {
        manual({
          userId,
          metric: "blood_pressure",
          value: bp.systolic,
          unit: "mmHg",
          at: bp.at,
          label: "Blood pressure cuff · manual entry",
          extra: { components: { systolic: bp.systolic, diastolic: bp.diastolic } },
        });
      } else if (bp) {
        // Elena's unanswered protocol reading: an explicit "no reading" marker.
        manual({ userId, metric: "blood_pressure", value: null, unit: "mmHg", at: bp.missedDueAt + 6 * HOUR_MS, quality: "missing", qualityReason: "unanswered request", delayMs: 0 });
      }
      const last = day.sessions[day.sessions.length - 1];
      if (last) {
        const end = last.startedAt + last.minutes * MINUTE_MS;
        const from = Math.round(last.avgHr + 0.5 * (last.peakHr - last.avgHr));
        const drop = Math.round(18 + 10 * stream(code, "recovery").unit(day.ago) + (code === "AX-05" ? 4 : code === "AX-04" ? -3 : 0) - 8 * day.illness);
        fromDevice({ userId, source: watch(code), metric: "recovery_hr_1min", value: -drop, unit: "bpm", at: end + MINUTE_MS, extra: { components: { from, to: from - drop } } });
      }
      for (const session of day.sessions) {
        if (session.rpe === null) continue;
        const at = session.startedAt + (session.minutes + 7) * MINUTE_MS;
        if (at <= anchor) manual({ userId, metric: "perceived_exertion", value: session.rpe, unit: "/10", at, label: "Post-session entry" });
      }
    }

    /* ---- personal dose: daily rate and cumulative, then a packet every 30 min ---- */
    const weak = code === "AX-01"; // AX-01's dosimeter keeps a weak signal: rare packets
    const lastPacket = anchor - (weak ? 8 : 3) * MINUTE_MS;
    const dose = doseModel(story, clock, lastPacket);
    const packets = new Set<number>();
    for (let p = lastPacket; p >= rawStart1; p -= 30 * MINUTE_MS) {
      if (!weak || p < anchor - 3 * HOUR_MS) packets.add(p);
    }
    if (weak) [lastPacket, anchor - 80 * MINUTE_MS, anchor - 125 * MINUTE_MS].forEach((p) => packets.add(p));
    const midnights: number[] = [];
    for (let m = Math.ceil(startedAt / DAY_MS) * DAY_MS; m < rawStart1; m += DAY_MS) if (m > startedAt) midnights.push(m);
    const marks = [
      ...midnights.map((at) => ({ at, kind: "day" as const })),
      { at: rawStart1, kind: "day" as const },
      ...[...packets].map((at) => ({ at, kind: "packet" as const })),
    ].sort((a, b) => a.at - b.at);
    const STEP = 5 * MINUTE_MS;
    let cumulative = 0;
    let cursor = startedAt;
    let dayFrom = startedAt;
    let daySum = 0;
    for (const mark of marks) {
      while (cursor < mark.at) {
        const dt = Math.min(STEP, mark.at - cursor);
        const rate = dose.rate(cursor);
        cumulative += (rate * dt) / HOUR_MS / 1000;
        daySum += rate * dt;
        cursor += dt;
      }
      if (mark.kind === "day") {
        // Daily mean dose rate, at the middle of the day, and the cumulative dose at midnight.
        if (mark.at > dayFrom) {
          fromDevice({ userId, source: dosimeter(code), metric: "radiation_dose_rate", value: round(daySum / (mark.at - dayFrom), 1), unit: "µGy/h", at: Math.round((dayFrom + mark.at) / 2 / MINUTE_MS) * MINUTE_MS });
        }
        if (mark.at !== rawStart1) {
          fromDevice({ userId, source: dosimeter(code), metric: "radiation_dose_cumulative", value: round(cumulative, 2), unit: "mGy", at: mark.at });
        }
        dayFrom = mark.at;
        daySum = 0;
        continue;
      }
      const isLast = mark.at === lastPacket;
      fromDevice({ userId, source: dosimeter(code), metric: "radiation_dose_rate", value: isLast ? 9.1 : round(dose.rate(mark.at), 1), unit: "µGy/h", at: mark.at });
      if (isLast || weak || (mark.at - lastPacket) % HOUR_MS === 0) {
        // The last packet carries exactly the dose the live dosimeter starts from.
        fromDevice({ userId, source: dosimeter(code), metric: "radiation_dose_cumulative", value: isLast ? dose.target : round(cumulative, 2), unit: "mGy", at: mark.at });
      }
    }

    /* ---- personal references (P10–P90 over the last 30 days) ---- */
    const refAt = Math.min(anchor - MINUTE_MS, clock.todayStart + 6 * HOUR_MS);
    const windowStart = refAt - 30 * DAY_MS;
    const hourlyRaw = (readings: { at: number; value: number }[], bucketMs: number) => {
      const buckets = new Map<number, number[]>();
      for (const reading of readings) {
        if (reading.at > refAt) continue;
        const key = Math.floor(reading.at / bucketMs) * bucketMs;
        buckets.set(key, [...(buckets.get(key) ?? []), reading.value]);
      }
      return [...buckets.values()].map((values) => values.reduce((a, b) => a + b, 0) / values.length);
    };
    const hrValues = [...hrMeans.filter((m) => m.at >= windowStart).map((m) => m.value), ...hourlyRaw(hrRaw, HOUR_MS)];
    const spo2Values = [...spo2Means, ...hourlyRaw(spo2Raw, H3)];
    const rrValues = [...rrMeans, ...hourlyRaw(rrRaw, H3)];
    const sleepWindow = story.nights.filter((night) => night.wakeAt >= windowStart && night.wakeAt <= refAt).map((night) => night.durationMin);
    const tempWindow = story.days.flatMap((day) => day.temperatures).filter((entry) => entry.at >= windowStart && entry.at <= refAt).map((entry) => entry.value);
    const references: Scenario["summary"][string]["references"] = {};
    const reference = (metric: string, unit: string, values: number[], digits: number, withMean = false) => {
      const range = personalRange(values);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const low = round(range.low, digits);
      const high = round(range.high, digits);
      const method = withMean ? `30-day average: ${formatDuration(mean)}` : "P10–P90 over 30 days";
      references[metric] = { low, high, method, ...(withMean ? { mean: Math.round(mean) } : {}) };
      push({
        userId,
        name: "reference.personal",
        source: "reference-engine",
        metric,
        value: withMean ? Math.round(mean) : round((low + high) / 2, digits),
        unit,
        at: refAt,
        properties: { origin: "derived", low, high, window: "30d", method, mean: withMean ? Math.round(mean) : undefined, samples: values.length },
      });
    };
    reference("heart_rate", "bpm", hrValues, 0);
    reference("spo2", "%", spo2Values, 0);
    reference("respiratory_rate", "/min", rrValues, 0);
    reference("sleep_duration", "min", sleepWindow, 0, true);
    reference("body_temperature", "°C", tempWindow, 1);

    /* ---- experimental sleep forecast, as the API would compute it this morning ---- */
    const observations = story.nights.filter((night) => night.wakeAt <= refAt).map((night) => ({ at: night.wakeAt, value: night.durationMin }));
    const forecast = sleepForecast(observations, 3);
    forecast?.points.forEach((point, index) =>
      push({
        userId,
        name: "forecast",
        source: "forecast-engine",
        metric: "sleep_duration",
        value: point.value,
        unit: "min",
        at: Date.parse(point.at),
        receivedAt: refAt,
        properties: {
          origin: "predicted",
          experimental: true,
          method: forecast.method,
          trainingWindow: forecast.trainingWindow,
          generatedAt: new Date(refAt).toISOString(),
          step: index + 1,
          lower: point.lower,
          upper: point.upper,
        },
      }),
    );

    /* ---- devices, crew assessment and last sync ---- */
    const deviceStatus = (source: Source, kind: string, label: string, status: string, at: number) =>
      push({
        userId,
        name: "device.status",
        source: source.id,
        at,
        properties: { origin: "simulated_device", deviceId: source.id, kind, label, simulated: true, status, assignedAstronautId: code },
      });
    deviceStatus(watch(code), "watch", "Watch", "connected", body.lastReading);
    deviceStatus(vest(code), "vest", "Smart vest", "connected", rrLast);
    deviceStatus(oximeter(code), "oximeter", "Oximeter", "connected", spo2Last);
    deviceStatus(dosimeter(code), "dosimeter", "Personal dosimeter", weak ? "weak_signal" : "connected", lastPacket);

    const assessment = CREW_STATUS[code];
    const assessedAt: Record<string, number> = {
      "AX-01": anchor - 12 * MINUTE_MS,
      "AX-03": anchor - 8 * MINUTE_MS + 11_000,
      "AX-05": anchor - 33 * MINUTE_MS,
    };
    push({
      userId,
      name: "crew.status",
      source: "crew-assessment",
      at: assessedAt[code] ?? refAt,
      properties: { origin: "derived", ...assessment },
    });
    const syncMinutes: Record<string, number> = { "AX-01": 4, "AX-02": 1, "AX-03": 2, "AX-04": 6, "AX-05": 9 };
    push({ userId, name: "sync.completed", source: "astra-app", at: anchor - syncMinutes[code] * MINUTE_MS, properties: { origin: "manual" } });

    const lastNights = story.nights.slice(-5).map((night) => night.durationMin);
    summary[code] = {
      doseMGy: dose.target,
      references,
      last5NightsMin: Math.round(lastNights.reduce((a, b) => a + b, 0) / lastNights.length),
    };
  }

  /* ===================================================== environment */
  for (const channel of ENV_CHANNELS) {
    const sensor = MODULE_SENSORS[channel.module];
    const s = stream("env", channel.module, channel.metric);
    const noise = stream("env-noise", channel.module, channel.metric);
    const value = environmentValue(clock, channel, s);
    for (let start = firstHour; start < rawStart1; start += HOUR_MS) {
      const bucket = summarizeBucket(value, start, HOUR_MS, 12, noise, channel.noise, channel.digits);
      aggregate({ userId: null, source: sensor, metric: channel.metric, unit: channel.unit, start, bucketMs: HOUR_MS, value: round(bucket.mean, Math.max(1, channel.digits)), min: bucket.min, max: bucket.max, count: 60, module: channel.module });
    }
    const last = channel.module === "airlock" ? anchor - AIRLOCK_SILENT_MS : anchor - MINUTE_MS;
    const raw: { at: number; value: number }[] = [];
    for (let t = last; t >= rawStart1; t -= 5 * MINUTE_MS) {
      raw.push({ at: t, value: t === last ? channel.latest : round(value(t) + channel.noise * noise.gauss(t / MINUTE_MS), channel.digits) });
    }
    for (const reading of raw.reverse()) {
      fromDevice({ userId: null, source: sensor, metric: channel.metric, value: reading.value, unit: channel.unit, at: reading.at, extra: { module: channel.module } });
    }
  }
  // The airlock sensor stops reporting CO₂ and humidity: explicit missing readings.
  for (const metric of [{ metric: "co2", unit: "mmHg" }, { metric: "humidity", unit: "%" }]) {
    fromDevice({
      userId: null,
      source: MODULE_SENSORS.airlock,
      metric: metric.metric,
      value: null,
      unit: metric.unit,
      at: anchor - AIRLOCK_MISSING_MS,
      quality: "missing",
      qualityReason: "sensor silent",
      extra: { module: "airlock" },
    });
  }
  for (const [module, sensor] of Object.entries(MODULE_SENSORS)) {
    const airlock = module === "airlock";
    push({
      name: "device.status",
      source: sensor.id,
      at: airlock ? anchor - AIRLOCK_MISSING_MS : anchor - MINUTE_MS,
      properties: {
        origin: "simulated_device",
        deviceId: sensor.id,
        kind: "env_sensor",
        label: sensor.label.replace(" (simulated)", ""),
        simulated: true,
        status: airlock ? "offline" : "connected",
        module,
      },
    });
  }

  return { anchor: new Date(anchor), startedAt: new Date(startedAt), clock, rows, stories, summary };
}
