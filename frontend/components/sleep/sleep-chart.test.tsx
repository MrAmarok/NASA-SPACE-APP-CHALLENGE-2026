import assert from "node:assert/strict";
import { test } from "node:test";
import { Children, isValidElement } from "react";
import type { Forecast, SleepNight } from "@/lib/types";
import { LastNightChart } from "./last-night-chart";
import { SleepChart } from "./sleep-chart";
import { SleepLineChart } from "./sleep-line-chart";
import {
  clockLabel,
  DAILY_LABELS_MAX,
  groupNightsByWeek,
  lastNightModel,
  sleepLineDomain,
  sleepLineModel,
  sleepLineTicks,
  sinceNoon,
  slotX,
  valueY,
  weekRangeLabel,
} from "./sleep-weeks";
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

/** 30 nights ending Saturday, Nov 14, 2026. */
const month = Array.from({ length: 30 }, (_, i) =>
  night(new Date(Date.parse("2026-10-16T05:00:00Z") + i * 86_400_000).toISOString(), 400 + (i % 5) * 10),
);

test("a month of nights is laid out on Monday-to-Sunday weeks, partial at both ends", () => {
  const weeks = groupNightsByWeek(month);
  assert.deepEqual(weeks.map((w) => w.slots.length), [3, 7, 7, 7, 6]);
  // Oct 16 is a Friday: the first block is Friday–Sunday, the next ones start on Monday.
  assert.equal(new Date(weeks[0].start).getUTCDay(), 5);
  for (const w of weeks.slice(1)) assert.equal(new Date(w.start).getUTCDay(), 1, "weeks start on Monday");
  // Nov 14 is a Saturday: the last block stops there.
  assert.equal(new Date(weeks.at(-1)!.end).getUTCDay(), 6);
  assert.equal(weeks.reduce((n, w) => n + w.observed, 0), 30);
  assert.equal(weekRangeLabel(weeks[0]), "Oct 16–18");
  assert.equal(weekRangeLabel(weeks[2]), "Oct 26–Nov 1");
  assert.equal(weekRangeLabel(weeks[3]), "Nov 2–8");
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
  assert.equal(weekRangeLabel(weeks[0]), "Nov 9–11");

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
  assert.equal(weekRangeLabel(weeks[1]), "Nov 16");
});

test("the hour axis fits nights, forecast band, weekly means and habit, in whole hours", () => {
  const model = sleepLineModel(
    [night("2026-11-13T05:00:00Z", 330), night("2026-11-14T05:00:00Z", 395)],
    [{ at: "2026-11-15T05:00:00Z", value: 380, lower: 320, upper: 440 }],
    470,
  );
  const [lo, hi] = model.domain;
  assert.equal(lo % 60, 0);
  assert.equal(hi % 60, 0);
  assert.ok(lo <= 320 - 45 && hi >= 470 + 45, `${lo}–${hi} leaves air around 320 and 470`);
  assert.equal(model.ticks[0], lo, "the bottom tick is the X axis");
  assert.equal(model.ticks.at(-1), hi);
  // Not anchored on zero: a 6–7 h month is not crushed at the top of a 0–8 h scale.
  assert.deepEqual(sleepLineDomain([380, 420]), [300, 480]);
  assert.deepEqual(sleepLineDomain([200, 560]), [120, 720], "2 h ticks: the top stays on a tick");
  assert.deepEqual(sleepLineTicks([180, 540]), [180, 240, 300, 360, 420, 480, 540], "hourly up to 6 h");
  assert.deepEqual(sleepLineTicks([300, 480]), [300, 360, 420, 480]);
  assert.deepEqual(sleepLineTicks([120, 600]), [120, 240, 360, 480, 600]);
});

test("days sit in the middle of equal bands; weeks keep their own span", () => {
  const model = sleepLineModel(month, [], 410);
  assert.equal(model.slots.length, 30);
  assert.equal(slotX(0, 30), 100 / 60);
  assert.equal(slotX(29, 30), 100 - 100 / 60);
  assert.deepEqual(
    model.weekSpans.map(({ from, to }) => to - from + 1),
    [3, 7, 7, 7, 6],
  );
  assert.equal(model.lastObserved, 29);
  assert.equal(valueY(model.domain[0], model.domain), 100);
  assert.equal(valueY(model.domain[1], model.domain), 0);
});

test("day labels under the axis: every day for short periods, Mondays beyond", () => {
  assert.equal(sleepLineModel(month.slice(-14), [], 410).xLabels, "daily");
  assert.equal(sleepLineModel(month.slice(-DAILY_LABELS_MAX), [], 410).xLabels, "daily");
  assert.equal(sleepLineModel(month, [], 410).xLabels, "mondays");
});

