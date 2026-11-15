/** Labels and units of the environment metrics a doctor may validate (models/mission-threshold.ts). */
export const THRESHOLD_LABELS: Record<string, string> = {
  co2: "CO₂",
  o2_partial_pressure: "Oxygen (partial pressure)",
  cabin_pressure: "Cabin pressure",
  cabin_temperature: "Temperature",
  humidity: "Humidity",
  ambient_radiation_rate: "Ambient radiation",
};

export const THRESHOLD_UNITS: Record<string, string> = {
  co2: "mmHg",
  o2_partial_pressure: "kPa",
  cabin_pressure: "kPa",
  cabin_temperature: "°C",
  humidity: "%",
  ambient_radiation_rate: "µGy/h",
};
