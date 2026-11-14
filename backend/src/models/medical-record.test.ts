import { expect, test } from "bun:test";
import {
  decodeMedicalCursor,
  documentKind,
  encodeMedicalCursor,
  pdfPageCount,
  summarizeDocuments,
} from "./medical-record";

test("medical cursors round-trip and reject garbage", () => {
  const performedAt = new Date("2026-11-08T07:40:00Z");
  expect(decodeMedicalCursor(encodeMedicalCursor(performedAt, "mr-1108"))).toEqual({
    performedAt,
    id: "mr-1108",
  });
  expect(decodeMedicalCursor("not-a-cursor")).toBeNull();
});

test("documents are summarized per kind", () => {
  expect(documentKind("application/pdf")).toBe("pdf");
  expect(documentKind("image/png")).toBe("image");
  expect(documentKind("text/plain")).toBeNull();
  expect(
    summarizeDocuments([
      { key: "a", kind: "pdf", filename: "a.pdf", contentType: "application/pdf", sizeBytes: 100, pages: 3 },
      { key: "b", kind: "image", filename: "b.png", contentType: "image/png", sizeBytes: 10 },
      { key: "c", kind: "image", filename: "c.png", contentType: "image/png", sizeBytes: 20 },
    ]),
  ).toEqual([
    { kind: "pdf", count: 1, sizeBytes: 100, pages: 3 },
    { kind: "image", count: 2, sizeBytes: 30 },
  ]);
});

test("counts the pages of an uncompressed PDF", () => {
  const pdf = new TextEncoder().encode(
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> << /Type /Page >> << /Type/Page >>",
  );
  expect(pdfPageCount(pdf)).toBe(2);
  expect(pdfPageCount(new TextEncoder().encode("not a pdf"))).toBeUndefined();
});
