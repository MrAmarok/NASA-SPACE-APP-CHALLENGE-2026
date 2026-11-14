import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export type DashboardLayoutItem = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible?: boolean;
  period?: "24h" | "7d" | "30d" | "custom";
};

export type DashboardWidget = {
  id: string;
  type: string;
  query: Record<string, unknown>;
  display?: Record<string, unknown>;
};

export const dashboard = pgTable("dashboard", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => Bun.randomUUIDv7()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  name: text("name").notNull(),
  layout: jsonb("layout").$type<DashboardLayoutItem[]>().notNull().default([]),
  widgets: jsonb("widgets").$type<DashboardWidget[]>().notNull().default([]),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});
