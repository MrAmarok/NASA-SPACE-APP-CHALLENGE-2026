import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./user";

export const astronaut = pgTable("astronaut", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  code: text("code").notNull().unique(),
  role: text("role").notNull(),
  missionId: text("mission_id"),
  pinHash: text("pin_hash").notNull(),
  badgeUid: text("badge_uid").unique(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});
