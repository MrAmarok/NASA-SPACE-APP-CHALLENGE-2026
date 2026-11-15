/**
 * Full profile export (GET /me/export): everything recorded about one crew member, as ONE CSV
 * file in long format — one row per record, the same columns for every kind of record:
 *
 *   category, id, occurred_at, ended_at, metric, value, unit, source, origin, quality, details
 *
 * `category` names the kind of record (`profile`, `alert`, `medical_record`… or the telemetry
 * event name: `measurement`, `measurement.aggregate`, `questionnaire.daily_wellbeing`…);
 * `details` is a JSON object with everything else about the record (components, bed / wake
 * times, questionnaire answers, alert text, note text, dashboard layout…).
 *
 * Secrets never leave: PIN / password hashes, session tokens, API keys and badge ids are not
 * read by the export, and any key that looks like one is also dropped from the JSON details.
 * Medical documents are listed (file name, storage key, type, size), never their bytes.
 *
 * Pure (no database import) so it is unit-tested directly; the streaming query lives in
 * profile-export-stream.ts.
 */

export const EXPORT_COLUMNS = [
  "category",
  "id",
  "occurred_at",
  "ended_at",
  "metric",
  "value",
  "unit",
  "source",
  "origin",
  "quality",
  "details",
] as const;

/** Excel opens a BOM-prefixed file as UTF-8 (accents, µGy, O₂…). */
export const UTF8_BOM = "﻿";

export type ExportRecord = {
  category: string;
  id: string;
  occurredAt?: Date | string | null;
  endedAt?: Date | string | null;
  metric?: string | null;
  value?: number | null;
  unit?: string | null;
  source?: string | null;
  origin?: string | null;
  quality?: string | null;
  details?: Record<string, unknown> | null;
};

/**
 * Keys never exported, at any depth of the details: exact secret names, and anything ending in
 * hash / token / secret / password ("pinHash", "keyHash", "sessionToken"…). Exact names only for
 * the short words, so "sleeping" or a medical document's storage "key" stay.
 */
const SECRET_KEY =
  /^(pin|pin_?code|password|passwd|secret|token|api_?key|api_?key_?id|key_?hash|credentials?|badge_?uid|authorization|cookie)$|(hash|token|secret|password)$/i;

/** Drops secret-looking keys (recursively) and undefined values; dates become ISO strings. */
export function scrubSecrets(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(scrubSecrets);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || SECRET_KEY.test(key)) continue;
      out[key] = scrubSecrets(v);
    }
    return out;
  }
  return value;
}

const iso = (value: Date | string | null | undefined): string => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
};

/** RFC 4180: quoted when it holds a comma, a quote or a line break; quotes doubled. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "number" ? (Number.isFinite(value) ? String(value) : "") : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const csvLine = (cells: unknown[]): string => `${cells.map(csvCell).join(",")}\r\n`;

/** BOM + header row. */
export const csvHeader = (): string => UTF8_BOM + csvLine([...EXPORT_COLUMNS]);

export function csvRecord(record: ExportRecord): string {
  const details = record.details ? scrubSecrets(record.details) : null;
  const hasDetails = details && typeof details === "object" && Object.keys(details).length > 0;
  return csvLine([
    record.category,
    record.id,
    iso(record.occurredAt),
    iso(record.endedAt),
    record.metric ?? "",
    record.value ?? "",
    record.unit ?? "",
    record.source ?? "",
    record.origin ?? "",
    record.quality ?? "",
    hasDetails ? JSON.stringify(details) : "",
  ]);
}

/* ---------------------------------------------------------------------------------------- */
/* Row mapping, one function per table (only the columns that are not secrets)              */
/* ---------------------------------------------------------------------------------------- */

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown) => (typeof value === "string" && value ? value : null);

export function profileRecord(input: {
  userId: string;
  code: string | null;
  firstname: string;
  lastname: string;
  role: string | null;
  missionId: string | null;
  email: string | null;
  createdAt: Date | null;
}): ExportRecord {
  return {
    category: "profile",
    id: input.userId,
    occurredAt: input.createdAt,
    details: {
      code: input.code,
      firstname: input.firstname,
      lastname: input.lastname,
      role: input.role,
      missionId: input.missionId,
      email: input.email,
    },
  };
}

