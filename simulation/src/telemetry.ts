export const healthProfiles = {
  heart_rate: { unit: "bpm", baseline: 72, amplitude: 6 },
  respiratory_rate: { unit: "/min", baseline: 16, amplitude: 2 },
  spo2: { unit: "%", baseline: 98, amplitude: 1 },
  blood_pressure: { unit: "mmHg", baseline: 118, amplitude: 5 },
  body_temperature: { unit: "°C", baseline: 36.7, amplitude: 0.2 },
  sleep_duration: { unit: "min", baseline: 420, amplitude: 30 },
  sleep_quality: { unit: "1–5", baseline: 3, amplitude: 1 },
  fatigue: { unit: "1–5", baseline: 3, amplitude: 1 },
  mood: { unit: "1–5", baseline: 3, amplitude: 1 },
  stress: { unit: "1–5", baseline: 3, amplitude: 1 },
  exercise_duration: { unit: "min", baseline: 45, amplitude: 10 },
  perceived_exertion: { unit: "1–10", baseline: 5, amplitude: 2 },
  recovery_hr_1min: { unit: "bpm", baseline: 24, amplitude: 4 },
  hydration: { unit: "mL", baseline: 250, amplitude: 0 },
  body_mass: { unit: "kg", baseline: 68.4, amplitude: 0.3 },
  radiation_dose_cumulative: { unit: "mGy", baseline: 0, amplitude: 0 },
  radiation_dose_rate: { unit: "µGy/h", baseline: 9.1, amplitude: 0.5 },
} as const;

const personalProfiles = Object.fromEntries(
  Object.entries(healthProfiles).map(([metric, sensor]) => [metric, { ...sensor, metric, interval: 5000 }]),
) as Record<keyof typeof healthProfiles, { metric: string; unit: string; baseline: number; amplitude: number; interval: number }>;

export const profiles = {
  oxygen: { metric: "oxygen_pressure", unit: "kPa", baseline: 91.4, amplitude: 1.2, interval: 2000 },
  temperature: { metric: "cabin_temperature", unit: "°C", baseline: 21.8, amplitude: 0.8, interval: 3000 },
  battery: { metric: "battery_charge", unit: "%", baseline: 85, amplitude: 5, interval: 5000 },
  co2: { metric: "co2", unit: "mmHg", baseline: 2.9, amplitude: 0.2, interval: 3000 },
  o2_partial_pressure: { metric: "o2_partial_pressure", unit: "kPa", baseline: 21.2, amplitude: 0.3, interval: 3000 },
  cabin_pressure: { metric: "cabin_pressure", unit: "kPa", baseline: 101.3, amplitude: 0.5, interval: 3000 },
  humidity: { metric: "humidity", unit: "%", baseline: 45, amplitude: 3, interval: 3000 },
  ambient_radiation_rate: { metric: "ambient_radiation_rate", unit: "µGy/h", baseline: 14.6, amplitude: 1, interval: 5000 },
  ...personalProfiles,
} as const;

export type Profile = keyof typeof profiles;

export function reading(deviceId: string, missionId: string, profile: Profile, sequence: number) {
  const sensor = profiles[profile];
  const rawValue = sensor.baseline + Math.sin(sequence / 20) * sensor.amplitude + (Math.random() - 0.5) * sensor.amplitude * 0.1;
  const value = ["sleep_quality", "fatigue", "mood", "stress", "perceived_exertion"].includes(profile)
    ? Math.round(rawValue) : Number(rawValue.toFixed(3));
  return {
    anonymousId: deviceId,
    name: "metric",
    missionId,
    source: deviceId,
    metric: sensor.metric,
    value: profile === "radiation_dose_cumulative" ? Number((sequence * sensor.interval / 3600000 * 9.1 / 1000).toFixed(9)) : value,
    unit: sensor.unit,
    sequence,
    timestamp: new Date().toISOString(),
    properties: {
      simulated: true, origin: "simulated_device", quality: "valid",
      ...(profile in healthProfiles ? { observationType: "health" } : { module: "habitat" }),
      ...(profile === "blood_pressure" ? { components: { systolic: value, diastolic: Number((value * 76 / 118).toFixed(1)) } } : {}),
    },
  };
}

export function parseReading(topic: string, payload: string) {
  const parts = topic.split("/");
  if (parts.length !== 5 || parts[0] !== "missions" || parts[2] !== "devices" || parts[4] !== "telemetry") throw new Error("Invalid telemetry topic");
  const data = JSON.parse(payload);
  if (!data || typeof data !== "object" ||
    data.missionId !== parts[1] || data.source !== parts[3] || data.anonymousId !== parts[3] ||
    data.name !== "metric" || typeof data.metric !== "string" || !data.metric.length ||
    typeof data.unit !== "string" || typeof data.value !== "number" || !Number.isFinite(data.value) ||
    !Number.isInteger(data.sequence) || data.sequence < 0 ||
    typeof data.timestamp !== "string" || !Number.isFinite(Date.parse(data.timestamp))) {
    throw new Error("Invalid telemetry reading");
  }
  return data;
}

export function topicPart(value: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error("IDs must contain 1-128 letters, digits, underscores or hyphens");
  return value;
}

export function ingestionRequest(data: ReturnType<typeof reading>) {
  if (!("observationType" in data.properties) || data.properties.observationType !== "health") return { path: "/telemetry", body: data };
  return {
    path: "/health-observations",
    body: {
      missionId: data.missionId, metric: data.metric, value: data.value, unit: data.unit,
      measuredAt: data.timestamp, source: "simulated_device", synthetic: true,
      quality: "valid", deviceId: data.source, sequence: data.sequence,
      idempotencyKey: `${data.missionId}:${data.source}:${data.timestamp}:${data.sequence}`,
      provenance: data.properties,
    },
  };
}
