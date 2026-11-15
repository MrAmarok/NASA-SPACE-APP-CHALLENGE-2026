import { renderPdfReport } from "../../backend/src/pdf/report";
import { buildReportBlocks } from "./pdf-template";

export type PdfReport = {
  title: string;
  period?: string;
  data: Record<string, unknown>;
};

export async function createPdfReport(report: PdfReport, generatedAt = new Date()): Promise<Uint8Array> {
  return renderPdfReport({ ...report, blocks: buildReportBlocks(report) }, generatedAt);
}
