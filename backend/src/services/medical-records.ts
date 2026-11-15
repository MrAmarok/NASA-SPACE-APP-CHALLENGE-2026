import { and, desc, eq, inArray, or, sql, SQL } from "drizzle-orm";
import { db } from "../db";
import {
  decodeMedicalCursor,
  documentKind,
  emptyMedicalCounts,
  encodeMedicalCursor,
  MedicalCounts,
  MedicalRecord,
  MedicalRecordJSON,
  MedicalRecordType,
  MedicalNoteJSON,
  pdfPageCount,
  summarizeDocuments,
} from "../models/medical-record";
import {
  MedicalDocument,
  medicalNote,
  medicalRecord,
  medicalResult,
} from "../schemas";
import {
  DOCUMENT_URL_TTL_SECONDS,
  MedicalDocumentStore,
  medicalDocumentStore,
} from "./medical-documents";

export type MedicalResultInput = {
  parameter: string;
  value: number | string;
  unit?: string;
  labRange?: { low?: number; high?: number; text?: string };
  labFlag?: "within" | "below" | "above" | null;
};

export type MedicalImportInput = {
  clientId?: string;
  type: MedicalRecordType;
  title: string;
  performedAt: Date;
  preflight?: boolean;
  reference?: string;
  summary?: string;
  sourceLabel?: string;
  results?: MedicalResultInput[];
  files: File[];
};

const labFlags = new Set(["within", "below", "above"]);

const optionalNumber = (value: unknown) => value === undefined || typeof value === "number";

/**
 * Validates the optional `results` multipart field: a JSON array, either as
 * text or already decoded (Elysia parses JSON-looking multipart fields).
 */
export const parseResultsField = (value: unknown): MedicalResultInput[] | string => {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) return [];
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return "results must be a JSON array";
    }
  }
  if (!Array.isArray(parsed)) return "results must be a JSON array";
  for (const item of parsed) {
    if (!item || typeof item !== "object") return "each result must be an object";
    const result = item as Record<string, unknown>;
    if (typeof result.parameter !== "string" || !result.parameter.trim()) {
      return "each result needs a parameter";
    }
    if (typeof result.value !== "number" && typeof result.value !== "string") {
      return "each result needs a numeric or text value";
    }
    if (result.unit !== undefined && typeof result.unit !== "string") {
      return "unit must be a string";
    }
    const range = result.labRange as Record<string, unknown> | undefined;
    if (
      range !== undefined &&
      (typeof range !== "object" || range === null || !optionalNumber(range.low) ||
        !optionalNumber(range.high) || (range.text !== undefined && typeof range.text !== "string"))
    ) {
      return "labRange must be { low?: number, high?: number, text?: string }";
    }
    if (result.labFlag != null && !labFlags.has(String(result.labFlag))) {
      return "labFlag must be within, below, above or null";
    }
  }
  return parsed as MedicalResultInput[];
};

const searchCondition = (q: string): SQL => {
  const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return or(
    sql`${medicalRecord.title} ilike ${pattern}`,
    sql`${medicalRecord.summary} ilike ${pattern}`,
    sql`${medicalRecord.author} ilike ${pattern}`,
    sql`${medicalRecord.sourceLabel} ilike ${pattern}`,
    sql`coalesce(${medicalRecord.reference}, '') ilike ${pattern}`,
    sql`exists (select 1 from ${medicalResult} where ${medicalResult.recordId} = ${medicalRecord.id} and ${medicalResult.parameter} ilike ${pattern})`,
  )!;
};

export class MedicalRecordService {
  constructor(private readonly store: MedicalDocumentStore) {}

