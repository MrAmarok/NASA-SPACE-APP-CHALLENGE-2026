/** Environment metrics a mission threshold may cover (the environment export metrics). */
export const THRESHOLD_METRICS = [
  "co2",
  "o2_partial_pressure",
  "cabin_pressure",
  "cabin_temperature",
  "humidity",
  "ambient_radiation_rate",
] as const;

export type ThresholdMetric = (typeof THRESHOLD_METRICS)[number];

export type ThresholdInput = {
  metric: string;
  low: number;
  high: number;
  note?: string;
};

/** Returns a validation error, or null when the threshold is consistent. */
export function validateThreshold(input: ThresholdInput): string | null {
  if (!(THRESHOLD_METRICS as readonly string[]).includes(input.metric)) return "metric";
  if (!Number.isFinite(input.low) || !Number.isFinite(input.high)) return "bounds";
  if (input.low >= input.high) return "order";
  return null;
}

/** JSON shape served by the API. */
export type MissionThresholdJSON = {
  id: string;
  metric: string;
  low: number;
  high: number;
  note: string | null;
  validatedBy: string;
  validatedAt: string;
};
