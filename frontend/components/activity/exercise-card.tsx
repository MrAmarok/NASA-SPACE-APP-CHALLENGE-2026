import { Dumbbell } from "lucide-react";
import { ProgressRing } from "@/components/charts/charts";
import { lowerFirst } from "@/components/category/format";
import { MetricLabel } from "@/components/category/metric-card";
import { Card } from "@/components/ui/card";
import { ProvenanceTag } from "@/components/ui/status";
import { formatTime } from "@/lib/format";

/** "Exercice du jour": progress ring towards the personal goal + next planned session. */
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
  const next = nextSession ? `prochaine séance : ${lowerFirst(nextSession.type)} à ${formatTime(nextSession.at)}` : null;

  return (
    <Card className="flex flex-col gap-4">
      <MetricLabel icon={<Dumbbell aria-hidden />}>Exercice du jour</MetricLabel>
      <div className="flex items-center gap-5">
        <ProgressRing
          value={done}
          max={goalMin}
          size={112}
          stroke={12}
          label={todayMin == null ? "Aucune donnée d’exercice aujourd’hui" : `${done} min sur ${goalMin}, soit ${pct} % de l’objectif`}
        >
          <span className="text-value text-fg">{todayMin == null ? "—" : `${Math.min(pct, 999)} %`}</span>
        </ProgressRing>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-h2 text-fg">
            {todayMin == null ? "Aucune donnée reçue" : remaining > 0 ? `Il vous reste ${remaining} min` : "Objectif atteint"}
          </p>
          <p className="text-body-sm text-fg-2">
            {todayMin != null && `${done} min sur ${goalMin}`}
            {todayMin != null && next && " · "}
            {next}
          </p>
        </div>
      </div>
      <ProvenanceTag variant="text">{provenance}</ProvenanceTag>
    </Card>
  );
}
