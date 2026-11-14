import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/schemas/index.ts"],
  out: "./drizzle-pg",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgres://mission:mission-dev-password@localhost:5432/mission_monitoring",
  },
});
