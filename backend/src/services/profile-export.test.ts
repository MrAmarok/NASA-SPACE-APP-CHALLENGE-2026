import { expect, test } from "bun:test";
import {
  csvCell,
  csvHeader,
  csvRecord,
  EXPORT_COLUMNS,
  exportFilename,
  medicalRecordRecord,
  scrubSecrets,
  telemetryRecord,
  UTF8_BOM,
} from "./profile-export";

/** Minimal RFC 4180 parser for the assertions (quoted cells, doubled quotes, CRLF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  return rows;
}

test("BOM, then the fixed header row", () => {
  const header = csvHeader();
  expect(header.startsWith(UTF8_BOM)).toBe(true);
  expect(header).toBe(`${UTF8_BOM}category,id,occurred_at,ended_at,metric,value,unit,source,origin,quality,details\r\n`);
  expect(EXPORT_COLUMNS.length).toBe(11);
});

test("RFC 4180 cells: commas, quotes and line breaks are quoted, quotes doubled", () => {
  expect(csvCell("plain")).toBe("plain");
  expect(csvCell("a,b")).toBe('"a,b"');
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell("two\nlines")).toBe('"two\nlines"');
  expect(csvCell(null)).toBe("");
  expect(csvCell(72.5)).toBe("72.5");
  expect(csvCell(Number.NaN)).toBe("");
});

test("a telemetry row: event name as category, origin / quality lifted, the rest as JSON details", () => {
  const line = csvRecord(
    telemetryRecord({
      id: "evt-1",
      name: "measurement",
      missionId: "artemis-5",
      source: "Manual entry",
      metric: "sleep_duration",
      value: 540,
      unit: "min",
      sequence: null,
      occurredAt: new Date("2026-11-15T07:00:00Z"),
      createdAt: new Date("2026-11-15T07:01:00Z"),
      properties: {
        origin: "manual",
        quality: "valid",
        clientId: "c-1",
        bedAt: "2026-11-14T22:00:00Z",
        wakeAt: "2026-11-15T07:00:00Z",
        note: 'felt "rested", woke once',
      },
    }),
  );
  const [cells] = parseCsv(line);
  expect(cells.slice(0, 10)).toEqual([
    "measurement",
    "evt-1",
    "2026-11-15T07:00:00.000Z",
    "",
    "sleep_duration",
    "540",
    "min",
    "Manual entry",
    "manual",
    "valid",
  ]);
  const details = JSON.parse(cells[10]);
  expect(details.bedAt).toBe("2026-11-14T22:00:00Z");
  expect(details.note).toBe('felt "rested", woke once');
  expect(details.missionId).toBe("artemis-5");
  expect(details.origin).toBeUndefined();
});

test("secrets never leave, at any depth; harmless look-alikes stay", () => {
  const scrubbed = scrubSecrets({
    pinHash: "x",
    passwordHash: "x",
    tokenHash: "x",
    sessionToken: "x",
    apiKeyId: "x",
    badgeUid: "x",
    nested: { keyHash: "x", authorization: "Bearer x", ok: 1 },
    sleeping: true,
    key: "medical/records/a.pdf",
    when: new Date("2026-11-15T00:00:00Z"),
  });
  expect(scrubbed).toEqual({
    nested: { ok: 1 },
    sleeping: true,
    key: "medical/records/a.pdf",
    when: "2026-11-15T00:00:00.000Z",
  });
});

test("medical documents are listed, never their content or a signed URL", () => {
  const row = medicalRecordRecord({
    id: "mr-1",
    userId: "u-1",
    performedAt: new Date("2026-11-01T09:00:00Z"),
    source: "manual",
    sourceLabel: "Lab import",
    title: "Blood panel",
    documents: [
      { key: "records/mr-1/panel.pdf", filename: "panel.pdf", kind: "pdf", contentType: "application/pdf", sizeBytes: 1200, url: "https://s3/presigned?sig=x", bytes: "JVBERi0..." },
    ],
  });
  const details = row.details as { documents: Record<string, unknown>[]; userId?: string };
  expect(details.documents).toEqual([
    { key: "records/mr-1/panel.pdf", filename: "panel.pdf", kind: "pdf", contentType: "application/pdf", sizeBytes: 1200 },
  ]);
  expect(details.userId).toBeUndefined();
  expect(row.source).toBe("Lab import");
});

test("file name: astronaut code and day", () => {
  expect(exportFilename("AX-01", new Date("2026-11-15T12:00:00Z"))).toBe("orvitals-AX-01-2026-11-15.csv");
  expect(exportFilename(null, new Date("2026-11-15T12:00:00Z"))).toBe("orvitals-profile-2026-11-15.csv");
});
