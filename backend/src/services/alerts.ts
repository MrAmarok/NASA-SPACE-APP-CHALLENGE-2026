import { and, eq, inArray, SQL } from "drizzle-orm";
import { db } from "../db";
import {
  Alert,
  AlertCategory,
  AlertJSON,
  AlertStatusFilter,
} from "../models/alert";
import { alert, astronaut } from "../schemas";
import { publishDomainEvent } from "./domain-events";

export class AlertService {
  /** Maps user ids to astronaut codes ("AX-01"), falling back to the user id. */
  private async codeResolver(userIds: string[]): Promise<(userId: string) => string> {
    const ids = [...new Set(userIds)];
    const rows = ids.length
      ? await db
          .select({ userId: astronaut.userId, code: astronaut.code })
          .from(astronaut)
          .where(inArray(astronaut.userId, ids))
      : [];
    const codes = new Map(rows.map((row) => [row.userId, row.code]));
    return (userId) => codes.get(userId) ?? userId;
  }

  /** Astronaut code of a user ("AX-01"), or the user id when none is configured. */
  public async astronautCode(userId: string): Promise<string> {
    return (await this.codeResolver([userId]))(userId);
  }

  private async toJSON(alerts: Alert[]): Promise<AlertJSON[]> {
    const codeOf = await this.codeResolver(
      alerts.flatMap((item) => item.referencedUserIds()),
    );
    return alerts.map((item) => item.toJSON(codeOf));
  }

  private async list(
    conditions: SQL[],
    status?: AlertStatusFilter,
  ): Promise<AlertJSON[]> {
    const rows = await db
      .select()
      .from(alert)
      .where(and(...conditions));
    return this.toJSON(
      rows
        .map(Alert.fromDatabase)
        .filter((item) => item.matchesStatus(status))
        .sort(Alert.compare),
    );
  }

  public listForMission(missionId: string, status?: AlertStatusFilter) {
    return this.list([eq(alert.missionId, missionId)], status);
  }

  public listForUser(
    userId: string,
    options: { status?: AlertStatusFilter; category?: AlertCategory } = {},
  ) {
    const conditions = [eq(alert.astronautId, userId)];
    if (options.category) conditions.push(eq(alert.category, options.category));
    return this.list(conditions, options.status);
  }

  /**
   * An alert is visible to (and can be acted on by) its astronaut and the
   * astronauts of the same mission — e.g. the medical officer on the shared
   * crew screen (docs §8.3).
   */
  private async findForActor(alertId: string, actorUserId: string) {
    const [row] = await db.select().from(alert).where(eq(alert.id, alertId)).limit(1);
    if (!row) return undefined;
    if (row.astronautId === actorUserId) return row;
    if (!row.missionId) return undefined;
    const [member] = await db
      .select({ userId: astronaut.userId })
      .from(astronaut)
      .where(and(eq(astronaut.userId, actorUserId), eq(astronaut.missionId, row.missionId)))
      .limit(1);
    return member ? row : undefined;
  }

  private async publish(row: typeof alert.$inferSelect): Promise<AlertJSON> {
    const [json] = await this.toJSON([Alert.fromDatabase(row)]);
    publishDomainEvent({
      type: "alert.updated",
      missionId: row.missionId,
      astronautId: json.astronautId,
      alert: json,
    });
    return json;
  }

  /** Idempotent: the first acknowledgement is kept. */
  public async acknowledge(alertId: string, actorUserId: string, now = new Date()) {
    const row = await this.findForActor(alertId, actorUserId);
    if (!row) return undefined;
    if (row.acknowledgedAt) return (await this.toJSON([Alert.fromDatabase(row)]))[0];
    const [updated] = await db
      .update(alert)
      .set({ acknowledgedAt: now, acknowledgedBy: actorUserId })
      .where(eq(alert.id, alertId))
      .returning();
    return this.publish(updated);
  }

  /** "Prévenir l'équipe médicale". Keeps the first escalation time. */
  public async escalate(
    alertId: string,
    actorUserId: string,
    message?: string,
    now = new Date(),
  ) {
    const row = await this.findForActor(alertId, actorUserId);
    if (!row) return undefined;
    const [updated] = await db
      .update(alert)
      .set({
        escalatedAt: row.escalatedAt ?? now,
        escalatedBy: row.escalatedBy ?? actorUserId,
        escalationMessage: message ?? row.escalationMessage,
      })
      .where(eq(alert.id, alertId))
      .returning();
    return this.publish(updated);
  }
}

export const alertService = new AlertService();
