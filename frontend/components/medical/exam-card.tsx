import { Paperclip } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MedicalRecord } from "@/lib/types";
import { TYPE_SINGULAR, attachmentsLabel, formatExamDay, lowerFirst } from "./format";

/** Selectable exam card of the history list. */
export function ExamCard({
  record,
  selected,
  onSelect,
  controls,
}: {
  record: MedicalRecord;
  selected: boolean;
  onSelect: () => void;
  controls: string;
}) {
  const attachments = attachmentsLabel(record);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-controls={controls}
      className={cn(
        "flex w-full flex-col items-start gap-1.5 rounded-lg bg-surface p-5 text-left transition-colors",
        selected ? "border-[1.5px] border-accent p-[19.5px]" : "border border-line-subtle hover:border-line hover:bg-surface-2",
      )}
    >
      <span className="flex w-full items-center justify-between gap-3">
        <span className="text-mono-sm text-fg-3">
          {record.preflight ? "Avant le vol" : <time dateTime={record.performedAt}>{formatExamDay(record.performedAt)}</time>}
        </span>
        {record.status === "new" && (
          <span className="flex items-center gap-1.5 text-caption-strong text-accent">
            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
            Nouveau
          </span>
        )}
      </span>
      <span className="text-body-strong text-fg">{record.title}</span>
      <span className="text-caption text-fg-2">
        {TYPE_SINGULAR[record.type]} · {lowerFirst(record.summary)}
      </span>
      {attachments && (
        <span className="flex items-center gap-1.5 pt-1 text-caption text-fg-3">
          <Paperclip className="size-3.5 shrink-0" aria-hidden />
          {attachments}
        </span>
      )}
    </button>
  );
}
