import { exerciseSession } from "../schemas";
import { addDays, DAY_MS, utcDayKey, utcDayStart } from "./calendar";

export const EXERCISE_GOAL_MIN = 60;

export const exerciseTypeLabels: Record<string, string> = {
  treadmill: "Tapis roulant",
  ared: "Résistance ARED",
  cycle: "Vélo ergomètre",
  rest: "Repos",
};

export const exerciseTypeLabel = (type: string): string =>
  exerciseTypeLabels[type] ?? type;

export type ExerciseSessionJSON = {
  id: string;
  startedAt: string;
  type: string;
  /** Display label of `type`, e.g. "Tapis roulant". */
  label: string;
  durationMin: number;
  avgHeartRate: number | null;
  /** null = "non renseigné" (absence, not zero). */
  perceivedExertion: number | null;
  origin: string;
  source: string;
};

export type ExerciseDay = {
  date: string;
  minutes: number | null;
  goal: number;
  restDay: boolean;
  inProgress: boolean;
};

export type ExerciseDailyResponse = {
  days: ExerciseDay[];
  stats: {
    avgMinutes: number;
    goalReachedDays: number;
    countedDays: number;
    todayMinutes: number | null;
    goalMinutes: number;
  };
  breakdown: { type: string; label: string; minutes: number; share: number }[];
  nextSession: { type: string; label: string; at: string; durationMin: number } | null;
};

type ExerciseSessionRow = typeof exerciseSession.$inferSelect;

export class ExerciseSession {
  private constructor(private readonly row: ExerciseSessionRow) {}

  public static fromDatabase(row: ExerciseSessionRow): ExerciseSession {
    return new ExerciseSession(row);
  }

  public static validExertion(value: number): boolean {
    return Number.isInteger(value) && value >= 1 && value <= 10;
  }

  public getId(): string {
    return this.row.id;
  }

  public getStatus(): string {
    return this.row.status;
  }

  public getType(): string {
    return this.row.type;
  }

  public getStartedAt(): Date {
    return this.row.startedAt;
  }

  public getDurationMin(): number {
    return this.row.durationMin;
  }

  public isCompleted(): boolean {
    return this.row.status === "completed";
  }

  public toJSON(): ExerciseSessionJSON {
    const row = this.row;
    return {
      id: row.id,
      startedAt: row.startedAt.toISOString(),
      type: row.type,
      label: exerciseTypeLabel(row.type),
      durationMin: row.durationMin,
      avgHeartRate: row.avgHeartRate,
      perceivedExertion: row.perceivedExertion,
      origin: row.origin,
      source: row.source,
    };
  }
}

/**
 * Aggregates sessions into the 14-day activity view.
 * - a day's minutes are the sum of its completed sessions; a day without any
 *   session stays `null` (no data), never 0;
 * - a planned rest day (status "rest") with no completed session is `restDay`;
 * - today is `inProgress`;
 * - the average counts rest days as 0 and ignores days without data;
 * - goal statistics only count finished days (today is excluded).
 */
export const summarizeExercise = (
  sessions: ExerciseSession[],
  options: { days: number; now: Date; goal?: number },
): ExerciseDailyResponse => {
  const goal = options.goal ?? EXERCISE_GOAL_MIN;
  const today = utcDayKey(options.now);
  const firstDay = addDays(today, -(options.days - 1));
  const windowStart = utcDayStart(firstDay).getTime();
  const windowEnd = utcDayStart(today).getTime() + DAY_MS;

  const completedByDay = new Map<string, number>();
  const restDays = new Set<string>();
  const minutesByType = new Map<string, number>();
  for (const session of sessions) {
    const at = session.getStartedAt().getTime();
    if (at < windowStart || at >= windowEnd) continue;
    const day = utcDayKey(session.getStartedAt());
    if (session.getStatus() === "rest") restDays.add(day);
    if (!session.isCompleted()) continue;
    completedByDay.set(day, (completedByDay.get(day) ?? 0) + session.getDurationMin());
    minutesByType.set(
      session.getType(),
      (minutesByType.get(session.getType()) ?? 0) + session.getDurationMin(),
    );
  }

  const days: ExerciseDay[] = Array.from({ length: options.days }, (_, index) => {
    const day = addDays(firstDay, index);
    const minutes = completedByDay.get(day) ?? null;
    return {
      date: utcDayStart(day).toISOString(),
      minutes,
      goal,
      restDay: minutes === null && restDays.has(day),
      inProgress: day === today,
    };
  });

  const withData = days.filter((day) => day.minutes !== null || day.restDay);
  const finished = withData.filter((day) => !day.inProgress);
  const totalMinutes = withData.reduce((sum, day) => sum + (day.minutes ?? 0), 0);
  const breakdownTotal = [...minutesByType.values()].reduce((sum, value) => sum + value, 0);

  const next = sessions
    .filter(
      (session) =>
        session.getStatus() === "planned" &&
        session.getStartedAt().getTime() > options.now.getTime(),
    )
    .sort((a, b) => a.getStartedAt().getTime() - b.getStartedAt().getTime())[0];

  return {
    days,
    stats: {
      avgMinutes: withData.length ? Math.round(totalMinutes / withData.length) : 0,
      goalReachedDays: finished.filter((day) => (day.minutes ?? 0) >= goal).length,
      countedDays: finished.length,
      todayMinutes: days[days.length - 1]?.minutes ?? null,
      goalMinutes: goal,
    },
    breakdown: [...minutesByType.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([type, minutes]) => ({
        type,
        label: exerciseTypeLabel(type),
        minutes,
        share: breakdownTotal ? Math.round((minutes / breakdownTotal) * 100) / 100 : 0,
      })),
    nextSession: next
      ? {
          type: next.getType(),
          label: exerciseTypeLabel(next.getType()),
          at: next.getStartedAt().toISOString(),
          durationMin: next.getDurationMin(),
        }
      : null,
  };
};
