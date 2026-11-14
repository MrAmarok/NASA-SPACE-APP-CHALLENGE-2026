import { PutObjectCommand } from "@aws-sdk/client-s3";
import { consumerOpts, createInbox, StorageType } from "nats";
import { db } from "../db";
import { HealthObservation } from "../models/health-observation";
import { Telemetry } from "../models/telemetry";
import { healthObservation, telemetryEvent } from "../schemas";
import { logger } from "./logger";
import {
  Infrastructure,
  infrastructure,
  interactionSubject,
  healthObservationSubject,
  telemetryBucket,
  telemetrySubject,
} from "./infrastructure";
import { publishPersistedTelemetry } from "./realtime";
import { telemetryHub } from "./telemetry-hub";

type TelemetryMessage = {
  kind: "telemetry";
  telemetry: ReturnType<Telemetry["toJSON"]>;
  raw: Record<string, unknown>;
};

type HealthObservationMessage = {
  kind: "health-observation";
  observation: ReturnType<HealthObservation["toJSON"]>;
  raw: Record<string, unknown>;
};

export class TelemetryIngestion {
  constructor(private readonly services: Infrastructure) {}

  public async publish(
    subject: typeof telemetrySubject | typeof interactionSubject,
    telemetry: Telemetry,
    raw: Record<string, unknown>,
  ): Promise<void> {
    if (!this.services.nats) throw new Error("NATS is not connected");
    const message: TelemetryMessage = {
      kind: "telemetry",
      telemetry: telemetry.toJSON(),
      raw,
    };
    await this.services.jetstream.publish(
      subject,
      this.services.codec.encode(JSON.stringify(message)),
    );
  }

  public async publishHealthObservation(
    observation: HealthObservation,
    raw: Record<string, unknown>,
  ): Promise<void> {
    if (!this.services.nats) throw new Error("NATS is not connected");
    const message: HealthObservationMessage = {
      kind: "health-observation",
      observation: observation.toJSON(),
      raw,
    };
    await this.services.jetstream.publish(
      healthObservationSubject,
      this.services.codec.encode(JSON.stringify(message)),
    );
  }

  public async start(): Promise<void> {
    if (!this.services.nats) throw new Error("NATS is not connected");
    const manager = await this.services.nats.jetstreamManager();
    try {
      const stream = await manager.streams.info("TELEMETRY");
      if (!stream.config.subjects.includes("health.>")) {
        await manager.streams.update("TELEMETRY", {
          ...stream.config,
          subjects: [...stream.config.subjects, "health.>"],
        });
      }
    } catch {
      await manager.streams.add({
        name: "TELEMETRY",
        subjects: ["telemetry.>", "health.>"],
        storage: StorageType.File,
      });
    }

    const options = consumerOpts();
    options.durable("telemetry-worker");
    options.deliverTo(createInbox());
    options.deliverAll();
    options.ackExplicit();
    const subscription = await this.services.jetstream.subscribe(
      ">",
      options,
    );

    for await (const message of subscription) {
      try {
        const payload = JSON.parse(this.services.codec.decode(message.data)) as
          | TelemetryMessage
          | HealthObservationMessage;
        if (payload.kind === "health-observation") {
          await this.persistHealthObservation(payload);
        } else {
          await this.persist(payload);
        }
        message.ack();
      } catch (error) {
        logger.error("telemetry.persist.failed", {
          ...errorDetails(error),
        });
        message.nak(2000);
      }
    }
  }

  private async persist(message: TelemetryMessage): Promise<void> {
    const telemetry = Telemetry.fromJSON(message.telemetry);
    const [row] = await db
      .insert(telemetryEvent)
      .values(telemetry.toDatabase())
      .onConflictDoNothing()
      .returning();
    if (!row) return;

    const data = Telemetry.fromDatabase(row).toJSON();
    if (data.missionId && data.metric) {
      await this.services.redis.set(
        `telemetry:latest:${data.missionId}:${data.metric}`,
        JSON.stringify(data),
      );
    }

    await this.services.s3.send(
      new PutObjectCommand({
        Bucket: telemetryBucket,
        Key: `telemetry/${data.createdAt?.toISOString() ?? Date.now()}-${data.id}.json`,
        Body: JSON.stringify(message.raw),
        ContentType: "application/json",
      }),
    );
    // Legacy `telemetry` event, then the typed events (measurement.created,
    // environment.reading, device.status), scoped for `subscribe` filters.
    await publishPersistedTelemetry(row, {
      legacy: {
        type: "telemetry",
        policy: data.userId ? "authenticated" : "unauthenticated",
        telemetry: data,
      },
    });
  }

  private async persistHealthObservation(
    message: HealthObservationMessage,
  ): Promise<void> {
    const observation = HealthObservation.fromJSON(message.observation);
    const [row] = await db
      .insert(healthObservation)
      .values(observation.toDatabase())
      .onConflictDoNothing()
      .returning();
    if (!row) return;

    const data = HealthObservation.fromDatabase(row).toJSON();
    if (data.missionId) {
      await this.services.redis.set(
        `health:latest:${data.astronautId}:${data.metric}`,
        JSON.stringify(data),
      );
    }

    await this.services.s3.send(
      new PutObjectCommand({
        Bucket: telemetryBucket,
        Key: `health/${data.receivedAt?.toISOString() ?? Date.now()}-${data.id}.json`,
        Body: JSON.stringify(message.raw),
        ContentType: "application/json",
      }),
    );
    telemetryHub.broadcast({
      type: "health-observation",
      policy: "authenticated",
      observation: data,
    });

    // The interface routes read `telemetry_event`: mirror the observation as a
    // personal reading so it shows in /me/* and emits measurement.created.
    const provenance = (data.provenance ?? {}) as Record<string, unknown>;
    const deviceId =
      data.deviceId ?? (typeof provenance.deviceId === "string" ? provenance.deviceId : undefined);
    const [mirror] = await db
      .insert(telemetryEvent)
      .values({
        anonymousId: deviceId ?? `health:${data.astronautId}`,
        userId: data.astronautId,
        name: "metric",
        missionId: data.missionId ?? null,
        source: deviceId ?? data.source,
        metric: data.metric,
        value: data.value,
        unit: data.unit,
        sequence: data.sequence ?? null,
        occurredAt: data.measuredAt,
        properties: {
          ...provenance,
          origin:
            typeof provenance.origin === "string"
              ? provenance.origin
              : data.synthetic || data.source === "simulated_device"
                ? "simulated_device"
                : "real_device",
          quality: data.quality === "ok" ? "valid" : data.quality,
          ...(deviceId ? { deviceId } : {}),
          healthObservationId: data.id,
        },
      })
      .returning();
    if (mirror) await publishPersistedTelemetry(mirror);
  }
}

const errorDetails = (error: unknown) =>
  error instanceof Error
    ? { error: error.name, errorMessage: error.message }
    : { error: String(error) };

export const telemetryIngestion = new TelemetryIngestion(infrastructure);
