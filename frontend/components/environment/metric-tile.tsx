import { Card } from "@/components/ui/card";
import { formatTime } from "@/lib/format";
import type { EnvironmentReading } from "@/lib/types";
import { formatEnvValue } from "./format";

/** One habitat reading: label, big value + unit, 24 h average. Missing values stay visibly absent. */
export function MetricTile({ reading }: { reading: EnvironmentReading }) {
  const { metric, label, value, unit, avg24h, at } = reading;
  const missing = value == null || reading.quality === "missing";
  return (
    <Card className="flex min-w-0 flex-col gap-2">
      <h2 className="text-caption-strong text-fg-2">{label}</h2>
      {missing ? (
        <p className="text-value-xl text-fg-3" aria-label={`${label} : aucune donnée`}>
          —
        </p>
      ) : (
        <p className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="text-value-xl text-fg">{formatEnvValue(metric, value)}</span>
          <span className="text-body text-fg-3">{unit}</span>
        </p>
      )}
      <p className="text-caption text-fg-3">
        {missing
          ? `Pas de relevé depuis ${formatTime(at)}`
          : avg24h != null
            ? `Moyenne 24 h : ${formatEnvValue(metric, avg24h)}`
            : "Moyenne 24 h indisponible"}
      </p>
    </Card>
  );
}
