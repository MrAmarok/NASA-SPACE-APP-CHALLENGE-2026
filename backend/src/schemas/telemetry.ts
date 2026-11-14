import {
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export const telemetryEvent = pgTable("telemetry_event", {
  id: text("id")
    .notNull()
    .$defaultFn(() => Bun.randomUUIDv7()),
  anonymousId: text("anonymous_id").notNull(),
  userId: text("user_id").references(() => user.id),
  name: text("name").notNull(),
  missionId: text("mission_id"),
  source: text("source"),
  metric: text("metric"),
  value: doublePrecision("value"),
  unit: text("unit"),
  sequence: integer("sequence"),
  occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  properties: jsonb("properties").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (table) => [
  primaryKey({ columns: [table.id, table.occurredAt] }),
]);
