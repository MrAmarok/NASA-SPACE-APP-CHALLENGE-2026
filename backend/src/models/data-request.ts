import { dataRequest } from "../schemas";

export const requestStatuses = ["pending", "completed", "skipped", "overdue"] as const;
export type RequestStatus = (typeof requestStatuses)[number];

export type RequestProgress = { current: number; target: number; unit: string };

export type DataRequestJSON = {
  id: string;
  ruleId: string | null;
  metric: string;
  title: string;
  dueAt: string;
  status: RequestStatus;
  completedAt: string | null;
  skippedAt: string | null;
  reason: string;
  progress?: RequestProgress;
};

/** What a submitted entry can complete. */
export type CompletingEntry =
  | { kind: "measurement"; metric: string }
  | { kind: "hydration" }
  | { kind: "questionnaire"; answered: string[] };

/** A stored `pending` request whose due time has passed is reported `overdue`. */
export const effectiveRequestStatus = (
  stored: string,
  dueAt: Date,
  now: Date,
): RequestStatus =>
  stored === "pending" && now.getTime() > dueAt.getTime()
    ? "overdue"
    : (stored as RequestStatus);

/** "pending,overdue" → set of statuses; null when a value is unknown. */
export const parseStatusList = (value?: string): Set<RequestStatus> | null => {
  const statuses = (value ?? "")
    .split(",")
    .map((status) => status.trim())
    .filter(Boolean);
  if (statuses.some((status) => !requestStatuses.includes(status as RequestStatus))) {
    return null;
  }
  return new Set(statuses as RequestStatus[]);
};

/** Whether an entry of this kind answers a request for `metric`. */
export const entryCompletesMetric = (metric: string, entry: CompletingEntry): boolean => {
  switch (entry.kind) {
    case "measurement":
      return entry.metric === metric;
    case "hydration":
      return metric === "hydration";
    case "questionnaire":
      return metric === "questionnaire.daily_wellbeing" || entry.answered.includes(metric);
  }
};

type DataRequestRow = typeof dataRequest.$inferSelect;

export class DataRequest {
  private constructor(private readonly row: DataRequestRow) {}

  public static fromDatabase(row: DataRequestRow): DataRequest {
    return new DataRequest(row);
  }

  public getId(): string {
    return this.row.id;
  }

  public getMetric(): string {
    return this.row.metric;
  }

  public getDueAt(): Date {
    return this.row.dueAt;
  }

  public getStoredStatus(): string {
    return this.row.status;
  }

  public status(now: Date): RequestStatus {
    return effectiveRequestStatus(this.row.status, this.row.dueAt, now);
  }

  public isOpen(now: Date): boolean {
    const status = this.status(now);
    return status === "pending" || status === "overdue";
  }

  public toJSON(now: Date, progress?: RequestProgress): DataRequestJSON {
    const row = this.row;
    return {
      id: row.id,
      ruleId: row.ruleId,
      metric: row.metric,
      title: row.title,
      dueAt: row.dueAt.toISOString(),
      status: this.status(now),
      completedAt: row.completedAt?.toISOString() ?? null,
      skippedAt: row.skippedAt?.toISOString() ?? null,
      reason: row.reason,
      ...(progress ? { progress } : {}),
    };
  }
}
