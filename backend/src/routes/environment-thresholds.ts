import { Elysia, t } from "elysia";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { missionThreshold } from "../schemas";
import { authenticatedUser } from "../services/auth";
import { interfaceData } from "../services/interface-data";
import { canEditCrewVitals } from "../models/medical-permissions";
import { THRESHOLD_METRICS, validateThreshold, type MissionThresholdJSON } from "../models/mission-threshold";
import type { AstronautProfile } from "../services/interface-data";

/** JSON shape of one validated threshold row. */
const toThreshold = (row: typeof missionThreshold.$inferSelect): MissionThresholdJSON => ({
  id: row.id,
  metric: row.metric,
  low: row.low,
  high: row.high,
  note: row.note,
  validatedBy: row.validatedBy,
  validatedAt: row.validatedAt.toISOString(),
});

/** Signed-in astronaut profile, or null. */
const actorOf = async (authorization?: string): Promise<AstronautProfile | null> => {
  const user = await authenticatedUser(authorization);
  if (!user) return null;
  return (await interfaceData.astronautProfile(user.getUuid())) ?? null;
};

/**
 * Alert thresholds of a mission (environment readings). Reading is public; validating one
 * replaces "to be validated by the medical team" — an onboard doctor astronaut does it.
 */
export const environmentThresholdRoutes = new Elysia({ prefix: "/missions/:missionId/thresholds" })
  .get("/", async ({ params }) => ({
    thresholds: (await db.select().from(missionThreshold).where(eq(missionThreshold.missionId, params.missionId))).map(toThreshold),
  }), {
    detail: {
      tags: ["Missions"],
      summary: "Validated alert thresholds",
      description:
        "The mission's validated alert thresholds (environment metrics), most relevant first. Empty until an onboard doctor validates one — until then the Environment screen says the thresholds are to be validated by the medical team.",
    },
  })
  .post("/", async ({ headers, params, body, set }) => {
    const actor = await actorOf(headers.authorization);
    if (!actor) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    if (!canEditCrewVitals(actor, params.missionId)) {
      set.status = 403;
      return { error: "Only a doctor in the same mission may validate alert thresholds" };
    }
    const error = validateThreshold(body);
    if (error) {
      set.status = 422;
      return { error: `Invalid threshold (${error}): known metric and bounds with low < high are required` };
    }
    const [row] = await db
      .insert(missionThreshold)
      .values({
        missionId: params.missionId,
        metric: body.metric,
        low: body.low,
        high: body.high,
        note: body.note?.trim() || null,
        validatedBy: `${actor.firstname} ${actor.lastname}`.trim(),
      })
      .onConflictDoUpdate({
        target: [missionThreshold.missionId, missionThreshold.metric],
        set: {
          low: body.low,
          high: body.high,
          note: body.note?.trim() || null,
          validatedBy: `${actor.firstname} ${actor.lastname}`.trim(),
          validatedAt: new Date(),
        },
      })
      .returning();
    return { threshold: toThreshold(row!) };
  }, {
    body: t.Object({
      metric: t.Union(THRESHOLD_METRICS.map((metric) => t.Literal(metric))),
      low: t.Number(),
      high: t.Number(),
      note: t.Optional(t.String({ maxLength: 500 })),
    }),
    detail: {
      tags: ["Missions"],
      summary: "Validate an alert threshold",
      description:
        "\"To be validated by the medical team\": an onboard doctor astronaut sets the safe range of one environment metric for the mission. Validating again replaces the previous range. 403 when the signed-in astronaut is not a doctor of this mission.",
      security: [{ bearerAuth: [] }],
    },
  })
  .delete("/:metric", async ({ headers, params, set }) => {
    const actor = await actorOf(headers.authorization);
    if (!actor) {
      set.status = 401;
      return { error: "Authentication required" };
    }
    if (!canEditCrewVitals(actor, params.missionId)) {
      set.status = 403;
      return { error: "Only a doctor in the same mission may withdraw alert thresholds" };
    }
    const [row] = await db
      .delete(missionThreshold)
      .where(and(eq(missionThreshold.missionId, params.missionId), eq(missionThreshold.metric, params.metric)))
      .returning();
    if (!row) {
      set.status = 404;
      return { error: `No validated threshold for ${params.metric}` };
    }
    return { threshold: toThreshold(row) };
  }, {
    detail: {
      tags: ["Missions"],
      summary: "Withdraw an alert threshold",
      description: "Removes the validated range of one metric; the metric goes back to \"to be validated by the medical team\".",
      security: [{ bearerAuth: [] }],
    },
  });
