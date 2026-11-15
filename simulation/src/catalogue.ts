/**
 * ARTEMIS-5 device catalogue. Baselines continue the seeded demo scenario
 * (backend/src/seed/crew.ts and scenario.ts) instead of contradicting it: same
 * device ids, same latest values and cumulative doses, same units.
 *
 * Only real sensor metrics are streamed. Declared data (questionnaires, sleep
 * quality, hydration, blood pressure, body mass, perceived exertion) is
 * entered by people through the app, never by a device.
 */
import { topicPart, type Channel, type DeviceKind, type DeviceSpec } from "./telemetry";

export const DEFAULT_MISSION_ID = "artemis-5";
export const DEFAULT_CREW = ["AX-01", "AX-02", "AX-03", "AX-04", "AX-05"];
/** Elena's (AX-01) seeded cumulative dose on mission day 120, for a crew code the seed does not know. */
export const DEFAULT_START_DOSE_MGY = 26.83;
export const DOSE_RATE_UGY_H = 9.1;

export type CrewBaseline = {
  name: string;
  heartRate: number;
  spo2: number;
  respiratoryRate: number;
  /** Seeded cumulative dose on mission day 120 (mGy): the dosimeter starts from it. */
  startDoseMGy: number;
};

/**
 * Latest seeded values per crew member (backend/src/seed/crew.ts `PERSONAS[].latest` and
 * `FINAL_DOSE_MGY`): the live readings continue the seeded history without a jump.
 */
export const CREW_BASELINES: Record<string, CrewBaseline> = {
  "AX-01": { name: "Elena Vasquez", heartRate: 74, spo2: 97, respiratoryRate: 14, startDoseMGy: 26.83 },
  "AX-02": { name: "Kenji Mori", heartRate: 66, spo2: 98, respiratoryRate: 13, startDoseMGy: 26.71 },
  "AX-03": { name: "Amara Okafor", heartRate: 88, spo2: 91, respiratoryRate: 17, startDoseMGy: 26.44 },
  "AX-04": { name: "Lukas Brandt", heartRate: 70, spo2: 98, respiratoryRate: 14, startDoseMGy: 26.78 },
  "AX-05": { name: "Sofia Lindqvist", heartRate: 79, spo2: 97, respiratoryRate: 15, startDoseMGy: 26.86 },
};
/** Baseline for a crew code that the seed does not know (custom `CREW`). */
const FALLBACK_BASELINE: CrewBaseline = { name: "", heartRate: 72, spo2: 98, respiratoryRate: 14, startDoseMGy: DEFAULT_START_DOSE_MGY };

/** Per-kind publication interval. `weak_dosimeter` is a dosimeter with a weak signal. */
export type IntervalKey = DeviceKind | "weak_dosimeter";

export const DEFAULT_INTERVALS: Record<IntervalKey, number> = {
  // About one reading a minute per device, like a real wearable syncing: the app's
  // cards update live at that pace (WebSocket `measurement.created` / `environment.reading`).
  watch: 60_000,
  vest: 60_000,
  oximeter: 60_000,
  dosimeter: 60_000,
  weak_dosimeter: 300_000,
  env_sensor: 60_000,
};

export const INTERVAL_ENV: Record<IntervalKey, string> = {
  watch: "WATCH_INTERVAL_MS",
  vest: "VEST_INTERVAL_MS",
  oximeter: "OXIMETER_INTERVAL_MS",
  dosimeter: "DOSIMETER_INTERVAL_MS",
  weak_dosimeter: "WEAK_DOSIMETER_INTERVAL_MS",
  env_sensor: "ENV_INTERVAL_MS",
};

const WEARABLE_LABELS: Record<Exclude<DeviceKind, "env_sensor">, string> = {
  watch: "Watch (simulated)",
  vest: "Vest (simulated)",
  oximeter: "Oximeter (simulated)",
  dosimeter: "Dosimeter (simulated)",
};

const heartRate = (baseline: number): Channel => ({ metric: "heart_rate", unit: "bpm", baseline, drift: 2, noise: 1, digits: 0, min: 30, max: 220 });
const respiratoryRate = (baseline: number): Channel => ({ metric: "respiratory_rate", unit: "/min", baseline, drift: 0.6, noise: 0.5, digits: 0, min: 4, max: 60 });
const spo2 = (baseline: number): Channel => ({ metric: "spo2", unit: "%", baseline, drift: 0.3, noise: 0.5, digits: 0, min: 70, max: 100 });
const doseRate = (): Channel => ({ metric: "radiation_dose_rate", unit: "µGy/h", baseline: DOSE_RATE_UGY_H, drift: 0.15, noise: 0.1, digits: 1, min: 0 });

