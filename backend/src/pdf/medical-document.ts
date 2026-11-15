import { renderPdfReport, type ReportBlock } from "./report";

export type DemoMedicalDocument = {
  title: string;
  reference?: string;
  performedAt: string;
  sourceLabel: string;
  author: string;
  summary: string;
  results?: { parameter: string; value: number | string; unit: string; text: string; flag?: "within" | "below" | "above" }[];
};

export function medicalDocumentBlocks(record: DemoMedicalDocument, patient: string): ReportBlock[] {
  const blocks: ReportBlock[] = [
    { kind: "text", title: "Patient", text: patient },
    { kind: "text", title: "Exam", text: [record.reference, record.performedAt.replace("T", " ").replace("Z", " UTC"), record.sourceLabel, record.author].filter(Boolean).join(" · ") },
  ];
  if (record.results?.length) {
    blocks.push({ kind: "table", title: `Laboratory results · ${record.results.length} parameters`,
      columns: ["Parameter", "Result", "Lab range", "Lab flag"],
      rows: record.results.map((result) => [result.parameter,
        `${result.value.toLocaleString("en-US")} ${result.unit}`,
        result.text,
        result.flag ? { within: "Within range", below: "Below lab range", above: "Above lab range" }[result.flag] : "Not provided",
      ]),
    });
  } else {
    blocks.push({ kind: "text", title: "Report", text: record.summary },
      { kind: "text", title: "Available data", text: "No numeric results provided in this demo document." });
  }
  blocks.push({ kind: "text", title: "Provenance", text: "Results shown as provided by the lab, without interpretation. Fictitious values." });
  return blocks;
}

export function createDemoMedicalPdf(record: DemoMedicalDocument, patient: string, generatedAt = new Date()) {
  return renderPdfReport({ title: record.title, period: record.reference ?? "Medical document",
    introduction: ["Demo document (fictitious values)"],
    blocks: medicalDocumentBlocks(record, patient),
  }, generatedAt);
}
