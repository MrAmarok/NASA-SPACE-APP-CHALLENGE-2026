import assert from "node:assert/strict";
import { test } from "node:test";
import { periodDays, periodHref, pointsForPeriod, sampleValues, selectedPeriod } from "./period";

test("period links preserve other filters and replace the previous selection", () => {
  assert.equal(periodHref("/vitals", "module=habitat&period=7d", "30d"), "/vitals?module=habitat&period=30d");
});

test("each screen accepts only its supported periods", () => {
  const options = ["24h", "7d", "30d"] as const;
  for (const period of options) assert.equal(selectedPeriod(period, options, "7d"), period);
  for (const value of [undefined, "invalid", "14d", ["24h", "30d"]]) {
    assert.equal(selectedPeriod(value, options, "7d"), "7d");
  }
});

test("periods select the right sleep and exercise window", () => {
  assert.deepEqual(["today", "24h", "7d", "14d", "30d"].map((period) => periodDays(period as Parameters<typeof periodDays>[0])), [1, 1, 7, 14, 30]);
});

test("offline charts exclude observations outside the selected window", () => {
  const points = Array.from({ length: 56 }, (_, i) => ({ at: new Date(Date.UTC(2026, 10, 1) + i * 3 * 3600_000).toISOString(), value: i }));
  assert.equal(pointsForPeriod(points, "24h").length, 8);
  assert.equal(pointsForPeriod(points, "7d").length, 56);
  assert.equal(pointsForPeriod(points, "30d").length, 56);
  assert.deepEqual(pointsForPeriod([], "24h"), []);
});

test("sparklines cover the whole selected window instead of only its last points", () => {
  const values = Array.from({ length: 56 }, (_, i) => i);
  const sampled = sampleValues(values);
  assert.equal(sampled.length, 12);
  assert.equal(sampled[0], 0);
  assert.equal(sampled.at(-1), 55);
  assert.deepEqual(sampleValues([1, 2]), [1, 2]);
});
