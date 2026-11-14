import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { ApiKey } from "../models/api-key";
import { apiKey } from "../schemas";
import { logger } from "./logger";

const hashKey = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export class ApiKeyService {
  public async create(
    name: string,
    userId?: string,
    value = `nasa_${randomBytes(32).toString("base64url")}`,
  ): Promise<{ apiKey: ApiKey; value: string }> {
    const [row] = await db
      .insert(apiKey)
      .values({
        name,
        userId,
        prefix: value.slice(0, 12),
        keyHash: hashKey(value),
      })
      .returning();
    return { apiKey: ApiKey.fromDatabase(row), value };
  }

  public async resolve(value: string | undefined): Promise<ApiKey | undefined> {
    if (!value) return undefined;

    const rows = await db
      .select()
      .from(apiKey)
      .where(eq(apiKey.keyHash, hashKey(value)))
      .limit(1);
    const row = rows[0];
    if (!row || !row.active) return undefined;

    await db
      .update(apiKey)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKey.id, row.id));
    logger.debug("telemetry.api_key.accepted", {
      apiKeyId: row.id,
      prefix: row.prefix,
    });
    return ApiKey.fromDatabase(row);
  }
}

export const apiKeyService = new ApiKeyService();
