import { and, asc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import {
  alert,
  astronaut,
  dashboard,
  dataRequest,
  exerciseSession,
  healthObservation,
  medicalNote,
  medicalRecord,
  medicalResult,
  reminderRule,
  telemetryEvent,
  user,
  userCredential,
  userPreference,
} from "../schemas";
import {
  alertRecord,
  byTime,
  csvHeader,
  csvRecord,
  dashboardRecord,
  dataRequestRecord,
  exerciseSessionRecord,
  healthObservationRecord,
  medicalNoteRecord,
  medicalRecordRecord,
  medicalResultRecord,
  preferenceRecord,
  profileRecord,
  reminderRuleRecord,
  telemetryRecord,
  type ExportRecord,
} from "./profile-export";

/**
 * Streams GET /me/export (services/profile-export.ts has the format): the BOM and header, the
 * profile row, then every category in alphabetical order, each in time order. The small tables
 * are read at once; telemetry (months of hourly aggregates plus minute readings) is read page
 * by page with a keyset on (occurred_at, id), so memory stays bounded whatever the volume.
 *
 * Columns that are secrets are never selected: astronaut.pin_hash / badge_uid,
 * user_credential.password_hash, user_session and api_key are not read at all.
 */

const PAGE = 2_000;

type TelemetryRow = typeof telemetryEvent.$inferSelect & {
  /** occurred_at as Postgres text: a microsecond-exact keyset cursor (a JS Date stops at ms). */
  cursorAt: string;
};

/** Astronaut code for the file name ("AX-01"), null for a user without a crew profile. */
export async function exportCode(userId: string): Promise<string | null> {
  const [row] = await db.select({ code: astronaut.code }).from(astronaut).where(eq(astronaut.userId, userId)).limit(1);
  return row?.code ?? null;
}

async function* telemetryRows(userId: string, name: string): AsyncGenerator<string> {
  let after: { at: string; id: string } | null = null;
  for (;;) {
    const page: TelemetryRow[] = await db
      .select({ ...getTableColumns(telemetryEvent), cursorAt: sql<string>`(${telemetryEvent.occurredAt})::text` })
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.userId, userId),
          eq(telemetryEvent.name, name),
          after
            ? sql`(${telemetryEvent.occurredAt}, ${telemetryEvent.id}) > (${after.at}::timestamptz, ${after.id})`
            : undefined,
        ),
      )
      .orderBy(asc(telemetryEvent.occurredAt), asc(telemetryEvent.id))
      .limit(PAGE);
    if (!page.length) return;
    yield page.map((row) => csvRecord(telemetryRecord(row))).join("");
    if (page.length < PAGE) return;
    const last: TelemetryRow = page[page.length - 1];
    after = { at: last.cursorAt, id: last.id };
  }
}

async function* exportRows(userId: string): AsyncGenerator<string> {
  yield csvHeader();

  const [
    [person],
    [crew],
    [credential],
    preferences,
    dashboards,
    rules,
    requests,
    alerts,
    sessions,
    records,
    observations,
    eventNames,
  ] = await Promise.all([
    db.select({ firstname: user.firstname, lastname: user.lastname }).from(user).where(eq(user.id, userId)),
    db
      .select({ code: astronaut.code, role: astronaut.role, missionId: astronaut.missionId, createdAt: astronaut.createdAt })
      .from(astronaut)
      .where(eq(astronaut.userId, userId)),
    db.select({ email: userCredential.email }).from(userCredential).where(eq(userCredential.userId, userId)),
    db.select().from(userPreference).where(eq(userPreference.userId, userId)),
    db.select().from(dashboard).where(eq(dashboard.userId, userId)),
    db.select().from(reminderRule).where(eq(reminderRule.userId, userId)),
    db.select().from(dataRequest).where(eq(dataRequest.userId, userId)),
    db.select().from(alert).where(eq(alert.astronautId, userId)),
    db.select().from(exerciseSession).where(eq(exerciseSession.userId, userId)),
    db.select().from(medicalRecord).where(eq(medicalRecord.userId, userId)),
    db.select().from(healthObservation).where(eq(healthObservation.astronautId, userId)),
    db
      .selectDistinct({ name: telemetryEvent.name })
      .from(telemetryEvent)
      .where(eq(telemetryEvent.userId, userId))
      .then((rows) => rows.map((r) => r.name)),
  ]);
  const recordIds = records.map((r) => r.id);
  const [results, notes] = recordIds.length
    ? await Promise.all([
        db.select().from(medicalResult).where(inArray(medicalResult.recordId, recordIds)),
        db.select().from(medicalNote).where(inArray(medicalNote.recordId, recordIds)),
      ])
    : [[], []];
  const performedAt = new Map(records.map((r) => [r.id, r.performedAt]));

  yield csvRecord(
    profileRecord({
      userId,
      code: crew?.code ?? null,
      firstname: person?.firstname ?? "",
      lastname: person?.lastname ?? "",
      role: crew?.role ?? null,
      missionId: crew?.missionId ?? null,
      email: credential?.email ?? null,
      createdAt: crew?.createdAt ?? null,
    }),
  );

  const tables = new Map<string, ExportRecord[]>([
    ["alert", alerts.map(alertRecord)],
    ["dashboard", dashboards.map(dashboardRecord)],
    ["data_request", requests.map(dataRequestRecord)],
    ["exercise_session", sessions.map(exerciseSessionRecord)],
    ["health_observation", observations.map(healthObservationRecord)],
    ["medical_note", notes.map(medicalNoteRecord)],
    ["medical_record", records.map(medicalRecordRecord)],
    ["medical_result", results.map((r) => medicalResultRecord(r, performedAt.get(r.recordId) ?? null))],
    ["preference", preferences.map(preferenceRecord)],
    ["reminder_rule", rules.map(reminderRuleRecord)],
  ]);
  const telemetry = new Set(eventNames);
  const categories = [...new Set([...tables.keys(), ...telemetry])].sort();

  for (const category of categories) {
    const rows = tables.get(category);
    if (rows?.length) yield rows.sort(byTime).map(csvRecord).join("");
    if (telemetry.has(category)) yield* telemetryRows(userId, category);
  }
}

/** The CSV as a byte stream, generated as it is read. */
export function profileExportStream(userId: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const rows = exportRows(userId);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await rows.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        // Headers are gone (200): aborting the stream makes the download fail visibly
        // instead of leaving a silently truncated file.
        console.error("[export] profile export failed:", error instanceof Error ? error.message : error);
        controller.error(error);
      }
    },
    async cancel() {
      await rows.return(undefined);
    },
  });
}
