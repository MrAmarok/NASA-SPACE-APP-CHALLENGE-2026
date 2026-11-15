import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "../db";
import { addDays, utcDayKey, utcDayStart } from "../models/calendar";
import {
  ExerciseDailyResponse,
  ExerciseSession,
  ExerciseSessionJSON,
  summarizeExercise,
} from "../models/exercise-session";
import { UserPreference } from "../models/user-preference";
import { exerciseSession } from "../schemas";

type Failure = { error: string; status: number };

export class ExerciseService {
  /** Completed sessions, most recent first. */
  public async sessions(userId: string, limit: number): Promise<ExerciseSessionJSON[]> {
    const rows = await db
      .select()
      .from(exerciseSession)
      .where(and(eq(exerciseSession.userId, userId), eq(exerciseSession.status, "completed")))
      .orderBy(desc(exerciseSession.startedAt))
      .limit(limit);
    return rows.map((row) => ExerciseSession.fromDatabase(row).toJSON());
  }

  /**
   * Per-day minutes vs goal over the last `days` days, plus the next planned session. The
   * goal is the astronaut's daily exercise goal (preferences `settings.goals`), else 60 min.
   */
  public async daily(userId: string, days: number, now = new Date()): Promise<ExerciseDailyResponse> {
    const from = utcDayStart(addDays(utcDayKey(now), -(days - 1)));
    const [rows, preferences] = await Promise.all([
      db
        .select()
        .from(exerciseSession)
        .where(and(eq(exerciseSession.userId, userId), gte(exerciseSession.startedAt, from))),
      UserPreference.forUser(userId),
    ]);
    const goals = preferences.toJSON().settings.goals as Record<string, unknown> | undefined;
    const goal = typeof goals?.exercise_duration === "number" && goals.exercise_duration > 0
      ? goals.exercise_duration
      : undefined;
    return summarizeExercise(rows.map(ExerciseSession.fromDatabase), { days, now, goal });
  }

  /** Perceived exertion (1–10) declared after a completed session. */
  public async recordExertion(
    userId: string,
    sessionId: string,
    value: number,
    now = new Date(),
  ): Promise<{ session: ExerciseSessionJSON } | Failure> {
    if (!ExerciseSession.validExertion(value)) {
      return { error: "value must be an integer between 1 and 10", status: 400 };
    }
    const [row] = await db
      .select()
      .from(exerciseSession)
      .where(and(eq(exerciseSession.id, sessionId), eq(exerciseSession.userId, userId)))
      .limit(1);
    if (!row) return { error: "Exercise session not found", status: 404 };
    if (row.status !== "completed") {
      return { error: "Exertion can only be recorded for a completed session", status: 409 };
    }
    const [updated] = await db
      .update(exerciseSession)
      .set({ perceivedExertion: value, exertionAt: now })
      .where(eq(exerciseSession.id, sessionId))
      .returning();
    return { session: ExerciseSession.fromDatabase(updated).toJSON() };
  }
}

export const exerciseService = new ExerciseService();
