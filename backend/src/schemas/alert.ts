import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./user";

export type AlertEvidence = {
  metric: string;
  window: string;
  observed: number;
  reference: number;
  delta: number;
  unit: string;
};

export const alert = pgTable(
  "alert",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    astronautId: text("astronaut_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    missionId: text("mission_id"),
    /** vitals | sleep_mind | activity | environment | device */
    category: text("category").notNull(),
    /** caution | critical */
    severity: text("severity").notNull(),
    /** validated_rule | experimental_trend */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    message: text("message").notNull(),
    evidence: jsonb("evidence").$type<AlertEvidence>(),
    origin: text("origin").notNull(),
    source: text("source").notNull(),
    raisedAt: timestamp("raised_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
    acknowledgedAt: timestamp("acknowledged_at", {
      withTimezone: true,
      mode: "date",
    }),
    acknowledgedBy: text("acknowledged_by").references(() => user.id, {
      onDelete: "set null",
    }),
    escalatedAt: timestamp("escalated_at", { withTimezone: true, mode: "date" }),
    escalatedBy: text("escalated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    escalationMessage: text("escalation_message"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    index("alert_mission_raised_idx").on(table.missionId, table.raisedAt),
    index("alert_astronaut_raised_idx").on(table.astronautId, table.raisedAt),
  ],
);
