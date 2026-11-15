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
    ? "Cabin air is normal"
    : `${missing.map((r) => r.label).join(", ")}: no recent reading`;
  const sensors =
    responding === modules.length
      ? "All air sensors are responding"
      : `${responding} of ${modules.length} air sensors responding`;

  return (
    <Card className="flex flex-wrap items-center gap-4">
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full", ok ? "bg-nominal" : "bg-caution")} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-h1 text-fg">{headline}</p>
        <p className="text-body text-fg-2">
          {sensors}
          {lastAt ? ` · last reading at ${formatTime(lastAt)} UTC` : " · no reading received"}
        </p>
      </div>
      {!thresholdsConfigured && (
        <p className="flex items-center gap-1.5 text-caption text-fg-3">
          <Info className="size-3.5 shrink-0" aria-hidden />
          Alert thresholds not configured — to be validated by the medical team
        </p>
      )}
    </Card>
  );
}
