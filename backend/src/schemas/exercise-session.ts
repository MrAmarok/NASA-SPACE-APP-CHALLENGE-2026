import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./user";

export const exerciseSession = pgTable(
  "exercise_session",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** treadmill | ared | cycle | rest | … */
    type: text("type").notNull(),
    /** completed | planned | rest (a planned rest day) */
    status: text("status").notNull().default("completed"),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" })
      .notNull(),
    /** Actual duration for completed sessions, planned duration otherwise. */
    durationMin: integer("duration_min").notNull().default(0),
    avgHeartRate: integer("avg_heart_rate"),
    perceivedExertion: integer("perceived_exertion"),
    exertionAt: timestamp("exertion_at", { withTimezone: true, mode: "date" }),
    origin: text("origin").notNull().default("simulated_device"),
    source: text("source").notNull().default("Watch (simulated)"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("exercise_session_user_started_idx").on(
      table.userId,
      table.startedAt,
    ),
  ],
);
