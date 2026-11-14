import { and, asc, eq, gt, gte, lt } from "drizzle-orm";
import { db } from "../db";
import { DAY_MS, utcDayKey, utcDayStart } from "../models/calendar";
import {
  CompletingEntry,
  DataRequest,
  DataRequestJSON,
  entryCompletesMetric,
  RequestProgress,
  RequestStatus,
} from "../models/data-request";
import {
  ReminderCadence,
  ReminderRule,
  ReminderRuleJSON,
} from "../models/reminder-rule";
import { astronaut, dataRequest, reminderRule } from "../schemas";
import { publishDomainEvent } from "./domain-events";
import { interfaceData, Measurement, measurementFromEvent } from "./interface-data";

export const HYDRATION_GOAL_ML = 2500;

export type ReminderRuleInput = {
  metric: string;
  label?: string;
  cadence: ReminderCadence;
  everyHours?: number | null;
  time?: string | null;
  window?: { from: string; to: string } | null;
  weekday?: number | null;
  condition?: string | null;
  active?: boolean;
};

export type ReminderRulePatch = Partial<ReminderRuleInput>;

type Failure = { error: string; status: number };

const scheduleFields = [
  "metric",
  "cadence",
  "everyHours",
  "time",
  "window",
  "weekday",
] as const;

export class ReminderRuleService {
  public async list(userId: string): Promise<ReminderRuleJSON[]> {
    const rows = await db
      .select()
      .from(reminderRule)
      .where(eq(reminderRule.userId, userId))
      .orderBy(asc(reminderRule.createdAt), asc(reminderRule.id));
    return rows.map((row) => ReminderRule.fromDatabase(row).toJSON());
  }

  private async find(userId: string, ruleId: string) {
    const [row] = await db
      .select()
      .from(reminderRule)
      .where(and(eq(reminderRule.id, ruleId), eq(reminderRule.userId, userId)))
      .limit(1);
    return row ? ReminderRule.fromDatabase(row) : undefined;
  }

  /** Rules created by the astronaut are personal preferences, never medical protocols. */
  public async create(
    userId: string,
    input: ReminderRuleInput,
    now = new Date(),
  ): Promise<{ rule: ReminderRuleJSON } | Failure> {
    const rule = new ReminderRule({
      ...input,
      userId,
      isMedicalProtocol: false,
      activeSince: now,
    });
    const error = rule.validate();
    if (error) return { error, status: 400 };
    const [row] = await db
      .insert(reminderRule)
      .values({ ...rule.toDatabase(), createdAt: now, updatedAt: now })
      .returning();
    return { rule: ReminderRule.fromDatabase(row).toJSON() };
  }

  public async update(
    userId: string,
    ruleId: string,
    patch: ReminderRulePatch,
    now = new Date(),
  ): Promise<{ rule: ReminderRuleJSON } | Failure> {
    const existing = await this.find(userId, ruleId);
    if (!existing) return { error: "Reminder rule not found", status: 404 };
    if (
      existing.isMedicalProtocol &&
      (scheduleFields.some((field) => patch[field] !== undefined) ||
        patch.label !== undefined ||
        patch.condition !== undefined)
    ) {
      return {
        error: "Medical protocol reminders can only be enabled or disabled",
        status: 403,
      };
    }

    const pick = <K extends keyof ReminderRulePatch>(key: K, current: ReminderRulePatch[K]) =>
      patch[key] === undefined ? current : patch[key];
    const active = patch.active ?? existing.active;
    const updated = new ReminderRule({
      id: existing.id,
      userId,
      metric: pick("metric", existing.metric)!,
      label: pick("label", existing.label) ?? undefined,
      cadence: pick("cadence", existing.cadence)!,
      everyHours: pick("everyHours", existing.everyHours),
      time: pick("time", existing.time),
      window: pick("window", existing.window),
      weekday: pick("weekday", existing.weekday),
      condition: pick("condition", existing.condition),
      isMedicalProtocol: existing.isMedicalProtocol,
      active,
      // Re-enabling a rule must not resurrect the slots missed while it was off.
      activeSince: active && !existing.active ? now : existing.activeSince,
    });
    const error = updated.validate();
    if (error) return { error, status: 400 };

    const [row] = await db
      .update(reminderRule)
      .set({ ...updated.toDatabase(), updatedAt: now })
      .where(eq(reminderRule.id, ruleId))
      .returning();
    if (updated.scheduleDiffers(existing) || !active) {
      await dataRequestService.dropUpcoming(ruleId, now);
    }
    return { rule: ReminderRule.fromDatabase(row).toJSON() };
  }

