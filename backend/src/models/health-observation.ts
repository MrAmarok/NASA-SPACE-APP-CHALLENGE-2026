import { healthObservation } from "../schemas";

export type HealthObservationData = {
  id?: string;
  astronautId: string;
  missionId?: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: Date;
  receivedAt?: Date;
  source: string;
  synthetic: boolean;
  quality: string;
  deviceId?: string;
  sequence?: number;
  idempotencyKey: string;
  provenance?: Record<string, unknown>;
};

export class HealthObservation {
  private readonly data: HealthObservationData;

  constructor(data: HealthObservationData) {
    this.data = { ...data };
  }

  public static fromJSON(data: Omit<HealthObservationData, "measuredAt" | "receivedAt"> & {
    measuredAt: string | Date;
    receivedAt?: string | Date;
  }): HealthObservation {
    return new HealthObservation({
      ...data,
      measuredAt: new Date(data.measuredAt),
      receivedAt: data.receivedAt ? new Date(data.receivedAt) : undefined,
    });
  }

  public static fromDatabase(
    row: typeof healthObservation.$inferSelect,
  ): HealthObservation {
    return new HealthObservation({
      id: row.id,
      astronautId: row.astronautId,
      missionId: row.missionId ?? undefined,
      metric: row.metric,
      value: row.value,
      unit: row.unit,
      measuredAt: row.measuredAt,
      receivedAt: row.receivedAt,
      source: row.source,
      synthetic: row.synthetic,
      quality: row.quality,
      deviceId: row.deviceId ?? undefined,
      sequence: row.sequence ?? undefined,
      idempotencyKey: row.idempotencyKey,
      provenance: row.provenance ?? undefined,
    });
  }

  public toDatabase(): typeof healthObservation.$inferInsert {
    return {
      id: this.data.id,
      astronautId: this.data.astronautId,
      missionId: this.data.missionId,
      metric: this.data.metric,
      value: this.data.value,
      unit: this.data.unit,
      measuredAt: this.data.measuredAt,
      receivedAt: this.data.receivedAt,
      source: this.data.source,
      synthetic: this.data.synthetic,
      quality: this.data.quality,
      deviceId: this.data.deviceId,
      sequence: this.data.sequence,
      idempotencyKey: this.data.idempotencyKey,
      provenance: this.data.provenance,
    };
  }

  public getId(): string {
    if (!this.data.id) throw new Error("Health observation is unset");
    return this.data.id;
  }

  public toJSON() {
    return { ...this.data };
  }
}
