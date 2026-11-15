import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { createPdfReport } from "./pdf-export";
import { buildReportBlocks } from "./pdf-template";

test("sleep histories become charts and retain missing readings and zero", () => {
  const blocks = buildReportBlocks({ title: "Sommeil", data: { Sommeil: {
    nights: [{ date: "2026-11-13", durationMin: 420, origin: "simulated_device" }, { date: "2026-11-14", durationMin: null }, { date: "2026-11-15", durationMin: 0 }],
    stats: { referenceMin: 430 },
  } } });
  assert.equal(blocks.length, 1);
  const chart = blocks[0];
  assert.equal(chart.kind, "chart");
  if (chart.kind !== "chart") throw new Error("Expected a chart");
  assert.deepEqual(chart.points.map((p) => p.value), [420, null, 0]);
  assert.equal(chart.reference, 430);
  assert.equal(chart.duration, true);
  assert.ok(chart.note?.includes("Simulée"));
});

test("exercise rest days break the curve and forecast uncertainty is preserved", () => {
  const blocks = buildReportBlocks({ title: "Rapport", data: {
    Activité: { days: [{ date: "2026-11-14", minutes: 40, restDay: true }, { date: "2026-11-15", minutes: 0 }], stats: { goalMin: 60 } },
    Prévision: { metric: "sleep_duration", experimental: true, points: [{ at: "2026-11-16", value: 420, lower: 400, upper: 440 }] },
  } });
  const charts = blocks.filter((b) => b.kind === "chart");
  assert.deepEqual(charts[0].points.map((p) => p.value), [null, 0]);
  assert.equal(charts[0].reference, 60);
  assert.equal(charts[1].points[0].lower, 400);
  assert.ok(charts[1].note?.includes("expérimentale"));
});

test("creates paginated A4 reports with charts and readable medical summaries", async () => {
  const bytes = await createPdfReport({
    title: "Activité et récupération", period: "14 jours",
    data: {
      Sommeil: { nights: [{ date: "2026-11-15", durationMin: 420 }], stats: { referenceMin: 400 } },
      Examens: Array.from({ length: 40 }, () => ({ performedAt: "2026-11-15", title: "Contrôle", summary: "Équipage · CO₂ − données à confirmer. " + "a".repeat(100) })),
    },
  }, new Date("2026-11-15T12:00:00Z"));
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), "OrVitals - Activité et récupération");
  assert.ok(pdf.getPageCount() > 1);
  for (const page of pdf.getPages()) {
    assert.equal(page.getWidth(), 595.28);
    assert.equal(page.getHeight(), 841.89);
  }
});
