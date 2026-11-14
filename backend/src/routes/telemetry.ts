import { Elysia, t } from "elysia";
import { Telemetry } from "../models/telemetry";
import { apiKeyService } from "../services/api-key";
import { authenticatedUser } from "../services/auth";
import {
  interactionSubject,
  telemetrySubject,
} from "../services/infrastructure";
import { telemetryIngestion } from "../services/telemetry-ingestion";

const telemetryBody = t.Object({
  anonymousId: t.String({ minLength: 1, maxLength: 255 }),
  name: t.String({ minLength: 1, maxLength: 255 }),
  missionId: t.Optional(t.String({ maxLength: 255 })),
  source: t.Optional(t.String({ maxLength: 255 })),
  metric: t.Optional(t.String({ maxLength: 255 })),
  value: t.Optional(t.Number()),
  unit: t.Optional(t.String({ maxLength: 50 })),
  sequence: t.Optional(t.Integer({ minimum: 0 })),
  timestamp: t.Optional(t.String()),
  properties: t.Optional(t.Record(t.String(), t.Unknown())),
});

const insertTelemetry = async (
  body: typeof telemetryBody.static,
  userId: string | undefined,
  subject: typeof telemetrySubject | typeof interactionSubject,
) => {
  const telemetry = new Telemetry({
    id: Bun.randomUUIDv7(),
    anonymousId: body.anonymousId,
    userId,
    name: body.name,
    missionId: body.missionId,
    source: body.source,
    metric: body.metric,
    value: body.value,
    unit: body.unit,
    sequence: body.sequence,
    occurredAt: body.timestamp ? new Date(body.timestamp) : undefined,
    properties: body.properties,
  });
  await telemetryIngestion.publish(
    subject,
    telemetry,
    body as Record<string, unknown>,
  );
  return telemetry.getId();
};

export const telemetryRoutes = new Elysia({ prefix: "/telemetry" })
  .post(
    "/",
    async ({ body, headers, set }) => {
      const key = await apiKeyService.resolve(headers["x-api-key"]);
      if (!key) {
        set.status = 401;
        return { error: "A valid X-API-Key is required" };
      }

      const id = await insertTelemetry(body, key.getUserId(), telemetrySubject);
      set.status = 201;
      return { id, policy: "telemetry-acquisition" };
    },
    {
      body: telemetryBody,
      detail: {
        tags: ["Telemetry"],
        summary: "Acquire mission telemetry",
        description:
          "Persists machine telemetry and broadcasts it to connected clients. Requires an active X-API-Key.",
        security: [{ apiKeyAuth: [] }],
      },
    },
  )
  .post(
    "/events",
    async ({ body, headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      const id = await insertTelemetry(
        body,
        user?.getUuid(),
        interactionSubject,
      );
      set.status = 201;
      return {
        id,
        policy: user ? "authenticated" : "unauthenticated",
      };
    },
    {
      body: telemetryBody,
      detail: {
        tags: ["Telemetry"],
        summary: "Record an app interaction",
        description:
          "Records authenticated or anonymous dashboard interaction telemetry without requiring an ingestion API key.",
      },
    },
  );
