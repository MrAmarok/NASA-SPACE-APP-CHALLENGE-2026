import { Elysia, t } from "elysia";
import { and, eq, or } from "drizzle-orm";
import { db } from "../db";
import { astronaut } from "../schemas";
import { HealthObservation } from "../models/health-observation";
import { apiKeyService } from "../services/api-key";
import { authenticatedUser } from "../services/auth";
import { healthObservationSubject } from "../services/infrastructure";
import { telemetryIngestion } from "../services/telemetry-ingestion";

const observationBody = t.Object({
  astronautId: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  missionId: t.Optional(t.String({ maxLength: 255 })),
  metric: t.String({ minLength: 1, maxLength: 255 }),
  value: t.Number(),
  unit: t.String({ minLength: 1, maxLength: 50 }),
  measuredAt: t.String(),
  source: t.String({ minLength: 1, maxLength: 50 }),
  synthetic: t.Optional(t.Boolean()),
  quality: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  deviceId: t.Optional(t.String({ maxLength: 255 })),
  sequence: t.Optional(t.Integer({ minimum: 0 })),
  idempotencyKey: t.String({ minLength: 1, maxLength: 255 }),
  provenance: t.Optional(t.Record(t.String(), t.Unknown())),
});

/** Crew member by user id or code, optionally restricted to a mission. */
const crewMember = async (idOrCode: string, missionId?: string) => {
  const match = or(eq(astronaut.userId, idOrCode), eq(astronaut.code, idOrCode));
  const [row] = await db
    .select({ userId: astronaut.userId, missionId: astronaut.missionId })
    .from(astronaut)
    .where(missionId ? and(match, eq(astronaut.missionId, missionId)) : match)
    .limit(1);
  return row ?? null;
};

export const healthObservationRoutes = new Elysia({
  prefix: "/health-observations",
}).post(
  "/",
  async ({ body, headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    const key = user ? null : await apiKeyService.resolve(headers["x-api-key"]);
    if (!user && !key) {
      set.status = 401;
      return { error: "Authentication or a valid X-API-Key is required" };
    }

    // `astronautId` accepts the user id or the crew code ("AX-01").
    const target = body.astronautId
      ? await crewMember(body.astronautId, user ? undefined : body.missionId)
      : null;
    let astronautId: string | undefined;
    if (user) {
      // Astronauts may only submit observations for themselves.
      astronautId = user.getUuid();
      if (body.astronautId && target?.userId !== astronautId && body.astronautId !== astronautId) {
        set.status = 403;
        return { error: "You may only submit observations for yourself" };
      }
    } else if (body.astronautId) {
      // Machine ingestion (station gateway / simulated devices): an ingestion key may
      // submit for any crew member of the observation's mission.
      if (!target) {
        set.status = 403;
        return { error: "astronautId must be a crew member of missionId" };
      }
      astronautId = target.userId;
    } else {
      astronautId = key?.getUserId() ?? undefined;
    }
    if (!astronautId) {
      set.status = 422;
      return { error: "astronautId is required with an ingestion key" };
    }

    const observation = new HealthObservation({
      id: Bun.randomUUIDv7(),
      astronautId,
      missionId: body.missionId,
      metric: body.metric,
      value: body.value,
      unit: body.unit,
      measuredAt: new Date(body.measuredAt),
      source: body.source,
      synthetic: body.synthetic ?? false,
      quality: body.quality ?? "ok",
      deviceId: body.deviceId,
      sequence: body.sequence,
      idempotencyKey: body.idempotencyKey,
      provenance: body.provenance,
    });
    await telemetryIngestion.publishHealthObservation(
      observation,
      body as Record<string, unknown>,
    );
    set.status = 201;
    return { id: observation.getId(), policy: "health-observation" };
  },
  {
    body: observationBody,
    detail: {
      tags: ["Health"],
      summary: "Submit a health observation",
      description:
        "Queues an immutable astronaut health observation with provenance and idempotency metadata. With an ingestion API key (station gateway, simulated devices), `astronautId` may be any crew member of `missionId`, by user id or crew code.",
      security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
    },
  },
);
