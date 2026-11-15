"use client";

import { ChevronDown, GlassWater, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { formatLiters, provenanceLine } from "@/components/category/format";
import { MetricLabel, MetricValue, StatusLine } from "@/components/category/metric-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { ProvenanceTag } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { queueWrite, useOutboxSynced, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";

/** Amounts of the stepper, in mL. */
const STEP_ML = [100, 200, 250, 300, 500, 750] as const;
const DEFAULT_STEP_ML = 250;

/** An add or a correction (negative) not yet reflected by the server total (optimistic). */
type LocalAdd = { clientId: string | null; volumeMl: number; at: string; acked: boolean };

/**
 * "Hydration": self-reported total vs the personal goal, with a "− amount +" stepper: + logs
 * the amount, − takes it back when too much was logged (a correction entry of −amount, never
 * below 0 L for the day). Both update the total locally right away and are sent as
 * POST /me/hydration through the offline outbox; once the server total (props, after
 * router.refresh) includes them they are dropped from the local list.
 */
export function HydrationCard({
  initialTotalMl,
  goalMl,
  lastEntryAt,
  requestId,
}: {
  initialTotalMl: number;
  goalMl: number;
  lastEntryAt: string | null;
  /** Open hydration request completed by these entries, if any. */
  requestId?: string;
}) {
  const [adds, setAdds] = useState<LocalAdd[]>([]);
  const [lastWrite, setLastWrite] = useState<EnqueueResult | null>(null);
  const [stepMl, setStepMl] = useState<number>(DEFAULT_STEP_ML);
  // When the server total changes (refresh after a sync), acknowledged adds are part of it.
  const [seenTotal, setSeenTotal] = useState(initialTotalMl);
  if (seenTotal !== initialTotalMl) {
    setSeenTotal(initialTotalMl);
    setAdds((list) => list.filter((a) => !a.acked));
  }

  // Adds queued offline and sent later by a background flush.
  useOutboxSynced((acked) => {
    const ids = new Set(acked.map((e) => e.clientId));
    const synced = (a: LocalAdd) => a.clientId !== null && ids.has(a.clientId);
    setAdds((list) => (list.some(synced) ? list.map((a) => (synced(a) ? { ...a, acked: true } : a)) : list));
    setLastWrite((w) => (w && ids.has(w.clientId) ? { ...w, status: "sent" } : w));
  });

  const totalMl = initialTotalMl + adds.reduce((sum, a) => sum + a.volumeMl, 0);
  const lastAt = adds.length ? adds[adds.length - 1].at : lastEntryAt;
  const missingMl = Math.max(0, goalMl - totalMl);
  const reached = missingMl === 0;

  // A correction never takes the day under 0 L: at most what is logged today.
  const removableMl = Math.min(stepMl, Math.max(0, totalMl));

  async function log(volumeMl: number) {
    const at = new Date().toISOString();
    const local: LocalAdd = { clientId: null, volumeMl, at, acked: false };
    setAdds((list) => [...list, local]);
    const correction = volumeMl < 0;
    // A correction does not answer a hydration request.
    const result = await queueWrite("hydration", {
      volumeMl,
      drink: correction ? "Correction" : "Water",
      at,
      requestId: correction ? undefined : requestId,
    });
    setLastWrite(result);
    setAdds((list) =>
      result.status === "rejected"
        ? list.filter((a) => a !== local)
        : list.map((a) => (a === local ? { ...a, clientId: result.clientId, acked: result.status === "sent" } : a)),
    );
  }

  return (
    <Card className={cn("flex flex-col gap-4", !reached && "border-caution/35")}>
      <MetricLabel icon={<GlassWater aria-hidden />}>Hydration</MetricLabel>
      <div aria-live="polite" className="flex flex-col gap-4">
        <MetricValue
          value={formatLiters(totalMl)}
          unit={`of ${formatLiters(goalMl)}`}
          className={reached ? undefined : "text-caution"}
        />
        <ProgressBar
          value={totalMl}
          max={goalMl}
          tone={reached ? "nominal" : "caution"}
          label="Today’s hydration"
          className="h-2.5!"
        />
        <StatusLine
          tone={reached ? "nominal" : "caution"}
          label={reached ? "Today’s goal reached" : `${formatLiters(missingMl)} to go today`}
        />
      </div>
      <div role="group" aria-label="Log water" className="flex gap-2">
        <Button
          variant="secondary"
          className="w-12 px-0"
          disabled={removableMl <= 0}
          onClick={() => void log(-removableMl)}
          aria-label={`Remove ${removableMl || stepMl} mL logged by mistake`}
          title="Remove water logged by mistake"
        >
          <Minus aria-hidden />
        </Button>
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Amount</span>
          <select
            value={stepMl}
            onChange={(e) => setStepMl(Number(e.target.value))}
            className="h-10 w-full cursor-pointer appearance-none rounded-md border border-line bg-surface-2 pr-8 pl-3 text-center text-body-strong text-fg transition-colors hover:bg-surface-3"
          >
            {STEP_ML.map((ml) => (
              <option key={ml} value={ml}>
                {ml} mL
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-fg-3" />
        </label>
        <Button
          variant="secondary"
          className="w-12 px-0"
          onClick={() => void log(stepMl)}
          aria-label={`Add ${stepMl} mL of water`}
          title="Add water"
        >
          <Plus aria-hidden />
        </Button>
      </div>
      {lastWrite && lastWrite.status !== "sent" && (
        <p role="status" className={cn("text-caption", lastWrite.status === "rejected" ? "text-caution" : "text-fg-2")}>
          {lastWrite.status === "rejected" ? "Entry refused by the mission server." : writeStatusMessage(lastWrite)}
        </p>
      )}
      <ProvenanceTag variant="text">
        {provenanceLine("manual", lastAt ? `last entry ${formatTime(lastAt)}` : "no entry today")}
      </ProvenanceTag>
    </Card>
  );
}