  public async list(
    userId: string,
    options: { type?: MedicalRecordType; q?: string; cursor?: string; limit?: number },
  ): Promise<
    | { records: MedicalRecordJSON[]; counts: MedicalCounts; nextCursor: string | null }
    | { error: string }
  > {
    const base = [eq(medicalRecord.userId, userId)];
    if (options.q?.trim()) base.push(searchCondition(options.q.trim()));

    const counts = emptyMedicalCounts();
    const grouped = await db
      .select({ type: medicalRecord.type, count: sql<number>`count(*)::int` })
      .from(medicalRecord)
      .where(and(...base))
      .groupBy(medicalRecord.type);
    for (const row of grouped) {
      if (row.type in counts) counts[row.type as MedicalRecordType] = row.count;
      counts.all += row.count;
    }

    const conditions = [...base];
    if (options.type) conditions.push(eq(medicalRecord.type, options.type));
    if (options.cursor) {
      const cursor = decodeMedicalCursor(options.cursor);
      if (!cursor) return { error: "Invalid cursor" };
      conditions.push(
        or(
          sql`${medicalRecord.performedAt} < ${cursor.performedAt.toISOString()}`,
          and(
            sql`${medicalRecord.performedAt} = ${cursor.performedAt.toISOString()}`,
            sql`${medicalRecord.id} < ${cursor.id}`,
          ),
        )!,
      );
    }
    const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
    const rows = await db
      .select()
      .from(medicalRecord)
      .where(and(...conditions))
      .orderBy(desc(medicalRecord.performedAt), desc(medicalRecord.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const ids = page.map((row) => row.id);
    const [results, notes] = ids.length ? await Promise.all([
      db.select().from(medicalResult).where(inArray(medicalResult.recordId, ids)),
      db.select().from(medicalNote).where(inArray(medicalNote.recordId, ids)),
    ]) : [[], []];
    return {
      records: page.map((row) => MedicalRecord.fromDatabase(
        row,
        results.filter((result) => result.recordId === row.id),
        notes.filter((note) => note.recordId === row.id),
      ).toJSON()),
      counts,
      nextCursor:
        rows.length > limit && last ? encodeMedicalCursor(last.performedAt, last.id) : null,
    };
  }

  private async findRow(userId: string, recordId: string) {
    const [row] = await db
      .select()
      .from(medicalRecord)
      .where(and(eq(medicalRecord.id, recordId), eq(medicalRecord.userId, userId)))
      .limit(1);
    return row;
  }

  /** Metadata, lab results (with lab ranges and lab flags) and notes. */
  public async get(userId: string, recordId: string): Promise<MedicalRecordJSON | undefined> {
    const row = await this.findRow(userId, recordId);
    if (!row) return undefined;
    const [results, notes] = await Promise.all([
      db.select().from(medicalResult).where(eq(medicalResult.recordId, recordId)),
      db.select().from(medicalNote).where(eq(medicalNote.recordId, recordId)),
    ]);
    return MedicalRecord.fromDatabase(row, results, notes).toJSON();
  }

  /** `clientId` makes outbox retries idempotent. */
  public async addNote(
    userId: string,
    author: string,
    recordId: string,
    text: string,
    clientId?: string,
  ): Promise<{ note: MedicalNoteJSON; duplicate: boolean } | undefined> {
    if (!(await this.findRow(userId, recordId))) return undefined;
    const [inserted] = await db
      .insert(medicalNote)
      .values({
        ...(clientId ? { id: clientId } : {}),
        recordId,
        authorUserId: userId,
        author,
        text,
      })
      .onConflictDoNothing()
      .returning();
    if (inserted) return { note: MedicalRecord.noteToJSON(inserted), duplicate: false };
    const [existing] = await db
      .select()
      .from(medicalNote)
      .where(and(eq(medicalNote.id, clientId ?? ""), eq(medicalNote.recordId, recordId)))
      .limit(1);
    return existing
      ? { note: MedicalRecord.noteToJSON(existing), duplicate: true }
      : undefined;
  }

  public async markRead(userId: string, recordId: string, now = new Date()) {
    const row = await this.findRow(userId, recordId);
    if (!row) return undefined;
    if (row.status === "read") return MedicalRecord.fromDatabase(row).toJSON();
    const [updated] = await db
      .update(medicalRecord)
      .set({ status: "read", readAt: now })
      .where(eq(medicalRecord.id, recordId))
      .returning();
    return MedicalRecord.fromDatabase(updated).toJSON();
  }

  /** Pre-signed URLs for the stored files; null when the record has none. */
  public async documents(userId: string, recordId: string, now = new Date()) {
    const row = await this.findRow(userId, recordId);
    if (!row) return undefined;
    if (!row.documents.length) return null;
    const documents = row.documents.map((document) => ({
      kind: document.kind,
      filename: document.filename,
      contentType: document.contentType,
      sizeBytes: document.sizeBytes,
      url: this.store.presign(document.key),
    }));
    return {
      recordId,
      url: documents[0].url,
      expiresAt: new Date(now.getTime() + DOCUMENT_URL_TTL_SECONDS * 1000).toISOString(),
      documents,
    };
  }

  /** Stores the uploaded files in S3, then the record and its structured results. */
  public async import(
    userId: string,
    author: string,
    input: MedicalImportInput,
  ): Promise<{ record: MedicalRecordJSON; duplicate: boolean } | { error: string }> {
    if (input.clientId) {
      const existing = await this.get(userId, input.clientId);
      if (existing) return { record: existing, duplicate: true };
      const [taken] = await db
        .select({ id: medicalRecord.id })
        .from(medicalRecord)
        .where(eq(medicalRecord.id, input.clientId))
        .limit(1);
      if (taken) return { error: "clientId already used" };
    }
    const recordId = input.clientId ?? Bun.randomUUIDv7();

    const documents: (MedicalDocument & { pages?: number })[] = [];
    for (const [index, file] of input.files.entries()) {
      const kind = documentKind(file.type);
      if (!kind) return { error: `Unsupported file type ${file.type || "unknown"}` };
      const bytes = new Uint8Array(await file.arrayBuffer());
      const key = MedicalDocumentStore.keyFor(userId, recordId, index, file.name);
      await this.store.put(key, bytes, file.type);
      documents.push({
        key,
        kind,
        filename: file.name || `document-${index + 1}`,
        contentType: file.type,
        sizeBytes: bytes.byteLength,
        pages: kind === "pdf" ? pdfPageCount(bytes) : undefined,
      });
    }

    const results = input.results ?? [];
    await db.transaction(async (tx) => {
      await tx.insert(medicalRecord).values({
        id: recordId,
        userId,
        type: input.type,
        title: input.title,
        performedAt: input.performedAt,
        preflight: input.preflight ?? false,
        source: "import",
        sourceLabel: input.sourceLabel?.trim() || "Import",
        author,
        status: "new",
        syncStatus: "synced",
        summary:
          input.summary?.trim() ||
          [
            ...summarizeDocuments(documents).map((attachment) =>
              attachment.kind === "pdf"
                ? `PDF${attachment.pages ? ` ${attachment.pages} p.` : ""}`
                : `${attachment.count} image${attachment.count > 1 ? "s" : ""}`,
            ),
            ...(results.length ? [`${results.length} parameter${results.length > 1 ? "s" : ""}`] : []),
          ].join(" · "),
        reference: input.reference?.trim() || null,
        attachments: summarizeDocuments(documents),
        documents: documents.map(({ pages: _pages, ...document }) => document),
        details: { importedBy: author, syncedAt: new Date().toISOString() },
      });
      if (results.length) {
        await tx.insert(medicalResult).values(
          results.map((result, position) => ({
            recordId,
            position,
            parameter: result.parameter.trim(),
            valueNumber: typeof result.value === "number" ? result.value : null,
            valueText: typeof result.value === "string" ? result.value : null,
            unit: result.unit ?? "",
            labLow: result.labRange?.low ?? null,
            labHigh: result.labRange?.high ?? null,
            labRangeText: result.labRange?.text ?? "",
            labFlag: result.labFlag ?? null,
          })),
        );
      }
    });
    return { record: (await this.get(userId, recordId))!, duplicate: false };
  }

  /**
   * A follow-up observation entered directly in the app ("followed by the medical team"):
   * an onboard doctor astronaut records what the ground medical team would follow up —
   * no document needed. `clientId` makes retries idempotent.
   */
  public async addObservation(
    userId: string,
    author: string,
    input: {
      clientId?: string;
      title: string;
      performedAt?: Date;
      summary: string;
      sourceLabel?: string;
    },
  ): Promise<{ record: MedicalRecordJSON; duplicate: boolean } | { error: string }> {
    if (input.clientId) {
      const existing = await this.get(userId, input.clientId);
      if (existing) return { record: existing, duplicate: true };
      const [taken] = await db
        .select({ id: medicalRecord.id })
        .from(medicalRecord)
        .where(eq(medicalRecord.id, input.clientId))
        .limit(1);
      if (taken) return { error: "clientId already used" };
    }
    const recordId = input.clientId ?? Bun.randomUUIDv7();
    await db.insert(medicalRecord).values({
      id: recordId,
      userId,
      type: "observation",
      title: input.title.trim(),
      performedAt: input.performedAt ?? new Date(),
      preflight: false,
      source: "entry",
      sourceLabel: input.sourceLabel?.trim() || "Entry · onboard doctor",
      author,
      status: "new",
      syncStatus: "synced",
      summary: input.summary.trim(),
      attachments: [],
      documents: [],
      details: { importedBy: author, syncedAt: new Date().toISOString() },
    });
    return { record: (await this.get(userId, recordId))!, duplicate: false };
  }
}

export const medicalRecordService = new MedicalRecordService(medicalDocumentStore);
