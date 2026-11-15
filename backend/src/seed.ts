/**
 * ARTEMIS-5 demo scenario (idempotent).
 *
 *   cd backend && bun --env-file=../.env run src/seed.ts
 *
 * - mission `artemis-5`, started (mission day 1) 42 d 13 h 22 before the seed time;
 * - 6 crew accounts AX-01…AX-06 (PIN from SEED_PIN, default 123456);
 * - the telemetry history read by the interface routes, shifted so that the
 *   frontend mocks' "now" maps onto the seed time;
 * - the alert / reminder / request / medical / exercise domains (seed/domains).
 *
 * Re-running replaces the seeded telemetry (re-anchored on the new seed
 * time) and updates the accounts; nothing is duplicated. Entries created
 * through the API are kept, unless SEED_RESET=1 (then every telemetry row of
 * the crew and of the mission is replaced). No secret is printed.
 */
import { eq, inArray, or } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import { client, db } from "./db";
import { telemetryEvent } from "./schemas";
import { seedPreferences, upsertCrewMember } from "./seed/accounts";
import { seedPersistenceDomains } from "./seed/domains";
import {
  buildScenario,
  CREW,
  MISSION_ID,
  MISSION_NAME,
  SEED_ANONYMOUS_ID,
} from "./seed/scenario";
import { DAY_MS } from "./services/metric-math";

const DEFAULT_PIN = "123456";
const pin = Bun.env.SEED_PIN || DEFAULT_PIN;
if (!/^\d{6}$/.test(pin)) throw new Error("SEED_PIN must be 6 digits");
const password = Bun.env.SEED_PASSWORD || undefined;
const reset = Bun.env.SEED_RESET === "1" || Bun.env.SEED_RESET === "true";

try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle-pg", import.meta.url)) });
  const pinHash = await Bun.password.hash(pin);
  const userIds: Record<string, string> = {};
  let created = 0;
  for (const member of CREW) {
    const result = await upsertCrewMember(member, { pinHash, password });
    userIds[member.code] = result.userId;
    if (result.created) created += 1;
    await seedPreferences(result.userId, member.firstname);
  }

  const scenario = buildScenario({ now: new Date(), userIds });
  await db.transaction(async (tx) => {
    await tx
      .delete(telemetryEvent)
      .where(
        reset
          ? or(
              eq(telemetryEvent.anonymousId, SEED_ANONYMOUS_ID),
              eq(telemetryEvent.missionId, MISSION_ID),
              inArray(telemetryEvent.userId, Object.values(userIds)),
            )
          : eq(telemetryEvent.anonymousId, SEED_ANONYMOUS_ID),
      );
    for (let i = 0; i < scenario.rows.length; i += 500) {
      await tx.insert(telemetryEvent).values(scenario.rows.slice(i, i + 500));
    }
  });

  const missionDay = Math.floor(
    (scenario.anchor.getTime() - scenario.startedAt.getTime()) / DAY_MS,
  );
  console.log(
    `Seeded mission ${MISSION_NAME} (${MISSION_ID}): started ${scenario.startedAt.toISOString()}, day ${missionDay}.`,
  );
  console.log(`Crew accounts (${created} created, ${CREW.length - created} updated):`);
  for (const member of CREW) {
    console.log(`  ${member.code}  ${member.firstname} ${member.lastname} — ${member.role} — ${member.email}`);
  }
  console.log(
    Bun.env.SEED_PIN
      ? "Sign in with POST /auth/crew-login using the PIN from SEED_PIN."
      : `Sign in with POST /auth/crew-login using the default demo PIN ${DEFAULT_PIN} (set SEED_PIN to change it).`,
  );
  if (!password) {
    console.log("Email/password login stays disabled for crew accounts unless SEED_PASSWORD is set.");
  }
  console.log(
    `Telemetry: ${scenario.rows.length} scenario rows anchored on ${scenario.anchor.toISOString()}${reset ? " (crew and mission telemetry reset)" : ""}.`,
  );

  try {
    await seedPersistenceDomains({
      missionId: MISSION_ID,
      now: scenario.anchor,
      astronauts: CREW.map(({ code }) => ({ code, userId: userIds[code] })),
    });
    console.log("Alerts, reminders, requests, medical records and exercise sessions seeded.");
  } catch (error) {
    console.error("Seeding the persistence domains (seed/domains.ts) failed:");
    throw error;
  }
} finally {
  await client.end();
}
