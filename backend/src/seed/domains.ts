/**
 * Writes the persisted domains of the ARTEMIS-5 scenario (seed/plan.ts): exercise
 * sessions, alerts, reminder rules, data requests and medical records with their lab
 * results, notes and demo PDFs (object store). Idempotent: the seeded rows are found by
 * their deterministic id prefixes and replaced; with `reset`, every row of the crew is.
 */
import { inArray, like, or, SQL } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db } from "../db";
import { createDemoMedicalPdf } from "../pdf/medical-document";
import {
  alert,
  dataRequest,
  exerciseSession,
  MedicalDocument,
  medicalNote,
  medicalRecord,
  medicalResult,
  reminderRule,
} from "../schemas";
import { MedicalDocumentStore, medicalDocumentStore } from "../services/medical-documents";
import { CREW, slug } from "./crew";
import type { DomainPlan, RecordSeed } from "./plan";

/** Alert ids of the earlier mock-based seed. */
const LEGACY_ALERT_IDS = ["al-spo2-ax03", "al-sleep-ax01", "al-hydration-ax05"];

const insertChunks = async <T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>, size = 500) => {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
};

/** Rows owned by the seed for the given codes (and, with `reset`, every row of the users). */
const owned = (
  column: Parameters<typeof like>[0],
  patterns: string[],
  userColumn: Parameters<typeof inArray>[0],
  userIds: string[],
  reset: boolean,
): SQL => or(...patterns.map((pattern) => like(column, pattern)), ...(reset && userIds.length ? [inArray(userColumn, userIds)] : []))!;

export async function seedDomains(
  plan: DomainPlan,
  options: { userIds: Record<string, string>; reset: boolean },
): Promise<{ documents: number; documentErrors: number }> {
  const codes = CREW.map((member) => member.code);
  const slugs = codes.map(slug);
  const userIds = codes.map((code) => options.userIds[code]).filter(Boolean);

  // Requests first: deleting a rule only nulls the rule id of its requests.
  await db.delete(dataRequest).where(
    or(
      owned(dataRequest.id, slugs.map((s) => `rq-${s}-%`), dataRequest.userId, userIds, options.reset),
      ...slugs.map((s) => like(dataRequest.ruleId, `rr-%-${s}`)),
    ),
  );
  await db.delete(reminderRule).where(owned(reminderRule.id, slugs.map((s) => `rr-%-${s}`), reminderRule.userId, userIds, options.reset));
  await db.delete(alert).where(
    or(
      owned(alert.id, slugs.map((s) => `al-${s}-%`), alert.astronautId, userIds, options.reset),
      inArray(alert.id, LEGACY_ALERT_IDS),
    ),
  );
  await db.delete(exerciseSession).where(owned(exerciseSession.id, slugs.map((s) => `ex-${s}-%`), exerciseSession.userId, userIds, options.reset));
  // Cascades to the results and notes.
  await db.delete(medicalRecord).where(owned(medicalRecord.id, slugs.map((s) => `mr-${s}-%`), medicalRecord.userId, userIds, options.reset));

  await insertChunks(plan.rules, (chunk) => db.insert(reminderRule).values(chunk));
  await insertChunks(plan.requests, (chunk) => db.insert(dataRequest).values(chunk));
  await insertChunks(plan.alerts, (chunk) => db.insert(alert).values(chunk));
  await insertChunks(plan.sessions, (chunk) => db.insert(exerciseSession).values(chunk));

  let documents = 0;
  let documentErrors = 0;
  try {
    for (const record of plan.records) {
      const stored = await storeDocument(record);
      if (stored.document) documents += 1;
      if (stored.error) documentErrors += 1;
      await insertRecord(stored.record, stored.document ? [stored.document] : []);
    }
  } finally {
    medicalDocumentStore.destroy();
  }
  return { documents, documentErrors };
}

/** Renders the demo PDF of a record and uploads it; the record keeps its real page count. */
async function storeDocument(record: RecordSeed): Promise<{ record: RecordSeed; document?: MedicalDocument; error?: boolean }> {
  if (!record.pdf) return { record };
  const member = CREW.find((item) => item.code === record.code);
  const filename = `${record.reference ?? record.id}.pdf`;
  try {
    const bytes = await createDemoMedicalPdf(
      {
        title: record.title,
        reference: record.reference,
        performedAt: record.performedAt.toISOString(),
        sourceLabel: record.sourceLabel,
        author: record.author,
        summary: record.summary,
        results: record.results?.map((result) => ({ ...result, flag: result.flag ?? undefined })),
      },
      member ? `${member.firstname} ${member.lastname} · ${record.code}` : record.code,
      record.performedAt,
    );
    const pages = (await PDFDocument.load(bytes)).getPageCount();
    const key = MedicalDocumentStore.keyFor(record.userId, record.id, 0, filename);
    await medicalDocumentStore.put(key, bytes, "application/pdf");
    return {
      record: {
        ...record,
        summary: record.summary.replace(/PDF \d+ p\./, `PDF ${pages} p.`),
        attachments: record.attachments.map((attachment) =>
          attachment.kind === "pdf" ? { ...attachment, pages, sizeBytes: bytes.byteLength } : attachment,
        ),
      },
      document: { key, kind: "pdf", filename, contentType: "application/pdf", sizeBytes: bytes.byteLength },
    };
  } catch (error) {
    console.warn(`Medical document upload skipped for ${record.id}: ${error instanceof Error ? error.message : error}`);
    return { record, error: true };
  }
}

async function insertRecord(record: RecordSeed, documents: MedicalDocument[]) {
  await db.insert(medicalRecord).values({
    id: record.id,
    userId: record.userId,
    type: record.type,
    title: record.title,
    performedAt: record.performedAt,
    preflight: record.preflight,
    source: record.source,
    sourceLabel: record.sourceLabel,
    author: record.author,
    status: record.status,
    readAt: record.status === "read" ? new Date(record.performedAt.getTime() + 3_600_000) : null,
    syncStatus: record.syncStatus,
    summary: record.summary,
    reference: record.reference ?? null,
    attachments: record.attachments,
    documents,
    details: record.details ?? null,
    createdAt: record.performedAt,
  });
  if (record.results?.length) {
    await db.insert(medicalResult).values(
      record.results.map((result, position) => ({
        id: `${record.id}-r${position + 1}`,
        recordId: record.id,
        position,
        parameter: result.parameter,
        valueNumber: result.value,
        unit: result.unit,
        labLow: result.low,
        labHigh: result.high,
        labRangeText: result.text,
        labFlag: result.flag,
      })),
    );
  }
  if (record.notes?.length) {
    await db.insert(medicalNote).values(
      record.notes.map((note, index) => ({
        id: `${record.id}-n${index + 1}`,
        recordId: record.id,
        authorUserId: note.authorUserId,
        author: note.author,
        text: note.text,
        createdAt: note.at,
      })),
    );
  }
}

