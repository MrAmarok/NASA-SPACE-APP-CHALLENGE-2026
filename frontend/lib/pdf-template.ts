import type { PdfReport } from "./pdf-export";

export type ChartPoint = { at: string; value: number | null; lower?: number; upper?: number };
export type ReportBlock =
  | { kind: "metrics"; title: string; items: { label: string; value: string }[] }
  | { kind: "chart"; title: string; points: ChartPoint[]; unit: string; duration?: boolean; reference?: number; note?: string }
  | { kind: "table"; title: string; columns: string[]; rows: string[][] }
  | { kind: "text"; title: string; text: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v != null && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const list = (v: unknown): Obj[] => Array.isArray(v) ? v.map(obj) : [];
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const str = (v: unknown) => typeof v === "string" ? v : "";
const display = (v: unknown) => v == null ? "Non renseigné" : String(v);
const date = (v: unknown) => str(v).replace("T", " ").replace(/\.\d+Z$/, " UTC");
const metricNames: Record<string, string> = {
  heart_rate: "Fréquence cardiaque", spo2: "Oxygène dans le sang", respiratory_rate: "Respiration",
  blood_pressure: "Tension artérielle", body_temperature: "Température corporelle",
  co2: "CO2", cabin_temperature: "Température de l’habitacle", humidity: "Humidité",
  sleep_duration: "Sommeil", radiation_dose_cumulative: "Dose cumulée",
};
const origins: Record<string, string> = {
  simulated_device: "Simulée", real_device: "Capteur", manual: "Déclarée",
  derived: "Calculée", predicted: "Prévision", historical_dataset: "Historique",
};
const metricName = (v: unknown) => metricNames[str(v)] ?? str(v);
const points = (rows: Obj[], field = "value"): ChartPoint[] => rows.map((p) => ({
  at: str(p.at ?? p.date), value: num(p[field]), lower: num(p.lower) ?? undefined, upper: num(p.upper) ?? undefined,
}));

/** Curated report content: histories become charts; IDs and transport metadata stay out. */
export function buildReportBlocks(report: PdfReport): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  for (const [title, raw] of Object.entries(report.data)) {
    const data = obj(raw);
    if (raw == null || (Array.isArray(raw) && !raw.length)) {
      blocks.push({ kind: "text", title, text: "Aucune donnée disponible." });
    } else if (Array.isArray(raw)) {
      const rows = list(raw);
      if (rows.some((r) => r.metric != null)) {
        blocks.push({ kind: "table", title, columns: ["Mesure", "Valeur", "Date UTC", "Source / qualité"], rows: rows.map((r) => {
          const c = obj(r.components);
          const value = r.quality === "missing" ? null : c.systolic != null ? `${c.systolic}/${c.diastolic}` : r.value;
          return [metricName(r.metric), `${display(value)} ${str(r.unit)}`, date(r.measuredAt), `${origins[str(r.origin)] ?? str(r.origin)} · ${str(r.quality)}`];
        }) });
      } else if (rows.some((r) => r.answers != null)) {
        for (const [key, label] of Object.entries({ fatigue: "Fatigue", mood: "Humeur", stress: "Stress", sleep_quality: "Qualité du sommeil" })) {
          const answered = rows.filter((r) => r.answeredAt).sort((a, b) => str(a.answeredAt).localeCompare(str(b.answeredAt)));
          if (answered.some((r) => num(obj(r.answers)[key]) != null)) blocks.push({
            kind: "chart", title: label, unit: "/ 5",
            points: answered.map((r) => ({ at: str(r.answeredAt), value: num(obj(r.answers)[key]) })), note: "Valeurs déclarées, échelle de 1 à 5.",
          });
        }
      } else if (rows.some((r) => r.performedAt != null)) {
        for (const record of rows) {
          blocks.push({ kind: "text", title: `${date(record.performedAt)} · ${str(record.title)}`, text: str(record.summary) || "Aucun résumé." });
          if (list(record.results).length) blocks.push({ kind: "table", title: "Résultats", columns: ["Paramètre", "Valeur", "Référence du laboratoire"], rows: list(record.results).map((r) => [str(r.parameter), `${display(r.value)} ${str(r.unit)}`, str(obj(r.labRange).text)]) });
          for (const note of list(record.notes)) blocks.push({ kind: "text", title: `${str(note.author)} · ${date(note.at)}`, text: str(note.text) });
        }
      }
    } else if (Array.isArray(data.nights)) {
      blocks.push({ kind: "chart", title: "Durée du sommeil par nuit", points: points(list(data.nights), "durationMin"), unit: "", duration: true, reference: num(obj(data.stats).referenceMin) ?? undefined, note: `Sources : ${[...new Set(list(data.nights).map((n) => origins[str(n.origin)] ?? str(n.origin)))].join(", ")}. Les nuits sans mesure interrompent la courbe.` });
    } else if (Array.isArray(data.points)) {
      blocks.push({ kind: "chart", title, points: points(list(data.points)), unit: str(data.unit), duration: data.metric === "sleep_duration", reference: num(obj(data.reference).low) != null && num(obj(data.reference).high) != null ? (Number(obj(data.reference).low) + Number(obj(data.reference).high)) / 2 : undefined, note: data.experimental ? "Prévision expérimentale. Les traits verticaux représentent l’incertitude, pas des observations." : "Courbe des valeurs disponibles sur la période." });
    } else if (Array.isArray(data.days)) {
      blocks.push({ kind: "chart", title: "Exercice quotidien", points: list(data.days).map((d) => ({ at: str(d.date), value: d.restDay ? null : num(d.minutes) })), unit: "min", reference: num(obj(data.stats).goalMin) ?? undefined, note: "Les jours de repos ou sans mesure interrompent la courbe. La journée actuelle peut être incomplète." });
      if (list(data.sessions).length) blocks.push({ kind: "table", title: "Séances", columns: ["Date UTC", "Activité", "Durée", "FC moyenne"], rows: list(data.sessions).map((s) => [date(s.startedAt), str(s.type), `${display(s.durationMin)} min`, `${display(s.avgHeartRate)} bpm`]) });
      const recovery = obj(data.recovery);
      const mass = obj(data.bodyMass);
      blocks.push({ kind: "metrics", title: "Récupération", items: [{ label: "Récupération cardiaque à 1 min", value: `${display(recovery.deltaBpm)} bpm` }, { label: "Masse corporelle", value: `${display(mass.valueKg)} kg` }] });
    } else if (data.totalMl != null) {
      blocks.push({ kind: "metrics", title, items: [{ label: "Volume déclaré", value: `${Number(data.totalMl) / 1000} L` }, { label: "Objectif du jour", value: `${Number(data.goalMl) / 1000} L` }] });
      let total = 0;
      blocks.push({ kind: "chart", title: "Hydratation cumulée du jour", unit: "ml", reference: num(data.goalMl) ?? undefined, points: list(data.entries).sort((a, b) => str(a.at).localeCompare(str(b.at))).map((e) => ({ at: str(e.at), value: total += num(e.volumeMl) ?? 0 })) });
    } else if (Array.isArray(data.co2Series)) {
      blocks.push({ kind: "table", title: "Derniers relevés environnementaux", columns: ["Mesure", "Valeur", "Module", "Date UTC"], rows: list(data.latest).map((r) => [str(r.label) || metricName(r.metric), `${display(r.value)} ${str(r.unit)}`, str(r.module), date(r.at)]) });
      blocks.push({ kind: "chart", title: "CO2 sur 24 h", points: points(list(data.co2Series)), unit: str(list(data.latest).find((r) => r.metric === "co2")?.unit) || "mmHg" });
    } else if (Array.isArray(data.cumulative)) {
      const status = obj(data.status);
      blocks.push({ kind: "metrics", title, items: [{ label: "Dose cumulée", value: `${display(status.cumulativeDoseMGy)} mGy` }, { label: "Moyenne quotidienne", value: `${display(status.dailyAvgMGy)} mGy/j` }] });
      blocks.push({ kind: "chart", title: "Dose cumulée depuis le début de mission", points: points(list(data.cumulative)), unit: "mGy" });
    } else if (data.firstname != null || data.name != null) {
      blocks.push({ kind: "text", title, text: data.firstname != null ? `${str(data.firstname)} ${str(data.lastname)} · ${str(data.role)}` : str(data.name) });
    } else if (typeof raw === "string") {
      blocks.push({ kind: "text", title, text: raw });
    }
  }
  if (!blocks.length) blocks.push({ kind: "text", title: "Données", text: "Aucune donnée disponible." });
  return blocks;
}
