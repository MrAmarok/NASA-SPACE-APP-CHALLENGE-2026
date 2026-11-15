import { describe, expect, test } from "bun:test";
import { exerciseSession } from "../schemas";
import { ExerciseSession, summarizeExercise } from "./exercise-session";

const now = new Date("2026-11-14T14:06:00Z");

const session = (
  startedAt: string,
  type: string,
  durationMin: number,
  status = "completed",
): ExerciseSession =>
  ExerciseSession.fromDatabase({
    id: `${startedAt}-${type}`,
    userId: "u",
    type,
    status,
    startedAt: new Date(startedAt),
    durationMin,
    avgHeartRate: null,
    perceivedExertion: null,
    exertionAt: null,
    origin: "simulated_device",
    source: "Watch (simulated)",
    createdAt: new Date(startedAt),
  } satisfies typeof exerciseSession.$inferSelect);

/** The frontend mock: 1–14 Nov, rest day on the 6th, today in progress. */
const minutes = [58, 62, 45, 70, 61, 0, 52, 66, 48, 60, 57, 63, 44, 41];
const types = ["treadmill", "ared", "cycle"];
const mockSessions = minutes.map((value, index) => {
  const day = `2026-11-${String(index + 1).padStart(2, "0")}`;
  return index === 5
    ? session(`${day}T00:00:00Z`, "rest", 0, "rest")
    : session(`${day}T09:00:00Z`, types[index % 3], value);
});

describe("summarizeExercise", () => {
  const summary = summarizeExercise(
    [...mockSessions, session("2026-11-14T16:00:00Z", "ared", 45, "planned")],
    { days: 14, now },
  );

  test("builds one day per calendar day with rest and in-progress flags", () => {
    expect(summary.days).toHaveLength(14);
    expect(summary.days[0].date).toBe("2026-11-01T00:00:00.000Z");
    expect(summary.days[5]).toMatchObject({ minutes: null, restDay: true, inProgress: false });
    expect(summary.days[13]).toMatchObject({ minutes: 41, restDay: false, inProgress: true, goal: 60 });
  });

  test("matches the mock statistics (avg 52, goal reached 6 / 13)", () => {
    expect(summary.stats).toEqual({
      avgMinutes: 52,
      goalReachedDays: 6,
      countedDays: 13,
      todayMinutes: 41,
      goalMinutes: 60,
    });
  });

  test("breaks minutes down by type with shares", () => {
    const total = summary.breakdown.reduce((sum, item) => sum + item.minutes, 0);
    expect(total).toBe(727);
    expect(summary.breakdown[0].label).toBeDefined();
    expect(summary.breakdown.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(1, 1);
  });

  test("reports the next planned session", () => {
    expect(summary.nextSession).toEqual({
      type: "ared",
      label: "ARED resistance",
      at: "2026-11-14T16:00:00.000Z",
      durationMin: 45,
    });
  });

  test("a day without any session stays null, not 0, and is not counted", () => {
    const sparse = summarizeExercise([session("2026-11-13T09:00:00Z", "cycle", 30)], { days: 3, now });
    expect(sparse.days.map((day) => day.minutes)).toEqual([null, 30, null]);
    expect(sparse.stats).toMatchObject({ avgMinutes: 30, countedDays: 1, todayMinutes: null });
    expect(sparse.nextSession).toBeNull();
  });

  test("ignores sessions outside the window and planned sessions in minutes", () => {
    const result = summarizeExercise(
      [session("2026-10-01T09:00:00Z", "cycle", 90), session("2026-11-14T10:00:00Z", "ared", 45, "planned")],
      { days: 2, now },
    );
    expect(result.days.map((day) => day.minutes)).toEqual([null, null]);
    expect(result.nextSession).toBeNull();
  });
});

test("perceived exertion must be an integer between 1 and 10", () => {
  expect(ExerciseSession.validExertion(1)).toBe(true);
  expect(ExerciseSession.validExertion(10)).toBe(true);
  expect(ExerciseSession.validExertion(0)).toBe(false);
  expect(ExerciseSession.validExertion(6.5)).toBe(false);
});
