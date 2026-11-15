import { chmod, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { client, db } from "./db";
import { eq } from "drizzle-orm";
import { apiKey, user } from "./schemas";
import { apiKeyService } from "./services/api-key";

// Root .env by default; the demo stack (compose.demo.yml) points it at a volume shared
// with the MQTT bridge.
const envPath =
  Bun.env.SIMULATION_ENV_FILE || fileURLToPath(new URL("../../.env", import.meta.url));
try {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../drizzle-pg", import.meta.url)),
  });
  let content = await readFile(envPath, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const configured = process.env.TELEMETRY_API_KEY;
  let key = configured;
  if (!key || !(await apiKeyService.resolve(key))) {
    key = (await apiKeyService.create("local-mqtt-simulation")).value;
  }
  const resolved = await apiKeyService.resolve(key);
  if (!resolved?.getUserId()) {
    const [astronaut] = await db.insert(user).values({ firstname: "Simulation", lastname: "Astronaut" }).returning();
    await db.update(apiKey).set({ userId: astronaut!.id }).where(eq(apiKey.id, resolved!.getId()));
  }
  const line = `TELEMETRY_API_KEY=${key}`;
  content = /^TELEMETRY_API_KEY=.*$/m.test(content)
    ? content.replace(/^TELEMETRY_API_KEY=.*$/gm, line)
    : `${content.trimEnd()}\n${line}\n`;
  await writeFile(envPath, content, { mode: 0o600 });
  await chmod(envPath, 0o600);
  console.log(`Database migrated. Valid ingestion key saved to ${Bun.env.SIMULATION_ENV_FILE ? envPath : "root .env"} without printing its secret.`);
} finally {
  await client.end();
}
