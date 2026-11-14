import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "../db";
import { telemetryEvent, user } from "../schemas";

export type DataOrigin =
  | "manual"
  | "simulated_device"
  | "real_device"
  | "historical_dataset"
  | "derived"
  | "predicted";

export type Measurement = {
  id: string;
  clientId?: string;
  astronautId: string;
  metric: string;
  value: number | null;
  components?: Record<string, number>;
  unit: string;
  measuredAt: string;
  receivedAt: string;
  origin: DataOrigin;
  source: {
    kind: "device" | "manual" | "import";
    deviceId?: string;
    label: string;
  };
  quality: "valid" | "suspect" | "missing";
  qualityReason?: string;
  requestId?: string;
  context?: Record<string, string | number | boolean>;
};

const origins = new Set<DataOrigin>([
  "manual",
  "simulated_device",
  "real_device",
  "historical_dataset",
  "derived",
  "predicted",
]);

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export const measurementFromEvent = (
  event: typeof telemetryEvent.$inferSelect,
): Measurement => {
  const properties = record(event.properties);
  const origin =
    typeof properties.origin === "string" && origins.has(properties.origin as DataOrigin)
      ? (properties.origin as DataOrigin)
      : event.source?.includes("simulat")
        ? "simulated_device"
        : "real_device";
  const quality =
    properties.quality === "suspect" || properties.quality === "missing"
      ? properties.quality
      : "valid";
  const sourceKind =
    origin === "manual" ? "manual" : origin === "historical_dataset" ? "import" : "device";

  return {
    id: event.id,
    clientId:
      typeof properties.clientId === "string" ? properties.clientId : undefined,
    astronautId: event.userId ?? "",
    metric: event.metric ?? event.name,
    value: quality === "missing" ? null : event.value,
    components:
      properties.components && typeof properties.components === "object"
        ? (properties.components as Record<string, number>)
        : undefined,
    unit: event.unit ?? "",
    measuredAt: event.occurredAt.toISOString(),
    receivedAt: event.createdAt.toISOString(),
    origin,
    source: {
      kind: sourceKind,
      deviceId:
        typeof properties.deviceId === "string" ? properties.deviceId : undefined,
      label: event.source ?? sourceKind,
    },
    quality,
    qualityReason:
      typeof properties.qualityReason === "string"
        ? properties.qualityReason
        : undefined,
    requestId:
      typeof properties.requestId === "string" ? properties.requestId : undefined,
    context: Object.fromEntries(
      Object.entries(properties).filter(
        ([key, value]) =>
          ![
            "origin",
            "quality",
            "qualityReason",
            "clientId",
            "deviceId",
            "requestId",
            "components",
          ].includes(key) &&
          ["string", "number", "boolean"].includes(typeof value),
      ),
    ) as Record<string, string | number | boolean>,
  };
};

export class InterfaceData {
  public async userEvents(
    userId: string,
    options: { metric?: string; from?: Date; to?: Date; limit?: number } = {},
  ) {
    const conditions = [eq(telemetryEvent.userId, userId)];
    if (options.metric) conditions.push(eq(telemetryEvent.metric, options.metric));
    if (options.from) conditions.push(gte(telemetryEvent.occurredAt, options.from));
    if (options.to) conditions.push(lte(telemetryEvent.occurredAt, options.to));

    return db
      .select()
      .from(telemetryEvent)
      .where(and(...conditions))
      .orderBy(desc(telemetryEvent.occurredAt))
      .limit(options.limit ?? 500);
  }

  public async missionEvents(missionId: string, limit = 500) {
    return db
      .select()
      .from(telemetryEvent)
      .where(eq(telemetryEvent.missionId, missionId))
      .orderBy(desc(telemetryEvent.occurredAt))
      .limit(limit);
  }

  public async crew(missionId: string) {
    return db
      .selectDistinct({ user })
      .from(telemetryEvent)
      .innerJoin(user, eq(telemetryEvent.userId, user.id))
      .where(eq(telemetryEvent.missionId, missionId));
  }
}

export const interfaceData = new InterfaceData();