  public async remove(
    userId: string,
    ruleId: string,
    now = new Date(),
  ): Promise<{ deleted: true } | Failure> {
    const existing = await this.find(userId, ruleId);
    if (!existing) return { error: "Reminder rule not found", status: 404 };
    if (existing.isMedicalProtocol) {
      return { error: "Medical protocol reminders cannot be deleted", status: 403 };
    }
    // Past requests stay in the history with ruleId = null (FK set null).
    await dataRequestService.dropUpcoming(ruleId, now);
    await db.delete(reminderRule).where(eq(reminderRule.id, ruleId));
    return { deleted: true };
  }
}

export class DataRequestService {
  /** Removes the not-yet-due pending requests of a rule (schedule changed or rule off). */
  public async dropUpcoming(ruleId: string, now: Date): Promise<void> {
    await db
      .delete(dataRequest)
      .where(
        and(
          eq(dataRequest.ruleId, ruleId),
          eq(dataRequest.status, "pending"),
          gt(dataRequest.dueAt, now),
        ),
      );
  }

  /**
   * Creates the requests of `day` from the user's active rules. Idempotent:
   * each slot has a (ruleId, slotKey) unique key, so repeated or concurrent
   * calls never create duplicates. Returns the number of new requests.
   */
  public async materialize(userId: string, day: string, now = new Date()): Promise<number> {
    const rules = (
      await db
        .select()
        .from(reminderRule)
        .where(and(eq(reminderRule.userId, userId), eq(reminderRule.active, true)))
    ).map(ReminderRule.fromDatabase);
    const values = rules.flatMap((rule) =>
      rule.slotsToMaterialize(day, now).map((slot) => ({
        userId,
        ruleId: rule.id!,
        slotKey: slot.slotKey,
        metric: rule.metric,
        title: rule.label,
        reason: rule.reason(),
        dueAt: slot.dueAt,
        createdAt: now,
      })),
    );
    if (!values.length) return 0;
    const inserted = await db
      .insert(dataRequest)
      .values(values)
      .onConflictDoNothing({ target: [dataRequest.ruleId, dataRequest.slotKey] })
      .returning({ id: dataRequest.id });
    return inserted.length;
  }

  private async hydrationProgress(userId: string, day: string): Promise<RequestProgress> {
    const from = utcDayStart(day);
    const events = await interfaceData.userEvents(userId, {
      metric: "hydration",
      from,
      to: new Date(from.getTime() + DAY_MS - 1),
    });
    const totalMl = events
      .map((event) => measurementFromEvent(event))
      .reduce(
        (sum, entry) => sum + (entry.quality === "missing" ? 0 : (entry.value ?? 0)),
        0,
      );
    return {
      current: Math.round(totalMl / 10) / 100,
      target: HYDRATION_GOAL_ML / 1000,
      unit: "L",
    };
  }

  private async toJSON(userId: string, requests: DataRequest[], now: Date) {
    const progressByDay = new Map<string, RequestProgress>();
    for (const day of new Set(
      requests
        .filter((request) => request.getMetric() === "hydration")
        .map((request) => utcDayKey(request.getDueAt())),
    )) {
      progressByDay.set(day, await this.hydrationProgress(userId, day));
    }
    return requests.map((request) =>
      request.toJSON(
        now,
        request.getMetric() === "hydration"
          ? progressByDay.get(utcDayKey(request.getDueAt()))
          : undefined,
      ),
    );
  }

  /** Requests due on `day` (materialized first), optionally filtered by status. */
  public async listForDay(
    userId: string,
    day: string,
    statuses: Set<RequestStatus>,
    now = new Date(),
  ): Promise<DataRequestJSON[]> {
    await this.materialize(userId, day, now);
    const from = utcDayStart(day);
    const rows = await db
      .select()
      .from(dataRequest)
      .where(
        and(
          eq(dataRequest.userId, userId),
          gte(dataRequest.dueAt, from),
          lt(dataRequest.dueAt, new Date(from.getTime() + DAY_MS)),
        ),
      )
      .orderBy(asc(dataRequest.dueAt), asc(dataRequest.id));
    const requests = rows
      .map(DataRequest.fromDatabase)
      .filter((request) => !statuses.size || statuses.has(request.status(now)));
    return this.toJSON(userId, requests, now);
  }

