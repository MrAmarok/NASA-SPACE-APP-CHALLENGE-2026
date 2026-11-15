/**
 * ARTEMIS-5 demo scenario (idempotent).
 *
 *   cd backend && bun run db:seed        (bun --env-file=../.env run src/seed.ts)
 *
 * - mission `artemis-5`, started exactly 120 days before the seed time (mission day 120);
 * - 5 crew accounts AX-01…AX-05 (PIN from SEED_PIN, default 123456), each with their own
 *   preferences and dashboard; the former AX-06 account leaves the crew;
 * - 4 months of telemetry generated from each astronaut's story (seed/story.ts,
 *   seed/scenario.ts), the latest readings equal to the live simulation baselines;
 * - exercise sessions, alerts, reminder rules, data requests and medical records
 *   (seed/plan.ts, seed/domains.ts).
 *
 * Re-running re-anchors everything on the new seed time and replaces the seeded rows
 * (telemetry `anonymous_id = 'seed:artemis-5'`, domain rows by their id prefixes); nothing
 * is duplicated. Entries created through the API are kept, unless SEED_RESET=1: then every
 * telemetry row of the crew and of the mission, every domain row of the crew, the
 * dashboards and the preferences are replaced. No secret is printed.
 */
import { eq, inArray, or } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import { client, db } from "./db";
import { telemetryEvent } from "./schemas";
import { retireCrewMembers, seedPreferences, upsertCrewMember } from "./seed/accounts";
import { seedDomains } from "./seed/domains";
import { buildDomainPlan } from "./seed/plan";
import { buildScenario, CREW, MISSION_ID, MISSION_NAME, SEED_ANONYMOUS_ID } from "./seed/scenario";
import { DAY_MS } from "./services/metric-math";

const DEFAULT_PIN = "123456";
const pin = Bun.env.SEED_PIN || DEFAULT_PIN;
if (!/^\d{6}$/.test(pin)) throw new Error("SEED_PIN must be 6 digits");
const password = Bun.env.SEED_PASSWORD || undefined;
const reset = Bun.env.SEED_RESET === "1" || Bun.env.SEED_RESET === "true";
const started = performance.now();

try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle-pg", import.meta.url)) });
  const pinHash = await Bun.password.hash(pin);
  const userIds: Record<string, string> = {};
  let created = 0;
  for (const member of CREW) {
    const result = await upsertCrewMember(member, { pinHash, password });
    userIds[member.code] = result.userId;
    if (result.created) created += 1;
  }
  const retired = await retireCrewMembers();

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
    for (let i = 0; i < scenario.rows.length; i += 1000) {
      await tx.insert(telemetryEvent).values(scenario.rows.slice(i, i + 1000));
    }
  });

  const plan = buildDomainPlan(scenario, userIds);
  const stored = await seedDomains(plan, { userIds, reset });
  for (const member of CREW) await seedPreferences(userIds[member.code], member.code, { reset });

  const missionDay = Math.floor((scenario.anchor.getTime() - scenario.startedAt.getTime()) / DAY_MS);
  console.log(`Seeded mission ${MISSION_NAME} (${MISSION_ID}): started ${scenario.startedAt.toISOString()}, day ${missionDay}.`);
  console.log(`Crew accounts (${created} created, ${CREW.length - created} updated):`);
  for (const member of CREW) {
    const dose = scenario.summary[member.code]?.doseMGy;
    console.log(`  ${member.code}  ${member.firstname} ${member.lastname} — ${member.role} — ${member.email} — dose ${dose} mGy`);
  }
  if (retired.length) console.log(`Retired from the crew: ${retired.join(", ")}.`);
  console.log(
    Bun.env.SEED_PIN
      ? "Sign in with POST /auth/crew-login using the PIN from SEED_PIN."
      : `Sign in with POST /auth/crew-login using the default demo PIN ${DEFAULT_PIN} (set SEED_PIN to change it).`,
  );
  if (!password) {
    console.log("Email/password login stays disabled for crew accounts unless SEED_PASSWORD is set.");
  }
  console.log(
    `Telemetry: ${scenario.rows.length} rows anchored on ${scenario.anchor.toISOString()}${reset ? " (crew and mission telemetry reset)" : ""}.`,
  );
  console.log(
    `Domains: ${plan.sessions.length} exercise sessions, ${plan.alerts.length} alerts, ${plan.rules.length} reminder rules, ` +
      `${plan.requests.length} requests, ${plan.records.length} medical records (${stored.documents} PDFs stored` +
      `${stored.documentErrors ? `, ${stored.documentErrors} skipped` : ""}).`,
  );
  console.log(`Done in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
} finally {
  await client.end();
}
