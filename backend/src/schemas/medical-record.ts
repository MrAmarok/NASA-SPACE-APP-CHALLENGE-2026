import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export type MedicalAttachmentSummary = {
  kind: "pdf" | "image";
  count: number;
  sizeBytes?: number;
  pages?: number;
};

/** A file stored in the S3-compatible object store. */
export type MedicalDocument = {
  key: string;
  kind: "pdf" | "image";
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type MedicalRecordDetails = {
  sampledAt?: string;
  analyzer?: string;
  importedBy?: string;
  syncedAt?: string;
};

export const medicalRecord = pgTable(
  "medical_record",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** lab | imaging | cognitive | observation | reference_exam */
    type: text("type").notNull(),
    title: text("title").notNull(),
    performedAt: timestamp("performed_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    preflight: boolean("preflight").notNull().default(false),
    /** import | entry */
    source: text("source").notNull(),
    sourceLabel: text("source_label").notNull(),
    author: text("author").notNull(),
    /** new | read */
    status: text("status").notNull().default("new"),
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
    /** synced | pending */
    syncStatus: text("sync_status").notNull().default("synced"),
    summary: text("summary").notNull().default(""),
    reference: text("reference"),
    attachments: jsonb("attachments")
      .$type<MedicalAttachmentSummary[]>()
      .notNull()
      .default([]),
    documents: jsonb("documents").$type<MedicalDocument[]>().notNull().default([]),
    details: jsonb("details").$type<MedicalRecordDetails>(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("medical_record_user_performed_idx").on(
      table.userId,
      table.performedAt,
    ),
  ],
);

export const medicalResult = pgTable(
  "medical_result",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    recordId: text("record_id")
      .notNull()
      .references(() => medicalRecord.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    parameter: text("parameter").notNull(),
    valueNumber: doublePrecision("value_number"),
    valueText: text("value_text"),
    unit: text("unit").notNull().default(""),
    labLow: doublePrecision("lab_low"),
    labHigh: doublePrecision("lab_high"),
    labRangeText: text("lab_range_text").notNull().default(""),
    /** within | below | above — as reported by the lab, never computed. */
    labFlag: text("lab_flag"),
  },
  (table) => [index("medical_result_record_idx").on(table.recordId)],
);

export const medicalNote = pgTable(
  "medical_note",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => Bun.randomUUIDv7()),
    recordId: text("record_id")
      .notNull()
      .references(() => medicalRecord.id, { onDelete: "cascade" }),
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    author: text("author").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("medical_note_record_idx").on(table.recordId)],
);
