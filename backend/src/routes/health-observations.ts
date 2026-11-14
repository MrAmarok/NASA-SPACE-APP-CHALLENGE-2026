import { Elysia, t } from "elysia";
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

export const healthObservationRoutes = new Elysia({
  prefix: "/health-observations",
}).post(
  "/",
  async ({ body, headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    const key = await apiKeyService.resolve(headers["x-api-key"]);
    const actorId = user?.getUuid() ?? key?.getUserId();
    if (!actorId) {
      set.status = 401;
      return { error: "Authentication or a valid X-API-Key is required" };
    }

    if (body.astronautId && body.astronautId !== actorId) {
      set.status = 403;
      return { error: "You may only submit observations for yourself" };
    }

    const observation = new HealthObservation({
      id: Bun.randomUUIDv7(),
      astronautId: body.astronautId ?? actorId,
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
        "Queues an immutable astronaut health observation with provenance and idempotency metadata.",
      security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
    },
  },
);
