"use client";

import { useId, useState } from "react";
import { StatusLine } from "@/components/category/metric-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { queueWrite, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";

const SCALE = Array.from({ length: 10 }, (_, i) => i + 1);

/**
 * "Rate" the perceived exertion (1–10) of a finished session:
 * POST /me/exercise/sessions/:sessionId/exertion through the offline outbox.
 * Once declared, the row shows the value locally until the server data is refreshed.
 */
export function ExertionEntry({ sessionId, sessionLabel }: { sessionId: string; sessionLabel: string }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<number | null>(null);
  const [declared, setDeclared] = useState<{ value: number; result: EnqueueResult } | null>(null);
  const [sending, setSending] = useState(false);

  async function submit() {
    if (value == null || sending) return;
    setSending(true);
    const result = await queueWrite(
      "exercise.exertion",
      { sessionId, perceivedExertion: value, at: new Date().toISOString() },
      { coalesceKey: `exertion:${sessionId}` },
    );
    setSending(false);
    setDeclared({ value, result });
    if (result.status !== "rejected") setOpen(false);
  }

  if (declared && declared.result.status !== "rejected") {
    return (
      <StatusLine
        tone={declared.result.status === "sent" ? "nominal" : "neutral"}
        label={declared.result.status === "sent" ? `Exertion ${declared.value}/10 saved` : `Exertion ${declared.value}/10 · waiting to sync`}
      />
    );
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={`Rate perceived exertion: ${sessionLabel}`}>
        Rate
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Perceived exertion"
        description={`${sessionLabel} · from 1 (very easy) to 10 (maximum effort).`}
      >
        <div role="radiogroup" aria-labelledby={`${uid}-scale`} className="flex flex-col gap-2">
          <span id={`${uid}-scale`} className="sr-only">
            Perceived exertion from 1 to 10
          </span>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {SCALE.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={value === n}
                onClick={() => setValue(n)}
                className={cn(
                  "h-10 rounded-md border text-body-strong transition-colors",
                  value === n ? "border-accent bg-accent/15 text-fg" : "border-line bg-surface-2 text-fg-2 hover:bg-surface-3",
                )}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="flex justify-between text-caption text-fg-3">
            <span>Very easy</span>
            <span>Maximum</span>
          </div>
        </div>
        {declared?.result.status === "rejected" && (
          <p role="alert" className="text-caption text-caution">
            {writeStatusMessage(declared.result)}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={value == null || sending}>
            {sending ? "Saving…" : "Save"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
