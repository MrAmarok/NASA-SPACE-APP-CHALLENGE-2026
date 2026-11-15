/**
 * Sidebar badges and category "To do today" cards: same items, same categories.
 * Run with `bun test lib/attention.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { attentionCounts, categoryTodo, requestCategory, requestHref } from "./attention";
import type { Alert, DataRequest } from "./types";

const request = (metric: DataRequest["metric"], status: DataRequest["status"], id = `${metric}-${status}`): DataRequest => ({
  id,
  ruleId: null,
  metric,
  title: metric,
  dueAt: "2026-11-15T15:00:00.000Z",
  status,
  completedAt: null,
  skippedAt: null,
  reason: "",
});

const alert = (category: Alert["category"], id = `a-${category}`): Alert => ({
  id,
  astronautId: "AX-01",
  category,
  severity: "caution",
  kind: "validated_rule",
  title: "t",
  summary: "s",
  message: "m",
  origin: "derived",
  source: "rule",
  raisedAt: "2026-11-15T08:00:00.000Z",
  acknowledgedAt: null,
  acknowledgedBy: null,
  escalatedAt: null,
} as Alert);

describe("request categories", () => {
  test("each request goes to the screen that answers it", () => {
    assert.equal(requestCategory({ metric: "blood_pressure" }), "vitals");
    assert.equal(requestCategory({ metric: "body_temperature" }), "vitals");
    assert.equal(requestCategory({ metric: "questionnaire.daily_wellbeing" }), "sleep_mind");
    assert.equal(requestCategory({ metric: "sleep_quality" }), "sleep_mind");
    assert.equal(requestCategory({ metric: "hydration" }), "activity");
    assert.equal(requestCategory({ metric: "body_mass" }), "activity");
  });

  test("questionnaire answers open the questionnaire, measurements their category", () => {
    assert.equal(requestHref({ metric: "sleep_quality" }), "/questionnaire");
    assert.equal(requestHref({ metric: "body_mass" }), "/activity");
    assert.equal(requestHref({ metric: "spo2" }), "/vitals");
  });
});

describe("badges", () => {
  // AX-01 of the ARTEMIS-5 seed at 13:00: morning sleep quality answered, questionnaire
  // overdue, blood pressure due at 15:00, one sleep alert.
  const requests = [
    request("sleep_quality", "completed"),
    request("questionnaire.daily_wellbeing", "overdue"),
    request("blood_pressure", "pending"),
  ];
  const alerts = [alert("sleep_mind")];

  test("count the active alerts and today's open requests of each category", () => {
    assert.deepEqual(attentionCounts(alerts, requests), { vitals: 1, sleep_mind: 2, activity: 0, environment: 0, device: 0 });
  });

  test("a badge counts exactly what its screen lists", () => {
    const counts = attentionCounts(alerts, requests);
    for (const category of ["vitals", "sleep_mind", "activity", "environment"] as const) {
      const todo = categoryTodo(category, alerts, requests);
      assert.equal(todo.alerts.length + todo.requests.length, counts[category], category);
    }
  });

  test("completed and skipped requests no longer count", () => {
    const done = [request("blood_pressure", "completed"), request("hydration", "skipped")];
    assert.deepEqual(attentionCounts([], done), { vitals: 0, sleep_mind: 0, activity: 0, environment: 0, device: 0 });
  });

  test("an alert of an unknown category is ignored rather than breaking the counts", () => {
    const odd = { ...alert("vitals"), category: "unknown" } as unknown as Alert;
    assert.equal(attentionCounts([odd], []).vitals, 0);
  });
});
