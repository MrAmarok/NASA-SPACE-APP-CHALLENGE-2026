"use client";

import { useState } from "react";
import { Info, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { EnvironmentReading, EnvironmentThreshold, ModuleStatus } from "@/lib/types";
import { latestOf } from "./format";
import { ThresholdEditor } from "./threshold-editor";
import { THRESHOLD_LABELS, THRESHOLD_UNITS } from "./thresholds-meta";

/**
 * Big friendly status of the cabin air. "Normal" only means every main reading is present;
 * when a threshold has been validated by the onboard doctor, readings outside the safe
 * range are flagged. Without thresholds, the card says they are to be validated.
 */
export function AirStatus({
  latest,
  modules,
  thresholds,
  isDoctor,
  missionId,
}: {
  latest: EnvironmentReading[];
  modules: ModuleStatus[];
  thresholds: EnvironmentThreshold[];
  isDoctor: boolean;
  missionId: string;
}) {
  const [validated, setValidated] = useState(thresholds);
  const missing = latest.filter((r) => r.value == null || r.quality === "missing");
  const outOfRange = latest.filter((r) => {
    const threshold = validated.find((t) => t.metric === r.metric);
    return r.value != null && threshold && (r.value < threshold.low || r.value > threshold.high);
  });
  const ok = missing.length === 0 && outOfRange.length === 0;
  const lastAt = latestOf(latest.map((r) => (r.value == null ? null : r.at)));
  const responding = modules.filter((m) => m.status === "nominal").length;

  const headline = missing.length
    ? `${missing.map((r) => r.label).join(", ")}: no recent reading`
    : outOfRange.length
      ? `${outOfRange.map((r) => r.label).join(", ")} outside the safe range`
      : "Cabin air is normal";
  const sensors =
    responding === modules.length
      ? "All air sensors are responding"
      : `${responding} of ${modules.length} air sensors responding`;

  return (
    <Card className="flex flex-wrap items-center gap-4">
      <span
        aria-hidden
        className={cn("size-3 shrink-0 rounded-full", ok ? "bg-nominal" : outOfRange.length ? "bg-critical" : "bg-caution")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-h1 text-fg">{headline}</p>
        <p className="text-body text-fg-2">
          {sensors}
          {lastAt ? ` · last reading at ${formatTime(lastAt)} UTC` : " · no reading received"}
        </p>
      </div>
      {validated.length > 0 && (
        <p className="flex items-center gap-1.5 text-caption text-fg-3">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
          Safe range
          {validated.map((t) =>
            ` · ${THRESHOLD_LABELS[t.metric] ?? t.metric} ${t.low}–${t.high} ${THRESHOLD_UNITS[t.metric] ?? ""}`,
          )}
        </p>
      )}
      {isDoctor ? (
        <ThresholdEditor missionId={missionId} thresholds={validated} onChange={setValidated} />
      ) : (
        validated.length === 0 && (
          <p className="flex items-center gap-1.5 text-caption text-fg-3">
            <Info className="size-3.5 shrink-0" aria-hidden />
            Alert thresholds not configured — to be validated by the medical team
          </p>
        )
      )}
    </Card>
  );
}
