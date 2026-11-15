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
    { kind: "text", title: "Examen", text: [record.reference, record.performedAt.replace("T", " ").replace("Z", " UTC"), record.sourceLabel, record.author].filter(Boolean).join(" · ") },
  ];
  if (record.results?.length) {
    blocks.push({ kind: "table", title: `Résultats du laboratoire · ${record.results.length} paramètres`,
      columns: ["Paramètre", "Résultat", "Intervalle du labo", "Indication du labo"],
      rows: record.results.map((result) => [result.parameter,
        `${result.value.toLocaleString("fr-FR")} ${result.unit}`,
        result.text,
        result.flag ? { within: "Dans l’intervalle", below: "Sous l’intervalle du labo", above: "Au-dessus de l’intervalle du labo" }[result.flag] : "Non renseigné",
      ]),
    });
  } else {
    blocks.push({ kind: "text", title: "Compte rendu", text: record.summary },
      { kind: "text", title: "Données disponibles", text: "Aucun résultat chiffré fourni dans ce document de démonstration." });
  }
  blocks.push({ kind: "text", title: "Provenance", text: "Résultats affichés tels que fournis par le laboratoire, sans interprétation. Valeurs fictives." });
  return blocks;
}

export function createDemoMedicalPdf(record: DemoMedicalDocument, patient: string, generatedAt = new Date()) {
  return renderPdfReport({ title: record.title, period: record.reference ?? "Document médical",
    introduction: ["Document de démonstration (valeurs fictives)"],
    blocks: medicalDocumentBlocks(record, patient),
  }, generatedAt);
}
