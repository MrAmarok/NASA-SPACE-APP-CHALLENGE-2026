import assert from "node:assert/strict";
import { test } from "node:test";
import { Children, isValidElement } from "react";
import type { Forecast, SleepNight } from "@/lib/types";
import { SleepChart } from "./sleep-chart";
import { groupNightsByWeek, plotMax, SleepWeekBars, weekRangeLabel, type SleepWeek } from "./week-bars";
import { sleepTrendDomain, sleepTrendTicks } from "./sleep-trend";

const night = (date: string, durationMin: number | null): SleepNight => ({
  date,
  durationMin,
  bedAt: null,
  wakeAt: null,
  perceivedQuality: null,
  origin: "simulated_device",
  source: "Watch",
});

const forecast = (points: Forecast["points"]): Forecast => ({
  metric: "sleep_duration",
  experimental: true,
  method: "linear_regression",
  trainingWindow: "14 nights",
  horizon: points.length,
  generatedAt: "2026-11-14T06:00:00Z",
  points,
});

/** 30 nights ending Saturday 14 nov. 2026. */
const month = Array.from({ length: 30 }, (_, i) =>
  night(new Date(Date.parse("2026-10-16T05:00:00Z") + i * 86_400_000).toISOString(), 400 + (i % 5) * 10),
);

test("a month of nights is laid out on Monday-to-Sunday weeks, partial at both ends", () => {
  const weeks = groupNightsByWeek(month);
  assert.deepEqual(weeks.map((w) => w.slots.length), [3, 7, 7, 7, 6]);
  // 16 oct. is a Friday: the first block is Friday–Sunday, the next ones start on Monday.
  assert.equal(new Date(weeks[0].start).getUTCDay(), 5);
  for (const w of weeks.slice(1)) assert.equal(new Date(w.start).getUTCDay(), 1, "weeks start on Monday");
  // 14 nov. is a Saturday: the last block stops there.
  assert.equal(new Date(weeks.at(-1)!.end).getUTCDay(), 6);
  assert.equal(weeks.reduce((n, w) => n + w.observed, 0), 30);
  assert.equal(weekRangeLabel(weeks[0]), "16–18 oct.");
  assert.equal(weekRangeLabel(weeks[3]), "2–8 nov.");
});

test("a day without any night inside the period is an explicit absence", () => {
  const weeks = groupNightsByWeek([night("2026-11-09T05:00:00Z", 420), night("2026-11-11T05:00:00Z", 400)]);
  assert.deepEqual(
    weeks[0].slots.map((s) => (s.kind === "night" ? s.durationMin : s.kind)),
    [420, null, 400],
  );
  assert.equal(weeks[0].meanMin, 410);
});

test("the weekly mean ignores missing nights and is null for a week without data", () => {
  const weeks = groupNightsByWeek([
    night("2026-11-09T05:00:00Z", 300),
    night("2026-11-10T05:00:00Z", null),
    night("2026-11-11T05:00:00Z", 400),
  ]);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].meanMin, 350);
  assert.equal(weeks[0].observed, 2);
  assert.equal(weekRangeLabel(weeks[0]), "9–11 nov.");

  const onlyForecast = groupNightsByWeek([], [{ at: "2026-11-16T05:00:00Z", value: 280, lower: 260, upper: 300 }]);
  assert.equal(onlyForecast[0].meanMin, null);
});

test("forecast nights fill the coming days, an observed night always wins over a forecast", () => {
  const weeks = groupNightsByWeek(
    [night("2026-11-14T05:00:00Z", 312)],
    [
      { at: "2026-11-14T05:00:00Z", value: 350, lower: 330, upper: 370 },
      { at: "2026-11-15T05:00:00Z", value: 282, lower: 261, upper: 303 },
      { at: "2026-11-16T05:00:00Z", value: 276, lower: 246, upper: 306 },
    ],
  );
  assert.equal(weeks.length, 2);
  assert.deepEqual(weeks[0].slots.map((s) => s.kind), ["night", "forecast"]);
  assert.equal(weeks[1].slots[0].kind, "forecast");
  assert.equal(weeks[0].meanMin, 312, "forecasts never count in the weekly mean");
  assert.equal(weekRangeLabel(weeks[1]), "16 nov.");
});

test("the plot is at least 8 h tall and grows to the next full hour", () => {
  assert.equal(plotMax(groupNightsByWeek(month)), 480);
  assert.equal(plotMax(groupNightsByWeek([night("2026-11-14T05:00:00Z", 545)])), 600);
});

test("the sleep card renders every week of the period with unique slot keys", () => {
  const chart = SleepChart({
    nights: month,
    forecast: forecast([{ at: "2026-11-15T05:00:00Z", value: 282, lower: 261, upper: 303 }]),
    referenceMin: 410,
    personalLowMin: 380,
  });
  const plot = Children.toArray(chart.props.children).find(
    (child) => isValidElement(child) && child.type === SleepWeekBars,
  );
  assert.ok(isValidElement<{ weeks: SleepWeek[] }>(plot));
  assert.equal(plot.props.weeks.length, 5);
  for (const w of plot.props.weeks) {
    const keys = w.slots.map((s) => s.date);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test("the dashboard sleep line keeps every night and the habit inside whole-hour bounds", () => {
  const values = month.flatMap((n) => (n.durationMin != null ? [n.durationMin] : []));
  const domain = sleepTrendDomain([300, 450], 410);
  assert.deepEqual(domain, [240, 540]);
  assert.deepEqual(sleepTrendTicks(domain), [360, 480]);
  assert.deepEqual(sleepTrendTicks([300, 480]), [360, 420, 480]);
  const [lo, hi] = sleepTrendDomain(values, 410);
  assert.ok(lo <= Math.min(...values) && hi >= Math.max(...values));
  assert.equal(lo % 60, 0);
  assert.equal(hi % 60, 0);
  assert.deepEqual(sleepTrendTicks([120, 600]), [240, 360, 480, 600]);
});
