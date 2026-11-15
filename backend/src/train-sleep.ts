import { mkdir } from "node:fs/promises";
import { buildScenario, CREW } from "./seed/scenario";
import { sleepForecast } from "./services/sleep-forecast";

// Reproduce training without requiring a running database or changing seed rows.
const now = new Date();
const userIds = Object.fromEntries(CREW.map(c => [c.code, c.code]));
const scenario = buildScenario({ now, userIds });
const results = CREW.map(crew => {
  const observations = scenario.rows.filter(row => row.userId === crew.code && row.metric === "sleep_duration" && row.name === "measurement" && row.value != null)
    .map(row => ({ at: new Date(row.occurredAt!).getTime(), value: row.value! }));
  const trained = sleepForecast(observations, 3);
  if (!trained) throw new Error(`Insufficient daily sleep history for ${crew.code}`);
  return { crew: crew.code, ...trained };
});
const directory = new URL("../../ml/artifacts/sleep_duration/", import.meta.url);
await mkdir(directory, { recursive: true });
await Bun.write(new URL("evaluation.json", directory), JSON.stringify({ generatedAt: now.toISOString(), source: "4-month synthetic seed scenario (5 crew members)", unit: "min", results }, null, 2) + "\n");
console.log(`Trained and evaluated ${results.length} personal sleep models. Report: ml/artifacts/sleep_duration/evaluation.json`);
