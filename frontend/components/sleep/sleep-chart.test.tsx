import assert from "node:assert/strict";
import { test } from "node:test";
import { Children, isValidElement } from "react";
import { CategoryBarChart, type CategoryBar } from "../category/chart";
import { SleepChart } from "./sleep-chart";

test("observed and forecast bars with the same date have distinct keys in both chart rows", () => {
  const date = "2026-11-14";
  const chart = SleepChart({
    nights: [{ date, durationMin: 360, bedAt: null, wakeAt: null, perceivedQuality: null, origin: "simulated_device", source: "Watch" }],
    forecast: {
      metric: "sleep_duration", experimental: true, method: "linear_regression",
      trainingWindow: "14 nights", horizon: 1, generatedAt: date,
      points: [{ at: date, value: 350, lower: 330, upper: 370 }],
    },
    referenceMin: 410,
    personalLowMin: 380,
  });
  const plot = Children.toArray(chart.props.children).find(
    (child) => isValidElement(child) && child.type === CategoryBarChart,
  );
  assert.ok(isValidElement<{ bars: CategoryBar[]; max: number; height: number; label: string }>(plot));
  assert.equal(plot.props.bars.length, 2);
  const figure = CategoryBarChart(plot.props);
  for (const row of Children.toArray(figure.props.children)) {
    assert.ok(isValidElement<{ children: React.ReactNode }>(row));
    const keys = Children.toArray(row.props.children).filter(isValidElement).map((child) => child.key);
    assert.equal(new Set(keys).size, keys.length);
  }
});