const co2 = (latest: number, amplitude: number): Channel => ({ metric: "co2", unit: "mmHg", baseline: latest, drift: amplitude / 2, noise: amplitude / 4, digits: 1, min: 0 });
const temperature = (latest: number, amplitude: number): Channel => ({ metric: "cabin_temperature", unit: "°C", baseline: latest, drift: amplitude / 2, noise: amplitude / 5, digits: 1 });
const humidity = (latest: number): Channel => ({ metric: "humidity", unit: "%", baseline: latest, drift: 1, noise: 0.6, digits: 0, min: 0, max: 100 });

export const MODULES = ["laboratory", "habitat", "node_2", "airlock"] as const;
export type ModuleName = (typeof MODULES)[number];

/** Habitat sensors, baselines from the seeded latest values (`ENV_CHANNELS`). */
export const HABITAT_SENSORS: Record<ModuleName, { id: string; label: string; channels: Channel[] }> = {
  laboratory: {
    id: "ENV-LAB-1",
    label: "Laboratory sensor (simulated)",
    channels: [co2(2.9, 0.2), temperature(22.4, 0.3), humidity(44)],
  },
  habitat: {
    id: "ENV-HAB-1",
    label: "Habitat sensor (simulated)",
    channels: [
      co2(2.9, 0.3),
      { metric: "o2_partial_pressure", unit: "kPa", baseline: 21.3, drift: 0.08, noise: 0.04, digits: 1, min: 0 },
      { metric: "cabin_pressure", unit: "kPa", baseline: 101.2, drift: 0.05, noise: 0.03, digits: 1, min: 0 },
      temperature(22.1, 0.2),
      humidity(45),
      { metric: "ambient_radiation_rate", unit: "µGy/h", baseline: 14.6, drift: 0.15, noise: 0.1, digits: 1, min: 0 },
    ],
  },
  node_2: {
    id: "ENV-N2-1",
    label: "Node 2 sensor (simulated)",
    channels: [co2(3.0, 0.2), temperature(21.8, 0.2), humidity(47)],
  },
  airlock: {
    id: "ENV-SAS-1",
    label: "Airlock sensor (simulated)",
    channels: [co2(3.1, 0.2), temperature(19.6, 0.4), humidity(49)],
  },
};

export type FleetOptions = {
  missionId: string;
  crew: string[];
  intervals: Record<IntervalKey, number>;
  /** `START_DOSE_MGY`: one start dose for every dosimeter, instead of each member's seeded dose. */
  startDoseMGy?: number;
  /** Crew codes whose dosimeter keeps the scenario's weak signal. */
  weakSignalCrew: string[];
  /** The airlock sensor is silent by default (the seed's "no data since" story, ~3 h before the seed time). */
  airlock: boolean;
};

export const defaultFleetOptions = (): FleetOptions => ({
  missionId: DEFAULT_MISSION_ID,
  crew: [...DEFAULT_CREW],
  intervals: { ...DEFAULT_INTERVALS },
  weakSignalCrew: ["AX-01"],
  airlock: false,
});

/** Device-id suffix of a crew code: AX-01 → "01". */
export function memberNumber(code: string) {
  const match = /^[A-Za-z]+-(\d{1,4})$/.exec(code);
  if (!match) throw new Error(`Invalid crew code "${code}", expected e.g. AX-01`);
  return match[1].padStart(2, "0");
}

export function wearables(code: string, options: FleetOptions = defaultFleetOptions()): DeviceSpec[] {
  const n = memberNumber(code);
  const baseline = CREW_BASELINES[code] ?? FALLBACK_BASELINE;
  const weak = options.weakSignalCrew.includes(code);
  const wearable = (kind: Exclude<DeviceKind, "env_sensor">, id: string, intervalMs: number, channels: Channel[]): DeviceSpec => ({
    id, kind, label: WEARABLE_LABELS[kind], intervalMs, channels, astronautId: code,
  });
  return [
    wearable("watch", `watch-${n}`, options.intervals.watch, [heartRate(baseline.heartRate)]),
    wearable("vest", `vest-${n}`, options.intervals.vest, [respiratoryRate(baseline.respiratoryRate)]),
    wearable("oximeter", `oxi-${n}`, options.intervals.oximeter, [spo2(baseline.spo2)]),
    {
      ...wearable("dosimeter", `DP-${n}`, weak ? options.intervals.weak_dosimeter : options.intervals.dosimeter, [doseRate()]),
      startDoseMGy: options.startDoseMGy ?? baseline.startDoseMGy,
      ...(weak ? { signal: "weak" as const } : {}),
    },
  ];
}

export function habitatSensor(module: ModuleName, options: FleetOptions = defaultFleetOptions()): DeviceSpec {
  const sensor = HABITAT_SENSORS[module];
  return { id: sensor.id, kind: "env_sensor", label: sensor.label, intervalMs: options.intervals.env_sensor, channels: sensor.channels, module };
}

