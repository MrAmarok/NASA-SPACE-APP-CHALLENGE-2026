import { describe, expect, test } from "bun:test";
import {
  effectiveRequestStatus,
  entryCompletesMetric,
  parseStatusList,
} from "./data-request";

const dueAt = new Date("2026-11-14T12:00:00Z");

describe("effectiveRequestStatus", () => {
  test("a pending request is pending until its due time", () => {
    expect(effectiveRequestStatus("pending", dueAt, new Date("2026-11-14T11:59:59Z"))).toBe("pending");
    expect(effectiveRequestStatus("pending", dueAt, dueAt)).toBe("pending");
  });

  test("a pending request past its due time is reported overdue", () => {
    expect(effectiveRequestStatus("pending", dueAt, new Date("2026-11-14T14:06:00Z"))).toBe("overdue");
  });

  test("completed and skipped requests never become overdue", () => {
    const late = new Date("2026-11-15T00:00:00Z");
    expect(effectiveRequestStatus("completed", dueAt, late)).toBe("completed");
    expect(effectiveRequestStatus("skipped", dueAt, late)).toBe("skipped");
  });
});

describe("parseStatusList", () => {
  test("parses a comma list and rejects unknown statuses", () => {
    expect([...parseStatusList("pending, overdue")!]).toEqual(["pending", "overdue"]);
    expect(parseStatusList(undefined)!.size).toBe(0);
    expect(parseStatusList("pending,late")).toBeNull();
  });
});

describe("entryCompletesMetric", () => {
  test("only an entry of the requested kind completes a request", () => {
    expect(entryCompletesMetric("blood_pressure", { kind: "measurement", metric: "blood_pressure" })).toBe(true);
    expect(entryCompletesMetric("blood_pressure", { kind: "measurement", metric: "heart_rate" })).toBe(false);
    expect(entryCompletesMetric("hydration", { kind: "hydration" })).toBe(true);
    expect(entryCompletesMetric("blood_pressure", { kind: "hydration" })).toBe(false);
    expect(
      entryCompletesMetric("questionnaire.daily_wellbeing", { kind: "questionnaire", answered: ["fatigue"] }),
    ).toBe(true);
    expect(entryCompletesMetric("sleep_quality", { kind: "questionnaire", answered: ["sleep_quality"] })).toBe(true);
    expect(entryCompletesMetric("sleep_quality", { kind: "questionnaire", answered: ["mood"] })).toBe(false);
  });
});
