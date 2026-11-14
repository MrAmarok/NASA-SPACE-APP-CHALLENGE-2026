import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id")
      .primaryKey()
    .$defaultFn(() => Bun.randomUUIDv7()),
  firstname: text("firstname").notNull(),
  lastname: text("lastname").notNull(),
});

export const userSession = pgTable("user_session", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => Bun.randomUUIDv7()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const userPreference = pgTable("user_preference", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  theme: text("theme").notNull().default("system"),
  timezone: text("timezone").notNull().default("UTC"),
  defaultDashboardId: text("default_dashboard_id"),
  settings: jsonb("settings").$type<Record<string, unknown>>(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});