/** Any telemetry_event row: category = the event name; origin / quality come out of the properties. */
export function telemetryRecord(row: {
  id: string;
  name: string;
  missionId: string | null;
  source: string | null;
  metric: string | null;
  value: number | null;
  unit: string | null;
  sequence: number | null;
  occurredAt: Date;
  properties: Record<string, unknown> | null;
  createdAt: Date;
}): ExportRecord {
  const { origin, quality, ...rest } = record(row.properties);
  return {
    category: row.name,
    id: row.id,
    occurredAt: row.occurredAt,
    endedAt: text(rest.bucketEnd) ?? text(rest.until) ?? null,
    metric: row.metric,
    value: row.value,
    unit: row.unit,
    source: row.source,
    origin: text(origin),
    quality: text(quality),
    details: { ...rest, missionId: row.missionId, sequence: row.sequence, recordedAt: row.createdAt },
  };
}

export function preferenceRecord(row: {
  userId: string;
  theme: string;
  timezone: string;
  defaultDashboardId: string | null;
  settings: Record<string, unknown> | null;
  updatedAt: Date;
}): ExportRecord {
  return {
    category: "preference",
    id: row.userId,
    occurredAt: row.updatedAt,
    details: { theme: row.theme, timezone: row.timezone, defaultDashboardId: row.defaultDashboardId, settings: row.settings },
  };
}

export function dashboardRecord(row: {
  id: string;
  name: string;
  layout: unknown;
  widgets: unknown;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}): ExportRecord {
  return {
    category: "dashboard",
    id: row.id,
    occurredAt: row.createdAt,
    details: { name: row.name, version: row.version, updatedAt: row.updatedAt, layout: row.layout, widgets: row.widgets },
  };
}

