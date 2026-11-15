import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { createDemoMedicalPdf, medicalDocumentBlocks } from "./medical-document";

test("medical PDFs contain all results, lab ranges, flags and patient metadata", async () => {
  const record = { title: "Bilan sanguin", reference: "LAB-2026-1108-01", performedAt: "2026-11-09T03:45:00Z",
    sourceLabel: "Laboratoire de bord", author: "E. Vasquez", summary: "12 paramètres",
    results: Array.from({ length: 12 }, (_, i) => ({ parameter: i === 11 ? "Vitamine D (25-OH)" : `Paramètre ${i + 1}`,
      value: i === 11 ? 52 : 13.6, unit: i === 11 ? "nmol/L" : "g/dL", text: i === 11 ? "75 – 250" : "12,0 – 16,0", flag: i === 11 ? "below" as const : "within" as const })),
  };
  const blocks = medicalDocumentBlocks(record, "Elena Vasquez · AX-01");
  const table = blocks.find((b) => b.kind === "table");
  expect(table?.rows).toHaveLength(12);
  expect(table?.rows[11]).toEqual(["Vitamine D (25-OH)", "52 nmol/L", "75 – 250", "Sous l’intervalle du labo"]);
  expect(table?.rows[0][1]).toBe("13,6 g/dL");
  expect(JSON.stringify(blocks)).toContain("2026-11-09 03:45:00 UTC");
  expect(JSON.stringify(blocks)).toContain("Elena Vasquez");
  const pdf = await PDFDocument.load(await createDemoMedicalPdf(record, "Elena Vasquez · AX-01"));
  expect(pdf.getTitle()).toBe("OrVitals - Bilan sanguin");
  expect(pdf.getPages().every((page) => page.getWidth() === 595.28 && page.getHeight() === 841.89)).toBe(true);
});
