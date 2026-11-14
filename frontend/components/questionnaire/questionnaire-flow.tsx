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

/** Short names used in the eyebrow and the "Vos réponses" recap. */
const SHORT_LABEL: Record<WellbeingKey, string> = {
  fatigue: "Fatigue",
  mood: "Humeur",
  stress: "Stress",
  sleep_quality: "Qualité du sommeil",
};

const NOTE_MAX = 500;
/** Where the flow returns once sent, skipped or cancelled. */
const DONE_HREF = "/sommeil";
const CONFIRMATION_MS = 1600;

type Status = "editing" | "sending" | "sent" | "skipping";

/**
 * V2 · 10 — daily fatigue & mood questionnaire, one question at a time.
 * Answers stay on the device until "Envoyer" (offline-first outbox).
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
          title="Questionnaire du jour"
          subtitle={subtitle}
          actions={
            <>
              <span className="text-body-sm text-fg-2">
                Question {step + 1} sur {total}
              </span>
              <SegmentScale
                value={step + 1}
                max={total}
                label={`Question ${step + 1} sur ${total}`}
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
              Question {step + 1} sur {total} · {SHORT_LABEL[question.key]}
            </p>
            <div className="flex flex-col gap-2">
              <h2 id={questionId} className="text-h1 text-fg">
                {question.label}
              </h2>
              <p id={helpId} className="text-body text-fg-2">
                {question.help} Il n’y a pas de bonne ou de mauvaise réponse.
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
                Question précédente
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
                Question suivante
                <ArrowRight className="size-4" aria-hidden />
              </button>
            )}
          </div>
        </section>

        {/* Recap */}
        <section aria-labelledby={`${uid}-recap`} className="flex flex-col gap-1 rounded-lg border border-line-subtle bg-surface p-6">
          <h2 id={`${uid}-recap`} className="text-caption-strong text-fg-3">
            Vos réponses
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
                        {value} sur {q.scale.max}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep(i)}
                        aria-label={`Modifier : ${SHORT_LABEL[q.key]}`}
                        className="text-body-sm text-accent hover:underline"
                      >
                        Modifier
                      </button>
                    </>
                  )}
                  {state === "current" && <span className="text-caption text-accent">en cours</span>}
                  {state === "upcoming" && <span className="text-caption text-fg-3">à venir</span>}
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
                Remarque (facultatif)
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
              placeholder="Ex. : réveil difficile, journée chargée…"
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
            Ajouter une remarque (facultatif)
          </button>
        )}

        {!isOnline && status !== "sent" && (
          <p className="flex items-center gap-3 rounded-md bg-surface-2 p-4 text-body-sm text-fg-2">
            <WifiOff className="size-4 shrink-0 text-caution" aria-hidden />
            Hors ligne : vos réponses sont enregistrées sur l’appareil et seront envoyées à la reconnexion.
          </p>
        )}

        {status === "sent" ? (
          <p
            role="status"
            className="flex items-center gap-3 rounded-md border border-nominal/30 bg-nominal/10 p-4 text-body-strong text-fg"
          >
            <CircleCheck className="size-[18px] shrink-0 text-nominal" aria-hidden />
            {write ? writeStatusMessage(write, "Réponses envoyées. Merci !") : "Réponses envoyées. Merci !"}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ButtonLink href={DONE_HREF} variant="ghost" aria-disabled={busy} className={cn(busy && "pointer-events-none opacity-50")}>
              Annuler
            </ButtonLink>
            <div className="flex flex-wrap items-center gap-3">
              {request && (
                <Button variant="secondary" disabled={busy} onClick={skip}>
                  Passer cette demande
                </Button>
              )}
              <Button
                disabled={!allAnswered || busy}
                onClick={send}
                aria-describedby={allAnswered ? undefined : sendHintId}
                trailingIcon={<ArrowRight aria-hidden />}
              >
                Envoyer
              </Button>
              {!allAnswered && (
                <span id={sendHintId} className="sr-only">
                  Répondez aux {total} questions pour envoyer ({answeredCount} sur {total}).
                </span>
              )}
            </div>
          </div>
        )}

        <p className="text-caption text-fg-3">Vos réponses sont visibles uniquement par vous et l’équipe médicale.</p>
      </div>
    </>
  );
}
