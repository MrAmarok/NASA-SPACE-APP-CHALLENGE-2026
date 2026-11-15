import { User } from "lucide-react";
import { MetricLabel, MetricValue } from "@/components/category/metric-card";
import { Card } from "@/components/ui/card";
import { ProvenanceTag } from "@/components/ui/status";
import { formatNumber, formatShortDate, formatTime } from "@/lib/format";

/** Small "Body mass" card: the latest weigh-in (not live telemetry). */
export function BodyMassCard({
  valueKg,
  measuredAt,
  provenance,
}: {
  valueKg: number | null;
  measuredAt: string | null;
  provenance: string;
}) {
  return (
    <Card className="flex flex-col gap-2">
      <MetricLabel icon={<User aria-hidden />}>Body mass</MetricLabel>
      <MetricValue size="lg" value={valueKg != null ? formatNumber(valueKg, 1) : "—"} unit={valueKg != null ? "kg" : undefined} />
      <p className="text-caption text-fg-2">
        {measuredAt ? `Last weigh-in · ${formatShortDate(measuredAt)} at ${formatTime(measuredAt)}` : "No weigh-in received"}
      </p>
      <ProvenanceTag variant="text">{provenance}</ProvenanceTag>
    </Card>
  );
}
