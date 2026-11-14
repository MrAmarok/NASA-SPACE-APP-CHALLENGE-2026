import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export const reminderRule = pgTable(
  "reminder_rule",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** MetricKey or "questionnaire.daily_wellbeing" */
    metric: text("metric").notNull(),
    label: text("label").notNull(),
    /** daily | every_n_hours | on_wake | weekly */
    cadence: text("cadence").notNull(),
    everyHours: integer("every_hours"),
    /** "HH:MM" (UTC) */
    time: text("time"),
    windowFrom: text("window_from"),
    windowTo: text("window_to"),
    /** 0 = Sunday … 6 = Saturday */
    weekday: integer("weekday"),
    condition: text("condition"),
    isMedicalProtocol: boolean("is_medical_protocol").notNull().default(false),
    active: boolean("active").notNull().default(true),
    /** Requests are only materialized for slots after this instant. */
    activeSince: timestamp("active_since", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("reminder_rule_user_idx").on(table.userId)],
);

export const dataRequest = pgTable(
  "data_request",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").references(() => reminderRule.id, {
      onDelete: "set null",
    }),
    /**
     * Idempotency key of a materialized slot: "YYYY-MM-DD" for once-a-day
     * cadences, "YYYY-MM-DDTHH:MM" for every_n_hours. Null for ad-hoc requests.
     */
    slotKey: text("slot_key"),
    metric: text("metric").notNull(),
    title: text("title").notNull(),
    reason: text("reason").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    /** pending | completed | skipped — "overdue" is derived at read time. */
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
    /** Id of the measurement / questionnaire / hydration entry that completed it. */
    completedBy: text("completed_by"),
    skippedAt: timestamp("skipped_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    unique("data_request_rule_slot_unique").on(table.ruleId, table.slotKey),
    index("data_request_user_due_idx").on(table.userId, table.dueAt),
  ],
);
