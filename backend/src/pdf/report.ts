import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
export type ChartPoint = { at: string; value: number | null; lower?: number; upper?: number };
export type ReportBlock =
  | { kind: "metrics"; title: string; items: { label: string; value: string }[] }
  | { kind: "chart"; title: string; points: ChartPoint[]; unit: string; duration?: boolean; reference?: number; note?: string }
  | { kind: "table"; title: string; columns: string[]; rows: string[][] }
  | { kind: "text"; title: string; text: string };



export type PdfDocumentReport = {
  title: string;
  period?: string;
  introduction?: string[];
  blocks: ReportBlock[];
};

/** A4 report template with vector charts, compact tables and repeating page furniture. */
export async function renderPdfReport(report: PdfDocumentReport, generatedAt = new Date()): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const clean = (text: string) => [...text.replaceAll("₂", "2").replaceAll("⁹", "^9").replaceAll("−", "-").replaceAll("\u202f", " ").replaceAll("\u00a0", " ")]
    .map((char) => supported.has(char.codePointAt(0)!) ? char : " ").join("");
  const ink = rgb(0.09, 0.15, 0.22);
  const muted = rgb(0.38, 0.44, 0.5);
  const accent = rgb(0.04, 0.49, 0.6);
  const grid = rgb(0.87, 0.9, 0.92);
  const violet = rgb(0.48, 0.34, 0.7);
  const width = 595.28, height = 841.89, margin = 42, content = width - 84;
  let page = pdf.addPage([width, height]);
  let y = 730;
  const text = (value: string, x: number, top: number, size = 10, strong = false, color = ink) =>
    page.drawText(clean(value), { x, y: top, size, font: strong ? bold : regular, color });
  pdf.setTitle(clean(`OrVitals - ${report.title}`));
  pdf.setCreator("OrVitals");
  pdf.setCreationDate(generatedAt);
  function furniture() {
    page.drawRectangle({ x: 0, y: height - 78, width, height: 78, color: ink });
    text("OrVitals", margin, height - 33, 21, true, rgb(1, 1, 1));
    text(report.title, margin, height - 57, 11, false, rgb(0.75, 0.9, 0.94));
    const period = ({ "24h": "24 heures", "7d": "7 jours", "14d": "14 jours", "30d": "30 jours", today: "Aujourd’hui" } as Record<string, string>)[report.period ?? ""] ?? report.period ?? "Rapport de données";
    wrap(period, 140, 8).forEach((line, i) => text(line, width - 180, height - 30 - i * 11, 8, false, rgb(0.75, 0.9, 0.94)));
  }
  furniture();
  function ensure(space: number) {
    if (y - space < 55) {
      page = pdf.addPage([width, height]); y = 730; furniture();
    }
  }
  function wrap(value: string, maxWidth: number, size = 10, strong = false) {
    const font = strong ? bold : regular;
    const result: string[] = [];
    let line = "";
    for (const word of clean(value).split(/\s+/)) {
      if (line && font.widthOfTextAtSize(line + word, size) > maxWidth) { result.push(line); line = ""; }
      for (const char of word + " ") {
        if (font.widthOfTextAtSize(line + char, size) > maxWidth) { result.push(line); line = ""; }
        line += char;
      }
    }
    if (line) result.push(line);
    return result;
  }
  function paragraph(value: string, size = 10, strong = false) {
    for (const line of wrap(value, content, size, strong)) {
      ensure(16); text(line, margin, y, size, strong); y -= 15;
    }
  }
  function heading(value: string, space = 50) {
    ensure(space); y -= 8;
    page.drawRectangle({ x: margin, y: y - 2, width: 3, height: 13, color: accent });
    text(value, margin + 11, y, 12, true); y -= 25;
  }
  function duration(value: number) {
    const m = Math.round(value);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
  }
  function chart(title: string, points: ChartPoint[], unit: string, isDuration = false, reference?: number, note?: string) {
    const valid = points.flatMap((p) => p.value == null ? [] : [p.value]);
    heading(title, valid.length ? 235 : 65);
    if (!valid.length) { paragraph("Aucune mesure disponible."); y -= 10; return; }
    const levels = [...valid, ...points.flatMap((p) => [p.lower, p.upper].filter((v): v is number => v != null)), ...(reference != null ? [reference] : [])];
    const min = Math.min(...levels), max = Math.max(...levels);
    const padding = Math.max((max - min) * 0.15, isDuration ? 15 : max < 10 ? 0.2 : 1);
    const lo = Math.max(0, min - padding), hi = max + padding;
    const x0 = margin + 60, x1 = width - margin - 5, plotHeight = 115, top = y - 12;
    const x = (i: number) => x0 + (i / Math.max(1, points.length - 1)) * (x1 - x0);
    const py = (v: number) => top - (1 - (v - lo) / (hi - lo)) * plotHeight;
    const fmt = (v: number) => isDuration ? duration(v) : `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${unit ? " " + unit : ""}`;
    text(`Min ${fmt(Math.min(...valid))}   ·   Moy. ${fmt(valid.reduce((a, b) => a + b, 0) / valid.length)}   ·   Max ${fmt(Math.max(...valid))}`, margin, y, 9, false, muted);
    for (const value of [lo, (lo + hi) / 2, hi]) {
      const pos = py(value);
      page.drawLine({ start: { x: x0, y: pos }, end: { x: x1, y: pos }, thickness: 0.5, color: grid });
      text(fmt(value), margin, pos - 3, 8, false, muted);
    }
    if (reference != null) page.drawLine({ start: { x: x0, y: py(reference) }, end: { x: x1, y: py(reference) }, thickness: 1, dashArray: [4, 3], color: muted });
    points.forEach((point, i) => {
      if (point.value == null) return;
      const previous = points[i - 1];
      if (previous?.value != null) page.drawLine({ start: { x: x(i - 1), y: py(previous.value) }, end: { x: x(i), y: py(point.value) }, thickness: 1.5, color: accent });
      if (point.lower != null && point.upper != null) page.drawLine({ start: { x: x(i), y: py(point.lower) }, end: { x: x(i), y: py(point.upper) }, thickness: 3, color: violet, opacity: 0.3 });
      if (points.length < 40) page.drawCircle({ x: x(i), y: py(point.value), size: 2.3, color: accent });
    });
    const count = Math.min(5, points.length);
    for (let i = 0; i < count; i++) {
      const index = Math.round(i * (points.length - 1) / Math.max(1, count - 1));
      const stamp = points[index].at;
      const sameDay = points.length > 1 && points[0].at.slice(0, 10) === points[points.length - 1].at.slice(0, 10);
      const label = sameDay && stamp.includes("T") ? stamp.slice(11, 16)
        : /^\d{4}-\d{2}-\d{2}/.test(stamp) ? stamp.slice(5, 10).split("-").reverse().join("/") : stamp;
      const labelWidth = regular.widthOfTextAtSize(clean(label), 8);
      text(label, Math.max(x0, Math.min(x1 - labelWidth, x(index) - labelWidth / 2)), top - plotHeight - 15, 8, false, muted);
    }
    y = top - plotHeight - 32;
    if (reference != null) { text(`- - Référence / objectif : ${fmt(reference)}`, margin, y, 8, false, muted); y -= 15; }
    if (note) paragraph(note, 8);
    y -= 10;
  }

  paragraph(`Export du ${generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`, 9);
  for (const line of report.introduction ?? ["Instantané au chargement de la page. Les sources simulées et prévisions restent distinctes des observations."]) paragraph(line, 9);
  y -= 10;
  for (const block of report.blocks) {
    if (block.kind === "chart") chart(block.title, block.points, block.unit, block.duration, block.reference, block.note);
    else if (block.kind === "text") { heading(block.title); paragraph(block.text); y -= 10; }
    else if (block.kind === "metrics") {
      heading(block.title, 110);
      const count = block.items.length, gap = 10, cardWidth = (content - gap * (count - 1)) / count;
      block.items.forEach((item, i) => {
        const x = margin + i * (cardWidth + gap);
        page.drawRectangle({ x, y: y - 60, width: cardWidth, height: 65, color: rgb(0.94, 0.97, 0.98) });
        for (const [j, line] of wrap(item.label, cardWidth - 20, 9).entries()) text(line, x + 10, y - 10 - j * 12, 9, false, muted);
        text(item.value, x + 10, y - 43, 15, true, accent);
      });
      y -= 80;
    } else {
      heading(block.title, 85);
      const columns = block.columns;
      const colWidth = content / columns.length;
      function tableHeader() {
        page.drawRectangle({ x: margin, y: y - 7, width: content, height: 23, color: rgb(0.94, 0.97, 0.98) });
        columns.forEach((col, i) => text(col, margin + i * colWidth + 5, y, 8, true));
        y -= 26;
      }
      tableHeader();
      if (!block.rows.length) paragraph("Aucune donnée disponible.");
      for (const row of block.rows) {
        const cells = row.map((cell) => wrap(cell, colWidth - 12, 8));
        const lines = Math.max(...cells.map((c) => c.length), 1);
        for (let line = 0; line < lines; line++) {
          if (y < 70) { ensure(70); tableHeader(); }
          cells.forEach((cell, i) => { if (cell[line]) text(cell[line], margin + i * colWidth + 5, y, 8); });
          y -= 12;
        }
        page.drawLine({ start: { x: margin, y: y + 3 }, end: { x: width - margin, y: y + 3 }, thickness: 0.4, color: grid });
        y -= 7;
      }
      y -= 14;
    }
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: margin, y: 40 }, end: { x: width - margin, y: 40 }, color: grid, thickness: 0.5 });
    p.drawText(clean(`OrVitals · ${report.title} · ${i + 1} / ${pages.length}`), { x: margin, y: 24, size: 8, font: regular, color: muted });
  });
  return pdf.save();
}
