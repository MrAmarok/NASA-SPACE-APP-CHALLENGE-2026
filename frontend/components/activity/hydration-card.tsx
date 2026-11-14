"use client";

import { GlassWater } from "lucide-react";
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

const QUICK_ADD_ML = [250, 500] as const;

/** A quick-add not yet reflected by the server total (optimistic). */
type LocalAdd = { clientId: string | null; volumeMl: number; at: string; acked: boolean };

/**
 * "Hydratation": declared total vs the personal goal, with big quick-add buttons.
 * Additions update the total locally right away and are sent as POST /me/hydration through
 * the offline outbox; once the server total (props, after router.refresh) includes them they
 * are dropped from the local list.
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

  async function add(volumeMl: number) {
    const at = new Date().toISOString();
    const local: LocalAdd = { clientId: null, volumeMl, at, acked: false };
    setAdds((list) => [...list, local]);
    const result = await queueWrite("hydration", { volumeMl, drink: "Eau", at, requestId });
    setLastWrite(result);
    setAdds((list) =>
      result.status === "rejected"
        ? list.filter((a) => a !== local)
        : list.map((a) => (a === local ? { ...a, clientId: result.clientId, acked: result.status === "sent" } : a)),
    );
  }

  return (
    <Card className={cn("flex flex-col gap-4", !reached && "border-caution/35")}>
      <MetricLabel icon={<GlassWater aria-hidden />}>Hydratation</MetricLabel>
      <div aria-live="polite" className="flex flex-col gap-4">
        <MetricValue
          value={formatLiters(totalMl)}
          unit={`sur ${formatLiters(goalMl)}`}
          className={reached ? undefined : "text-caution"}
        />
        <ProgressBar
          value={totalMl}
          max={goalMl}
          tone={reached ? "nominal" : "caution"}
          label="Hydratation du jour"
          className="h-2.5!"
        />
        <StatusLine
          tone={reached ? "nominal" : "caution"}
          label={reached ? "Objectif du jour atteint" : `Il vous manque ${formatLiters(missingMl)} aujourd’hui`}
        />
      </div>
      <div className="flex gap-2">
        {QUICK_ADD_ML.map((ml) => (
          <Button
            key={ml}
            variant="secondary"
            className="flex-1"
            onClick={() => void add(ml)}
            aria-label={`Ajouter ${ml} mL d’eau`}
          >
            +{ml} mL
          </Button>
        ))}
      </div>
      {lastWrite && lastWrite.status !== "sent" && (
        <p role="status" className={cn("text-caption", lastWrite.status === "rejected" ? "text-caution" : "text-fg-2")}>
          {lastWrite.status === "rejected" ? "Saisie refusée par le serveur de mission." : writeStatusMessage(lastWrite)}
        </p>
      )}
      <ProvenanceTag variant="text">
        {provenanceLine("manual", lastAt ? `dernière saisie ${formatTime(lastAt)}` : "aucune saisie aujourd’hui")}
      </ProvenanceTag>
    </Card>
  );
}
