/**
 * Typed real-time events (docs/Data_API_Interface.md §4) built from
 * persisted rows, and the publish helpers used by the other domains.
 *
 *   publishPersistedTelemetry(row)  → "telemetry" + measurement.created /
 *                                     environment.reading / device.status
 *   publishForUser(userId, type, payload) → any typed event scoped to an
 *                                     astronaut (alert.*, request.updated…)
 */
import { db } from "../db";
import { astronaut } from "../schemas";
import { eq } from "drizzle-orm";
import {
  EVENT_NAMES,
  isEnvironmentMetric,
  measurementFor,
  measurementFromEvent,
  metricCatalog,
  moduleLabel,
  TelemetryRow,
} from "./interface-data";
import { EventScope, telemetryHub } from "./telemetry-hub";

export type AstronautRef = { userId: string; code: string; missionId: string | null };

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { value: AstronautRef | null; at: number }>();

/** Astronaut code and mission of a user (cached for a minute). */
export const astronautRef = async (userId?: string | null): Promise<AstronautRef | null> => {
  if (!userId) return null;
  const cached = cache.get(userId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  const [row] = await db
    .select({ userId: astronaut.userId, code: astronaut.code, missionId: astronaut.missionId })
    .from(astronaut)
    .where(eq(astronaut.userId, userId))
    .limit(1);
  const value = row ?? null;
  cache.set(userId, { value, at: Date.now() });
  return value;
};

export const scopeFor = (
  ref: AstronautRef | null,
  extra: { missionId?: string | null; userId?: string | null } = {},
): EventScope => ({
  missionId: extra.missionId ?? ref?.missionId ?? null,
  astronautIds: [ref?.code, ref?.userId ?? extra.userId],
});

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/**
 * A typed event and, when it differs from the sender's, its audience. Cabin air and
 * mission devices concern the whole mission, whoever sent the row: the station's
 * ingestion key belongs to a service user, whose scope would hide these events from
 * every signed-in astronaut (their subscription names their own code).
 */
export type TypedEvent = { type: string; payload: Record<string, unknown>; scope?: EventScope };

const missionWide = (missionId: string | null): EventScope => ({ missionId, astronautIds: [] });

/** Pure mapping from a persisted telemetry row to the §4 typed events. */
export const typedEventsFor = (row: TelemetryRow, ref: AstronautRef | null = null): TypedEvent[] => {
  const events: TypedEvent[] = [];
  const properties = record(row.properties);
  const missionId = row.missionId ?? ref?.missionId ?? null;
  const isReading = (EVENT_NAMES.measurement as readonly string[]).includes(row.name) && !!row.metric;

  if (isReading && isEnvironmentMetric(row.metric)) {
    const measurement = measurementFromEvent(row);
    const module = text(properties.module) ?? "unknown";
    events.push({
      type: "environment.reading",
      payload: {
        missionId: row.missionId,
        reading: {
          metric: measurement.metric,
          label: metricCatalog[measurement.metric]?.label ?? measurement.metric,
          value: measurement.value,
          unit: measurement.unit,
          at: measurement.measuredAt,
          module,
          moduleLabel: moduleLabel(module),
          sensorId: measurement.source.deviceId ?? row.source ?? null,
          origin: measurement.origin,
          quality: measurement.quality,
        },
      },
      scope: missionWide(missionId),
    });
  } else if (isReading && row.userId) {
    events.push({
      type: "measurement.created",
      payload: {
        missionId,
        astronautId: ref?.code ?? row.userId,
        measurement: measurementFor(row, ref?.code),
      },
    });
  }

  if (row.name === EVENT_NAMES.deviceStatus && row.source) {
    const assigned = text(properties.assignedAstronautId) ?? ref?.code;
    events.push({
      type: "device.status",
      payload: {
        missionId,
        device: {
          id: row.source,
          kind: text(properties.kind) ?? "env_sensor",
          label: text(properties.label) ?? row.source,
          simulated: properties.simulated !== false,
          status: text(properties.status) ?? "connected",
          lastSeenAt: row.occurredAt.toISOString(),
          ...(assigned ? { assignedAstronautId: assigned } : {}),
          ...(text(properties.module) ? { module: text(properties.module) } : {}),
        },
      },
      // A wearable's status goes to its wearer (and the mission screens); a station device's to everyone.
      scope: assigned ? { missionId, astronautIds: [assigned] } : missionWide(missionId),
    });
  }
  return events;
};

/**
 * Broadcasts a persisted telemetry row: the legacy `telemetry` event, then
 * the typed events. Best effort — never throws into the persistence path.
 */
export const publishPersistedTelemetry = async (
  row: TelemetryRow,
  options: { legacy?: Record<string, unknown> } = {},
): Promise<void> => {
  try {
    const ref = await astronautRef(row.userId);
    const scope = scopeFor(ref, { missionId: row.missionId, userId: row.userId });
    if (options.legacy) telemetryHub.broadcast(options.legacy, scope);
    for (const event of typedEventsFor(row, ref)) {
      telemetryHub.publish(event.type, event.payload, event.scope ?? scope);
    }
  } catch {
    // Real-time delivery is best effort; REST stays the source of truth.
  }
};

/**
 * Publish helper for the other domains, e.g.
 * `await publishForUser(alertRow.astronautId, "alert.created", { alert })`.
 * Adds `missionId` / `astronautId` (code) to the payload and scopes delivery.
 */
export const publishForUser = async (
  userId: string,
  type: string,
  payload: Record<string, unknown>,
  missionId?: string | null,
): Promise<void> => {
  try {
    const ref = await astronautRef(userId);
    telemetryHub.publish(
      type,
      {
        missionId: missionId ?? ref?.missionId ?? null,
        astronautId: ref?.code ?? userId,
        ...payload,
      },
      scopeFor(ref, { missionId, userId }),
    );
  } catch {
    // best effort
  }
};
