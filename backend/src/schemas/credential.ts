import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./user";

export const userCredential = pgTable("user_credential", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});
