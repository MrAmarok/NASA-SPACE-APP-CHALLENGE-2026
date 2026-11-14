import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

export const connectionString =
  Bun.env.DATABASE_URL ??
  "postgres://mission:mission-dev-password@localhost:5432/mission_monitoring";

export const client = postgres(connectionString);
export const db = drizzle(client);
