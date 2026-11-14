import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export const healthObservation = pgTable(
  "health_observation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    astronautId: text("astronaut_id")
      .notNull()
      .references(() => user.id),
    missionId: text("mission_id"),
    metric: text("metric").notNull(),
    value: doublePrecision("value").notNull(),
    unit: text("unit").notNull(),
    measuredAt: timestamp("measured_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .$defaultFn(() => new Date()),
    source: text("source").notNull(),
    synthetic: boolean("synthetic").notNull().default(false),
    quality: text("quality").notNull().default("ok"),
    deviceId: text("device_id"),
    sequence: integer("sequence"),
    idempotencyKey: text("idempotency_key").notNull(),
    provenance: jsonb("provenance").$type<Record<string, unknown>>(),
  },
  (table) => [
    unique("health_observation_idempotency_key_unique").on(
      table.idempotencyKey,
    ),
  ],
);
