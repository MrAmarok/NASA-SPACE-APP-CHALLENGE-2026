import { alert, AlertEvidence } from "../schemas";

export const alertCategories = [
  "vitals",
  "sleep_mind",
  "activity",
  "environment",
  "device",
] as const;
export type AlertCategory = (typeof alertCategories)[number];

/**
 * `active` = not resolved (acknowledged or not), `acknowledged` /
 * `unacknowledged` narrow active alerts, `resolved` = closed alerts.
 */
export const alertStatusFilters = [
  "active",
  "acknowledged",
  "unacknowledged",
  "resolved",
] as const;
export type AlertStatusFilter = (typeof alertStatusFilters)[number];

export type AlertJSON = {
  id: string;
  astronautId: string;
  category: AlertCategory;
  severity: "caution" | "critical";
  kind: "validated_rule" | "experimental_trend";
  title: string;
  summary: string;
  message: string;
  evidence?: AlertEvidence;
  origin: string;
  source: string;
  raisedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  escalatedAt: string | null;
  resolvedAt: string | null;
};

const severityRank: Record<string, number> = { critical: 2, caution: 1 };

type AlertRow = typeof alert.$inferSelect;

export class Alert {
  private constructor(private readonly row: AlertRow) {}

  public static fromDatabase(row: AlertRow): Alert {
    return new Alert(row);
  }

  public getId(): string {
    return this.row.id;
  }

  public getAstronautUserId(): string {
    return this.row.astronautId;
  }

  public getMissionId(): string | null {
    return this.row.missionId;
  }

  /** User ids that `toJSON` resolves to astronaut codes. */
  public referencedUserIds(): string[] {
    return [this.row.astronautId, this.row.acknowledgedBy].filter(
      (id): id is string => id !== null,
    );
  }

  public isAcknowledged(): boolean {
    return this.row.acknowledgedAt !== null;
  }

  public isEscalated(): boolean {
    return this.row.escalatedAt !== null;
  }

  public matchesStatus(status?: AlertStatusFilter): boolean {
    const resolved = this.row.resolvedAt !== null;
    switch (status) {
      case "active":
        return !resolved;
      case "acknowledged":
        return !resolved && this.isAcknowledged();
      case "unacknowledged":
        return !resolved && !this.isAcknowledged();
      case "resolved":
        return resolved;
      default:
        return true;
    }
  }

  /** Critical before caution, then most recent first. */
  public static compare(a: Alert, b: Alert): number {
    return (
      (severityRank[b.row.severity] ?? 0) - (severityRank[a.row.severity] ?? 0) ||
      b.row.raisedAt.getTime() - a.row.raisedAt.getTime()
    );
  }

  /** `codeOf` maps user ids to astronaut codes ("AX-01"). */
  public toJSON(codeOf: (userId: string) => string): AlertJSON {
    const row = this.row;
    return {
      id: row.id,
      astronautId: codeOf(row.astronautId),
      category: row.category as AlertCategory,
      severity: row.severity as AlertJSON["severity"],
      kind: row.kind as AlertJSON["kind"],
      title: row.title,
      summary: row.summary,
      message: row.message,
      ...(row.evidence ? { evidence: row.evidence } : {}),
      origin: row.origin,
      source: row.source,
      raisedAt: row.raisedAt.toISOString(),
      acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
      acknowledgedBy: row.acknowledgedBy ? codeOf(row.acknowledgedBy) : null,
      escalatedAt: row.escalatedAt?.toISOString() ?? null,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    };
  }
}
