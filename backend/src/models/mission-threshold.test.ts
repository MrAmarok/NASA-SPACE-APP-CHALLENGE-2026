import { describe, expect, test } from "bun:test";
import { THRESHOLD_METRICS, validateThreshold } from "./mission-threshold";

describe("Mission threshold validation", () => {
  test("accepts a consistent threshold for every known metric", () => {
    for (const metric of THRESHOLD_METRICS) {
      expect(validateThreshold({ metric, low: 1, high: 2 })).toBeNull();
    }
  });

  test("rejects an unknown metric", () => {
    expect(validateThreshold({ metric: "heart_rate", low: 1, high: 2 })).toBe("metric");
  });

  test("rejects empty or inverted bounds", () => {
    expect(validateThreshold({ metric: "co2", low: Number.NaN, high: 2 })).toBe("bounds");
    expect(validateThreshold({ metric: "co2", low: 3, high: 3 })).toBe("order");
    expect(validateThreshold({ metric: "co2", low: 3, high: 2 })).toBe("order");
  });
});
