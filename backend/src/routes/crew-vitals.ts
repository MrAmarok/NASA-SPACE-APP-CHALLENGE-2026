import { Elysia, t } from "elysia";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { astronaut, telemetryEvent } from "../schemas";
import { authenticatedUser } from "../services/auth";
import { EVENT_NAMES, interfaceData, measurementFromEvent, metricsInCategory } from "../services/interface-data";
import { canEditCrewVitals, validVitalCorrection } from "../models/medical-permissions";
import { publishPersistedTelemetry } from "../services/realtime";

const doctor = async (authorization?: string) => {
  const user = await authenticatedUser(authorization);
  if (!user) return null;
  return (await interfaceData.astronautProfile(user.getUuid())) ?? null;
};

export const crewVitalsRoutes = new Elysia({ prefix: "/me/crew-vitals" })
  .get("/", async ({ headers, set }) => {
    const actor = await doctor(headers.authorization);
    if (!actor || !canEditCrewVitals(actor, actor.missionId)) {
      set.status = 403;
      return { error: "A mission doctor is required" };
    }
    const members = await interfaceData.crew(actor.missionId!);
    return { crew: await Promise.all(members.map(async (member) => ({
      id: member.astronaut.code,
      name: `${member.user.firstname} ${member.user.lastname}`,
      ...(await interfaceData.measurements(member.user.id, { metrics: metricsInCategory("vitals"), limit: 50 })),
    }))) };
  })
  .patch("/:astronautId/:measurementId", async ({ headers, params, body, set }) => {
    const actor = await doctor(headers.authorization);
    const [target] = await db.select().from(astronaut).where(eq(astronaut.code, params.astronautId)).limit(1);
    if (!actor || !target || !canEditCrewVitals(actor, target.missionId)) {
      set.status = 403;
      return { error: "Only a doctor in the same mission may edit crew vitals" };
    }
    const updated = await db.transaction(async (tx) => {
      const conditions = and(eq(telemetryEvent.id, params.measurementId), eq(telemetryEvent.userId, target.userId),
        inArray(telemetryEvent.metric, metricsInCategory("vitals")), inArray(telemetryEvent.name, [...EVENT_NAMES.measurement]));
      const [row] = await tx.select().from(telemetryEvent).where(conditions).for("update").limit(1);
      if (!row) return null;
      if (!validVitalCorrection(row.metric, body)) return "invalid" as const;
      const properties = row.properties ?? {};
      const corrections = Array.isArray(properties.corrections) ? properties.corrections : [];
      const [result] = await tx.update(telemetryEvent).set({ value: body.value, properties: {
        ...properties, quality: "valid", components: body.components ?? properties.components,
        corrections: [...corrections, { actorId: actor.userId, at: new Date().toISOString(), reason: body.reason,
          previousValue: row.value, previousComponents: properties.components, previousQuality: properties.quality }],
      } }).where(and(conditions, eq(telemetryEvent.occurredAt, row.occurredAt))).returning();
      return result;
    });
    if (updated === "invalid") { set.status = 422; return { error: "A correction requires a reason and valid values. Blood pressure requires systolic and diastolic components." }; }
    if (!updated) { set.status = 404; return { error: "Vital reading not found" }; }
    void publishPersistedTelemetry(updated);
    return { measurement: measurementFromEvent(updated) };
  }, { body: t.Object({ value: t.Number(), reason: t.String({ minLength: 1, maxLength: 1000 }),
    components: t.Optional(t.Record(t.String(), t.Number())),
  }) });
