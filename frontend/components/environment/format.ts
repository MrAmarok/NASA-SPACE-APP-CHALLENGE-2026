import { formatNumber } from "@/lib/format";
import type { EnvironmentReading, MetricKey, ModuleStatus, SeriesPoint } from "@/lib/types";

/** Decimals shown per environment metric (humidity is an integer percentage). */
const DIGITS: Partial<Record<MetricKey, number>> = { humidity: 0 };

export function formatEnvValue(metric: MetricKey, value: number): string {
  return formatNumber(value, DIGITS[metric] ?? 1);
}

/** Latest ISO timestamp of a list (null entries ignored). */
export function latestOf(isos: (string | null)[]): string | null {
  const valid = isos.filter((v): v is string => v != null);
  if (!valid.length) return null;
  return valid.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b));
}

/** avg / min / max of a series, ignoring missing points. */
export function seriesStats(points: SeriesPoint[]) {
  const values = points.map((p) => p.value).filter((v): v is number => v != null);
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return { avg: sum / values.length, min: Math.min(...values), max: Math.max(...values) };
}

/** Problems first (offline, then partial), then nominal modules, keeping the API order otherwise. */
const MODULE_RANK: Record<ModuleStatus["status"], number> = { offline: 0, partial: 1, nominal: 2 };

export function sortModules(modules: ModuleStatus[]): ModuleStatus[] {
  return [...modules].sort((a, b) => MODULE_RANK[a.status] - MODULE_RANK[b.status]);
}

type ModuleValueKey = keyof ModuleStatus["values"];

const MODULE_VALUES: { key: ModuleValueKey; name: string; unit: string; digits: number; feminine: boolean }[] = [
  { key: "co2", name: "CO₂", unit: "mmHg", digits: 1, feminine: false },
  { key: "temperature", name: "température", unit: "°C", digits: 1, feminine: true },
  { key: "humidity", name: "humidité", unit: "%", digits: 0, feminine: true },
];

/** "2,9 mmHg · 22,4 °C · 44 %" — compact line for a module where every value is present. */
export function moduleValuesLine(values: ModuleStatus["values"]): string {
  return MODULE_VALUES.map((m) => {
    const v = values[m.key];
    return v == null ? "—" : `${formatNumber(v, m.digits)} ${m.unit}`;
  }).join(" · ");
}

/**
 * Plain-language line for a module with missing values, shown as an absence:
 * "CO₂ et humidité absents · température 19,6 °C".
 */
export function moduleAbsenceLine(values: ModuleStatus["values"]): string {
  const missing = MODULE_VALUES.filter((m) => values[m.key] == null);
  const present = MODULE_VALUES.filter((m) => values[m.key] != null);
  if (!missing.length) return moduleValuesLine(values);
  if (!present.length) return "Aucune valeur reçue";

  const names = missing.map((m) => m.name);
  const joined = names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0];
  const allFeminine = missing.every((m) => m.feminine);
  const adjective = `absent${allFeminine ? "e" : ""}${missing.length > 1 ? "s" : ""}`;
  const capitalised = joined.charAt(0).toUpperCase() + joined.slice(1);

  const rest = present.map((m) => `${m.name} ${formatNumber(values[m.key] as number, m.digits)} ${m.unit}`);
  return [`${capitalised} ${adjective}`, ...rest].join(" · ");
}

/** Channels of a module line: `ModuleStatus.values` key → environment metric. */
const MODULE_CHANNELS: { key: ModuleValueKey; metric: MetricKey }[] = [
  { key: "co2", metric: "co2" },
  { key: "temperature", metric: "cabin_temperature" },
  { key: "humidity", metric: "humidity" },
];

const isValidReading = (r: EnvironmentReading) => r.quality === "valid" && r.value != null;

/**
 * A module with the readings received live since the page was rendered (`fresh`: the newest
 * reading per metric of this module, newer than its `lastReadingAt`). A fresh invalid reading
 * is an absence. The status follows the mission server's rule (backend `modules()`): no valid
 * channel = offline, a channel lost = partial; a fresh valid reading means the module reports
 * again (nominal once every channel has a value, partial otherwise).
 */
export function withFreshReadings(m: ModuleStatus, fresh: EnvironmentReading[]): ModuleStatus {
  if (!fresh.length) return m;
  const values = { ...m.values };
  let lost = false;
  for (const { key, metric } of MODULE_CHANNELS) {
    const reading = fresh.find((r) => r.metric === metric);
    if (!reading) continue;
    const valid = isValidReading(reading);
    values[key] = valid ? reading.value : null;
    lost ||= !valid;
  }
  const present = MODULE_CHANNELS.filter(({ key }) => values[key] != null).length;
  const reporting = fresh.some(isValidReading);

  let status = m.status;
  if (present === 0) status = "offline";
  else if (status === "nominal") status = lost ? "partial" : "nominal";
  else if (reporting) status = present === MODULE_CHANNELS.length ? "nominal" : "partial";

  const lastReadingAt = latestOf([m.lastReadingAt, ...fresh.filter(isValidReading).map((r) => r.at)]);
  return { ...m, values, status, lastReadingAt };
}
