"use client";

import { ArrowRight, ChevronUp, FileText, Info, SquarePen } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status";
import { ApiError, getMedicalDocumentUrl } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { queueWrite, useOutboxSynced, writeStatusMessage } from "@/lib/outbox";
import { medicalTypeLabels } from "@/lib/mock/medical";
import type { MedicalRecord, MedicalResult } from "@/lib/types";
import {
  LAB_FLAG_LABEL,
  attachmentsLabel,
  formatExamDay,
  formatLabRange,
  formatLabValue,
  hasPdf,
  isFlagged,
  keyResults,
} from "./format";

const KEY_RESULTS = 5;
const NOTE_MAX = 2000;

type Note = NonNullable<MedicalRecord["notes"]>[number];
/** A note written here, shown until the server copy (same id = clientId) arrives. */
type LocalNote = Note & { state: "sent" | "queued" };

/**
 * Detail panel of the selected exam. Results are shown as provided by the lab, without interpretation.
 * Viewing a "New" record marks it read (POST …/read); notes go through the offline outbox
 * (POST …/notes); "Open PDF" opens the pre-signed document URL (GET …/document).
 */
export function RecordDetail({ id, record, online }: { id: string; record: MedicalRecord; online: boolean }) {
  const titleId = `${id}-title`;
  const noteFieldId = useId();
  const [localNotes, setLocalNotes] = useState<LocalNote[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteMessage, setNoteMessage] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);
  const [openingPdf, setOpeningPdf] = useState(false);

  // Shown in the detail panel = consulted ("New" → read), once per record.
  useEffect(() => {
    if (record.status !== "new") return;
    void queueWrite("medical.read", { recordId: record.id }, { coalesceKey: `medical.read:${record.id}` });
  }, [record.id, record.status]);

  useOutboxSynced((acked) => {
    const ids = new Set(acked.map((e) => e.clientId));
    setLocalNotes((list) =>
      list.some((n) => ids.has(n.id)) ? list.map((n) => (ids.has(n.id) ? { ...n, state: "sent" } : n)) : list,
    );
  });

  const serverIds = new Set((record.notes ?? []).map((n) => n.id));
  const notes: (Note & { state?: LocalNote["state"] })[] = [
    ...(record.notes ?? []),
    ...localNotes.filter((n) => !serverIds.has(n.id)),
  ];

  async function addNote() {
    const text = noteText.trim();
    if (!text || savingNote) return;
    setSavingNote(true);
    const at = new Date().toISOString();
    const result = await queueWrite("medical.note", { recordId: record.id, text, at });
    setSavingNote(false);
    if (result.status === "rejected") {
      setNoteMessage(writeStatusMessage(result));
      return;
    }
    setLocalNotes((list) => [
      ...list,
      { id: result.clientId, author: "You", at, text, state: result.status === "sent" ? "sent" : "queued" },
    ]);
    setNoteText("");
    setNoteOpen(false);
    setNoteMessage(result.status === "sent" ? null : writeStatusMessage(result));
  }

  async function openPdf() {
    if (openingPdf) return;
    // Opened synchronously (popup blockers), pointed at the document once its URL is known.
    const win = window.open("", "_blank");
    setPdfMessage(null);
    setOpeningPdf(true);
    try {
      const url = await getMedicalDocumentUrl(record.id);
      if (win) {
        win.opener = null;
        win.location.href = url;
      } else {
        window.location.assign(url);
      }
    } catch (error) {
      win?.close();
      setPdfMessage(
        error instanceof ApiError && error.kind === "offline"
          ? "Document unavailable offline: the mission server is not responding."
          : error instanceof ApiError && error.kind === "unauthorized"
            ? "Session expired: sign in again to open the document."
            : "The document is not available on the mission server.",
      );
    } finally {
      setOpeningPdf(false);
    }
  }

  return (
    <Card id={id} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <h2 id={titleId} className="text-h1 text-fg">
            {record.title}
          </h2>
          <p className="text-body-sm text-fg-2">{subtitle(record)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<SquarePen aria-hidden />}
            aria-expanded={noteOpen}
            aria-controls={noteFieldId}
            onClick={() => setNoteOpen((v) => !v)}
          >
            Add a note
          </Button>
          {hasPdf(record) && (
            <Button size="sm" leadingIcon={<FileText aria-hidden />} onClick={() => void openPdf()} disabled={openingPdf}>
              {openingPdf ? "Opening…" : "Open PDF"}
            </Button>
          )}
        </div>
      </div>

      {pdfMessage && (
        <p role="alert" className="text-caption text-caution">
          {pdfMessage}
        </p>
      )}

      {noteOpen && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void addNote();
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={noteFieldId} className="text-caption-strong text-fg-2">
              New note
            </label>
            <span className="text-mono-sm text-fg-3">
              {noteText.length} / {NOTE_MAX}
            </span>
          </div>
          <textarea
            id={noteFieldId}
            autoFocus
            rows={3}
            maxLength={NOTE_MAX}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="E.g. review with the medical team at the next contact."
            className="w-full resize-y rounded-md border border-line bg-surface-2 px-3 py-2.5 text-body text-fg placeholder:text-fg-3"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setNoteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!noteText.trim() || savingNote}>
              {savingNote ? "Saving…" : "Save note"}
            </Button>
          </div>
        </form>
      )}
      {noteMessage && (
        <p role="status" className="text-caption text-fg-2">
          {noteMessage}
        </p>
      )}

      <StatusDot tone={record.syncStatus === "synced" ? "nominal" : "caution"} labelClassName="text-caption text-fg-2">
        {record.syncStatus === "synced"
          ? "Synced with the mission server"
          : `Not yet synced with the mission server${online ? "" : " (offline)"}`}
      </StatusDot>

      {record.results?.length ? <Results results={record.results} /> : <Metadata record={record} />}
      {notes.length > 0 && <Notes notes={notes} />}
    </Card>
  );
}

