import { Dumbbell } from "lucide-react";
import { ProgressRing } from "@/components/charts/charts";
import { lowerFirst } from "@/components/category/format";
import { MetricLabel } from "@/components/category/metric-card";
import { Card } from "@/components/ui/card";
import { ProvenanceTag } from "@/components/ui/status";
import { formatTime } from "@/lib/format";

/** "Today’s exercise": progress ring towards the personal goal + next planned session. */
export function ExerciseCard({
  todayMin,
  goalMin,
  nextSession,
  provenance,
}: {
  todayMin: number | null;
  goalMin: number;
  nextSession?: { type: string; at: string } | null;
  provenance: string;
}) {
  const done = todayMin ?? 0;
  const pct = Math.round((done / goalMin) * 100);
  const remaining = Math.max(0, goalMin - done);
  const next = nextSession ? `next session: ${lowerFirst(nextSession.type)} at ${formatTime(nextSession.at)}` : null;

  return (
    <Card className="flex flex-col gap-4">
      <MetricLabel icon={<Dumbbell aria-hidden />}>Today’s exercise</MetricLabel>
      <div className="flex items-center gap-5">
        <ProgressRing
          value={done}
          max={goalMin}
          size={112}
          stroke={12}
          label={todayMin == null ? "No exercise data today" : `${done} of ${goalMin} min, ${pct}% of the goal`}
        >
          <span className="text-value text-fg">{todayMin == null ? "—" : `${Math.min(pct, 999)}%`}</span>
        </ProgressRing>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-h2 text-fg">
            {todayMin == null ? "No data received" : remaining > 0 ? `${remaining} min to go` : "Goal reached"}
          </p>
          <p className="text-body-sm text-fg-2">
            {todayMin != null && `${done} of ${goalMin} min`}
            {todayMin != null && next && " · "}
            {next}
          </p>
        </div>
      </div>
      <ProvenanceTag variant="text">{provenance}</ProvenanceTag>
    </Card>
  );
}
