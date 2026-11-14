"use client";

import { ArrowRight, ChevronUp, FileText, Info, SquarePen } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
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

/** Detail panel of the selected exam. Results are shown as provided by the lab, without interpretation. */
export function RecordDetail({ id, record, online }: { id: string; record: MedicalRecord; online: boolean }) {
  const titleId = `${id}-title`;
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
          {/* TODO(api): POST /me/medical-records/:id/notes — open the note editor. */}
          <Button variant="secondary" size="sm" leadingIcon={<SquarePen aria-hidden />}>
            Ajouter une note
          </Button>
          {hasPdf(record) && (
            // TODO(api): GET /me/medical-records/:id/attachments/:attachmentId — open the PDF viewer.
            <Button size="sm" leadingIcon={<FileText aria-hidden />}>
              Ouvrir le PDF
            </Button>
          )}
        </div>
      </div>

      <StatusDot tone={record.syncStatus === "synced" ? "nominal" : "caution"} labelClassName="text-caption text-fg-2">
        {record.syncStatus === "synced"
          ? "Synchronisé avec le serveur de mission"
          : `Pas encore synchronisé avec le serveur de mission${online ? "" : " (hors ligne)"}`}
      </StatusDot>

      {record.results?.length ? <Results results={record.results} /> : <Metadata record={record} />}
    </Card>
  );
}

function subtitle(record: MedicalRecord): string {
  const when = `${record.type === "lab" ? "Prélevé le" : "Le"} ${formatExamDay(record.performedAt)} à ${formatTime(record.performedAt)}`;
  const how =
    record.source === "import"
      ? record.results?.length
        ? "résultats importés du rapport du laboratoire"
        : "document importé"
      : "saisi dans ASTRA";
  return [record.preflight ? "Avant le vol" : null, when, how].filter(Boolean).join(" · ");
}

function Results({ results }: { results: MedicalResult[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? results : keyResults(results, KEY_RESULTS);
  const hiddenCount = results.length - shown.length;

  return (
    <>
      <div className="flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-x-4 pb-2">
          <h3 className="text-body-strong text-fg">{showAll ? "Tous les résultats" : "Résultats principaux"}</h3>
          <p className="text-caption text-fg-3">Intervalle indiqué par le labo</p>
        </div>
        <ul>
          {shown.map((r) => (
            <ResultRow key={r.parameter} result={r} />
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <FictionNote>Résultats affichés tels que fournis par le laboratoire, sans interprétation. Valeurs fictives.</FictionNote>
        {hiddenCount > 0 ? (
          <Button variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />} onClick={() => setShowAll(true)}>
            Voir les {results.length} résultats
          </Button>
        ) : showAll ? (
          <Button variant="ghost" size="sm" trailingIcon={<ChevronUp aria-hidden />} onClick={() => setShowAll(false)}>
            Résultats principaux seulement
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
        <span className="text-mono-sm text-fg-3">Labo : {formatLabRange(r.labRange.text)}</span>
        {flagged && <span className="text-caption text-caution">{LAB_FLAG_LABEL[r.labFlag]}</span>}
      </span>
    </li>
  );
}

function Metadata({ record }: { record: MedicalRecord }) {
  const attachments = attachmentsLabel(record);
  const rows: [string, string][] = [
    ["Type", medicalTypeLabels[record.type]],
    ["Date", `${formatExamDay(record.performedAt)} ${new Date(record.performedAt).getUTCFullYear()} à ${formatTime(record.performedAt)} UTC`],
    ["Source", record.sourceLabel],
    [record.source === "import" ? "Importé par" : "Saisi par", record.author],
  ];
  if (attachments) rows.push(["Pièces jointes", attachments]);
  if (record.reference) rows.push(["Référence", record.reference]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-strong text-fg">Résumé</h3>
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

      {record.notes?.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-body-strong text-fg">Notes</h3>
          <ul className="flex flex-col gap-2">
            {record.notes.map((n) => (
              <li key={n.id} className="rounded-md bg-surface-2 p-3">
                <p className="text-body-sm text-fg">{n.text}</p>
                <p className="mt-1 text-caption text-fg-3">
                  {n.author} · {formatExamDay(n.at)} à {formatTime(n.at)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <FictionNote>Document affiché tel que fourni, sans interprétation. Données fictives.</FictionNote>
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
