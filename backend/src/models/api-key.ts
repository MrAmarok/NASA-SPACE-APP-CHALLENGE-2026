import { apiKey } from "../schemas";

export type ApiKeyData = {
  id?: string;
  userId?: string;
  name: string;
  prefix: string;
  keyHash: string;
  active: boolean;
  createdAt?: Date;
  lastUsedAt?: Date;
};

export class ApiKey {
  private readonly data: ApiKeyData;

  constructor(data: ApiKeyData) {
    this.data = { ...data };
  }

  public static fromDatabase(row: typeof apiKey.$inferSelect): ApiKey {
    return new ApiKey({
      id: row.id,
      userId: row.userId ?? undefined,
      name: row.name,
      prefix: row.prefix,
      keyHash: row.keyHash,
      active: row.active,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt ?? undefined,
    });
  }

  public getId(): string {
    if (!this.data.id) throw new Error("API key is unset");
    return this.data.id;
  }

  public getUserId(): string | undefined {
    return this.data.userId;
  }
}
