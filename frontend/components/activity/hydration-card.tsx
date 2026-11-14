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
import { NOW, formatTime } from "@/lib/format";

const QUICK_ADD_ML = [250, 500] as const;

/**
 * "Hydratation": declared total vs the personal goal, with big quick-add buttons.
 * Additions update the total locally right away (offline-first).
 */
export function HydrationCard({
  initialTotalMl,
  goalMl,
  lastEntryAt,
}: {
  initialTotalMl: number;
  goalMl: number;
  lastEntryAt: string | null;
}) {
  const [totalMl, setTotalMl] = useState(initialTotalMl);
  const [lastAt, setLastAt] = useState(lastEntryAt);

  const missingMl = Math.max(0, goalMl - totalMl);
  const reached = missingMl === 0;

  function add(volumeMl: number) {
    setTotalMl((t) => t + volumeMl);
    // The demo runs at a fixed instant (NOW); use the real clock once the app is live.
    setLastAt(NOW);
    // TODO(backend): queue POST /me/hydration { volumeMl, at, drink: "Eau" } in the offline outbox (Dexie)
    // and let the sync worker send it when the mission server is reachable.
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
            onClick={() => add(ml)}
            aria-label={`Ajouter ${ml} mL d’eau`}
          >
            +{ml} mL
          </Button>
        ))}
      </div>
      <ProvenanceTag variant="text">
        {provenanceLine("manual", lastAt ? `dernière saisie ${formatTime(lastAt)}` : "aucune saisie aujourd’hui")}
      </ProvenanceTag>
    </Card>
  );
}
