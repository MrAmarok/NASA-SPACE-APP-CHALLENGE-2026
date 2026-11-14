import { eq } from "drizzle-orm";
import { db } from "../db";
import { userPreference } from "../schemas";

export type UserPreferenceData = {
  userId: string;
  theme?: string;
  timezone?: string;
  defaultDashboardId?: string | null;
  settings?: Record<string, unknown>;
};

export class UserPreference {
  private readonly userId: string;
  private theme: string;
  private timezone: string;
  private defaultDashboardId: string | null;
  private settings: Record<string, unknown>;

  constructor(data: UserPreferenceData) {
    this.userId = data.userId;
    this.theme = data.theme ?? "system";
    this.timezone = data.timezone ?? "UTC";
    this.defaultDashboardId = data.defaultDashboardId ?? null;
    this.settings = data.settings ?? {};
  }

  public static fromDatabase(row: typeof userPreference.$inferSelect): UserPreference {
    return new UserPreference({
      userId: row.userId,
      theme: row.theme,
      timezone: row.timezone,
      defaultDashboardId: row.defaultDashboardId,
      settings: row.settings ?? {},
    });
  }

  public static async forUser(userId: string): Promise<UserPreference> {
    const rows = await db
      .select()
      .from(userPreference)
      .where(eq(userPreference.userId, userId))
      .limit(1);
    return rows[0]
      ? UserPreference.fromDatabase(rows[0])
      : new UserPreference({ userId });
  }

  public async store(): Promise<UserPreference> {
    const values = {
      theme: this.theme,
      timezone: this.timezone,
      defaultDashboardId: this.defaultDashboardId,
      settings: this.settings,
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(userPreference)
      .values({ userId: this.userId, ...values })
      .onConflictDoUpdate({ target: userPreference.userId, set: values })
      .returning();
    return UserPreference.fromDatabase(row);
  }

  public toJSON() {
    return {
      userId: this.userId,
      theme: this.theme,
      timezone: this.timezone,
      defaultDashboardId: this.defaultDashboardId,
      settings: this.settings,
    };
  }
}
