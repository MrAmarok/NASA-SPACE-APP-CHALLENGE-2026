import { PutObjectCommand } from "@aws-sdk/client-s3";
import { consumerOpts, createInbox, StorageType } from "nats";
import { db } from "../db";
import { Telemetry } from "../models/telemetry";
import { telemetryEvent } from "../schemas";
import { logger } from "./logger";
import {
  Infrastructure,
  infrastructure,
  interactionSubject,
  telemetryBucket,
  telemetrySubject,
} from "./infrastructure";
import { telemetryHub } from "./telemetry-hub";

type TelemetryMessage = {
  telemetry: ReturnType<Telemetry["toJSON"]>;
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
      telemetry: telemetry.toJSON(),
      raw,
    };
    await this.services.jetstream.publish(
      subject,
      this.services.codec.encode(JSON.stringify(message)),
    );
  }

  public async start(): Promise<void> {
    if (!this.services.nats) throw new Error("NATS is not connected");
    const manager = await this.services.nats.jetstreamManager();
    try {
      await manager.streams.info("TELEMETRY");
    } catch {
      await manager.streams.add({
        name: "TELEMETRY",
        subjects: ["telemetry.>"],
        storage: StorageType.File,
      });
    }

    const options = consumerOpts();
    options.durable("telemetry-worker");
    options.deliverTo(createInbox());
    options.deliverAll();
    options.ackExplicit();
    const subscription = await this.services.jetstream.subscribe(
      "telemetry.>",
      options,
    );

    for await (const message of subscription) {
      try {
        await this.persist(JSON.parse(this.services.codec.decode(message.data)));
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
    telemetryHub.broadcast({
      type: "telemetry",
      policy: data.userId ? "authenticated" : "unauthenticated",
      telemetry: data,
    });
  }
}

const errorDetails = (error: unknown) =>
  error instanceof Error
    ? { error: error.name, errorMessage: error.message }
    : { error: String(error) };

export const telemetryIngestion = new TelemetryIngestion(infrastructure);
