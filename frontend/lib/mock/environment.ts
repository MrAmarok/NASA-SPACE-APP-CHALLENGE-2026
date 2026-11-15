import type { EnvironmentReading, ModuleStatus, RadiationStatus, SeriesPoint } from "../types";

export const environmentLatest: EnvironmentReading[] = [
  { metric: "co2", label: "CO₂", value: 2.9, unit: "mmHg", at: "2026-11-14T14:05:00Z", avg24h: 2.8, module: "Habitat", origin: "simulated_device", quality: "valid" },
  { metric: "o2_partial_pressure", label: "Oxygen", value: 21.3, unit: "kPa", at: "2026-11-14T14:05:00Z", avg24h: 21.2, module: "Habitat", origin: "simulated_device", quality: "valid" },
  { metric: "cabin_pressure", label: "Pressure", value: 101.2, unit: "kPa", at: "2026-11-14T14:05:00Z", avg24h: 101.2, module: "Habitat", origin: "simulated_device", quality: "valid" },
  { metric: "cabin_temperature", label: "Temperature", value: 22.1, unit: "°C", at: "2026-11-14T14:05:00Z", avg24h: 22.0, module: "Habitat", origin: "simulated_device", quality: "valid" },
  { metric: "humidity", label: "Humidity", value: 45, unit: "%", at: "2026-11-14T14:05:00Z", avg24h: 46, module: "Habitat", origin: "simulated_device", quality: "valid" },
];

/** CO₂ over the last 24 h (hourly, Habitat module). */
export const co2Series24h: SeriesPoint[] = [
  2.7, 2.7, 2.8, 2.9, 3.0, 3.1, 3.0, 2.9, 2.8, 2.7, 2.6, 2.5, 2.5, 2.6, 2.6, 2.7, 2.8, 2.9, 3.0, 2.9, 2.8, 2.8, 2.9, 2.9, 2.9,
].map((value, i) => ({
  at: new Date(Date.parse("2026-11-13T14:00:00Z") + i * 3600_000).toISOString(),
  value,
}));

export const modules: ModuleStatus[] = [
  { module: "laboratory", label: "Laboratory", sensorId: "ENV-LAB-1", simulated: true, status: "nominal", lastReadingAt: "2026-11-14T14:05:00Z", values: { co2: 2.9, temperature: 22.4, humidity: 44 } },
  { module: "habitat", label: "Habitat", sensorId: "ENV-HAB-1", simulated: true, status: "nominal", lastReadingAt: "2026-11-14T14:05:00Z", values: { co2: 2.8, temperature: 22.1, humidity: 45 } },
  { module: "node_2", label: "Node 2", sensorId: "ENV-N2-1", simulated: true, status: "nominal", lastReadingAt: "2026-11-14T14:05:00Z", values: { co2: 3.0, temperature: 21.8, humidity: 47 } },
  { module: "airlock", label: "Airlock", sensorId: "ENV-SAS-1", simulated: true, status: "partial", lastReadingAt: "2026-11-14T11:20:00Z", values: { co2: null, temperature: 19.6, humidity: null } },
];

export const radiation: RadiationStatus = {
  cumulativeDoseMGy: 18.4,
  since: "2026-10-03T00:44:00Z",
  missionDay: 42,
  doseRateUGyH: 9.1,
  dailyAvgMGy: 0.44,
  dosimeter: { id: "DP-01", status: "weak_signal", lastPacketAt: "2026-11-14T13:58:00Z" },
  ambientRateUGyH: 14.6,
};

/** Cumulative personal dose per mission day (day 1 → day 42). */
export const radiationCumulative: SeriesPoint[] = Array.from({ length: 42 }, (_, i) => ({
  at: new Date(Date.parse("2026-10-03T00:00:00Z") + i * 86400_000).toISOString(),
  value: Math.round(((i + 1) * 18.4) / 42 * 100) / 100,
}));

/** Validated alert thresholds: none configured yet — the onboard doctor validates them (docs §8.7). */
export const thresholds: never[] = [];
