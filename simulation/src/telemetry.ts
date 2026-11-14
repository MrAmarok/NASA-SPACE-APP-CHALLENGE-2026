export const profiles = {
  oxygen: { metric: "oxygen_pressure", unit: "kPa", baseline: 91.4, amplitude: 1.2, interval: 2000 },
  temperature: { metric: "cabin_temperature", unit: "C", baseline: 21.8, amplitude: 0.8, interval: 3000 },
  battery: { metric: "battery_charge", unit: "%", baseline: 85, amplitude: 5, interval: 5000 },
} as const;

export type Profile = keyof typeof profiles;

export function reading(deviceId: string, missionId: string, profile: Profile, sequence: number) {
  const sensor = profiles[profile];
  return {
    anonymousId: deviceId,
    name: "metric",
    missionId,
    source: deviceId,
    metric: sensor.metric,
    value: Number((sensor.baseline + Math.sin(sequence / 20) * sensor.amplitude + (Math.random() - 0.5) * sensor.amplitude * 0.1).toFixed(3)),
    unit: sensor.unit,
    sequence,
    timestamp: new Date().toISOString(),
    properties: { simulated: true, quality: "nominal" },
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