  /** Today's pending and overdue requests. */
  public openToday(userId: string, now = new Date()) {
    return this.listForDay(userId, utcDayKey(now), new Set(["pending", "overdue"]), now);
  }

  /** Number of open requests today per user (crew cards: "2 mesures à saisir"). */
  public async openCounts(userIds: string[], now = new Date()): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const userId of userIds) {
      counts.set(userId, (await this.openToday(userId, now)).length);
    }
    return counts;
  }

  private async findRow(userId: string, requestId: string) {
    const [row] = await db
      .select()
      .from(dataRequest)
      .where(and(eq(dataRequest.id, requestId), eq(dataRequest.userId, userId)))
      .limit(1);
    return row;
  }

  public async find(userId: string, requestId: string, now = new Date()) {
    const row = await this.findRow(userId, requestId);
    return row ? (await this.toJSON(userId, [DataRequest.fromDatabase(row)], now))[0] : undefined;
  }

  private async publish(userId: string, row: typeof dataRequest.$inferSelect, now: Date) {
    const [json] = await this.toJSON(userId, [DataRequest.fromDatabase(row)], now);
    const [member] = await db
      .select({ code: astronaut.code })
      .from(astronaut)
      .where(eq(astronaut.userId, userId))
      .limit(1);
    publishDomainEvent({
      type: "request.updated",
      astronautId: member?.code ?? userId,
      request: json,
    });
    return json;
  }

  /** "Passer cette demande". Skipping never creates a value. */
  public async skip(
    userId: string,
    requestId: string,
    now = new Date(),
  ): Promise<{ request: DataRequestJSON } | Failure> {
    const row = await this.findRow(userId, requestId);
    if (!row) return { error: `Request ${requestId} not found`, status: 404 };
    if (row.status === "completed") {
      return { error: "Request is already completed", status: 409 };
    }
    if (row.status === "skipped") {
      return { request: (await this.toJSON(userId, [DataRequest.fromDatabase(row)], now))[0] };
    }
    const [updated] = await db
      .update(dataRequest)
      .set({ status: "skipped", skippedAt: now })
      .where(eq(dataRequest.id, requestId))
      .returning();
    return { request: await this.publish(userId, updated, now) };
  }

  /**
   * Marks a request completed by the entry that references it. No-op when the
   * request does not belong to the user, is already completed, or asks for a
   * different metric.
   */
  public async complete(
    userId: string,
    requestId: string,
    entry: CompletingEntry,
    completion: { at: Date; by: string },
    now = new Date(),
  ): Promise<DataRequestJSON | undefined> {
    const row = await this.findRow(userId, requestId);
    if (!row || row.status === "completed" || !entryCompletesMetric(row.metric, entry)) {
      return undefined;
    }
    const [updated] = await db
      .update(dataRequest)
      .set({
        status: "completed",
        completedAt: completion.at,
        completedBy: completion.by,
        skippedAt: null,
      })
      .where(eq(dataRequest.id, requestId))
      .returning();
    return this.publish(userId, updated, now);
  }

  /**
   * Completion hook for POST /me/measurements, /me/hydration and /sync/push.
   * A missing value (quality "missing" / value null) never completes a request.
   */
  public async completeFromMeasurement(userId: string, measurement: Measurement) {
    if (!measurement.requestId) return undefined;
    if (measurement.quality === "missing" || measurement.value === null) return undefined;
    return this.complete(
      userId,
      measurement.requestId,
      measurement.metric === "hydration"
        ? { kind: "hydration" }
        : { kind: "measurement", metric: measurement.metric },
      { at: new Date(measurement.measuredAt), by: measurement.id },
    );
  }

  /** Completion hook for POST /me/questionnaires. Empty answers complete nothing. */
  public async completeFromQuestionnaire(
    userId: string,
    requestId: string | undefined,
    answers: Record<string, unknown>,
    completion: { at: Date; by: string },
  ) {
    const answered = Object.keys(answers);
    if (!requestId || !answered.length) return undefined;
    return this.complete(userId, requestId, { kind: "questionnaire", answered }, completion);
  }
}

export const reminderRuleService = new ReminderRuleService();
export const dataRequestService = new DataRequestService();
