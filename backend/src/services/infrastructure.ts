import { S3Client, HeadBucketCommand, CreateBucketCommand } from "@aws-sdk/client-s3";
import Redis from "ioredis";
import { connect, NatsConnection, StringCodec } from "nats";
import { logger } from "./logger";

export const telemetrySubject = "telemetry.acquisition";
export const interactionSubject = "telemetry.interaction";
export const healthObservationSubject = "health.observation";
export const telemetryBucket = Bun.env.S3_BUCKET ?? "mission-telemetry";

export class Infrastructure {
  public readonly redis = new Redis(
    Bun.env.REDIS_URL ?? "redis://localhost:6379",
  );
  public readonly s3 = new S3Client({
    endpoint: Bun.env.S3_ENDPOINT ?? "http://localhost:4566",
    region: Bun.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: Bun.env.S3_ACCESS_KEY ?? "mission",
      secretAccessKey: Bun.env.S3_SECRET_KEY ?? "mission-dev-password",
    },
  });
  public nats?: NatsConnection;
  public readonly codec = StringCodec();

  public get jetstream() {
    if (!this.nats) throw new Error("NATS is not connected");
    return this.nats.jetstream();
  }

  public async start(): Promise<void> {
    this.nats = await connect({
      servers: Bun.env.NATS_URL ?? "nats://localhost:4222",
    });
    await this.redis.ping();
    await this.ensureBucket();
    logger.info("infrastructure.connected", {
      nats: Bun.env.NATS_URL ?? "nats://localhost:4222",
      redis: Bun.env.REDIS_URL ?? "redis://localhost:6379",
      bucket: telemetryBucket,
    });
  }

  public async stop(): Promise<void> {
    await this.nats?.drain();
    await this.redis.quit();
    this.s3.destroy();
  }

  private async ensureBucket(): Promise<void> {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: telemetryBucket }));
    } catch {
      await this.s3.send(new CreateBucketCommand({ Bucket: telemetryBucket }));
    }
  }
}

export const infrastructure = new Infrastructure();
