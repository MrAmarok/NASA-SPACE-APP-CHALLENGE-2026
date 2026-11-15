/**
 * Scales of the large vital trend chart: round Y ticks, day / hour labels at their points.
 * Run with `bun test lib/chart-scale.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bucketMs, fillPeriod, indexX, niceScale, startsEmpty, thinTicks, timeTicks, zeroBasedScale } from "./chart-scale";

test("round Y ticks with air around the data and the usual range", () => {
  // Heart rate 60–84 with a usual range 62–78: was 57 · 72 · 87.
  const hr = niceScale(60, 84);
  assert.deepEqual(hr.ticks, [50, 60, 70, 80, 90]);
  assert.deepEqual(hr.domain, [50, 90]);
  // SpO₂ 97–99: whole percents.
  assert.deepEqual(niceScale(97, 99).ticks, [96, 97, 98, 99, 100]);
  // Blood pressure 117–120 mmHg: 1 mmHg steps.
  assert.deepEqual(niceScale(117, 120).ticks, [116, 117, 118, 119, 120, 121]);
  // Breathing rate 12–16 /min.
  const br = niceScale(12, 16);
  assert.ok(br.domain[0] < 12 && br.domain[1] > 16);
  assert.ok(br.ticks.length >= 3 && br.ticks.length <= 9);
  // Values measured in whole units keep whole-unit ticks, however close they are.
  assert.deepEqual(niceScale(127, 128, { minStep: 1 }).ticks, [126, 127, 128, 129]);
  // A flat series still gets a usable scale.
  const flat = niceScale(70, 70);
  assert.ok(flat.domain[0] < 70 && flat.domain[1] > 70);
});

const hourly = (from: string, hours: number) =>
  Array.from({ length: hours }, (_, i) => ({ at: new Date(Date.parse(from) + i * 3_600_000).toISOString() }));

test("totals start at zero with round ticks; small charts keep at most 3 ticks", () => {
  // Exercise: goal 60 → max 90, or a 113-minute day (was 113 · 56.5 · 0).
  assert.deepEqual(zeroBasedScale(90).ticks, [0, 50, 100]);
  assert.deepEqual(zeroBasedScale(113).ticks, [0, 50, 100, 150]);
  assert.equal(zeroBasedScale(113).domain[0], 0);
  // A small chart asks for ~2 gaps: evenly spaced ticks (was 50 · 65 · 75).
  const compact = niceScale(52, 68, { minStep: 1, intervals: 2 }).ticks;
  assert.ok(compact.length >= 3 && compact.length <= 4, String(compact));
  assert.ok(compact.every((t, i) => i === 0 || t - compact[i - 1] === compact[1] - compact[0]), "even steps");
});

test("7 days: one label per day, at that day's first point — no day skipped", () => {
  const points = hourly("2026-11-08T12:00:00Z", 7 * 24);
  const ticks = timeTicks(points, "7d");
  assert.deepEqual(
    ticks.map((t) => t.at.slice(0, 10)),
    ["2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"],
  );
  assert.equal(ticks[1].index, 12, "Nov 9 starts at the 13th hourly point");
  assert.equal(indexX(ticks[1].index, points.length), (12 / (points.length - 1)) * 100);
});

test("a partial first day gives way to the full day right after it", () => {
  // 2 points on Nov 8, then whole days: "Nov 8" would touch "Nov 9".
  const points = hourly("2026-11-08T22:00:00Z", 2 + 7 * 24);
  const ticks = thinTicks(timeTicks(points, "7d"), points.length);
  assert.equal(ticks[0].at.slice(0, 10), "2026-11-09");
  assert.equal(ticks.length, 7);
});

test("30 days with 8 days of readings: the axis is 30 days, the first 22 are explicit gaps", () => {
  assert.equal(bucketMs("1d"), 86_400_000);
  assert.equal(bucketMs("3h"), 3 * 3_600_000);
  assert.equal(bucketMs("weekly"), null);
  const days = Array.from({ length: 8 }, (_, i) => ({
    at: new Date(Date.parse("2026-11-08T00:00:00Z") + i * 86_400_000).toISOString(),
    value: 70 + i,
  }));
  const { points, dataFrom } = fillPeriod(days, { period: "30d", bucket: "1d", now: "2026-11-15T11:14:00Z" });
  assert.equal(points.length, 30);
  assert.equal(points[0].at.slice(0, 10), "2026-10-17");
  assert.equal(points.at(-1)!.at.slice(0, 10), "2026-11-15");
  assert.equal(points.filter((p) => p.value == null).length, 22);
  assert.equal(points[22].value, 70, "Nov 8 sits at its own day, not at the start");
  assert.equal(dataFrom?.slice(0, 10), "2026-11-08");
  assert.equal(startsEmpty(points), true);
  // 7 days of 3 h buckets: 56 slots; unknown bucket: points as they are.
  assert.equal(fillPeriod([], { period: "7d", bucket: "3h", now: "2026-11-15T11:14:00Z" }).points.length, 56);
  // A series that does not state its bucket (demo data): the spacing of its points.
  assert.equal(fillPeriod(days, { period: "30d", now: "2026-11-15T11:14:00Z" }).points.length, 30);
  assert.equal(fillPeriod([days[0]], { period: "30d", now: "2026-11-15T11:14:00Z" }).points.length, 1);
});

test("30 days: Mondays only; 24 h: every 3 hours", () => {
  const month = Array.from({ length: 30 }, (_, i) => ({ at: new Date(Date.parse("2026-10-17T00:00:00Z") + i * 86_400_000).toISOString() }));
  const mondays = timeTicks(month, "30d");
  assert.ok(mondays.length >= 4 && mondays.every((t) => new Date(t.at).getUTCDay() === 1));

  const day = hourly("2026-11-14T12:00:00Z", 24);
  const hours = timeTicks(day, "24h").map((t) => t.at.slice(11, 13));
  assert.deepEqual(hours, ["12", "15", "18", "21", "00", "03", "06", "09"]);
});
