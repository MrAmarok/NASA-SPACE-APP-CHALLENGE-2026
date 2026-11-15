import { and, asc, eq, like } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db } from "./db";
import { astronaut, medicalRecord, medicalResult, user } from "./schemas";
import { createDemoMedicalPdf } from "./pdf/medical-document";
import { medicalDocumentStore } from "./services/medical-documents";

// Refresh only seeded attachments. Preserve records, results, notes and read status.
try {
  const records = await db.select({ record: medicalRecord, member: astronaut, patient: user })
    .from(medicalRecord).innerJoin(astronaut, eq(astronaut.userId, medicalRecord.userId))
    .innerJoin(user, eq(user.id, medicalRecord.userId))
    .where(like(medicalRecord.id, "mr-%"));
  let count = 0;
  for (const { record, member, patient } of records) {
    const seededPdf = record.documents.filter((doc) => doc.kind === "pdf" &&
      doc.filename === `${record.reference ?? record.id}.pdf`);
    if (!seededPdf.length) continue;
    const results = await db.select().from(medicalResult).where(eq(medicalResult.recordId, record.id)).orderBy(asc(medicalResult.position));
    const bytes = await createDemoMedicalPdf({ ...record, reference: record.reference ?? undefined,
      performedAt: record.performedAt.toISOString(),
      results: results.map((r) => ({ parameter: r.parameter, value: r.valueNumber ?? r.valueText ?? "Non renseigné",
        unit: r.unit, text: r.labRangeText, flag: r.labFlag === "below" || r.labFlag === "above" || r.labFlag === "within" ? r.labFlag : undefined })),
    }, `${patient.firstname} ${patient.lastname} · ${member.code}`);
    const pages = (await PDFDocument.load(bytes)).getPageCount();
    for (const doc of seededPdf) await medicalDocumentStore.put(doc.key, bytes, "application/pdf");
    await db.update(medicalRecord).set({
      summary: record.summary.replace(/PDF \d+ p\./, `PDF ${pages} p.`),
      documents: record.documents.map((doc) => seededPdf.includes(doc) ? { ...doc, sizeBytes: bytes.byteLength } : doc),
      attachments: record.attachments.map((a) => a.kind === "pdf" ? { ...a, pages, sizeBytes: bytes.byteLength } : a),
    }).where(and(eq(medicalRecord.id, record.id), eq(medicalRecord.userId, record.userId)));
    count++;
  }
  console.log(`Refreshed ${count} demo medical PDFs.`);
} finally {
  medicalDocumentStore.destroy();
}
process.exit(0);
