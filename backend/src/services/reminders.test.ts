import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";

/**
 * Integration test against the development database:
 *   bun --env-file=../.env test src/services/reminders.test.ts
 * Skipped when DATABASE_URL is not set. Creates a throwaway user and deletes it.
 */
const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("data request materialization (database)", async () => {
  const { db, client } = await import("../db");
  const { dataRequest, user } = await import("../schemas");
  const { dataRequestService, reminderRuleService } = await import("./reminders");

  const now = new Date("2026-11-14T14:06:00Z");
  const day = "2026-11-14";
  let userId = "";
  let questionnaireRuleId = "";
  let bpRuleId = "";
  let hydrationRuleId = "";

  const requestsOfDay = () =>
    db.select().from(dataRequest).where(eq(dataRequest.userId, userId));

  beforeAll(async () => {
    const [row] = await db
      .insert(user)
      .values({ firstname: "Test", lastname: "Materialization" })
      .returning();
    userId = row.id;
    const since = new Date("2026-11-01T00:00:00Z");
    const questionnaire = await reminderRuleService.create(
      userId,
      { metric: "questionnaire.daily_wellbeing", cadence: "daily", time: "12:00" },
      since,
    );
    const bp = await reminderRuleService.create(
      userId,
      { metric: "blood_pressure", cadence: "daily", time: "15:00" },
      since,
    );
    const hydration = await reminderRuleService.create(
      userId,
      { metric: "hydration", cadence: "every_n_hours", everyHours: 3, window: { from: "09:00", to: "21:00" } },
      since,
    );
    if ("error" in questionnaire || "error" in bp || "error" in hydration) {
      throw new Error("rule creation failed");
    }
    questionnaireRuleId = questionnaire.rule.id;
    bpRuleId = bp.rule.id;
    hydrationRuleId = hydration.rule.id;
  });

  afterAll(async () => {
    // Cascades to the user's rules and requests.
    if (userId) await db.delete(user).where(eq(user.id, userId));
    await client.end();
  });

  test("materializing the same day twice, or concurrently, never duplicates", async () => {
    const created = await dataRequestService.materialize(userId, day, now);
    // questionnaire 12:00 + blood pressure 15:00 + hydration 09:00, 12:00, 15:00
    expect(created).toBe(5);
    expect(await dataRequestService.materialize(userId, day, now)).toBe(0);
    await Promise.all([
      dataRequestService.materialize(userId, day, now),
      dataRequestService.materialize(userId, day, now),
    ]);
    expect(await requestsOfDay()).toHaveLength(5);
    // Later in the day the next hydration slot appears, still without duplicates.
    expect(await dataRequestService.materialize(userId, day, new Date("2026-11-14T15:30:00Z"))).toBe(1);
    expect(await requestsOfDay()).toHaveLength(6);
  });

  test("lists today's open requests with overdue status and hydration progress", async () => {
    const open = await dataRequestService.listForDay(userId, day, new Set(["pending", "overdue"]), now);
    const questionnaire = open.find((request) => request.ruleId === questionnaireRuleId)!;
    const bp = open.find((request) => request.ruleId === bpRuleId)!;
    expect(questionnaire.status).toBe("overdue");
    expect(bp.status).toBe("pending");
    expect(open.find((request) => request.metric === "hydration")?.progress).toMatchObject({
      target: 2.5,
      unit: "L",
    });
  });

  test("a missing value never completes a request; a real value does", async () => {
    const [bp] = (await dataRequestService.listForDay(userId, day, new Set(), now)).filter(
      (request) => request.ruleId === bpRuleId,
    );
    const measurement = {
      id: "m-1",
      astronautId: userId,
      metric: "blood_pressure",
      unit: "mmHg",
      measuredAt: "2026-11-14T15:02:00Z",
      receivedAt: "2026-11-14T15:02:10Z",
      origin: "manual" as const,
      source: { kind: "manual" as const, label: "Saisie manuelle" },
      requestId: bp.id,
    };
    expect(
      await dataRequestService.completeFromMeasurement(userId, { ...measurement, value: null, quality: "missing" }),
    ).toBeUndefined();
    expect(
      await dataRequestService.completeFromMeasurement(userId, { ...measurement, metric: "heart_rate", value: 70, quality: "valid" }),
    ).toBeUndefined();
    const completed = await dataRequestService.completeFromMeasurement(userId, {
      ...measurement,
      value: 118,
      quality: "valid",
    });
    expect(completed).toMatchObject({ status: "completed", completedAt: "2026-11-14T15:02:00.000Z" });
  });

  test("skipping keeps the request without a value and cannot skip a completed one", async () => {
    const requests = await dataRequestService.listForDay(userId, day, new Set(), now);
    const questionnaire = requests.find((request) => request.ruleId === questionnaireRuleId)!;
    const bp = requests.find((request) => request.ruleId === bpRuleId)!;
    const skipped = await dataRequestService.skip(userId, questionnaire.id, now);
    expect("request" in skipped && skipped.request.status).toBe("skipped");
    const refused = await dataRequestService.skip(userId, bp.id, now);
    expect("error" in refused && refused.status).toBe(409);
  });

  test("disabling a rule drops its upcoming requests; re-enabling does not resurrect missed slots", async () => {
    const hydrationSlots = async () =>
      (await db.select().from(dataRequest).where(eq(dataRequest.ruleId, hydrationRuleId)))
        .map((request) => request.slotKey)
        .sort();
    expect(await hydrationSlots()).toEqual([
      "2026-11-14T09:00",
      "2026-11-14T12:00",
      "2026-11-14T15:00",
      "2026-11-14T18:00",
    ]);
    const off = await reminderRuleService.update(userId, hydrationRuleId, { active: false }, new Date("2026-11-14T16:10:00Z"));
    expect("rule" in off && off.rule.active).toBe(false);
    // 18:00 was still upcoming: dropped. Elapsed slots stay in the history.
    expect(await hydrationSlots()).toEqual(["2026-11-14T09:00", "2026-11-14T12:00", "2026-11-14T15:00"]);
    await reminderRuleService.update(userId, hydrationRuleId, { active: true }, new Date("2026-11-14T19:00:00Z"));
    await dataRequestService.materialize(userId, day, new Date("2026-11-14T19:30:00Z"));
    // 18:00 fell inside the disabled period and is not recreated; 21:00 is next.
    expect(await hydrationSlots()).toEqual([
      "2026-11-14T09:00",
      "2026-11-14T12:00",
      "2026-11-14T15:00",
      "2026-11-14T21:00",
    ]);
  });
});