function Notes({ notes }: { notes: (Note & { state?: LocalNote["state"] })[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-body-strong text-fg">Notes</h3>
      <ul className="flex flex-col gap-2">
        {notes.map((n) => (
          <li key={n.id} className="rounded-md bg-surface-2 p-3">
            <p className="text-body-sm text-fg">{n.text}</p>
            <p className="mt-1 text-caption text-fg-3">
              {n.author} · {formatExamDay(n.at)} at {formatTime(n.at)}
              {n.state === "queued" && " · waiting to sync"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function subtitle(record: MedicalRecord): string {
  const when = `${record.type === "lab" ? "Collected " : ""}${formatExamDay(record.performedAt)} at ${formatTime(record.performedAt)}`;
  const how =
    record.source === "import"
      ? record.results?.length
        ? "results imported from the lab report"
        : "imported document"
      : "entered in OrVitals";
  return [record.preflight ? "Pre-flight" : null, when, how].filter(Boolean).join(" · ");
}

function Results({ results }: { results: MedicalResult[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? results : keyResults(results, KEY_RESULTS);
  const hiddenCount = results.length - shown.length;

  return (
    <>
      <div className="flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-x-4 pb-2">
          <h3 className="text-body-strong text-fg">{showAll ? "All results" : "Key results"}</h3>
          <p className="text-caption text-fg-3">Range given by the lab</p>
        </div>
        <ul>
          {shown.map((r) => (
            <ResultRow key={r.parameter} result={r} />
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <FictionNote>Results shown as provided by the lab, without interpretation. Fictional values.</FictionNote>
        {hiddenCount > 0 ? (
          <Button variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />} onClick={() => setShowAll(true)}>
            View all {results.length} results
          </Button>
        ) : showAll ? (
          <Button variant="ghost" size="sm" trailingIcon={<ChevronUp aria-hidden />} onClick={() => setShowAll(false)}>
            Key results only
          </Button>
        ) : null}
      </div>
    </>
  );
}

function ResultRow({ result: r }: { result: MedicalResult }) {
  const flagged = isFlagged(r);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-subtle py-3">
      <span className="min-w-0 flex-1 basis-40 text-body text-fg">{r.parameter}</span>
      <span className="flex w-[120px] shrink-0 items-baseline gap-1 whitespace-nowrap">
        <span className={cn("text-value", flagged ? "text-caution" : "text-fg")}>{formatLabValue(r.value)}</span>
        <span className="text-caption text-fg-3">{r.unit}</span>
      </span>
      <span className="flex w-[170px] shrink-0 flex-col items-end gap-0.5 whitespace-nowrap">
        <span className="text-mono-sm text-fg-3">Lab: {formatLabRange(r.labRange.text)}</span>
        {flagged && <span className="text-caption text-caution">{LAB_FLAG_LABEL[r.labFlag]}</span>}
      </span>
    </li>
  );
}

function Metadata({ record }: { record: MedicalRecord }) {
  const attachments = attachmentsLabel(record);
  const rows: [string, string][] = [
    ["Type", medicalTypeLabels[record.type]],
    ["Date", `${formatExamDay(record.performedAt)}, ${new Date(record.performedAt).getUTCFullYear()} at ${formatTime(record.performedAt)} UTC`],
    ["Source", record.sourceLabel],
    [record.source === "import" ? "Imported by" : "Entered by", record.author],
  ];
  if (attachments) rows.push(["Attachments", attachments]);
  if (record.reference) rows.push(["Reference", record.reference]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-strong text-fg">Summary</h3>
        <p className="text-body text-fg-2">{record.summary}</p>
      </div>

      <dl className="flex flex-col">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line-subtle py-3">
            <dt className="w-40 shrink-0 text-body-sm text-fg-3">{label}</dt>
            <dd className="min-w-0 flex-1 text-body-sm text-fg">{value}</dd>
          </div>
        ))}
      </dl>

      <FictionNote>Document shown as provided, without interpretation. Fictional data.</FictionNote>
    </>
  );
}

function FictionNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex min-w-0 flex-1 basis-64 items-center gap-1.5 text-caption text-fg-3">
      <Info className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
