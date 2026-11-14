import { Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { EnvironmentReading, ModuleStatus } from "@/lib/types";
import { latestOf } from "./format";

/**
 * Big friendly status of the cabin air. "Normal" only means every main reading
 * is present: no alert thresholds are configured yet, and the card says so.
 */
export function AirStatus({
  latest,
  modules,
  thresholdsConfigured,
}: {
  latest: EnvironmentReading[];
  modules: ModuleStatus[];
  thresholdsConfigured: boolean;
}) {
  const missing = latest.filter((r) => r.value == null || r.quality === "missing");
  const ok = missing.length === 0;
  const lastAt = latestOf(latest.map((r) => (r.value == null ? null : r.at)));
  const responding = modules.filter((m) => m.status === "nominal").length;

  const headline = ok
    ? "L’air de l’habitacle est normal"
    : `${missing.map((r) => r.label).join(", ")} : pas de relevé récent`;
  const sensors =
    responding === modules.length
      ? "Tous les capteurs d’air répondent"
      : `${responding} capteurs d’air sur ${modules.length} répondent`;

  return (
    <Card className="flex flex-wrap items-center gap-4">
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full", ok ? "bg-nominal" : "bg-caution")} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-h1 text-fg">{headline}</p>
        <p className="text-body text-fg-2">
          {sensors}
          {lastAt ? ` · dernier relevé à ${formatTime(lastAt)} UTC` : " · aucun relevé reçu"}
        </p>
      </div>
      {!thresholdsConfigured && (
        <p className="flex items-center gap-1.5 text-caption text-fg-3">
          <Info className="size-3.5 shrink-0" aria-hidden />
          Seuils d’alerte non configurés — à valider par l’équipe médicale
        </p>
      )}
    </Card>
  );
}
