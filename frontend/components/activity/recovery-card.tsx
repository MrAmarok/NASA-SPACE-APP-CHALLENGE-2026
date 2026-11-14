import { Activity } from "lucide-react";
import { MetricLabel, MetricValue, StatusLine } from "@/components/category/metric-card";
import { Card } from "@/components/ui/card";
import { ProvenanceTag } from "@/components/ui/status";

type Recovery = {
  deltaBpm: number | null;
  fromBpm: number | null;
  toBpm: number | null;
  perceivedExertion: number | null;
};

/** "−24" with a real minus sign. */
function signed(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`;
}

/**
 * Recovery heart rate at one minute, followed by its change and declared effort.
 * The status states the measured fact; it does not judge it, since no personal
 * recovery reference is available yet.
 */
export function RecoveryCard({ recovery, provenance }: { recovery: Recovery; provenance: string }) {
  const { deltaBpm, fromBpm, toBpm, perceivedExertion } = recovery;
  const change = fromBpm != null && toBpm != null ? toBpm - fromBpm : deltaBpm;
  return (
    <Card className="flex flex-col gap-4">
      <MetricLabel icon={<Activity aria-hidden />}>Récupération</MetricLabel>
      <MetricValue value={toBpm ?? "—"} unit={toBpm != null ? "bpm à 1 min après l’effort" : undefined} />
      {toBpm == null && change == null ? (
        <StatusLine tone="missing" label="Aucune mesure après la séance" />
      ) : (
        <StatusLine
          tone="neutral"
          label={change != null
            ? `Variation : ${signed(change)} bpm en 1 min${fromBpm != null ? ` · départ à ${fromBpm} bpm` : ""}`
            : "Mesurée après la séance · variation indisponible"}
        />
      )}
      <div className="flex items-center justify-between gap-4 border-t border-line-subtle pt-3">
        <span className="text-body-sm text-fg-2">Effort ressenti</span>
        {perceivedExertion != null ? (
          <span className="text-mono text-fg">{perceivedExertion} / 10</span>
        ) : (
          <span className="text-caption-strong text-fg-3">Non renseigné</span>
        )}
      </div>
      <ProvenanceTag variant="text">{provenance}</ProvenanceTag>
    </Card>
  );
}
