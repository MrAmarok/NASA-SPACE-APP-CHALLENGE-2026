"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Info, Plus, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { SegmentScale } from "@/components/ui/progress";
import { cn } from "@/lib/cn";
import { useOutbox, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import type { QuestionnaireDefinition, WellbeingKey } from "@/lib/types";
import { saveQuestionnaire, skipRequest } from "./outbox";
import { ScaleOptions } from "./scale-options";

type Question = QuestionnaireDefinition["questions"][number];

/** Short names used in the eyebrow and the "Your answers" recap. */
const SHORT_LABEL: Record<WellbeingKey, string> = {
  fatigue: "Fatigue",
  mood: "Mood",
  stress: "Stress",
  sleep_quality: "Sleep quality",
};

const NOTE_MAX = 500;
/** Where the flow returns once sent, skipped or cancelled. */
const DONE_HREF = "/sleep";
const CONFIRMATION_MS = 1600;

type Status = "editing" | "sending" | "sent" | "skipping";

/**
 * V2 · 10 — daily fatigue & mood questionnaire, one question at a time.
 * Answers stay on the device until "Send" (offline-first outbox).
 */
export function QuestionnaireFlow({
  questions,
  request,
  online,
  breadcrumb,
  subtitle,
  why,
}: {
  questions: Question[];
  /** Linked data request (due time, skip). Null when the questionnaire is opened spontaneously. */
  request: { id: string; dueAt: string } | null;
  online: boolean;
  breadcrumb: ReactNode;
  subtitle: ReactNode;
  why: string | null;
}) {
  const router = useRouter();
  const uid = useId();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<Record<WellbeingKey, number>>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>("editing");
  const [write, setWrite] = useState<EnqueueResult | null>(null);
  const redirect = useRef<ReturnType<typeof setTimeout>>(undefined);
  const outbox = useOutbox();
  // Server view until the outbox is loaded, then the device's own connectivity.
  const isOnline = outbox.ready ? outbox.online && online !== false : online;

  useEffect(() => () => clearTimeout(redirect.current), []);

  const total = questions.length;
  const question = questions[step];
  const current = answers[question.key];
  const answeredCount = questions.filter((q) => answers[q.key] != null).length;
  const allAnswered = answeredCount === total;
  const busy = status !== "editing";

  const questionId = `${uid}-question`;
  const helpId = `${uid}-help`;
  const noteId = `${uid}-note`;
  const counterId = `${uid}-counter`;
  const sendHintId = `${uid}-send-hint`;

  const send = async () => {
    if (!allAnswered || busy) return;
    setStatus("sending");
    const saved = await saveQuestionnaire({
      requestId: request?.id ?? null,
      dueAt: request?.dueAt ?? new Date().toISOString(),
      answeredAt: new Date().toISOString(),
      answers,
      note: note.trim() || undefined,
    });
    setWrite(saved.write);
    setStatus("sent");
    redirect.current = setTimeout(() => router.push(DONE_HREF), CONFIRMATION_MS);
  };

  const skip = async () => {
    if (!request || busy) return;
    setStatus("skipping");
    await skipRequest(request.id);
    router.push(DONE_HREF);
  };

  return (
    <>
      <div className="flex flex-col gap-1.5">
        {breadcrumb}
        <PageHeader
          title="Today’s questionnaire"
          subtitle={subtitle}
          actions={
            <>
              <span className="text-body-sm text-fg-2">
                Question {step + 1} of {total}
              </span>
              <SegmentScale
                value={step + 1}
                max={total}
                label={`Question ${step + 1} of ${total}`}
                className="w-[140px]"
              />
            </>
          }
        />
      </div>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
        {why && (
          <p className="flex items-start gap-2 text-body-sm text-fg-2">
            <Info className="mt-px size-4 shrink-0 text-fg-3" aria-hidden />
            {why}
          </p>
        )}

        {/* Question card */}
        <section
          aria-labelledby={questionId}
          className="flex flex-col gap-6 rounded-lg border border-accent/35 bg-surface p-8"
        >
          <div aria-live="polite" className="flex flex-col gap-6">
            <p className="text-caption-strong text-accent">
              Question {step + 1} of {total} · {SHORT_LABEL[question.key]}
            </p>
            <div className="flex flex-col gap-2">
              <h2 id={questionId} className="text-h1 text-fg">
                {question.label}
              </h2>
              <p id={helpId} className="text-body text-fg-2">
                {question.help} There is no right or wrong answer.
              </p>
            </div>
          </div>

          <ScaleOptions
            key={question.key}
            scale={question.scale}
            value={current}
            onChange={(v) => setAnswers((prev) => ({ ...prev, [question.key]: v }))}
            labelledBy={questionId}
            describedBy={helpId}
          />

          <div className="flex items-center justify-between gap-4">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="inline-flex items-center gap-1.5 text-body-strong text-fg-2 transition-colors hover:text-fg"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Previous question
              </button>
            ) : (
              <span />
            )}
            {step < total - 1 && (
              <button
                type="button"
                disabled={current == null}
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex items-center gap-1.5 text-body-strong text-accent transition-colors hover:text-accent/80 disabled:cursor-not-allowed disabled:text-fg-3"
              >
                Next question
                <ArrowRight className="size-4" aria-hidden />
              </button>
            )}
          </div>
        </section>

        {/* Recap */}
        <section aria-labelledby={`${uid}-recap`} className="flex flex-col gap-1 rounded-lg border border-line-subtle bg-surface p-6">
          <h2 id={`${uid}-recap`} className="text-caption-strong text-fg-3">
            Your answers
          </h2>
          <ol className="flex flex-col">
            {questions.map((q, i) => {
              const value = answers[q.key];
              const state = i === step ? "current" : value != null ? "answered" : "upcoming";
              return (
                <li key={q.key} className="flex items-center gap-3 py-2.5">
                  <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
                    {state === "answered" ? (
                      <Check className="size-4 text-nominal" />
                    ) : state === "current" ? (
                      <span className="size-2.5 rounded-full bg-accent" />
                    ) : (
                      <span className="size-2.5 rounded-full border-[1.5px] border-line-strong" />
                    )}
                  </span>
                  <span className={cn("min-w-0 flex-1 text-body-strong", state === "upcoming" ? "text-fg-2" : "text-fg")}>
                    {SHORT_LABEL[q.key]}
                  </span>
                  {state === "answered" && value != null && (
                    <>
                      <span className="text-mono text-fg-2">
                        {value} of {q.scale.max}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(i)}
                        aria-label={`Edit: ${SHORT_LABEL[q.key]}`}
                        className="text-body-sm text-accent hover:underline"
                      >
                        Edit
                      </button>
                    </>
                  )}
                  {state === "current" && <span className="text-caption text-accent">current</span>}
                  {state === "upcoming" && <span className="text-caption text-fg-3">upcoming</span>}
                </li>
              );
            })}
          </ol>
        </section>

        {/* Optional remark */}
        {noteOpen ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={noteId} className="text-caption-strong text-fg-2">
                Note (optional)
              </label>
              <span id={counterId} className="text-mono-sm text-fg-3">
                {note.length} / {NOTE_MAX}
              </span>
            </div>
            <textarea
              id={noteId}
              autoFocus
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-describedby={counterId}
              placeholder="E.g. hard to wake up, busy day…"
              className="w-full resize-y rounded-md border border-line bg-surface-2 px-3 py-2.5 text-body text-fg placeholder:text-fg-3"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setNoteOpen(true)}
            className="inline-flex items-center gap-1.5 self-start text-body-strong text-accent hover:underline"
          >
            <Plus className="size-4" aria-hidden />
            Add a note (optional)
          </button>
        )}

        {!isOnline && status !== "sent" && (
          <p className="flex items-center gap-3 rounded-md bg-surface-2 p-4 text-body-sm text-fg-2">
            <WifiOff className="size-4 shrink-0 text-caution" aria-hidden />
            Offline: your answers are saved on this device and will be sent when you are back online.
          </p>
        )}

        {status === "sent" ? (
          <p
            role="status"
            className="flex items-center gap-3 rounded-md border border-nominal/30 bg-nominal/10 p-4 text-body-strong text-fg"
          >
            <CircleCheck className="size-[18px] shrink-0 text-nominal" aria-hidden />
            {write ? writeStatusMessage(write, "Answers sent. Thank you!") : "Answers sent. Thank you!"}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ButtonLink href={DONE_HREF} variant="ghost" aria-disabled={busy} className={cn(busy && "pointer-events-none opacity-50")}>
              Cancel
            </ButtonLink>
            <div className="flex flex-wrap items-center gap-3">
              {request && (
                <Button variant="secondary" disabled={busy} onClick={skip}>
                  Skip this request
                </Button>
              )}
              <Button
                disabled={!allAnswered || busy}
                onClick={send}
                aria-describedby={allAnswered ? undefined : sendHintId}
                trailingIcon={<ArrowRight aria-hidden />}
              >
                Send
              </Button>
              {!allAnswered && (
                <span id={sendHintId} className="sr-only">
                  Answer all {total} questions to send ({answeredCount} of {total}).
                </span>
              )}
            </div>
          </div>
        )}

        <p className="text-caption text-fg-3">Only you and the medical team can see your answers.</p>
      </div>
    </>
  );
}