export function reminderRuleRecord(row: {
  id: string;
  metric: string;
  label: string;
  cadence: string;
  everyHours: number | null;
  time: string | null;
  windowFrom: string | null;
  windowTo: string | null;
  weekday: number | null;
  condition: string | null;
  isMedicalProtocol: boolean;
  active: boolean;
  activeSince: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ExportRecord {
  const { id, metric, activeSince, createdAt, ...rest } = row;
  return { category: "reminder_rule", id, occurredAt: activeSince ?? createdAt, metric, details: { ...rest, createdAt } };
}

export function dataRequestRecord(row: {
  id: string;
  ruleId: string | null;
  slotKey: string | null;
  metric: string;
  title: string;
  reason: string;
  dueAt: Date;
  status: string;
  completedAt: Date | null;
  completedBy: string | null;
  skippedAt: Date | null;
  createdAt: Date;
}): ExportRecord {
  const { id, metric, dueAt, completedAt, skippedAt, ...rest } = row;
  return {
    category: "data_request",
    id,
    occurredAt: dueAt,
    endedAt: completedAt ?? skippedAt,
    metric,
    details: { ...rest, completedAt, skippedAt },
  };
}

export function alertRecord(row: Record<string, unknown> & { id: string; raisedAt: Date }): ExportRecord {
  const { id, astronautId: _astronautId, raisedAt, resolvedAt, origin, source, evidence, ...rest } = row;
  const ev = record(evidence);
  return {
    category: "alert",
    id,
    occurredAt: raisedAt,
    endedAt: (resolvedAt as Date | null) ?? null,
    metric: text(ev.metric),
    value: typeof ev.observed === "number" ? ev.observed : null,
    unit: text(ev.unit),
    source: text(source),
    origin: text(origin),
    details: { ...rest, evidence },
  };
}

export function exerciseSessionRecord(row: {
  id: string;
  type: string;
  status: string;
  startedAt: Date;
  durationMin: number;
  avgHeartRate: number | null;
  perceivedExertion: number | null;
  exertionAt: Date | null;
  origin: string;
  source: string;
  createdAt: Date;
}): ExportRecord {
  return {
    category: "exercise_session",
    id: row.id,
    occurredAt: row.startedAt,
    endedAt: new Date(row.startedAt.getTime() + row.durationMin * 60_000),
    metric: "exercise_duration",
    value: row.durationMin,
    unit: "min",
    source: row.source,
    origin: row.origin,
    details: {
      type: row.type,
      status: row.status,
      avgHeartRate: row.avgHeartRate,
      perceivedExertion: row.perceivedExertion,
      exertionAt: row.exertionAt,
      recordedAt: row.createdAt,
    },
  };
}

/** Medical documents: listed (key, file name, type, size), never their content. */
const documentList = (documents: unknown) =>
  (Array.isArray(documents) ? documents : []).map((d) => {
    const doc = record(d);
    return { key: doc.key, filename: doc.filename, kind: doc.kind, contentType: doc.contentType, sizeBytes: doc.sizeBytes };
  });

export function medicalRecordRecord(row: Record<string, unknown> & { id: string; performedAt: Date }): ExportRecord {
  const { id, userId: _userId, performedAt, source, sourceLabel, documents, ...rest } = row;
  return {
    category: "medical_record",
    id,
    occurredAt: performedAt,
    source: text(sourceLabel) ?? text(source),
    origin: text(source),
    details: { ...rest, documents: documentList(documents) },
  };
}

export function medicalResultRecord(
  row: {
    id: string;
    recordId: string;
    position: number;
    parameter: string;
    valueNumber: number | null;
    valueText: string | null;
    unit: string;
    labLow: number | null;
    labHigh: number | null;
    labRangeText: string;
    labFlag: string | null;
  },
  performedAt: Date | null,
): ExportRecord {
  return {
    category: "medical_result",
    id: row.id,
    occurredAt: performedAt,
    metric: row.parameter,
    value: row.valueNumber,
    unit: row.unit,
    quality: row.labFlag,
    details: {
      recordId: row.recordId,
      position: row.position,
      valueText: row.valueText,
      labLow: row.labLow,
      labHigh: row.labHigh,
      labRangeText: row.labRangeText,
    },
  };
}

export function medicalNoteRecord(row: {
  id: string;
  recordId: string;
  authorUserId: string | null;
  author: string;
  text: string;
  createdAt: Date;
}): ExportRecord {
  return {
    category: "medical_note",
    id: row.id,
    occurredAt: row.createdAt,
    details: { recordId: row.recordId, author: row.author, authorUserId: row.authorUserId, text: row.text },
  };
}

export function healthObservationRecord(row: {
  id: string;
  missionId: string | null;
  metric: string;
  value: number;
  unit: string;
  measuredAt: Date;
  receivedAt: Date;
  source: string;
  synthetic: boolean;
  quality: string;
  deviceId: string | null;
  sequence: number | null;
  provenance: Record<string, unknown> | null;
}): ExportRecord {
  return {
    category: "health_observation",
    id: row.id,
    occurredAt: row.measuredAt,
    metric: row.metric,
    value: row.value,
    unit: row.unit,
    source: row.source,
    origin: row.synthetic ? "simulated_device" : "device",
    quality: row.quality,
    details: {
      missionId: row.missionId,
      receivedAt: row.receivedAt,
      deviceId: row.deviceId,
      sequence: row.sequence,
      provenance: row.provenance,
    },
  };
}

/** Rows of one category in time order (records without a time last). */
export const byTime = (a: ExportRecord, b: ExportRecord) =>
  (a.occurredAt ? new Date(a.occurredAt).getTime() : Infinity) - (b.occurredAt ? new Date(b.occurredAt).getTime() : Infinity) ||
  a.id.localeCompare(b.id);

/** "orvitals-AX-01-2026-11-15.csv" */
export function exportFilename(code: string | null, now = new Date()): string {
  const who = (code ?? "profile").replace(/[^A-Za-z0-9_-]+/g, "-");
  return `orvitals-${who}-${now.toISOString().slice(0, 10)}.csv`;
}