test("the day axis holds exactly the period's nights; the forecast gets its own panel", () => {
  const week = month.slice(-7);
  const points = [
    { at: "2026-11-14T05:00:00Z", value: 350, lower: 330, upper: 370 },
    { at: "2026-11-15T05:00:00Z", value: 380, lower: 320, upper: 440 },
    { at: "2026-11-16T05:00:00Z", value: 370, lower: 300, upper: 450 },
  ];
  const model = sleepLineModel(week, points, 410);
  assert.equal(model.slots.length, 7, "7 days for the 7-day view");
  assert.ok(model.slots.every((s) => s.kind === "night"));
  assert.deepEqual(
    model.ahead.map((p) => p.at),
    ["2026-11-15T05:00:00Z", "2026-11-16T05:00:00Z"],
    "only forecast nights after the period",
  );
  assert.ok(model.domain[0] <= 300 - 45 && model.domain[1] >= 450, "the forecast band stays on the shared hour scale");
});

test("the last observed night is the end value, even when the last day is missing", () => {
  const model = sleepLineModel(
    [night("2026-11-13T05:00:00Z", 330), night("2026-11-14T05:00:00Z", null)],
    [{ at: "2026-11-15T05:00:00Z", value: 380, lower: 320, upper: 440 }],
    410,
  );
  assert.equal(model.lastObserved, 0);
  assert.deepEqual(model.slots.map((s) => s.kind), ["night", "night"]);
  assert.equal(model.ahead.length, 1);
});

const timed = (date: string, bedAt: string, wakeAt: string, durationMin: number): SleepNight => ({
  ...night(date, durationMin),
  bedAt,
  wakeAt,
});

test("24 h: last night on a clock axis that crosses midnight, against the usual window", () => {
  assert.equal(sinceNoon("2026-11-14T22:30:00Z"), 630);
  assert.equal(sinceNoon("2026-11-15T06:00:00Z"), 1080);
  assert.equal(clockLabel(630), "22:30");
  assert.equal(clockLabel(1080), "06:00");

  const previous = [
    timed("2026-11-13T07:00:00Z", "2026-11-12T23:00:00Z", "2026-11-13T07:00:00Z", 480),
    timed("2026-11-14T07:00:00Z", "2026-11-14T00:00:00Z", "2026-11-14T07:00:00Z", 420),
  ];
  const model = lastNightModel(timed("2026-11-15T06:00:00Z", "2026-11-15T00:30:00Z", "2026-11-15T06:00:00Z", 330), previous, 450);
  assert.equal(model.kind, "clock");
  if (model.kind !== "clock") return;
  assert.equal(clockLabel(model.bed), "00:30");
  assert.equal(clockLabel(model.wake), "06:00");
  assert.deepEqual(model.usual && [clockLabel(model.usual.bed), clockLabel(model.usual.wake), model.usual.nights], ["23:30", "07:00", 2]);
  assert.ok(model.domain[0] <= model.usual!.bed - 60 && model.domain[1] >= model.usual!.wake + 60, "an hour of air on both sides");
  assert.equal(model.ticks[0], model.domain[0]);
});

test("24 h without bed / wake times: hours slept from zero", () => {
  const model = lastNightModel(night("2026-11-15T06:00:00Z", 330), [], 450);
  assert.equal(model.kind, "duration");
  assert.deepEqual(model.domain, [0, 540]);
});

test("the 24 h card shows the last night, not days", () => {
  const card = SleepChart({ nights: month.slice(-7), forecast: forecast([]), period: "24h", referenceMin: 410, personalLowMin: 380 });
  const children = Children.toArray(card.props.children);
  assert.ok(children.some((c) => isValidElement(c) && c.type === LastNightChart));
  assert.ok(!children.some((c) => isValidElement(c) && c.type === SleepLineChart));
});

test("the sleep card charts every night of the period as a line with its forecast", () => {
  const points = [{ at: "2026-11-15T05:00:00Z", value: 282, lower: 261, upper: 303 }];
  const chart = SleepChart({ nights: month, forecast: forecast(points), referenceMin: 410, personalLowMin: 380 });
  const plot = Children.toArray(chart.props.children).find(
    (child) => isValidElement(child) && child.type === SleepLineChart,
  );
  assert.ok(isValidElement<{ nights: SleepNight[]; forecast: Forecast["points"] }>(plot));
  assert.equal(plot.props.nights.length, 30);
  assert.deepEqual(plot.props.forecast, points);
  const model = sleepLineModel(plot.props.nights, plot.props.forecast, 410);
  const keys = model.slots.map((s) => s.date);
  assert.equal(new Set(keys).size, keys.length, "unique day keys");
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
