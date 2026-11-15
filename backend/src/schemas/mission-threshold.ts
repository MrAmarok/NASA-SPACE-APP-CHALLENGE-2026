import { doublePrecision, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";

/**
 * A validated alert threshold of a mission (environment readings): set by an onboard
 * doctor astronaut, since no ground medical team follows the mission in real time.
 * Scope is the mission and the metric: a later validation replaces the previous one.
 */
export const missionThreshold = pgTable(
  "mission_threshold",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    missionId: text("mission_id").notNull(),
    /** Environment metric of the reading (see models/mission-threshold.ts). */
    metric: text("metric").notNull(),
    low: doublePrecision("low").notNull(),
    high: doublePrecision("high").notNull(),
    /** Optional justification or reference of the validation. */
    note: text("note"),
    /** Display name of the doctor who validated the threshold. */
    validatedBy: text("validated_by").notNull(),
    validatedAt: timestamp("validated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [unique("mission_threshold_mission_metric").on(table.missionId, table.metric)],
);
