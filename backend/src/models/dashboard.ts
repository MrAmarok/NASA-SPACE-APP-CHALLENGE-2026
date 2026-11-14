import { and, eq } from "drizzle-orm";
import { db } from "../db";
import {
  dashboard,
  DashboardLayoutItem,
  DashboardWidget,
} from "../schemas";

export type { DashboardLayoutItem, DashboardWidget } from "../schemas";

export type DashboardData = {
  id?: string;
  userId: string;
  name: string;
  layout?: DashboardLayoutItem[];
  widgets?: DashboardWidget[];
  version?: number;
};

export class Dashboard {
  private readonly id?: string;
  private readonly userId: string;
  private name: string;
  private layout: DashboardLayoutItem[];
  private widgets: DashboardWidget[];
  private version: number;

  constructor(data: DashboardData) {
    this.id = data.id;
    this.userId = data.userId;
    this.name = data.name;
    this.layout = data.layout ?? [];
    this.widgets = data.widgets ?? [];
    this.version = data.version ?? 1;
  }

  public static fromDatabase(row: typeof dashboard.$inferSelect): Dashboard {
    return new Dashboard({
      id: row.id,
      userId: row.userId,
      name: row.name,
      layout: row.layout,
      widgets: row.widgets,
      version: row.version,
    });
  }

  public static async findForUser(userId: string): Promise<Dashboard[]> {
    const rows = await db
      .select()
      .from(dashboard)
      .where(eq(dashboard.userId, userId));
    return rows.map((row) => Dashboard.fromDatabase(row));
  }

  public static async findForUserById(
    userId: string,
    id: string,
  ): Promise<Dashboard | undefined> {
    const rows = await db
      .select()
      .from(dashboard)
      .where(and(eq(dashboard.userId, userId), eq(dashboard.id, id)))
      .limit(1);
    return rows[0] ? Dashboard.fromDatabase(rows[0]) : undefined;
  }

  public async store(): Promise<Dashboard> {
    const values = {
      userId: this.userId,
      name: this.name,
      layout: this.layout,
      widgets: this.widgets,
      version: this.version,
      updatedAt: new Date(),
    };

    if (!this.id) {
      const [row] = await db.insert(dashboard).values(values).returning();
      return Dashboard.fromDatabase(row);
    }

    const [row] = await db
      .update(dashboard)
      .set(values)
      .where(and(eq(dashboard.userId, this.userId), eq(dashboard.id, this.id)))
      .returning();
    return Dashboard.fromDatabase(row);
  }

  public getId(): string {
    if (!this.id) throw new Error("Dashboard is unset");
    return this.id;
  }

  public toJSON() {
    return {
      id: this.getId(),
      userId: this.userId,
      name: this.name,
      layout: this.layout,
      widgets: this.widgets,
      version: this.version,
    };
  }
}
