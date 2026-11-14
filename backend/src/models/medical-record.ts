import {
  MedicalAttachmentSummary,
  MedicalDocument,
  medicalNote,
  medicalRecord,
  MedicalRecordDetails,
  medicalResult,
} from "../schemas";

export const medicalRecordTypes = [
  "lab",
  "imaging",
  "cognitive",
  "observation",
  "reference_exam",
] as const;
export type MedicalRecordType = (typeof medicalRecordTypes)[number];

export type MedicalResultJSON = {
  parameter: string;
  value: number | string;
  unit: string;
  labRange: { low?: number; high?: number; text: string };
  /** As reported by the lab — never computed or interpreted here. */
  labFlag: "within" | "below" | "above" | null;
};

export type MedicalNoteJSON = { id: string; author: string; at: string; text: string };

export type MedicalRecordJSON = {
  id: string;
  type: MedicalRecordType;
  title: string;
  performedAt: string;
  preflight: boolean;
  source: "import" | "entry";
  sourceLabel: string;
  author: string;
  status: "new" | "read";
  attachments: MedicalAttachmentSummary[];
  syncStatus: "synced" | "pending";
  summary: string;
  reference?: string;
  details?: MedicalRecordDetails;
  results?: MedicalResultJSON[];
  notes?: MedicalNoteJSON[];
};

export type MedicalCounts = Record<"all" | MedicalRecordType, number>;

export const emptyMedicalCounts = (): MedicalCounts => ({
  all: 0,
  lab: 0,
  imaging: 0,
  cognitive: 0,
  observation: 0,
  reference_exam: 0,
});

/** Opaque pagination cursor: (performedAt, id) of the last returned record. */
export const encodeMedicalCursor = (performedAt: Date, id: string): string =>
  Buffer.from(JSON.stringify([performedAt.toISOString(), id])).toString("base64url");

export const decodeMedicalCursor = (
  cursor: string,
): { performedAt: Date; id: string } | null => {
  try {
    const [performedAt, id] = JSON.parse(Buffer.from(cursor, "base64url").toString());
    const date = new Date(performedAt);
    return typeof id === "string" && !Number.isNaN(date.getTime())
      ? { performedAt: date, id }
      : null;
  } catch {
    return null;
  }
};

export const documentKind = (contentType: string): "pdf" | "image" | null =>
  contentType === "application/pdf"
    ? "pdf"
    : contentType.startsWith("image/")
      ? "image"
      : null;

/** Best-effort page count of an uncompressed PDF; undefined when unknown. */
export const pdfPageCount = (bytes: Uint8Array): number | undefined => {
  const text = new TextDecoder("latin1").decode(bytes);
  const pages = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
  return pages > 0 ? pages : undefined;
};

/** Per-kind attachment summary shown in the list ("PDF 3 p.", "12 IMG"). */
export const summarizeDocuments = (
  documents: (MedicalDocument & { pages?: number })[],
): MedicalAttachmentSummary[] => {
  const byKind = new Map<"pdf" | "image", MedicalAttachmentSummary>();
  for (const document of documents) {
    const current = byKind.get(document.kind) ?? { kind: document.kind, count: 0, sizeBytes: 0 };
    current.count += 1;
    current.sizeBytes = (current.sizeBytes ?? 0) + document.sizeBytes;
    if (document.pages !== undefined) current.pages = (current.pages ?? 0) + document.pages;
    byKind.set(document.kind, current);
  }
  return [...byKind.values()];
};

type RecordRow = typeof medicalRecord.$inferSelect;
type ResultRow = typeof medicalResult.$inferSelect;
type NoteRow = typeof medicalNote.$inferSelect;

export class MedicalRecord {
  private constructor(
    private readonly row: RecordRow,
    private readonly results?: ResultRow[],
    private readonly notes?: NoteRow[],
  ) {}

  public static fromDatabase(
    row: RecordRow,
    results?: ResultRow[],
    notes?: NoteRow[],
  ): MedicalRecord {
    return new MedicalRecord(row, results, notes);
  }

  public getId(): string {
    return this.row.id;
  }

  public getDocuments(): MedicalDocument[] {
    return this.row.documents;
  }

  public static resultToJSON(result: ResultRow): MedicalResultJSON {
    return {
      parameter: result.parameter,
      value: result.valueNumber ?? result.valueText ?? "",
      unit: result.unit,
      labRange: {
        ...(result.labLow !== null ? { low: result.labLow } : {}),
        ...(result.labHigh !== null ? { high: result.labHigh } : {}),
        text: result.labRangeText,
      },
      labFlag: (result.labFlag as MedicalResultJSON["labFlag"]) ?? null,
    };
  }

  public static noteToJSON(note: NoteRow): MedicalNoteJSON {
    return {
      id: note.id,
      author: note.author,
      at: note.createdAt.toISOString(),
      text: note.text,
    };
  }

  public toJSON(): MedicalRecordJSON {
    const row = this.row;
    return {
      id: row.id,
      type: row.type as MedicalRecordType,
      title: row.title,
      performedAt: row.performedAt.toISOString(),
      preflight: row.preflight,
      source: row.source as MedicalRecordJSON["source"],
      sourceLabel: row.sourceLabel,
      author: row.author,
      status: row.status as MedicalRecordJSON["status"],
      attachments: row.attachments,
      syncStatus: row.syncStatus as MedicalRecordJSON["syncStatus"],
      summary: row.summary,
      ...(row.reference ? { reference: row.reference } : {}),
      ...(row.details ? { details: row.details } : {}),
      ...(this.results
        ? {
            results: [...this.results]
              .sort((a, b) => a.position - b.position)
              .map(MedicalRecord.resultToJSON),
          }
        : {}),
      ...(this.notes
        ? {
            notes: [...this.notes]
              .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
              .map(MedicalRecord.noteToJSON),
          }
        : {}),
    };
  }
}
