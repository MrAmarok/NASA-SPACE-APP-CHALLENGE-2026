import { describe, expect, test } from "bun:test";
import {
  bucketSamples,
  DAY_MS,
  HOUR_MS,
  linearForecast,
  parseDuration,
  personalRange,
  positionFor,
  resolveRange,
  summarize,
  toPoints,
} from "./metric-math";

const t0 = Date.parse("2026-11-14T00:00:00Z");

describe("periods", () => {
  test("parses durations", () => {
    expect(parseDuration("3h")).toBe(3 * HOUR_MS);
    expect(parseDuration("7d")).toBe(7 * DAY_MS);
    expect(parseDuration("15m")).toBe(15 * 60_000);
    expect(parseDuration("0h")).toBeUndefined();
    expect(parseDuration("soon")).toBeUndefined();
  });

  test("resolves 24h, mission and custom ranges", () => {
    const now = new Date(t0);
    expect(resolveRange({ period: "24h", now }).from.getTime()).toBe(t0 - DAY_MS);
    expect(resolveRange({ now }).from.getTime()).toBe(t0 - 7 * DAY_MS);
    const start = new Date(t0 - 42 * DAY_MS);
    expect(resolveRange({ period: "mission", now, missionStartedAt: start }).from).toEqual(start);
    expect(
      resolveRange({ period: "custom", from: "2026-11-01T00:00:00Z", to: "2026-11-02T00:00:00Z" }),
    ).toEqual({ from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-11-02T00:00:00Z") });
  });
});

describe("bucketSamples", () => {
  test("weights pre-aggregated samples and skips suspect readings", () => {
    const points = bucketSamples(
      [
        { at: t0, value: 70, quality: "valid", count: 36, min: 62, max: 80 },
        { at: t0 + 10 * 60_000, value: 112, quality: "suspect" },
        { at: t0 + 2 * HOUR_MS, value: 74, quality: "valid" },
        { at: t0 + 3 * HOUR_MS, value: null, quality: "missing" },
      ],
      3 * HOUR_MS,
    );
    expect(points).toEqual([
      { at: new Date(t0).toISOString(), value: 70.1, min: 62, max: 80, count: 37 },
      { at: new Date(t0 + 3 * HOUR_MS).toISOString(), value: null, count: 0 },
    ]);
  });

  test("raw points keep missing values explicit", () => {
    expect(
      toPoints([
        { at: t0 + 1, value: null, quality: "missing" },
        { at: t0, value: 2.94, quality: "valid" },
      ]),
    ).toEqual([
      { at: new Date(t0).toISOString(), value: 2.9, count: 1 },
      { at: new Date(t0 + 1).toISOString(), value: null, count: 0 },
    ]);
  });

  test("summary ignores null points", () => {
    expect(summarize([{ value: 60 }, { value: null }, { value: 84 }])).toEqual({
      avg: 72,
      min: 60,
      max: 84,
      points: 2,
    });
  });
});

describe("references and forecasts", () => {
  test("personal range is P10–P90", () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(personalRange(values)).toEqual({ low: 10, high: 90 });
    expect(positionFor(91, { low: 97, high: 99 })).toBe("below");
    expect(positionFor(98, { low: 97, high: 99 })).toBe("within");
    expect(positionFor(null, { low: 97, high: 99 })).toBeUndefined();
  });

  test("linear forecast follows the trend with a widening band", () => {
    const observations = [420, 410, 400, 390, 380].map((value, i) => ({ at: t0 + i * DAY_MS, value }));
    const points = linearForecast(observations, 3, DAY_MS);
    expect(points.map((point) => point.value)).toEqual([370, 360, 350]);
    expect(points[0].at).toBe(new Date(t0 + 5 * DAY_MS).toISOString());
    expect(linearForecast(observations.slice(0, 2), 3, DAY_MS)).toEqual([]);
  });
});
