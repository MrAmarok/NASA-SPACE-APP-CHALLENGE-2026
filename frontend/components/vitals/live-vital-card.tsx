"use client";

import { provenanceLine, shortSource } from "@/components/category/format";
import { MetricCard } from "@/components/category/metric-card";
import { relativeTime } from "@/lib/format";
import { useLiveLatest, useNow } from "@/lib/live-store";
import type { LatestValue, MetricKey } from "@/lib/types";
import { VITALS, cardStatus, vitalLabel, vitalValue } from "./vitals-meta";

/**
 * One vitals metric card, kept up to date by the live store: the server's latest value
 * until a newer measurement of that metric arrives (WebSocket or a local entry).
 * `serverNow` is the server's `clockNow()`, used for the relative freshness.
 */
export function LiveVitalCard({
  metric,
  initial,
  serverNow,
}: {
  metric: MetricKey;
  initial: LatestValue | undefined;
  serverNow: string;
}) {
  const v = useLiveLatest(metric, initial);
  const now = useNow(serverNow);
  const Icon = VITALS[metric]?.icon;

  if (!v) {
    return (
      <MetricCard
        icon={Icon && <Icon aria-hidden />}
        label={vitalLabel(metric)}
        value="—"
        status={{ tone: "missing", label: "Aucune valeur reçue" }}
        provenance="Aucune source n’a encore transmis cette mesure"
      />
    );
  }
  const value = vitalValue(v);
  return (
    <MetricCard
      icon={Icon && <Icon aria-hidden />}
      label={vitalLabel(v.metric)}
      value={value ?? "—"}
      unit={value ? v.unit : undefined}
      status={cardStatus(v)}
      provenance={provenanceLine(
        v.origin,
        v.source.kind !== "manual" && shortSource(v.source.label),
        relativeTime(v.measuredAt, now),
      )}
    />
  );
}
