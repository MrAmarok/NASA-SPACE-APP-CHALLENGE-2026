import { telemetryEvent } from "../schemas";

export type TelemetryData = {
  id?: string;
  anonymousId: string;
  userId?: string;
  name: string;
  missionId?: string;
  source?: string;
  metric?: string;
  value?: number;
  unit?: string;
  sequence?: number;
  occurredAt?: Date;
  properties?: Record<string, unknown>;
  createdAt?: Date;
};

export class Telemetry {
  private readonly data: TelemetryData;

  constructor(data: TelemetryData) {
    this.data = { ...data };
  }

  public static fromJSON(data: Omit<TelemetryData, "occurredAt" | "createdAt"> & {
    occurredAt?: string | Date;
    createdAt?: string | Date;
  }): Telemetry {
    return new Telemetry({
      ...data,
      occurredAt: data.occurredAt ? new Date(data.occurredAt) : undefined,
      createdAt: data.createdAt ? new Date(data.createdAt) : undefined,
    });
  }

  public static fromDatabase(row: typeof telemetryEvent.$inferSelect): Telemetry {
    return new Telemetry({
      id: row.id,
      anonymousId: row.anonymousId,
      userId: row.userId ?? undefined,
      name: row.name,
      missionId: row.missionId ?? undefined,
      source: row.source ?? undefined,
      metric: row.metric ?? undefined,
      value: row.value ?? undefined,
      unit: row.unit ?? undefined,
      sequence: row.sequence ?? undefined,
      occurredAt: row.occurredAt ?? undefined,
      properties: row.properties ?? undefined,
      createdAt: row.createdAt,
    });
  }

  public toDatabase(): typeof telemetryEvent.$inferInsert {
    return {
      id: this.data.id,
      anonymousId: this.data.anonymousId,
      userId: this.data.userId,
      name: this.data.name,
      missionId: this.data.missionId,
      source: this.data.source,
      metric: this.data.metric,
      value: this.data.value,
      unit: this.data.unit,
      sequence: this.data.sequence,
      occurredAt: this.data.occurredAt,
      properties: this.data.properties,
    };
  }

  public getId(): string {
    if (!this.data.id) throw new Error("Telemetry is unset");
    return this.data.id;
  }

  public toJSON() {
    return { ...this.data };
  }
}
