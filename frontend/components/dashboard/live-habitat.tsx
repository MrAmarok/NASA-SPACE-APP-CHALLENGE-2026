"use client";

import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";
import { useLiveEnvironment } from "@/lib/live-store";
import type { EnvironmentReading, MetricKey, RadiationStatus } from "@/lib/types";
import { provenance } from "./format";
import { WidgetCard, WidgetContext } from "./widget-card";
import { WIDGET_META } from "./widget-meta";

/** "Habitacle" widget: request-time readings, replaced by newer ones from the live store. */
export function LiveHabitatWidget({
  readings: initial,
  dosimeter,
}: {
  readings: EnvironmentReading[];
  /** Personal dosimeter state (server value, not part of the live events). */
  dosimeter: RadiationStatus["dosimeter"]["status"];
}) {
  const readings = useLiveEnvironment(initial);
  const reading = (m: MetricKey) => readings.find((r) => r.metric === m);
  const co2 = reading("co2");
  const temp = reading("cabin_temperature");
  const hum = reading("humidity");
  const ok = readings.length > 0 && readings.every((r) => r.quality === "valid");
  const fmt = (v: number | null | undefined, digits = 1) => (v == null ? "—" : formatNumber(v, digits));
  const weak = dosimeter !== "ok";
  return (
    <WidgetCard icon={WIDGET_META.habitat.icon} title="Habitacle" tag={co2 ? provenance(co2.origin) : "aucune source"}>
      <div className="flex items-center gap-2">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", ok ? "bg-nominal" : "bg-caution")} />
        <span className="truncate text-h1 text-fg">{ok ? "Tout va bien" : "Données incomplètes"}</span>
      </div>
      <WidgetContext muted>
        CO₂ {fmt(co2?.value)} mmHg · {fmt(temp?.value)} °C · {fmt(hum?.value, 0)} %
      </WidgetContext>
      {weak && (
        <WidgetContext dot="caution" tone="caution">
          Dosimètre personnel : {dosimeter === "offline" ? "hors ligne" : "signal faible"}
        </WidgetContext>
      )}
    </WidgetCard>
  );
}
