import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * Medical documents live in the S3-compatible store configured by the `S3_*`
 * variables (LocalStack in development), under `medical-records/`. The clients
 * are created lazily so importing this module (e.g. from the seed) does not
 * open any connection.
 */
const config = () => ({
  endpoint: Bun.env.S3_ENDPOINT ?? "http://localhost:4566",
  region: Bun.env.S3_REGION ?? "us-east-1",
  accessKeyId: Bun.env.S3_ACCESS_KEY ?? "mission",
  secretAccessKey: Bun.env.S3_SECRET_KEY ?? "mission-dev-password",
  bucket: Bun.env.S3_BUCKET ?? "mission-telemetry",
});

export const DOCUMENT_URL_TTL_SECONDS = 300;

export class MedicalDocumentStore {
  private client?: S3Client;
  private presigner?: Bun.S3Client;
  private bucketReady?: Promise<void>;

  private s3(): S3Client {
    const { endpoint, region, accessKeyId, secretAccessKey } = config();
    this.client ??= new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
    return this.client;
  }

  private ensureBucket(): Promise<void> {
    const { bucket } = config();
    this.bucketReady ??= this.s3()
      .send(new HeadBucketCommand({ Bucket: bucket }))
      .then(() => undefined)
      .catch(async () => {
        await this.s3().send(new CreateBucketCommand({ Bucket: bucket }));
      })
      .catch((error) => {
        this.bucketReady = undefined;
        throw error;
      });
    return this.bucketReady;
  }

  public static keyFor(userId: string, recordId: string, index: number, filename: string) {
    const safe = filename.replace(/[^\w.-]+/g, "_").slice(-120) || "document";
    return `medical-records/${userId}/${recordId}/${index}-${safe}`;
  }

  public async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.ensureBucket();
    await this.s3().send(
      new PutObjectCommand({
        Bucket: config().bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  /** Time-limited GET URL; the object store serves the file directly. */
  public presign(key: string, expiresIn = DOCUMENT_URL_TTL_SECONDS): string {
    const { endpoint, region, accessKeyId, secretAccessKey, bucket } = config();
    this.presigner ??= new Bun.S3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
      bucket,
    });
    return this.presigner.presign(key, { method: "GET", expiresIn });
  }

  public destroy(): void {
    this.client?.destroy();
    this.client = undefined;
  }
}

export const medicalDocumentStore = new MedicalDocumentStore();