export function habitatSensors(options: FleetOptions = defaultFleetOptions()): DeviceSpec[] {
  return MODULES.filter((module) => module !== "airlock" || options.airlock).map((module) => habitatSensor(module, options));
}

export function fleetCatalogue(options: FleetOptions = defaultFleetOptions()): DeviceSpec[] {
  return [...options.crew.flatMap((code) => wearables(code, options)), ...habitatSensors(options)];
}

/* ---------- Environment variables ---------- */

type Env = Record<string, string | undefined>;

const list = (value: string) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))];

const flag = (value: string | undefined) => /^(1|true|yes|on)$/i.test(value?.trim() ?? "");

const interval = (name: string, value: string) => {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms < 100) throw new Error(`${name} must be at least 100 (milliseconds)`);
  return ms;
};

export function fleetOptionsFromEnv(env: Env = process.env): FleetOptions {
  const options = defaultFleetOptions();
  if (env.MISSION_ID) options.missionId = topicPart(env.MISSION_ID);
  if (env.CREW !== undefined) options.crew = list(env.CREW);
  if (!options.crew.length) throw new Error("CREW must list at least one crew code");
  for (const code of options.crew) memberNumber(topicPart(code));
  for (const key of Object.keys(INTERVAL_ENV) as IntervalKey[]) {
    const value = env[INTERVAL_ENV[key]];
    if (value) options.intervals[key] = interval(INTERVAL_ENV[key], value);
  }
  if (env.START_DOSE_MGY) {
    const dose = Number(env.START_DOSE_MGY);
    if (!Number.isFinite(dose) || dose < 0) throw new Error("START_DOSE_MGY must be a positive number of mGy");
    options.startDoseMGy = dose;
  }
  if (env.WEAK_SIGNAL_CREW !== undefined) options.weakSignalCrew = list(env.WEAK_SIGNAL_CREW);
  options.airlock = flag(env.ENABLE_AIRLOCK);
  return options;
}

/**
 * One standalone device from `DEVICE_KIND` plus `ASTRONAUT_ID` (wearables) or
 * `MODULE` (env_sensor). `DEVICE_ID` and `INTERVAL_MS` override the catalogue.
 */
export function deviceFromEnv(env: Env = process.env): { missionId: string; spec: DeviceSpec } {
  if (env.DEVICE_PROFILE && !env.DEVICE_KIND) {
    throw new Error("DEVICE_PROFILE was replaced by DEVICE_KIND (watch, vest, oximeter, dosimeter, env_sensor). Run the whole ARTEMIS-5 fleet with bun run fleet.");
  }
  const options = fleetOptionsFromEnv({ ...env, CREW: undefined });
  const kind = env.DEVICE_KIND as DeviceKind | undefined;
  let spec: DeviceSpec | undefined;
  if (kind === "env_sensor") {
    const module = env.MODULE as ModuleName | undefined;
    if (!module || !MODULES.includes(module)) throw new Error(`MODULE must be one of ${MODULES.join(", ")} for an env_sensor`);
    spec = habitatSensor(module, options);
  } else if (kind && ["watch", "vest", "oximeter", "dosimeter"].includes(kind)) {
    if (!env.ASTRONAUT_ID) throw new Error("ASTRONAUT_ID (crew code, e.g. AX-01) is required for a wearable");
    spec = wearables(topicPart(env.ASTRONAUT_ID), options).find((device) => device.kind === kind);
  } else {
    throw new Error("DEVICE_KIND must be one of watch, vest, oximeter, dosimeter, env_sensor");
  }
  if (!spec) throw new Error(`No ${kind} in the catalogue`);
  if (env.DEVICE_ID) spec = { ...spec, id: topicPart(env.DEVICE_ID) };
  if (env.INTERVAL_MS) spec = { ...spec, intervalMs: interval("INTERVAL_MS", env.INTERVAL_MS) };
  return { missionId: options.missionId, spec };
}

/** Best-effort grouping from a device id alone (status-only devices in the monitor). */
export function describeDeviceId(id: string): { kind?: DeviceKind; astronautId?: string; module?: ModuleName } {
  const wearable = /^(watch|vest|oxi|DP)-(\d+)$/.exec(id);
  if (wearable) {
    const kinds: Record<string, DeviceKind> = { watch: "watch", vest: "vest", oxi: "oximeter", DP: "dosimeter" };
    return { kind: kinds[wearable[1]], astronautId: `AX-${wearable[2]}` };
  }
  const module = MODULES.find((name) => HABITAT_SENSORS[name].id === id);
  return module ? { kind: "env_sensor", module } : {};
}
