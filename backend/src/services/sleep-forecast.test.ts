import { expect, test } from "bun:test";
import { buildScenario, CREW } from "../seed/scenario";
import { DAY_MS } from "./metric-math";
import { sleepForecast } from "./sleep-forecast";

test("trains all five four-month sleep histories and predicts the next three nights", () => {
  const userIds = Object.fromEntries(CREW.map(c => [c.code, c.code]));
  const scenario = buildScenario({ now: new Date("2026-11-15T12:00:00Z"), userIds });
  for (const crew of CREW) {
    const history = scenario.rows.filter(row => row.userId === crew.code && row.name === "measurement" && row.metric === "sleep_duration" && row.value != null)
      .map(row => ({ at: new Date(row.occurredAt!).getTime(), value: row.value! }));
    const result = sleepForecast(history)!;
    expect(result).not.toBeNull();
    expect(result.points).toHaveLength(3);
    for (const point of result.points) {
      expect(point.lower).toBeLessThanOrEqual(point.value);
      expect(point.upper).toBeGreaterThanOrEqual(point.value);
      expect(Date.parse(point.at)).toBeGreaterThan(Math.max(...history.map(n => n.at)));
    }
    expect(result.evaluation.every(e => e.testSamples > 0 && Number.isFinite(e.testMaeMinutes))).toBe(true);
  }
});

test("rejects short and interrupted histories instead of treating gaps as nights", () => {
  const history = Array.from({ length: 150 }, (_, i) => ({ at: i * DAY_MS, value: 420 }));
  expect(sleepForecast(history.slice(0, 30))).toBeNull();
  expect(sleepForecast(history.filter((_, i) => i !== 120))).toBeNull();
  expect(sleepForecast(history)!.points.every(p => p.value === 420)).toBe(true);
});

test("held-out targets cannot change model selection or calibrated interval widths", () => {
  const history = Array.from({ length: 150 }, (_, i) => ({ at: i * DAY_MS, value: 420 + 20 * Math.sin(i / 4) }));
  const original = sleepForecast(history)!;
  const changed = sleepForecast(history.map((night, i) => ({ ...night, value: night.value + (i >= Math.floor(150 * .85) ? 100 : 0) })))!;
  for (let h = 0; h < 3; h++) {
    expect(changed.evaluation[h].candidates).toEqual(original.evaluation[h].candidates);
    const width = (point: { lower: number; upper: number }) => point.upper - point.lower;
    expect(Math.abs(width(changed.points[h]) - width(original.points[h]))).toBeLessThan(.21);
  }
});
