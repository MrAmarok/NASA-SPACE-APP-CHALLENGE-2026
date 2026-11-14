import { eq } from "drizzle-orm";
import { client, db } from "./db";
import { Dashboard } from "./models/dashboard";
import { User } from "./models/user";
import { UserPreference } from "./models/user-preference";
import { authService } from "./services/auth";
import { apiKeyService } from "./services/api-key";
import {
  apiKey,
  astronaut,
  telemetryEvent,
  user,
  userCredential,
} from "./schemas";

const email = Bun.env.SEED_EMAIL ?? "demo@example.com";
const password = Bun.env.SEED_PASSWORD ?? `demo-${crypto.randomUUID()}`;
const pin = Bun.env.SEED_PIN ?? "123456";

const existingCredentials = await db
  .select({ user })
  .from(userCredential)
  .innerJoin(user, eq(userCredential.userId, user.id))
  .where(eq(userCredential.email, email.toLowerCase()))
  .limit(1);

const accountWasCreated = existingCredentials.length === 0;
const account = existingCredentials[0]
  ? User.fromDatabase(existingCredentials[0].user)
  : (await authService.createUser(email, password, "Demo", "Operator")).user;
const accountId = account.getUuid();

const existingAstronaut = await db
  .select()
  .from(astronaut)
  .where(eq(astronaut.userId, accountId))
  .limit(1);
if (existingAstronaut.length === 0) {
  await db.insert(astronaut).values({
    userId: accountId,
    code: "AX-01",
    role: "Mission operator",
    missionId: "demo-mission",
    pinHash: await Bun.password.hash(pin),
    badgeUid: "demo-badge",
  });
}

await UserPreference.forUser(accountId).then((preference) => preference.store());

const dashboards = await Dashboard.findForUser(accountId);
if (dashboards.length === 0) {
  await new Dashboard({
    userId: accountId,
    name: "Mission overview",
    layout: [
      { id: "oxygen-pressure", x: 0, y: 0, width: 6, height: 4 },
      { id: "temperature", x: 6, y: 0, width: 6, height: 4 },
    ],
    widgets: [
      {
        id: "oxygen-pressure",
        type: "line",
        query: { missionId: "demo-mission", metric: "oxygen_pressure" },
        display: { title: "Cabin oxygen pressure", unit: "kPa" },
      },
      {
        id: "temperature",
        type: "line",
        query: { missionId: "demo-mission", metric: "cabin_temperature" },
        display: { title: "Cabin temperature", unit: "C" },
      },
    ],
  }).store();
}

const existingKey = await db
  .select()
  .from(apiKey)
  .where(eq(apiKey.name, "demo-ingestion"))
  .limit(1);

let ingestionKey: string | undefined;
if (existingKey.length === 0) {
  ingestionKey = (
    await apiKeyService.create("demo-ingestion", accountId)
  ).value;
}

const existingTelemetry = await db
  .select({ id: telemetryEvent.id })
  .from(telemetryEvent)
  .where(eq(telemetryEvent.missionId, "demo-mission"))
  .limit(1);

if (existingTelemetry.length === 0) {
  await db.insert(telemetryEvent).values([
    {
      anonymousId: "seed",
      userId: accountId,
      name: "metric",
      missionId: "demo-mission",
      source: "life-support",
      metric: "oxygen_pressure",
      value: 91.4,
      unit: "kPa",
      sequence: 1,
      occurredAt: new Date(Date.now() - 60_000),
      properties: { quality: "nominal" },
    },
    {
      anonymousId: "seed",
      userId: accountId,
      name: "metric",
      missionId: "demo-mission",
      source: "thermal-control",
      metric: "cabin_temperature",
      value: 21.8,
      unit: "C",
      sequence: 1,
      occurredAt: new Date(Date.now() - 30_000),
      properties: { quality: "nominal" },
    },
  ]);
}

console.log(`Seeded demo account: ${email}`);
console.log(`Demo astronaut PIN: ${pin}`);
if (accountWasCreated) {
  console.log(`Demo account password (store it securely): ${password}`);
}
if (ingestionKey) {
  console.log(`Demo ingestion API key (store it securely): ${ingestionKey}`);
} else {
  console.log(
    "Demo ingestion API key already exists; its secret cannot be recovered.",
  );
}

await client.end();
