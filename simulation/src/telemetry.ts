/**
 * Wire format shared by the simulated devices, the ingestion bridge and the
 * monitor: device specifications, value sampling, MQTT readings and the
 * backend ingestion contract.
 */

export const DEVICE_KINDS = ["watch", "vest", "oximeter", "dosimeter", "env_sensor"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

/** One sensor channel: a slow sinusoidal drift around `baseline` plus jitter. */
export type Channel = {
  metric: string;
  unit: string;
  baseline: number;
  /** Amplitude of the slow drift (period of 6–20 min, per device and metric). */
  drift: number;
  /** Uniform jitter amplitude (±) added to each sample. */
  noise: number;
  /** Decimal places sent on the wire (0 for integer vitals). */
  digits: number;
  min?: number;
  max?: number;
};

export type DeviceSpec = {
  id: string;
  kind: DeviceKind;
  /** Source label shown by the app, as in the seeded scenario. */
  label: string;
  intervalMs: number;
  channels: Channel[];
  /** Crew code (AX-0n) of a wearable's wearer. */
  astronautId?: string;
  /** Habitat module of an environment sensor. */
  module?: string;
  /** Dosimeters: mission dose already received when the device starts (mGy). */
  startDoseMGy?: number;
  signal?: "weak";
};

export type Reading = {
  anonymousId: string;
  name: "metric";
  missionId: string;
  source: string;
  metric: string;
  value: number;
  unit: string;
  sequence: number;
  timestamp: string;
  properties: Record<string, unknown>;
};

export type Sample = { metric: string; unit: string; value: number };

const HOUR_MS = 3_600_000;

export const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/**
 * Samples a channel `elapsedMs` after the device started. The drift starts at
 * zero, so the first readings continue the seeded latest values (`baseline`).
 */
export function sampleChannel(channel: Channel, key: string, elapsedMs: number, random: () => number = Math.random) {
  const periodMs = (6 + (hash(key) % 15)) * 60_000;
  const drift = channel.drift * Math.sin((2 * Math.PI * elapsedMs) / periodMs);
  const noise = (random() * 2 - 1) * channel.noise;
  const value = Math.min(channel.max ?? Infinity, Math.max(channel.min ?? -Infinity, channel.baseline + drift + noise));
  return round(value, channel.digits);
}

/** Properties carried by every reading of a device. */
export function deviceProperties(spec: DeviceSpec): Record<string, unknown> {
  return {
    deviceId: spec.id,
    kind: spec.kind,
    sourceLabel: spec.label,
    origin: "simulated_device",
    simulated: true,
    quality: "valid",
    ...(spec.astronautId ? { astronautId: spec.astronautId, observationType: "health" } : {}),
    ...(spec.module ? { module: spec.module } : {}),
    ...(spec.signal ? { signal: spec.signal } : {}),
  };
}

export function reading(
  spec: DeviceSpec,
  missionId: string,
  sample: Sample,
  sequence: number,
  timestamp = new Date().toISOString(),
): Reading {
  return {
    anonymousId: spec.id,
    name: "metric",
    missionId,
    source: spec.id,
    metric: sample.metric,
    value: sample.value,
    unit: sample.unit,
    sequence,
    timestamp,
    properties: deviceProperties(spec),
  };
}

/**
 * Stateful generator for one device. Each call to `next` returns one reading
 * per metric (a dosimeter adds its cumulative dose to the dose rate). The
 * sequence counts messages, so it is unique per device until a restart.
 */
export function createSimulator(spec: DeviceSpec, options: { startedAt?: number; random?: () => number } = {}) {
  const startedAt = options.startedAt ?? Date.now();
  const random = options.random ?? Math.random;
  let sequence = 0;
  let doseMGy = spec.startDoseMGy ?? 0;
  let doseAt = startedAt;
  return {
    get sequence() {
      return sequence;
    },
    next(missionId: string, now = Date.now()): Reading[] {
      const samples: Sample[] = spec.channels.map((channel) => ({
        metric: channel.metric,
        unit: channel.unit,
        value: sampleChannel(channel, `${spec.id}:${channel.metric}`, now - startedAt, random),
      }));
      if (spec.kind === "dosimeter") {
        // The dosimeter integrates continuously, including between rare packets.
        const rate = samples.find((sample) => sample.metric === "radiation_dose_rate")?.value ?? 0;
        doseMGy += (rate / 1000) * (Math.max(0, now - doseAt) / HOUR_MS);
        doseAt = now;
        samples.push({ metric: "radiation_dose_cumulative", unit: "mGy", value: round(doseMGy, 4) });
      }
      const timestamp = new Date(now).toISOString();
      return samples.map((sample) => reading(spec, missionId, sample, sequence++, timestamp));
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Validates a telemetry message against its topic. Throws on any mismatch. */
export function parseReading(topic: string, payload: string): Reading {
  const parts = topic.split("/");
  if (parts.length !== 5 || parts[0] !== "missions" || parts[2] !== "devices" || parts[4] !== "telemetry") {
    throw new Error("Invalid telemetry topic");
  }
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    throw new Error("Invalid telemetry JSON");
  }
  if (!isRecord(data)) throw new Error("Invalid telemetry reading");
  const properties = data.properties ?? {};
  if (
    data.missionId !== parts[1] || data.source !== parts[3] || data.anonymousId !== parts[3] ||
    data.name !== "metric" || typeof data.metric !== "string" || !data.metric.length ||
    typeof data.unit !== "string" || !data.unit.length ||
    typeof data.value !== "number" || !Number.isFinite(data.value) ||
    !Number.isInteger(data.sequence) || (data.sequence as number) < 0 ||
    typeof data.timestamp !== "string" || !Number.isFinite(Date.parse(data.timestamp)) ||
    !isRecord(properties) ||
    (properties.deviceId !== undefined && properties.deviceId !== parts[3]) ||
    (properties.observationType === "health" &&
      (typeof properties.astronautId !== "string" || !properties.astronautId.length))
  ) {
    throw new Error("Invalid telemetry reading");
  }
  return { ...data, properties } as Reading;
}

export function topicPart(value: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error("IDs must contain 1-128 letters, digits, underscores or hyphens");
  return value;
}

export type HealthObservationBody = {
  astronautId: string;
  missionId: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: string;
  source: "simulated_device";
  synthetic: true;
  quality: string;
  deviceId: string;
  sequence: number;
  idempotencyKey: string;
  provenance: Record<string, unknown>;
};

export type IngestionRequest =
  | { path: "/telemetry"; body: Reading }
  | { path: "/health-observations"; body: HealthObservationBody };

/**
 * Health readings (wearables) become personal observations of the tagged crew
 * member; environment readings stay mission telemetry.
 */
export function ingestionRequest(data: Reading): IngestionRequest {
  const properties = data.properties;
  if (properties.observationType !== "health") return { path: "/telemetry", body: data };
  return {
    path: "/health-observations",
    body: {
      astronautId: String(properties.astronautId),
      missionId: data.missionId,
      metric: data.metric,
      value: data.value,
      unit: data.unit,
      measuredAt: data.timestamp,
      source: "simulated_device",
      synthetic: true,
      quality: typeof properties.quality === "string" ? properties.quality : "valid",
      deviceId: data.source,
      sequence: data.sequence,
      // The metric keeps the dosimeter's two messages of one packet distinct.
      idempotencyKey: `${data.missionId}:${data.source}:${data.metric}:${data.timestamp}:${data.sequence}`,
      provenance: properties,
    },
  };
}

/**
 * What the bridge does with an API response: retry outages and fixable
 * configuration errors, drop readings the API will never accept so one bad
 * message cannot stall the ordered MQTT session.
 */
export function deliveryOutcome(status: number): "delivered" | "retry" | "discard" {
  if ((status >= 200 && status < 300) || status === 409) return "delivered";
  if (status >= 500 || [401, 408, 425, 429].includes(status)) return "retry";
  return "discard";
}
